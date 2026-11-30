const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const { readJson } = require("../server/json");
test("cloud JSON preserves unicode across network chunk boundaries", async () => {
  const bytes = Buffer.from(JSON.stringify({ title: "研究 🌱" }));
  assert.deepEqual(await readJson(Readable.from([...bytes].map(value => Buffer.from([value])))), { title: "研究 🌱" });
});
test("JSON body limits reject oversized data", async () => {
  await assert.rejects(readJson(Readable.from([Buffer.from('{"title":"too long"}')]), 8), /Request too large/);
});
