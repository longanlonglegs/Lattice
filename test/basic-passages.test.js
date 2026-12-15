const test = require("node:test");
const assert = require("node:assert/strict");

test("basic paper import selects page-anchored findings ahead of a flattened title, authors and citations", async () => {
  const { basicPassages } = await import("../src/basic-passages.js");
  const { findPassage } = await import("../src/records.js");
  const source = { id: "study", kind: "url", title: "Article", origin: "external" };
  const pages = [
    { label: "p. 1", text: "Retrieval Practice, with or without Mind Mapping, Boosts Fact Learning in Primary School Children Stuart J. Ritchie*, Sergio Della Sala, Robert D. McIntosh University of Edinburgh Abstract We compared two groups of pupils. Spaced sessions\nimproved recall by 8.4%. Citation: Author et al. (2013). doi:10.123/example." },
    { label: "p. 2", text: "Results\nPupils in the practice group showed higher recall after one week. This page ends with a sentence that was split" },
    { label: "p. 3", text: "across two pages. References [1] Someone found that recall increased by 98%." }
  ];
  const cards = basicPassages(pages, source);
  assert.equal(cards[0].text, "Spaced sessions improved recall by 8.4%.");
  assert.equal(cards[1].label, "p. 2");
  for (const card of cards) {
    assert.doesNotMatch(card.text, /Stuart|Sala|McIntosh|Citation|98%|split|across two pages/);
    assert.equal(findPassage(card.text, pages).label, card.label);
  }
});

test("a document with no useful passage produces no author cards, while plain notes retain brief measurements", async () => {
  const { basicPassages } = await import("../src/basic-passages.js");
  const page = text => [{ label: "p. 1", text }];
  assert.deepEqual(basicPassages(page("Growth and learning. Joanna M. Fox*, Thomas Y. University of Cambridge. https://example.org"), { kind: "pdf" }), []);
  assert.deepEqual(basicPassages(page("Loss was 3.2%. Gain was 1.1%"), { kind: "text" }).map(p => p.text), ["Loss was 3.2%.", "Gain was 1.1%"]);
});
