const test = require("node:test");
const assert = require("node:assert/strict");
require("fake-indexeddb/auto");
global.window = new EventTarget();
test("account databases isolate projects, preserve sync generations on edits and deletion, and retain unsent changes", async () => {
  const a = await import("../src/db.js?account-a"); a.configureAccount("a");
  const b = await import("../src/db.js?account-b"); b.configureAccount("b");
  const records = { projects: [{ id: "p", title: "Private" }], sources: [], cards: [], meta: [] };
  await a.saveWorkspaceRecords(records);
  assert.equal((await a.syncInfo()).dirty, true);
  assert.equal((await b.readStores(["projects"])).projects.length, 0);
  const seq = (await a.syncInfo()).seq;
  await a.syncInfo(() => ({ generation: "123", dirty: false }));
  await a.putText("source", [{ label: "1", text: "Research" }]);
  await a.syncInfo(current => ({ generation: "124", dirty: current.seq !== seq }));
  assert.equal((await a.syncInfo()).dirty, true);
  await a.saveWorkspaceRecords(records); assert.equal((await a.syncInfo()).generation, "124");
  await a.clearAll(); assert.equal((await a.syncInfo()).generation, "124"); assert.equal((await a.syncInfo()).dirty, true);
  assert.equal((await a.readStores(["projects"])).projects.length, 0);
  assert.equal(await a.readGuestStores(), null);
  const guest = await import("../src/db.js?guest"); await guest.saveWorkspaceRecords(records); assert.equal((await guest.readStores(["projects"])).projects.length, 1);
});

test("confirmed sign-out removes account caches and blocks late writes while preserving guest research", async () => {
  global.localStorage = { removeItem() {} };
  const account = await import('../src/db.js?cleanup'); account.configureAccount('cleanup', 'epoch-1');
  await account.putRecords('projects', [{ id: 'private', title: 'Research' }]);
  await account.removeAccountCache();
  assert.ok(!(await global.indexedDB.databases()).some(db => db.name === 'lattice-account-cleanup-epoch-1'));
  await assert.rejects(account.putRecords('projects', [{ id: 'late', title: 'Should not return' }]));
  const guest = await import('../src/db.js?preserved-guest');
  assert.equal((await guest.readStores(['projects'])).projects[0].title, 'Private');
});
test("deletion epochs isolate returning devices from old cached research", async () => {
  const old = await import('../src/db.js?old-epoch'); old.configureAccount('deleted', 'legacy');
  await old.putRecords('projects', [{ id: 'old', title: 'Old data' }]);
  const fresh = await import('../src/db.js?new-epoch'); fresh.configureAccount('deleted', 'new-epoch');
  assert.deepEqual((await fresh.readStores(['projects'])).projects, []);
  assert.equal((await fresh.syncInfo()).dirty, false);
});
