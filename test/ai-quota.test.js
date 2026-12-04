const test = require("node:test");
const assert = require("node:assert/strict");
const { createAiQuota } = require("../server/ai-quota");

function fakeStorage() {
  let generation = 0, content;
  const error = code => Object.assign(new Error("storage"), { code });
  return { get content() { return content; }, bucket: () => ({ file: (_name, pinned) => ({
    async getMetadata() { if (!generation) throw error(404); return [{ generation: String(generation), size: content.length }]; },
    async download() { if (pinned?.generation !== String(generation)) throw error(404); return [Buffer.from(content)]; },
    async save(value, options) { if (String(options.preconditionOpts.ifGenerationMatch) !== String(generation)) throw error(412); content = value; generation++; }
  }) }) };
}
test("AI quotas survive new limiter instances and separate user/global limits", async () => {
  const storage = fakeStorage(); let time = 0;
  const config = { storage, bucketName: "private", now: () => time, daily: 3, userDaily: 2, burst: 20, userBurst: 20 };
  let reserve = createAiQuota(config);
  assert.equal((await reserve("a")).allowed, true);
  reserve = createAiQuota(config); // simulate a restart or another Cloud Run instance
  assert.equal((await reserve("a")).allowed, true);
  assert.equal((await reserve("a")).allowed, false);
  assert.equal((await reserve("b")).allowed, true);
  assert.equal((await reserve("c")).allowed, false);
  const ledger = JSON.parse(storage.content);
  assert.equal(ledger.events.length, 3); assert.match(ledger.events[0].user, /^[a-f0-9]{64}$/);
  time = 86400001; assert.equal((await reserve("a")).allowed, true);
  assert.equal(JSON.parse(storage.content).events.length, 1);
});
test("concurrent instances cannot both reserve the last AI request", async () => {
  const storage = fakeStorage();
  const settings = { storage, bucketName: "private", daily: 1, now: () => 0 };
  const results = await Promise.all([createAiQuota(settings)("a"), createAiQuota(settings)("b")]);
  assert.equal(results.filter(result => result.allowed).length, 1);
  assert.equal(JSON.parse(storage.content).events.length, 1);
});
test("short-window user and global quotas recover, without resetting daily use", async () => {
  const storage = fakeStorage(); let time = 0;
  const reserve = createAiQuota({ storage, bucketName: "private", now: () => time, userBurst: 1, burst: 2 });
  await reserve("a"); assert.deepEqual(await reserve("a"), { allowed: false, retryAfter: 600 });
  await reserve("b"); assert.equal((await reserve("c")).allowed, false);
  time = 600001; assert.equal((await reserve("a")).allowed, true);
  assert.equal(JSON.parse(storage.content).events.length, 3);
});
test("missing configuration, unavailable storage and corrupt ledgers fail closed", async () => {
  await assert.rejects(createAiQuota({ bucketName: "" })("a"));
  for (const storage of [
    { bucket() { throw new Error("unavailable"); } },
    { bucket: () => ({ file: () => ({ getMetadata: async () => [{ generation: "1", size: 5 }], download: async () => [Buffer.from('{"events":[] }')] }) }) }
  ]) await assert.rejects(createAiQuota({ bucketName: "private", storage })("a"));
});
