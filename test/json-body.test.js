// Request bodies may be gzip-compressed (cloud saves); limits apply to the decompressed size.
const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const { Readable } = require("node:stream");
const { readJson } = require("../server/json");

const req = (bytes, headers = {}) => Object.assign(Readable.from([bytes]), { headers });

test("a gzip body is decompressed and parsed", async () => {
  const body = { records: { projects: [{ id: "p", title: "Thesis" }] } };
  assert.deepEqual(await readJson(req(zlib.gzipSync(JSON.stringify(body)), { "content-encoding": "gzip" })), body);
});

test("a small gzip body that expands past the limit is refused while decompressing", async () => {
  const bomb = zlib.gzipSync(JSON.stringify({ text: "a".repeat(5 * 1024 * 1024) }));
  assert.ok(bomb.length < 20000);
  await assert.rejects(readJson(req(bomb, { "content-encoding": "gzip" }), 1024 * 1024), error => error.status === 413);
});

test("corrupt gzip and unsupported encodings are refused", async () => {
  await assert.rejects(readJson(req(Buffer.from("not gzip"), { "content-encoding": "gzip" })), error => error.status === 400);
  await assert.rejects(readJson(req(Buffer.from("{}"), { "content-encoding": "br" })), error => error.status === 415);
});

test("plain bodies are unchanged", async () => {
  assert.deepEqual(await readJson(req(Buffer.from('{"a":1}'))), { a: 1 });
  await assert.rejects(readJson(req(Buffer.from("x".repeat(100))), 10), error => error.status === 413);
});
