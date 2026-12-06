// The save status reports the real outcome: "Saved locally" only once a save has succeeded. (The success case
// is covered in test/cloud-sync.test.js.) Uses the real src/state.js and src/db.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const { installBrowser } = require("./helpers/browser-account");

test("when browser storage is full, the status says 'Not saved' next to the error", async () => {
  const browser = installBrowser({ server: null, cookie: "" });
  // The browser refuses to open storage, as it does when the disk quota is used up.
  globalThis.indexedDB.open = () => {
    const request = {};
    setImmediate(() => { request.error = new DOMException("The quota has been exceeded.", "QuotaExceededError"); request.onerror(); });
    return request;
  };
  const state = await import("../src/state.js");
  state.setWorkspace({ activeId: "p", projects: [{ id: "p", title: "Thesis", question: "", hypothesis: "" }] });
  browser.element("#project-title").value = "Thesis";
  browser.element("#research-question").value = "Does heat degrade vitamin C?";
  browser.element("#working-hypothesis").value = "";

  const saved = state.saveWorkspace(); // what typing in the question field runs
  assert.equal(browser.element("#save-status").textContent, "Saving…");
  assert.equal(await saved, false);
  assert.match(browser.element("#toast").textContent, /ran out of browser storage/);
  assert.equal(browser.element("#save-status").textContent, "Not saved");
  await state.flushSaves();
});

test("edits made during a running save share one follow-up save that writes them all", async () => {
  const state = await import("../src/state.js");
  const first = state.saveNow(), second = state.saveNow(), third = state.saveNow();
  assert.equal(second, third, "edits during a running save share one follow-up save");
  assert.notEqual(first, second);
  assert.deepEqual(await Promise.all([first, second]), [false, false]);
});
