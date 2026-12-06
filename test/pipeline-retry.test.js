// How the relationship pipeline (src/pipeline.js) reacts to server refusals: the real pipeline, state and
// serverFetch against a stub server. Tests share one process, in order.
const test = require("node:test");
const assert = require("node:assert/strict");
const { installBrowser } = require("./helpers/browser-account");

// A valid session with AI allowed, and an /api/embed whose answer each test sets.
let embed;
const browser = installBrowser({ server: null, cookie: "", routes: {
  "/api/auth/session": async () => [200, { enabled: true, user: { id: "researcher" }, epoch: "legacy", deleting: false, permissions: { ai: true, search: true, cloud: false }, csrf: "token" }],
  "/api/embed": async () => embed()
} });
const embedCalls = () => browser.requests.filter(item => item.path === "/api/embed").length;

let pipeline;
test("setup: one project with one accepted card that needs an embedding", async () => {
  const db = await import("../src/db.js");
  db.configureAccount("researcher", "legacy");
  const state = await import("../src/state.js");
  pipeline = await import("../src/pipeline.js");
  state.setWorkspace({ activeId: "p", projects: [{ id: "p", title: "Thesis", question: "Does heat degrade vitamin C?", sources: [{ id: "s1", title: "Paper" }], cards: [{ id: 1, claim: "Heat degrades vitamin C", quotes: [], sourceId: "s1", origin: "external", state: "approved" }] }] });
});

// Resolves with the next state the pipeline settles in (anything but the in-progress states).
function settled() {
  return new Promise(resolve => pipeline.onPipelineChange(() => { const { state } = pipeline.pipelineStatus(); if (!["embedding", "relating", "idle"].includes(state)) resolve(state); }));
}
async function runPipeline() { const next = settled(); pipeline.schedulePipeline(0); return next; }

test("the server's consent_required refusal points to Privacy & data", async () => {
  // The browser still thinks AI is allowed (it was switched off on another device); the server refuses.
  embed = () => [403, { error: "Enable AI assistance in Privacy & data to continue.", code: "consent_required" }];
  assert.equal(await runPipeline(), "privacy");
});

test("a genuine server outage (503) is still shown as unavailable, and not retried in a loop", async () => {
  embed = () => [503, { error: "AI usage checks are temporarily unavailable. Please try again later." }];
  const before = embedCalls();
  assert.equal(await runPipeline(), "no-key");
  await new Promise(resolve => setTimeout(resolve, 1500));
  assert.equal(embedCalls(), before + 1);
});

test("a busy quota (429 quota_busy) is retried automatically once Retry-After has passed", async () => {
  embed = () => [429, { error: "Lattice’s server AI is busy. Retrying shortly.", code: "quota_busy", retryAfter: 1 }, { "Retry-After": "1" }];
  const before = embedCalls();
  assert.equal(await runPipeline(), "limited");
  embed = () => [200, { vectors: [[1, 0, 0]] }]; // the server has capacity again
  const done = settled();
  assert.equal(await done, "done", "the pipeline resumes by itself");
  assert.equal(embedCalls(), before + 2);
});

test("a daily limit reached is retried when the server says the allowance is back, not before", async () => {
  await import("../src/state.js").then(state => state.workspace.projects[0].cards.push({ id: 2, claim: "Light also degrades vitamin C", quotes: [], sourceId: "s1", origin: "external", state: "approved" }));
  embed = () => [429, { error: "The AI usage allowance has been reached.", retryAfter: 3600 }, { "Retry-After": "3600" }];
  const before = embedCalls();
  assert.equal(await runPipeline(), "limited");
  await new Promise(resolve => setTimeout(resolve, 1500));
  assert.equal(embedCalls(), before + 1, "no early retries");
  pipeline.resetPipeline(); // stops the hour-long timer so the test can finish
});
