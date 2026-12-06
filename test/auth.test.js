const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const { createAuth } = require("../server/auth");
const { memoryAccounts } = require("./helpers/account-store");
const origin = "https://example.com";
function req(method, body = {}, headers = {}) { return Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { method, headers }); }
function res() { return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, writeHead(code) { this.status = code; }, end(value) { this.body = JSON.parse(value); } }; }
test("verified identity gets secure session; forged, expired, cross-origin and missing nonce fail", async () => {
  let now = 0, calls = 0, nonce;
  const auth = createAuth({ accounts: memoryAccounts(), clientId: "test-client", secret: "x".repeat(64), origin, now: () => now, verify: async () => { calls++; return { sub: "user-a", name: "A", email: "a@example.com", email_verified: true, nonce }; } });
  const config = res(); await auth.route(req("GET"), config, "/api/auth/session"); nonce = config.body.csrf;
  const cookie = config.headers["Set-Cookie"].split(";")[0];
  const headers = { cookie, origin, "content-type": "application/json", "x-csrf-token": nonce };
  for (const eligibilityConfirmed of [undefined, false, "true", 1]) {
    const blocked = res(); await auth.route(req("POST", { credential: "test", eligibilityConfirmed }, headers), blocked, "/api/auth/google");
    assert.equal(blocked.status, 403); assert.equal(calls, 0, "Do not verify Google identity before eligibility confirmation");
  }
  const bad = res(); await auth.route(req("POST", { credential: "test", eligibilityConfirmed: true }, { ...headers, origin: "https://evil.example" }), bad, "/api/auth/google"); assert.equal(bad.status, 403); assert.equal(calls, 0);
  nonce = "wrong"; const missing = res(); await auth.route(req("POST", { credential: "test", eligibilityConfirmed: true }, headers), missing, "/api/auth/google"); assert.equal(missing.status, 401);
  nonce = config.body.csrf;
  const signed = res(); await auth.route(req("POST", { credential: "test", eligibilityConfirmed: true }, headers), signed, "/api/auth/google"); assert.equal(signed.status, 200);
  assert.match(signed.headers["Set-Cookie"], /HttpOnly; SameSite=Lax; Max-Age=604800; Secure/);
  const session = signed.headers["Set-Cookie"].split(";")[0];
  assert.equal((await auth.user({ headers: { cookie: session } })).id, "user-a");
  assert.equal(await auth.user({ headers: { cookie: session + "corrupt" } }), null);
  now = 8 * 86400000; assert.equal(await auth.user({ headers: { cookie: session } }), null);
});
test("unconfigured sign-in is unavailable and logout checks CSRF", async () => {
  const auth = createAuth({ clientId: "", secret: "", origin });
  const result = res(); await auth.route(req("POST"), result, "/api/auth/google"); assert.equal(result.status, 503);
  const configured = createAuth({ clientId: "id", secret: "x".repeat(64), origin });
  const logout = res(); await configured.route(req("POST"), logout, "/api/auth/logout"); assert.equal(logout.status, 403);
});
