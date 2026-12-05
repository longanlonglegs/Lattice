const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const { createCloudWorkspace, validRecords } = require("../server/cloud-workspace");
const records = Object.fromEntries(["projects", "sources", "cards", "meta", "texts", "embeddings", "edges", "annotations", "versions"].map(name => [name, []]));
test("workspace snapshots reject malformed and duplicate storage keys", () => {
  assert.equal(validRecords(records), true);
  assert.equal(validRecords({ ...records, cards: [null] }), false);
  assert.equal(validRecords({ ...records, cards: [{ id: 1 }] }), false);
  assert.equal(validRecords({ ...records, meta: [{ key: "workspace" }, { key: "workspace" }] }), false);
  assert.equal(validRecords({ ...records, texts: [{ sourceId: "paper", pages: [] }] }), true);
  assert.equal(validRecords({ ...records, cards: [{ projectId: "project", id: 123, claim: "A claim" }] }), true);
  assert.equal(validRecords({ ...records, unknown: [] }), false);
});
function response() { return { writeHead(code) { this.status = code; }, end(value) { this.body = JSON.parse(value); } }; }
function request(id, generation = "0") { return Object.assign(Readable.from([Buffer.from(JSON.stringify({ records, generation }))]), { method: "PUT", headers: { "x-lattice-account": id } }); }
test("cloud access is authenticated, account-bound, and conditional on the last saved generation", async () => {
  let user = null, csrf = true, seen, generation = "0";
  const data = new Map();
  const storage = { bucket: () => ({ file(name) { return { metadata: {}, async save(bytes, options) { seen = { name, options }; if (String(options.preconditionOpts.ifGenerationMatch) !== generation) throw Object.assign(new Error(), { code: 412 }); generation = "1"; this.metadata.generation = generation; data.set(name, bytes); } }; } }) };
  const route = createCloudWorkspace({ auth: { user: () => user, csrf: () => csrf }, bucketName: "private", storage });
  let result = response(); await route(request("a"), result); assert.equal(result.status, 401);
  user = { id: "a", permissions: { cloud: true } }; result = response(); await route(request("b"), result); assert.equal(result.status, 401); assert.equal(data.size, 0);
  csrf = false; result = response(); await route(request("a"), result); assert.equal(result.status, 403); csrf = true;
  result = response(); await route(request("a"), result); assert.equal(result.status, 200); assert.equal(seen.name, "users/a/workspace.json"); assert.equal(result.body.generation, "1");
  result = response(); await route(request("a"), result); assert.equal(result.status, 409); assert.equal(data.size, 1);
});
test("a concurrent replacement during download never appears as an empty account", async () => {
  const storage = { bucket: () => ({ file: () => ({ getMetadata: async () => [{ generation: "8" }], download: async () => { throw Object.assign(new Error(), { code: 404 }); } }) }) };
  const route = createCloudWorkspace({ auth: { user: () => ({ id: "a" }) }, bucketName: "private", storage });
  const result = response(); await route({ method: "GET", headers: { "x-lattice-account": "a" } }, result); assert.equal(result.status, 503); assert.equal(result.body.records, undefined);
});
