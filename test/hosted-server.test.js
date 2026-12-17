// The hosted server: rollout of revocable sessions, the Docker image, the shared AI quota, Cloud Storage cost per
// request, the sign-in allowlist, static file caching and compression, the CSP, and Crossref etiquette.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { createServer } = require("../server/index");
const { createAiQuota } = require("../server/ai-quota");
const { createAuth } = require("../server/auth");
const { researchRoute, searches } = require("../server/routes/research");
const { lookupDoi } = require("../server/routes/lookup-doi");
const { sendJson } = require("../server/json");
const { memoryStorage } = require("./helpers/account-store");
const { hostedServer, request, response } = require("./helpers/browser-account");
const { callRoute } = require("./helpers");

const root = path.resolve(__dirname, "..");
const allOn = { ai: true, search: true, cloud: true };
const noWait = async () => {};

// Sends one request through the real HTTP handler and resolves with the response.
function send(server, url, method, headers, body = {}) {
  return new Promise(resolve => {
    const res = response(); const end = res.end;
    res.writeHead = function (code, extra = {}) { this.status = code; Object.assign(this.headers, extra); };
    res.end = function (value) { end.call(this, value); resolve(this); };
    const req = request(method, headers, body); req.url = url;
    server.emit("request", req, res);
  });
}
const embedStub = { "/api/embed": async (req, res) => sendJson(res, 200, { vectors: [] }) };
const app = (server, reserveAi) => createServer({ auth: server.auth, reserveAi, services: embedStub, cloudWorkspace: server.cloudWorkspace });

// Counts every Cloud Storage call (getMetadata, download, save) made through a bucket.
function counted(storage) {
  const calls = [];
  return { calls, bucket(name) { const bucket = storage.bucket(name); return { file(file, pinned) {
    const target = bucket.file(file, pinned);
    return new Proxy(target, { get: (t, key) => ["getMetadata", "download", "save"].includes(key) ? (...args) => { calls.push(`${key} ${file}`); return t[key](...args); } : t[key] });
  } }; } };
}
// A bucket whose writes to the AI ledger fail with the given Cloud Storage codes, in turn, then succeed.
function failingWrites(codes) {
  const storage = memoryStorage(); const bucket = storage.bucket; let calls = 0;
  storage.bucket = name => { const b = bucket(name); return { file(file, pinned) {
    const f = b.file(file, pinned); const save = f.save.bind(f);
    f.save = async (...args) => { const code = codes[Math.min(calls++, codes.length - 1)]; if (code) throw Object.assign(new Error("storage"), { code }); return save(...args); };
    return f;
  } }; };
  return storage;
}

// ---------- Rollout of revocable sessions (#2) ----------

test("a session cookie from before revocable sessions is exchanged once for a revocable one with the same expiry", async () => {
  const server = hostedServer();
  const exp = Date.now() + 3 * 86400000;
  const body = Buffer.from(JSON.stringify({ kind: "session", user: { id: "researcher", name: "R", email: "r@example.com" }, exp })).toString("base64url");
  const oldCookie = `__Host-lattice-session=${body}.${crypto.createHmac("sha256", "x".repeat(64)).update(body).digest("base64url")}`;
  assert.equal(await server.auth.user(request("GET", { cookie: oldCookie })), null, "other routes never accept the old format");

  const res = response();
  await server.auth.route(request("GET", { cookie: oldCookie }), res, "/api/auth/session");
  assert.equal(res.body.user.id, "researcher", "the user stays signed in");
  assert.equal(res.body.consentChosen, false, "and is asked for their AI, search and cloud choices");
  const cookies = res.headers["Set-Cookie"];
  assert.ok(Array.isArray(cookies) && cookies.length === 2);
  const upgraded = cookies.find(item => item.startsWith("__Host-lattice-session=")).split(";")[0];
  assert.match(cookies.find(item => item.startsWith("__Host-lattice-session=")), /Max-Age=(25[0-9]{4})/, "same expiry: about 3 days, not a fresh 7");
  const user = await server.auth.user(request("GET", { cookie: upgraded }));
  assert.equal(user.id, "researcher");

  // Sign out on all devices revokes the upgraded session and stops any copy of the old cookie upgrading again.
  const challenge = cookies.find(item => item.includes("lattice-challenge")).split(";")[0];
  const device = { id: "researcher", epoch: "legacy", csrf: res.body.csrf, cookie: `${challenge}; ${upgraded}` };
  assert.equal((await server.post(device, "logout-all")).status, 200);
  assert.equal(await server.auth.user(request("GET", { cookie: upgraded })), null);
  assert.equal((await server.session(oldCookie)).user, null);
});

test("an existing account's choices are asked for once; afterwards the session says they were made", async () => {
  const server = hostedServer();
  const device = await server.signIn();
  assert.equal((await server.session(device.cookie)).consentChosen, false);
  assert.equal((await server.post(device, "preferences", { permissions: allOn })).status, 200);
  assert.equal((await server.session(device.cookie)).consentChosen, true);
});

// ---------- Docker image (#3) ----------

test("the Docker image includes every stylesheet the pages link to", () => {
  const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf8");
  const sources = dockerfile.split("\n").filter(line => line.startsWith("COPY ")).flatMap(line => line.split(/\s+/).slice(1, -1));
  const copied = file => sources.some(source => source === file || (source.includes("*") && new RegExp(`^${source.replace(/\./g, "\\.").replace(/\*/g, "[^/]*")}$`).test(file)));
  const linked = new Set(["index.html", "landing.html", "privacy.html"].flatMap(page => [...fs.readFileSync(path.join(root, page), "utf8").matchAll(/href="\/?([\w-]+\.css)"/g)].map(match => match[1])));
  assert.ok(linked.has("tutorial.css"));
  assert.deepEqual([...linked].filter(file => !copied(file)), []);
});

// ---------- The shared AI quota (#6) ----------

test("when Cloud Storage keeps rate-limiting the quota file, AI requests get 429 quota_busy with Retry-After", async () => {
  const server = hostedServer();
  const device = await server.signIn();
  await server.post(device, "preferences", { permissions: allOn });
  const result = await send(app(server, createAiQuota({ bucketName: "private", storage: failingWrites([429]), sleep: noWait })), "/api/embed", "POST", server.deviceHeaders(device), { texts: ["x"] });
  assert.equal(result.status, 429);
  assert.equal(result.body.code, "quota_busy");
  assert.equal(result.headers["Retry-After"], "5");
});

test("brief rate limiting or write collisions are retried and the request goes through", async () => {
  const reserve = createAiQuota({ bucketName: "private", storage: failingWrites([429, 412, 429, 0]), sleep: noWait });
  assert.deepEqual(await reserve("a"), { allowed: true });
});

test("a Cloud Storage outage still fails closed with 503", async () => {
  const server = hostedServer();
  const device = await server.signIn();
  await server.post(device, "preferences", { permissions: allOn });
  const result = await send(app(server, createAiQuota({ bucketName: "private", storage: failingWrites([503]), sleep: noWait })), "/api/embed", "POST", server.deviceHeaders(device), { texts: ["x"] });
  assert.equal(result.status, 503);
});

test("simultaneous requests all get through the quota file, and none is counted twice", async () => {
  const storage = memoryStorage();
  storage.beforeSave = () => new Promise(resolve => setImmediate(resolve)); // every request reads before any writes
  const reserve = createAiQuota({ bucketName: "private", storage, sleep: noWait });
  const results = await Promise.all(["a", "b", "c", "d", "e", "f"].map(user => reserve(user)));
  assert.ok(results.every(result => result.allowed));
  const ledger = JSON.parse(storage.objects.get("security/ai-usage.json").bytes);
  assert.equal(ledger.events.length, 6);
});

test("the quota's in-memory copy never over-grants when another instance has written", async () => {
  const storage = memoryStorage();
  let clock = Date.now();
  const options = { bucketName: "private", storage, sleep: noWait, now: () => (clock += 1000), userBurst: 2 };
  const first = createAiQuota(options), second = createAiQuota(options); // two server instances
  assert.equal((await first("a")).allowed, true);
  assert.equal((await second("a")).allowed, true);
  assert.equal((await first("a")).allowed, false, "the first instance's stale copy is refreshed before granting");
});

// ---------- Cloud Storage calls per AI request (#10) ----------

test("a typical AI request makes one Cloud Storage call, and the session check before it makes none", async () => {
  const storage = counted(memoryStorage());
  const server = hostedServer({ accountStorage: storage });
  const device = await server.signIn();
  await server.post(device, "preferences", { permissions: allOn });
  const lattice = app(server, createAiQuota({ bucketName: "private", storage, sleep: noWait }));
  await send(lattice, "/api/embed", "POST", server.deviceHeaders(device), { texts: ["warm-up"] });
  storage.calls.length = 0;
  await server.session(device.cookie);
  assert.deepEqual(storage.calls, [], "the session check uses the cached account record");
  const result = await send(lattice, "/api/embed", "POST", server.deviceHeaders(device), { texts: ["x"] });
  assert.equal(result.status, 200);
  assert.deepEqual(storage.calls, ["save security/ai-usage.json"]);
});

// ---------- Sign-in allowlist (#12) ----------

test("with ALLOWED_EMAILS set, only listed addresses and domains can sign in or keep using a session", async () => {
  const addresses = ["stranger@gmail.com", "ana@example.org", "ben@school.edu"];
  let n = 0;
  const server = hostedServer({ sub: () => `user-${n}`, email: () => addresses[n++], allowedEmails: " @school.edu , Ana@Example.org " });
  const stranger = await server.signIn();
  assert.equal(stranger.refused, 403);
  assert.match(stranger.error, /invite-only/);
  assert.ok((await server.signIn()).id, "a listed address signs in");
  assert.ok((await server.signIn()).id, "an address in a listed domain signs in");
  assert.equal(createAuth({ clientId: "c", secret: "x".repeat(64), origin: "https://x", accounts: {} }).allowlisted, false);
});

test("a session whose address is taken off the list stops working", async () => {
  const open = hostedServer({ email: () => "former@example.com" });
  const device = await open.signIn();
  const closed = createAuth({ clientId: "test", secret: "x".repeat(64), origin: "https://lattice.test", accounts: open.accounts, allowedEmails: "@school.edu" });
  assert.equal(await closed.user(request("GET", { cookie: device.cookie })), null);
});

// ---------- Static files and response headers (#14, #15) ----------

test("static files are cached with ETags, revalidated with 304s, gzip-compressed, and the CSP limits scripts", async t => {
  const server = createServer({ auth: { enabled: false, user: async () => null, route: async () => {} }, reserveAi: async () => ({ allowed: true }), cloudWorkspace: async () => {} });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const css = fs.readFileSync(path.join(root, "styles.css"));

  const zipped = await fetch(`${base}/styles.css`, { headers: { "Accept-Encoding": "gzip" } });
  assert.equal(zipped.status, 200);
  assert.equal(zipped.headers.get("cache-control"), "no-cache");
  assert.equal(zipped.headers.get("content-encoding"), "gzip");
  assert.equal(zipped.headers.get("vary"), "Accept-Encoding");
  const tag = zipped.headers.get("etag");
  assert.ok(tag && zipped.headers.get("last-modified"));
  // Node's fetch decompresses transparently; the content must be the file itself, and far smaller on the wire.
  assert.deepEqual(Buffer.from(await zipped.arrayBuffer()), css);
  assert.ok(Number(zipped.headers.get("content-length")) < css.length / 3);

  for (const [file, mime] of [
    ["docs/fonts/inter.woff2", "font/woff2"], ["docs/fonts/newsreader-italic.woff2", "font/woff2"],
    ["docs/images/research-valley.jpg", "image/jpeg"],
    ...["shell", "map-ui", "work-pages", "landing"].map(name => [name + ".css", "text/css"])
  ]) {
    const resource = await fetch(`${base}/${file}`, { method: "HEAD" });
    assert.equal(resource.status, 200, file);
    assert.equal(resource.headers.get("content-type").split(";")[0], mime);
    assert.ok(Number(resource.headers.get("content-length")) > 0, file + " has content");
  }

  const again = await fetch(`${base}/styles.css`, { headers: { "Accept-Encoding": "gzip", "If-None-Match": tag } });
  assert.equal(again.status, 304, "a repeat visit costs no download");

  const plain = await fetch(`${base}/styles.css`, { headers: { "Accept-Encoding": "identity" } });
  assert.equal(plain.headers.get("content-encoding"), null);
  assert.equal(Number(plain.headers.get("content-length")), css.length);
  assert.deepEqual(Buffer.from(await plain.arrayBuffer()), css);
  assert.notEqual(plain.headers.get("etag"), tag, "each encoding has its own ETag");

  const vendor = await fetch(`${base}/node_modules/d3/dist/d3.min.js`, { headers: { "Accept-Encoding": "gzip" } });
  assert.equal(vendor.headers.get("cache-control"), "public, max-age=86400");
  await vendor.arrayBuffer();

  const head = await fetch(`${base}/index.html`, { method: "HEAD" });
  assert.equal(head.status, 200);

  const csp = zipped.headers.get("content-security-policy");
  assert.match(csp, /script-src 'self' 'wasm-unsafe-eval' https:\/\/accounts\.google\.com\/gsi\/client(;|$)/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  for (const page of ["index.html", "landing.html", "privacy.html"]) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    assert.ok(![...html.matchAll(/<script\b([^>]*)>/g)].some(match => !/\bsrc=/.test(match[1])), `${page} has no inline script the CSP would block`);
    assert.ok(!/\son[a-z]+="/i.test(html), `${page} has no inline event handler`);
  }
});

// ---------- Crossref (#17) ----------

test("Crossref requests carry the contact address and identical searches are answered from the cache", async t => {
  const calls = [];
  const realFetch = globalThis.fetch;
  const before = { mailto: process.env.CROSSREF_MAILTO, origin: process.env.APP_ORIGIN };
  process.env.CROSSREF_MAILTO = "team@example.org";
  process.env.APP_ORIGIN = "https://lattice.test";
  globalThis.fetch = async (url, options) => { calls.push({ url: String(url), agent: options.headers["User-Agent"] }); return { ok: true, status: 200, json: async () => ({ message: { items: [] } }) }; };
  t.after(() => {
    globalThis.fetch = realFetch;
    for (const [key, name] of [["mailto", "CROSSREF_MAILTO"], ["origin", "APP_ORIGIN"]]) if (before[key] === undefined) delete process.env[name]; else process.env[name] = before[key];
  });
  searches.clear();
  for (let i = 0; i < 2; i++) assert.equal((await callRoute(researchRoute, { query: "vitamin C thermal degradation" })).status, 200);
  assert.equal((await callRoute(researchRoute, { query: "Vitamin C thermal degradation", recent: true })).status, 200);
  assert.equal(calls.length, 2, "the repeat is cached; the 'recent' variant is a different search");
  await lookupDoi("10.1000/xyz");
  assert.equal(calls.length, 3);
  for (const call of calls) assert.equal(call.agent, "Lattice/0.1 (https://lattice.test; mailto:team@example.org)");
  delete process.env.CROSSREF_MAILTO;
  searches.clear();
  await callRoute(researchRoute, { query: "vitamin C thermal degradation" });
  assert.match(calls.at(-1).agent, /mailto:[^@\s]+@[^)]+\)$/, "without CROSSREF_MAILTO, the project's default contact is still sent");
});
