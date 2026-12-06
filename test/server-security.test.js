const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const { createHmac, createHash } = require("node:crypto");
const { createAuth } = require("../server/auth");
const { createServer } = require("../server/index");
const { createRequestLimits } = require("../server/service-access");
const { sendJson } = require("../server/json");
const secret = "test-secret-".repeat(6), origin = "https://lattice.example";
const { memoryAccounts } = require("./helpers/account-store");
const accounts = memoryAccounts();
accounts.values.set("a", { version: 1, epoch: "legacy", eligibility: { version: 1 }, permissions: { ai: true, search: true, cloud: true }, sessions: { [createHash("sha256").update("test-session").digest("hex")]: Date.now() + 600000 } });
const auth = createAuth({ clientId: "test", secret, origin, accounts });
const sign = value => { const body = Buffer.from(JSON.stringify(value)).toString("base64url"); return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`; };
const headers = () => ({ origin, "content-type": "application/json", "x-lattice-account": "a", "x-lattice-epoch": "legacy", "x-csrf-token": "nonce", cookie: `__Host-lattice-session=${sign({ kind: "session", sid: "test-session", epoch: "legacy", user: { id: "a" }, exp: Date.now() + 60000 })}; __Host-lattice-challenge=${sign({ kind: "challenge", nonce: "nonce", exp: Date.now() + 60000 })}` });
function call(server, { path = "/api/embed", method = "POST", body = "{}", headers: requestHeaders = {} } = {}) {
  return new Promise(resolve => {
    const req = Object.assign(Readable.from([Buffer.from(body)]), { url: path, method, headers: requestHeaders });
    const res = { headers: {}, setHeader(name, value) { this.headers[name] = value; }, writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers); this.headersSent = true; }, end(data) { this.data = data; resolve(this); } };
    server.emit("request", req, res);
  });
}
test("every hosted service rejects anonymous, forged, cross-account and cross-site requests before provider work", async () => {
  let calls = 0;
  const server = createServer({ auth, reserveAi: async () => { calls++; return { allowed: true }; } });
  for (const path of ["/api/embed", "/api/relate", "/api/extract-cards", "/api/split-hypothesis", "/api/evidence-analysis", "/api/research", "/api/lookup-doi", "/api/fetch-source"]) {
    assert.equal((await call(server, { path })).status, 401, path);
    assert.equal((await call(server, { path, headers: { ...headers(), cookie: "forged" } })).status, 401);
    assert.equal((await call(server, { path, headers: { ...headers(), "x-lattice-account": "b" } })).status, 401);
    assert.equal((await call(server, { path, headers: { ...headers(), origin: "https://attacker.example" } })).status, 403);
    assert.equal((await call(server, { path, headers: { ...headers(), "x-csrf-token": "wrong" } })).status, 403);
    assert.equal((await call(server, { path, method: "GET" })).status, 405);
  }
  assert.equal(calls, 0);
});
test("valid same-account calls run once; invalid bodies never consume quota", async () => {
  let quotaCalls = 0, calls = 0;
  const server = createServer({ auth, reserveAi: async () => { quotaCalls++; return { allowed: true }; }, services: { "/api/embed": (req, res) => { calls++; sendJson(res, 200, req.jsonBody); } } });
  const result = await call(server, { headers: headers(), body: '{"texts":["hello"]}' });
  assert.equal(result.status, 200); assert.deepEqual(JSON.parse(result.data), { texts: ["hello"] });
  for (const body of ["null", "[]", "{bad", '{"x":'.repeat(70) + "0" + "}".repeat(70)]) assert.equal((await call(server, { headers: headers(), body })).status, 400);
  assert.equal((await call(server, { headers: headers(), body: JSON.stringify({ x: "x".repeat(1024 * 1024) }) })).status, 413);
  assert.equal(quotaCalls, 1); assert.equal(calls, 1);
});
test("quota denials and failures never call AI, and no configuration never grants access", async () => {
  const services = { "/api/embed": () => assert.fail("must not call AI") };
  let result = await call(createServer({ auth, services, reserveAi: async () => ({ allowed: false, retryAfter: 123 }) }), { headers: headers() });
  assert.equal(result.status, 429); assert.equal(result.headers["Retry-After"], "123");
  result = await call(createServer({ auth, services, reserveAi: async () => { throw new Error("secret storage details"); } }), { headers: headers() });
  assert.equal(result.status, 503); assert.ok(!result.data.includes("secret storage details"));
  result = await call(createServer({ auth: createAuth({ clientId: "", secret: "", origin: "" }), services }));
  assert.equal(result.status, 503);
});
test("response headers restrict framing, embedded objects, and device permissions", async () => {
  const result = await call(createServer(), { path: "/healthz", method: "GET" });
  assert.equal(result.status, 200);
  assert.equal(result.headers["X-Frame-Options"], "DENY");
  assert.match(result.headers["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.match(result.headers["Permissions-Policy"], /microphone=\(\)/);
});
test("server backpressure enforces per-account and global concurrency and releases after failure", async () => {
  const limit = createRequestLimits({ totalConcurrent: 1 });
  let finish;
  const response = () => ({ setHeader() {}, writeHead(status) { this.status = status; }, end() {} });
  const pending = limit("a", {}, response(), () => new Promise(resolve => { finish = resolve; }));
  const denied = response(); await limit("b", {}, denied, () => assert.fail()); assert.equal(denied.status, 429);
  finish(); await pending;
  await assert.rejects(limit("a", {}, response(), async () => { throw new Error("failed"); }));
  let called = false; await limit("b", {}, response(), () => { called = true; }); assert.ok(called);
});
