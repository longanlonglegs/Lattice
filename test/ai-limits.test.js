const test = require("node:test");
const assert = require("node:assert/strict");
const { createAiLimits } = require("../server/ai-limits");
function response() { return { setHeader(key, value) { this[key] = value; }, writeHead(status) { this.status = status; }, end(body) { this.body = JSON.parse(body); } }; }
test("shared burst allowance blocks provider work and recovers after its window", async () => {
  let time = 0, calls = 0;
  const limit = createAiLimits({ burst: 2, daily: 3, now: () => time });
  const handler = async () => { calls++; };
  await limit({}, response(), handler); await limit({}, response(), handler);
  const blocked = response(); await limit({}, blocked, handler);
  assert.equal(blocked.status, 429); assert.equal(calls, 2); assert.equal(blocked["Retry-After"], "600");
  time = 600001; await limit({}, response(), handler);
  const daily = response(); await limit({}, daily, handler); assert.equal(daily.status, 429); assert.equal(calls, 3);
  time = 86400001; await limit({}, response(), handler); assert.equal(calls, 4);
});
test("concurrent allowance holds until work completes and releases on failure", async () => {
  const limit = createAiLimits({ concurrent: 1 });
  let finish;
  const pending = limit({}, response(), () => new Promise(resolve => { finish = resolve; }));
  const blocked = response(); await limit({}, blocked, () => assert.fail("must not call provider"));
  assert.equal(blocked.status, 429); finish(); await pending;
  await assert.rejects(limit({}, response(), async () => { throw new Error("provider failed"); }));
  let called = false; await limit({}, response(), async () => { called = true; }); assert.equal(called, true);
});
