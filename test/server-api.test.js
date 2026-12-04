const test = require("node:test");
const assert = require("node:assert/strict");

test("browser requests require an account and bind research to a refreshed matching session", async t => {
  const { serverFetch } = await import("../src/server-api.js");
  const { configureAccount } = await import("../src/db.js");
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; configureAccount(null); });
  const calls = []; let id = "a";
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return url === "/api/auth/session" ? { ok: true, json: async () => ({ enabled: true, user: { id }, csrf: "fresh" }) } : { ok: true };
  };
  configureAccount(null);
  await assert.rejects(serverFetch("/api/embed"), error => error.status === 401);
  assert.equal(calls.length, 0);
  configureAccount("a");
  await serverFetch("/api/embed", { method: "POST", body: "research" });
  assert.equal(calls[1].options.headers["X-CSRF-Token"], "fresh");
  assert.equal(calls[1].options.headers["X-Lattice-Account"], "a");
  id = "b";
  await assert.rejects(serverFetch("/api/embed", { body: "private research" }), error => error.status === 401);
  assert.equal(calls.length, 3); assert.equal(calls[2].url, "/api/auth/session");
});
