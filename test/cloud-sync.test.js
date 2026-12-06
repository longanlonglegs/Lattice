// Cloud sync end to end: the real src/account.js, src/state.js and src/db.js in one browser, against the real
// cloud workspace and auth handlers, with a second device writing to the same account. Tests run in order.
const test = require("node:test");
const assert = require("node:assert/strict");
const { hostedServer, installBrowser } = require("./helpers/browser-account");

// account.js schedules its uploads and retries with setTimeout. Record those instead of running them, so a sync
// happens only when a test calls syncCloud(), and the test can see what was scheduled.
const scheduled = [];
const realSetTimeout = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => String(fn).includes("syncCloud") ? (scheduled.push(ms), 0) : realSetTimeout(fn, ms, ...args);

let server, browser, laptop, phone, db, account, state;
const merges = [];
const puts = () => browser.requests.filter(item => item.path === "/api/workspace" && item.method === "PUT");
const cloud = async () => (await server.workspace(phone)).body;
const titles = projects => projects.map(project => project.title).sort();
async function edit(change) { change(state.workspace); assert.equal(await state.saveNow(), true); }
const thesis = () => state.workspace.projects.find(project => project.id === "thesis");
// The next request to /api/workspace fails with this status.
function failNext(status, body = { error: "Cloud saving is temporarily unavailable." }) {
  const handler = server.cloudWorkspace;
  server.cloudWorkspace = async (req, res) => { server.cloudWorkspace = handler; res.writeHead(status); res.end(JSON.stringify(body)); };
}
// Another device's save: read the cloud copy, change it, write it back.
async function phoneSaves(change) {
  const { generation, records } = await cloud();
  change(records);
  assert.equal((await server.workspace(phone, "PUT", { generation, records })).status, 200);
}

test("setup: a signed-in laptop with cloud saving on, and a phone on the same account", async () => {
  server = hostedServer();
  laptop = await server.signIn();
  assert.equal((await server.post(laptop, "preferences", { permissions: { ai: true, search: true, cloud: true } })).status, 200);
  browser = installBrowser({ server, cookie: laptop.cookie });
  account = await import("../src/account.js");
  db = await import("../src/db.js");
  state = await import("../src/state.js");
  await account.initAccount();
  await state.initWorkspace();
  global.window.addEventListener("lattice:workspace-merged", event => merges.push(event.detail.projects));
  phone = await server.signIn();
});

test("uploads leave out embeddings, are gzip-compressed, and wait for a pause in editing", async () => {
  await edit(workspace => {
    workspace.projects.push(state.newProject("Thesis", { id: "thesis", sources: [{ id: "s1", title: "Paper", kind: "pdf", origin: "external" }], cards: [{ id: 1, claim: "Heat degrades vitamin C", quotes: [], sourceId: "s1", origin: "external", state: "approved", note: "" }] }));
    workspace.activeId = "thesis";
  });
  await db.putText("s1", [{ label: "p. 1", text: "Full source text of a short paper. ".repeat(1500) }]);
  await db.putRecords("embeddings", Array.from({ length: 20 }, (_, i) => ({ id: `thesis:${i}`, projectId: "thesis", cardId: i, text: "claim", vector: Array.from({ length: 512 }, () => Math.random() * 0.1) })));
  await account.syncCloud();
  const put = puts().at(-1);
  assert.equal(put.headers["content-encoding"], "gzip");
  assert.equal(put.body.records.embeddings.length, 0, "embeddings stay on the device");
  assert.deepEqual([put.body.records.annotations, put.body.records.versions], [[], []]);
  assert.equal(put.body.records.texts.length, 1, "source text is saved to the cloud");
  assert.ok(put.bytes < put.plainBytes / 5, `sent ${put.bytes} bytes for ${put.plainBytes} bytes of JSON`);
  assert.equal((await db.readStores(["embeddings"])).embeddings.length, 20, "the local embeddings are kept");
  assert.equal((await cloud()).records.texts[0].sourceId, "s1");

  // A keystroke: saved here at once, uploaded after a pause, or sooner when the field is left.
  scheduled.length = 0;
  browser.element("#project-title").value = "Thesis";
  browser.element("#research-question").value = "Does heat degrade vitamin C?";
  browser.element("#working-hypothesis").value = "";
  const saved = state.saveWorkspace();
  assert.equal(browser.element("#save-status").textContent, "Saving…", "not 'Saved' before the save has happened");
  assert.equal(await saved, true);
  assert.equal(browser.element("#save-status").textContent, "Saved locally");
  assert.deepEqual(scheduled, [5000]);
  account.saveToCloudSoon();
  assert.deepEqual(scheduled, [5000, 500]);
  await account.syncCloud();
  assert.equal((await db.syncInfo()).dirty, false);
});

test("failed uploads that may pass are retried with growing delays, honouring Retry-After", async () => {
  const change = title => edit(() => { thesis().title = title; });
  const attempt = async (status, body) => { scheduled.length = 0; failNext(status, body); await account.syncCloud(); return scheduled.slice(); };
  await change("Thesis 1");
  assert.deepEqual(await attempt(503), [10000]);
  assert.deepEqual(await attempt(502), [20000]);
  assert.deepEqual(await attempt(429, { error: "Too many requests.", retryAfter: 90 }), [90000]);
  assert.equal((await db.syncInfo()).dirty, true, "the change is still waiting on this device");
  scheduled.length = 0;
  await account.syncCloud();
  assert.equal((await db.syncInfo()).dirty, false, "the retry goes through");
  await change("Thesis 2");
  assert.deepEqual(await attempt(503), [10000], "delays start again after a success");
  await account.syncCloud();
  assert.equal((await cloud()).records.projects[0].title, "Thesis 2");
});

test("changes to different projects on two devices are merged, including source text", async () => {
  await phoneSaves(records => {
    records.projects.push({ id: "phone-notes", title: "Notes from the phone", order: 1, cards: undefined });
    records.sources.push({ projectId: "phone-notes", id: "s-phone", title: "Phone paper", order: 0 });
    records.texts.push({ sourceId: "s-phone", pages: [{ label: "p. 1", text: "Read on the train." }] });
  });
  await edit(() => { thesis().title = "Thesis (renamed on laptop)"; });
  const before = puts().length;
  await account.syncCloud();
  assert.equal(puts().length, before + 2, "the first upload is refused (409), then the merged state is uploaded");
  assert.deepEqual(titles((await cloud()).records.projects), ["Notes from the phone", "Thesis (renamed on laptop)"]);
  assert.deepEqual(titles(state.workspace.projects), ["Notes from the phone", "Thesis (renamed on laptop)"], "the phone's project is open on the laptop");
  assert.equal((await db.getText("s-phone")).pages[0].text, "Read on the train.");
  assert.deepEqual(merges.at(-1), ["phone-notes"], "the app is told to redraw");
  assert.equal(browser.element("#account-sync").textContent, "Saved to cloud");
});

test("a project deleted on the other device is removed here when this device had not changed it", async () => {
  await phoneSaves(records => {
    records.projects = records.projects.filter(project => project.id !== "phone-notes");
    records.sources = records.sources.filter(source => source.projectId !== "phone-notes");
    records.texts = records.texts.filter(text => text.sourceId !== "s-phone");
  });
  await edit(() => { thesis().question = "A change to another project"; });
  await account.syncCloud();
  assert.deepEqual(titles(state.workspace.projects), ["Thesis (renamed on laptop)"]);
  assert.deepEqual(titles((await cloud()).records.projects), ["Thesis (renamed on laptop)"]);
  assert.equal(await db.getText("s-phone"), undefined, "its source text is gone too");
});

test("the same project changed on both devices waits for the user, who can keep this device's version", async () => {
  await phoneSaves(records => { records.projects.find(project => project.id === "thesis").title = "Title from the phone"; });
  await edit(() => { thesis().title = "Title from the laptop"; });
  await account.syncCloud();
  assert.equal(browser.element("#account-sync").textContent, "Sync needs review");
  assert.match(browser.element("#account-message").textContent, /“Title from the laptop” changed here and on another device/);
  const before = puts().length;
  await edit(() => { thesis().question = "Still editing"; });
  await account.syncCloud();
  assert.equal(puts().length, before, "nothing uploads while the conflict waits");
  assert.equal((await cloud()).records.projects[0].title, "Title from the phone", "nothing was overwritten");

  await account.syncCloud({ keepLocal: true });
  assert.equal((await cloud()).records.projects[0].title, "Title from the laptop");
  assert.equal((await cloud()).records.projects[0].question, "Still editing");
  assert.equal(browser.element("#account-sync").textContent, "Saved to cloud");
  await edit(() => { thesis().question = "Syncing normally again"; });
  await account.syncCloud();
  assert.equal((await cloud()).records.projects[0].question, "Syncing normally again");
});

test("an edit typed while a merge is being worked out is never overwritten by the other device", async () => {
  await phoneSaves(records => { records.projects.find(project => project.id === "thesis").question = "Question from the phone"; });
  await edit(workspace => { workspace.projects.push(state.newProject("Laptop only", { id: "laptop-only" })); });
  // The person types in the thesis while the merge is reading the cloud copy (nothing saved yet).
  const handler = server.cloudWorkspace;
  server.cloudWorkspace = async (req, res) => {
    if (req.method === "GET") { server.cloudWorkspace = handler; thesis().question = "Typed during the merge"; }
    return handler(req, res);
  };
  await account.syncCloud();
  assert.equal(thesis().question, "Typed during the merge", "the typing survives");
  assert.equal((await cloud()).records.projects.find(project => project.id === "thesis").question, "Question from the phone", "and the phone's version is not overwritten either");
  assert.equal(browser.element("#account-sync").textContent, "Sync needs review", "the person chooses");
  await account.syncCloud({ keepLocal: true });
  assert.deepEqual(titles((await cloud()).records.projects), ["Laptop only", "Title from the laptop"]);
});
