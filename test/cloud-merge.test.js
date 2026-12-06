const test = require("node:test");
const assert = require("node:assert/strict");

test("planMerge takes each project from the side that changed it, and flags real conflicts", async () => {
  const { planMerge } = await import("../src/cloud-merge.js");
  const base = { same: "s", localEdit: "b1", remoteEdit: "b2", both: "b3", localDeleted: "b4", remoteDeleted: "b5", deletedAndEdited: "b6", identicalEdit: "b7" };
  const local = { same: "s", localEdit: "L", remoteEdit: "b2", both: "L3", remoteDeleted: "b5", deletedAndEdited: "L6", identicalEdit: "X", newLocal: "n1" };
  const remote = { same: "s", localEdit: "b1", remoteEdit: "R", both: "R3", localDeleted: "b4", identicalEdit: "X", newRemote: "n2" };
  const { take, conflicts, fromRemote } = planMerge(local, remote, base);
  assert.deepEqual(take, { same: "local", localEdit: "local", remoteEdit: "remote", localDeleted: "drop", remoteDeleted: "drop", identicalEdit: "local", newLocal: "local", newRemote: "remote" });
  assert.deepEqual(conflicts.sort(), ["both", "deletedAndEdited"]);
  assert.deepEqual(fromRemote.sort(), ["newRemote", "remoteDeleted", "remoteEdit"]);
});

test("without a remembered base (a device synced before merging existed), any difference is a conflict", async () => {
  const { planMerge } = await import("../src/cloud-merge.js");
  const { take, conflicts } = planMerge({ a: "1", b: "2" }, { a: "1", b: "3", c: "4" }, null);
  assert.deepEqual(take, { a: "local" });
  assert.deepEqual(conflicts.sort(), ["b", "c"]);
});

test("fingerprints ignore list position and key order, and match between stored records and the in-memory project", async () => {
  const { fingerprints, projectFingerprint } = await import("../src/cloud-merge.js");
  const records = {
    projects: [{ id: "p", title: "T", question: "Q", order: 0 }],
    sources: [{ projectId: "p", id: "s", title: "Paper", order: 0 }],
    cards: [{ projectId: "p", id: 1, claim: "C", order: 0 }, { projectId: "p", id: 2, claim: "D", order: 1 }],
    meta: []
  };
  const moved = { ...records, projects: [{ order: 7, question: "Q", title: "T", id: "p" }] };
  assert.equal(fingerprints(records).p, fingerprints(moved).p);
  assert.equal(projectFingerprint({ id: "p", title: "T", question: "Q", sources: [{ id: "s", title: "Paper" }], cards: [{ id: 1, claim: "C" }, { id: 2, claim: "D" }] }), fingerprints(records).p);
  const reordered = { ...records, cards: [{ ...records.cards[1], order: 0 }, { ...records.cards[0], order: 1 }] };
  assert.notEqual(fingerprints(reordered).p, fingerprints(records).p, "reordering cards inside a project is a change");
  assert.notEqual(fingerprints({ ...records, projects: [{ ...records.projects[0], title: "T2" }] }).p, fingerprints(records).p);
});

test("recordsOf collects a project's records from every synced store, including texts through their sources", async () => {
  const { recordsOf } = await import("../src/cloud-merge.js");
  const records = {
    projects: [{ id: "a" }, { id: "b" }],
    sources: [{ projectId: "a", id: "s1" }, { projectId: "b", id: "s2" }],
    cards: [{ projectId: "a", id: 1 }],
    texts: [{ sourceId: "s1", pages: [] }, { sourceId: "s2", pages: [] }],
    edges: [{ projectId: "b", id: "e" }]
  };
  assert.deepEqual(recordsOf(records, ["a"]), { projects: [{ id: "a" }], sources: [{ projectId: "a", id: "s1" }], cards: [{ projectId: "a", id: 1 }], texts: [{ sourceId: "s1", pages: [] }], edges: [] });
});
