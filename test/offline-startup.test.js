// When the start-up account check fails, Lattice opens what this device has instead of blocking.
// Runs the real src/account.js and src/state.js start-up. Tests share one process, in order.
const test = require("node:test");
const assert = require("node:assert/strict");
const { memoryStorage } = require("./helpers/account-store");
const { hostedServer, installBrowser, seedAccountDatabase, startApp } = require("./helpers/browser-account");

test("offline, a signed-out user's start-up finishes and says it is offline", async () => {
  const server = hostedServer();
  const { reloads, element } = installBrowser({ server, cookie: "", offline: true });
  assert.equal(await startApp(reloads), "started");
  const db = await import("../src/db.js");
  assert.equal(db.accountId, null, "with no account remembered, the browser-only projects open");
  assert.match(element("#cloud-status").textContent, /Offline/);
  assert.match(element("#toast").textContent, /couldn’t reach its server/);
});

test("during a Cloud Storage outage, a signed-in user's own projects open from this device, with sync paused", async () => {
  let down = false;
  const storage = memoryStorage();
  const bucket = storage.bucket;
  storage.bucket = name => { const b = bucket(name); return { file(file, pinned) { const f = b.file(file, pinned); if (down) f.getMetadata = f.download = async () => { throw Object.assign(new Error("backendError"), { code: 503 }); }; return f; } }; };
  const server = hostedServer({ accountStorage: storage });
  const device = await server.signIn();
  down = true;
  server.clock.now += 6000; // past the account cache, so the session check really needs Cloud Storage
  await assert.rejects(server.session(device.cookie), error => error.status === 503, "the session check fails");

  const thesis = { id: "thesis", title: "Three months of thesis notes", order: 0 };
  await seedAccountDatabase("lattice-account-researcher", { projects: [thesis], sync: { generation: "0", seq: 3, dirty: true } });
  const { reloads, requests } = installBrowser({ server, cookie: device.cookie, localStorageItems: { "lattice-last-account": JSON.stringify({ id: "researcher", epoch: "legacy" }) } });
  assert.equal(await startApp(reloads), "started");
  const db = await import("../src/db.js");
  assert.equal(db.accountId, "researcher", "the last account's copy on this device is opened");
  const state = await import("../src/state.js");
  await state.initWorkspace();
  assert.deepEqual(state.workspace.projects.map(project => project.title), ["Three months of thesis notes"]);
  const account = await import("../src/account.js");
  await account.syncCloud();
  assert.ok(!requests.some(item => item.path === "/api/workspace"), "nothing is uploaded until the account check succeeds");
});
