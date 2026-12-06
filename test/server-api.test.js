const test = require("node:test");
const assert = require("node:assert/strict");

test("browser requests require an account and bind research to a refreshed matching session", async t => {
  const { serverFetch } = await import("../src/server-api.js");
  const { configureAccount } = await import("../src/db.js");
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; configureAccount(null); });
  const calls = []; let id = "a", permissions = { ai: true, search: true }, epoch = "legacy", eligibilityRequired = false;
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return url === "/api/auth/session" ? { ok: true, json: async () => ({ enabled: true, user: { id }, csrf: "fresh", permissions, epoch, eligibilityRequired }) } : { ok: true };
  };
  configureAccount(null);
  await assert.rejects(serverFetch("/api/embed"), error => error.status === 401);
  assert.equal(calls.length, 0);
  configureAccount("a", "legacy");
  await serverFetch("/api/embed", { method: "POST", body: "research" });
  assert.equal(calls[1].options.headers["X-CSRF-Token"], "fresh");
  assert.equal(calls[1].options.headers["X-Lattice-Account"], "a");
  permissions.ai = false;
  const before = calls.length;
  await assert.rejects(serverFetch("/api/embed", { body: "must not leave" }), error => error.code === "consent_required");
  assert.equal(calls.length, before + 1);
  assert.equal(calls.at(-1).url, "/api/auth/session");
  permissions.ai = true; epoch = "deleted";
  await assert.rejects(serverFetch("/api/embed"), error => error.status === 401);
  epoch = "legacy";
  id = "b";
  await assert.rejects(serverFetch("/api/embed", { body: "private research" }), error => error.status === 401);
  assert.equal(calls.length, 5); assert.equal(calls.at(-1).url, "/api/auth/session");
  id = "a"; eligibilityRequired = true;
  await assert.rejects(serverFetch("/api/fetch-source", { body: "private link" }), error => error.code === "consent_required");
  assert.equal(calls.length, 6); assert.equal(calls.at(-1).url, "/api/auth/session");
});
