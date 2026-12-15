const test = require("node:test");
const assert = require("node:assert/strict");

test("copying a project preserves a manual decision even when its card order reverses", async () => {
  const { recordedLinks, updateLink } = await import("../src/manual-connections.js");
  const { remapProjectBundle } = await import("../src/records.js");
  const project = { cards: [{ id: 2, claim: "Observation" }, { id: 1, claim: "Hypothesis" }] };
  const cards = p => new Map(p.cards.map(card => [card.id, card]));
  const signature = card => card.claim;
  updateLink(project, cards(project), 2, 1, "supports", signature);
  let nextId = 10;
  const { project: copy } = remapProjectBundle({ project }, { projectId: "copy", cardId: () => nextId++ });
  const [edge] = recordedLinks(copy, cards(copy), [], signature);
  assert.equal(edge.id, "10|11");
  assert.equal(edge.direction, "a_to_b");
  assert.equal(edge.relation, "supports");
  assert.equal(project.manualConnections[0].direction, "b_to_a");
});

test("a student's link takes precedence, restores the original on removal and expires on edits", async () => {
  const { recordedLinks, updateLink } = await import("../src/manual-connections.js");
  const project = {};
  const cards = new Map([[1, { id: 1, claim: "Hypothesis" }], [2, { id: 2, claim: "Observation" }]]);
  const automated = [{ a: 1, b: 2, id: "1|2", relation: "contradicts" }];
  const signature = card => card.claim;
  const links = () => recordedLinks(project, cards, automated, signature);
  assert.equal(updateLink(project, cards, 2, 1, "supports", signature), true);
  assert.equal(links().length, 1);
  assert.equal(links()[0].direction, "b_to_a");
  assert.equal(links()[0].relation, "supports");
  assert.equal(links()[0].manual, true);
  updateLink(project, cards, 1, 2, null, signature);
  assert.deepEqual(links(), automated);
  updateLink(project, cards, 2, 1, "refines", signature);
  cards.get(2).claim = "Edited text";
  assert.equal(recordedLinks(project, cards, [], signature).length, 0);
  assert.equal(updateLink(project, cards, 1, 1, "same", signature), false);
  assert.equal(updateLink(project, cards, 1, 3, "supports", signature), false);
  assert.equal(updateLink(project, cards, 1, 2, "constructor", signature), false);
});
