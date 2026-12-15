const test = require("node:test");
const assert = require("node:assert/strict");

test("the offline library searches practice papers and reports unrelated queries honestly", async () => {
  const { searchPracticePapers } = await import("../src/tutorial/sandbox.js");
  assert.equal(searchPracticePapers("Shade").length, 2);
  assert.match(searchPracticePapers("Nair")[0].title, /Shade/);
  assert.deepEqual(searchPracticePapers("aircraft engines"), []);
});
