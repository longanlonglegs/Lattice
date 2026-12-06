// Sign-in and account-action limits. They used to be one site-wide bucket counted before any check, so 30
// junk requests from anyone blocked sign-in, sign-out, settings and deletion for every user for a minute.
// These tests run the real HTTP server on a socket, with Cloud Run's X-Forwarded-For handling switched on.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createServer } = require("../server/index");
const { createAuth } = require("../server/auth");
const { createAccountStore } = require("../server/account-store");
const { createRequestLimits, clientAddress } = require("../server/service-access");
const { memoryStorage } = require("./helpers/account-store");

const origin = "https://lattice.test";

function call(base, method, path, headers = {}, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(base + path, { method, agent: false, headers: body === undefined ? headers : { ...headers, "content-length": Buffer.byteLength(body) } }, res => {
      let data = ""; res.on("data", chunk => { data += chunk; });
      res.on("end", () => { let json = null; try { json = JSON.parse(data); } catch { json = null; } resolve({ status: res.statusCode, headers: res.headers, json }); });
    });
    req.on("error", reject); req.end(body);
  });
}

// A server whose Google check accepts "<account>|<csrf nonce>" as a credential.
async function start(t) {
  const accounts = createAccountStore({ bucketName: "private", storage: memoryStorage() });
  const auth = createAuth({ clientId: "test", secret: "x".repeat(64), origin, accounts, allowedEmails: "", verify: async token => {
    const [sub, nonce] = token.split("|");
    return { sub, nonce, name: sub, email: `${sub}@example.com`, email_verified: true };
  } });
  const server = createServer({ auth, reserveAi: async () => ({ allowed: true }), cloudWorkspace: async () => {}, trustProxy: true });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

// What a browser (or a script imitating one) holds after loading the page: a CSRF challenge cookie and nonce.
async function challenge(base, address) {
  const page = await call(base, "GET", "/api/auth/session", address ? { "x-forwarded-for": address } : {});
  const cookie = [].concat(page.headers["set-cookie"]).find(item => item.includes("lattice-challenge")).split(";")[0];
  return { cookie, csrf: page.json.csrf };
}
const signInHeaders = (held, address) => ({ origin, "content-type": "application/json", "x-csrf-token": held.csrf, cookie: held.cookie, ...(address ? { "x-forwarded-for": address } : {}) });
async function signIn(base, account, address) {
  const held = await challenge(base, address);
  const res = await call(base, "POST", "/api/auth/google", signInHeaders(held, address), JSON.stringify({ credential: `${account}|${held.csrf}`, eligibilityConfirmed: true }));
  const session = [].concat(res.headers["set-cookie"] || []).find(item => item.includes("lattice-session"))?.split(";")[0];
  return { ...res, held, session };
}

test("junk requests from anyone no longer block other people's sign-in", async t => {
  const base = await start(t);
  // No cookie, no CSRF token, wrong content type: refused and not counted, however many are sent.
  for (let i = 0; i < 100; i++) assert.equal((await call(base, "POST", "/api/auth/google", { "content-type": "text/plain", "x-forwarded-for": "198.51.100.7" }, "x")).status, 403);
  const real = await signIn(base, "researcher", "198.51.100.7");
  assert.equal(real.status, 200, real.json?.error);
});

test("one visitor who exhausts the sign-in limit, even with a valid token and forged headers, cannot block another", async t => {
  const base = await start(t);
  const held = await challenge(base, "203.0.113.9");
  const statuses = [];
  // A forged X-Forwarded-For prefix changes nothing: Cloud Run appends the real address last.
  for (let i = 0; i < 61; i++) statuses.push((await call(base, "POST", "/api/auth/google", signInHeaders(held, `10.0.0.${i}, 203.0.113.9`), JSON.stringify({ credential: `x|wrong`, eligibilityConfirmed: true }))).status);
  assert.deepEqual([...new Set(statuses.slice(0, 60))], [401]);
  assert.equal(statuses[60], 429);
  // The same visitor stays limited ...
  assert.equal((await signIn(base, "attacker", "203.0.113.9")).status, 429);
  // ... while anyone else signs in normally.
  const other = await signIn(base, "researcher", "192.0.2.44");
  assert.equal(other.status, 200, other.json?.error);
});

test("a signed-in person can sign out, change settings and delete data even when their address's sign-in limit is used up", async t => {
  const base = await start(t);
  const me = await signIn(base, "researcher", "203.0.113.9");
  assert.equal(me.status, 200);
  const held = await challenge(base, "203.0.113.9");
  for (let i = 0; i < 61; i++) await call(base, "POST", "/api/auth/google", signInHeaders(held, "203.0.113.9"), JSON.stringify({ credential: "x|wrong", eligibilityConfirmed: true }));
  const headers = { ...signInHeaders(me.held, "203.0.113.9"), cookie: `${me.held.cookie}; ${me.session}`, "x-lattice-account": "researcher", "x-lattice-epoch": me.json.epoch };
  const settings = await call(base, "POST", "/api/auth/preferences", headers, JSON.stringify({ permissions: { ai: true, search: false, cloud: true } }));
  assert.equal(settings.status, 200, settings.json?.error);
  const deleted = await call(base, "POST", "/api/auth/delete-data", headers, JSON.stringify({ confirm: "DELETE" }));
  assert.equal(deleted.status, 200, deleted.json?.error);
});

test("an account's own action limit applies to that account only", async t => {
  const base = await start(t);
  const a = await signIn(base, "alpha", "192.0.2.1"), b = await signIn(base, "beta", "192.0.2.1");
  const headersFor = (who, id) => ({ ...signInHeaders(who.held), cookie: `${who.held.cookie}; ${who.session}`, "x-lattice-account": id, "x-lattice-epoch": who.json.epoch });
  const body = JSON.stringify({ permissions: { ai: false, search: false, cloud: false } });
  const statuses = [];
  for (let i = 0; i < 31; i++) statuses.push((await call(base, "POST", "/api/auth/preferences", headersFor(a, "alpha"), body)).status);
  assert.deepEqual([...new Set(statuses.slice(0, 30))], [200]);
  assert.equal(statuses[30], 429);
  assert.equal((await call(base, "POST", "/api/auth/logout", headersFor(b, "beta"), "{}")).status, 200);
});

test("slow, never-finished uploads hold no sign-in slots", async t => {
  const base = await start(t);
  const port = new URL(base).port;
  const slow = [];
  for (let i = 0; i < 24; i++) {
    const held = await challenge(base);
    const req = http.request({ host: "127.0.0.1", port, path: "/api/auth/google", method: "POST", agent: false, headers: { ...signInHeaders(held, `198.18.0.${i}`), "content-length": 5000 } });
    req.on("error", () => {}); req.write('{"credential":"'); slow.push(req);
  }
  t.after(() => slow.forEach(req => req.destroy()));
  await new Promise(resolve => setTimeout(resolve, 100));
  const started = Date.now();
  const real = await signIn(base, "researcher", "192.0.2.80");
  assert.equal(real.status, 200, real.json?.error);
  assert.ok(Date.now() - started < 3000);
});

test("the visitor address comes from the socket, or on Cloud Run from the last X-Forwarded-For entry; IPv6 is grouped by /64", () => {
  const req = (forwarded, remoteAddress = "127.0.0.1") => ({ headers: forwarded ? { "x-forwarded-for": forwarded } : {}, socket: { remoteAddress } });
  assert.equal(clientAddress(req("203.0.113.9"), false), "127.0.0.1", "the header is ignored off Cloud Run");
  assert.equal(clientAddress(req(null, "::ffff:10.1.2.3"), false), "10.1.2.3");
  assert.equal(clientAddress(req("1.1.1.1, 8.8.8.8, 203.0.113.9"), true), "203.0.113.9");
  assert.equal(clientAddress(req("2001:db8:abcd:12:1::5"), true), "2001:db8:abcd:12::/64");
  assert.equal(clientAddress(req("2001:DB8:ABCD:0012:ffff:1:2:3"), true), "2001:db8:abcd:12::/64");
  assert.equal(clientAddress(req("2001:db8::1"), true), "2001:db8:0:0::/64");
  assert.notEqual(clientAddress(req("2001:db8:abcd:13::1"), true), clientAddress(req("2001:db8:abcd:12::1"), true));
  assert.equal(clientAddress(req("fe80::1%eth0"), true), "fe80:0:0:0::/64");
  assert.equal(clientAddress(req(null, "::1"), true), "0:0:0:0::/64");
  assert.match(clientAddress(req("not-an-address"), true), /^other:/);
});

test("when the limiter tracks its maximum number of visitors, the oldest idle one makes room instead of refusing everyone", async () => {
  const limit = createRequestLimits({ burst: 5, maxKeys: 2 });
  const response = () => ({ setHeader() {}, writeHead(status) { this.status = status; }, end() {} });
  await limit("a", {}, response(), () => {}); await limit("b", {}, response(), () => {});
  let ran = false; await limit("c", {}, response(), () => { ran = true; });
  assert.ok(ran, "a new visitor is served");
  // If every tracked visitor is mid-request, a new one is told to retry.
  const busy = createRequestLimits({ maxKeys: 1 });
  let finish; const pending = busy("a", {}, response(), () => new Promise(resolve => { finish = resolve; }));
  const refused = response(); await busy("b", {}, refused, () => assert.fail()); assert.equal(refused.status, 429);
  finish(); await pending;
});
