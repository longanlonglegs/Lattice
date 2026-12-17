const test = require("node:test");
const assert = require("node:assert/strict");
require("fake-indexeddb/auto");

test("handoff exits practice for a clean setup even without a writable session store", async t => {
  const original = { localStorage: global.localStorage, sessionStorage: global.sessionStorage, location: global.location };
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete global[key];
      else global[key] = value;
    }
  });
  const visits = [];
  global.location = { search: "?tutorial=1", replace: url => visits.push(url) };
  global.localStorage = { setItem() {} };
  global.sessionStorage = {
    getItem: () => "#workspace/cards",
    removeItem() { throw new Error("Unavailable"); },
    setItem() { throw new Error("Unavailable"); }
  };
  const { leaveTour } = await import("../src/tutorial/mode.js?handoff");
  leaveTour({ newProject: true });
  leaveTour();
  assert.deepEqual(visits, ["/#new/tour", "/#workspace/cards"]);
});

test("practice account setup preserves real account cleanup records and uses separate storage", async t => {
  const reads = [], removed = [], requests = [];
  const original = { window: global.window, document: global.document, localStorage: global.localStorage, location: global.location, fetch: global.fetch };
  t.after(() => { for (const [key, value] of Object.entries(original)) { if (value === undefined) delete global[key]; else global[key] = value; } });
  global.window = new EventTarget();
  global.location = { search: "?tutorial=1", reload() { throw new Error("Practice must not reload to clear a real account"); } };
  const saved = {
    "lattice-last-account": JSON.stringify({ id: "real-user", epoch: "saved-epoch" }),
    "lattice-clear-account": JSON.stringify({ id: "real-user", epoch: "saved-epoch" })
  };
  global.localStorage = {
    getItem(key) { reads.push(key); return saved[key] || null; },
    removeItem(key) { removed.push(key); delete saved[key]; },
    setItem() { assert.fail("Practice setup must not change real account records"); }
  };
  const nodes = new Map();
  global.document = { querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, { addEventListener() {}, setAttribute() {}, hidden: false, checked: false, disabled: false });
    return nodes.get(selector);
  } };
  global.fetch = async (url) => { requests.push(url); return { ok: true, json: async () => ({ enabled: false, user: null, csrf: "" }) }; };
  const { initAccount } = await import("../src/account.js");
  const db = await import("../src/db.js");
  await initAccount();
  assert.equal(db.accountId, null);
  assert.equal(db.accountEpoch, undefined);
  assert.deepEqual(requests, ["/api/auth/session"]);
  assert.ok(!reads.includes("lattice-last-account"));
  assert.ok(!reads.includes("lattice-clear-account"));
  assert.deepEqual(removed, []);
  assert.ok(saved["lattice-clear-account"]);
  db.configureAccount("real-user", "saved-epoch");
  assert.equal(db.accountId, null);
  await db.putRecords("projects", [{ id: "practice", title: "Practice only" }]);
  await db.removeAccountCache();
  assert.equal((await db.readStores(["projects"])).projects[0].id, "practice");
  const names = (await global.indexedDB.databases()).map(item => item.name);
  assert.ok(names.includes("lattice-tutorial"));
  assert.ok(!names.includes("lattice"));
  assert.ok(!names.some(name => name.startsWith("lattice-account-")));
});
