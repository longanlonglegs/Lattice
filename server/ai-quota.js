const { createHash } = require("node:crypto");
const { Storage } = require("@google-cloud/storage");
const DAY = 86400000, WINDOW = 600000;
const NAME = "security/ai-usage.json";
// Another writer won (412), the pinned generation vanished (404), or Cloud Storage is rate-limiting writes to
// this one object (429): wait a moment and try again. 5xx means Cloud Storage itself is struggling.
const CONTENTION = [404, 412, 429];
const TRANSIENT = [500, 502, 503, 504];

// One small ledger, updated with a generation precondition, shares the allowance across instances and
// restarts. Only hashes of account IDs and timestamps are recorded. Failures never grant an unmetered request.
// The last ledger read is kept in memory: a write against an out-of-date copy fails its precondition and is
// retried after a fresh read, so the cache saves Cloud Storage calls without ever over-granting.
function createAiQuota({ bucketName = process.env.WORKSPACE_BUCKET, storage = new Storage({ retryOptions: { totalTimeout: 10, maxRetries: 2 } }), now = Date.now, daily = 200, userDaily = 100, burst = 40, userBurst = 20, attempts = 6, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  let cached = null; // { generation, events }

  async function load(bucket) {
    let metadata;
    try { [metadata] = await bucket.file(NAME).getMetadata(); }
    catch (error) { if (Number(error.code) !== 404) throw error; return { generation: "0", events: [] }; }
    if (Number(metadata.size) > 1024 * 1024) throw new Error("Invalid usage ledger");
    const [bytes] = await bucket.file(NAME, { generation: metadata.generation }).download();
    const ledger = JSON.parse(bytes.toString());
    if (ledger.version !== 1 || !Array.isArray(ledger.events) || ledger.events.length > 10000 || !ledger.events.every(event => Number.isFinite(event.at) && /^[a-f0-9]{64}$/.test(event.user))) throw new Error("Invalid usage ledger");
    return { generation: String(metadata.generation), events: ledger.events };
  }

  return async function reserve(userId) {
    if (!bucketName) throw new Error("AI usage storage is not configured");
    const bucket = storage.bucket(bucketName);
    const user = createHash("sha256").update(userId).digest("hex");
    let lastCode = null;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) await sleep(50 * 2 ** (attempt - 1) + Math.random() * 100);
      try {
        const ledger = cached || (cached = await load(bucket));
        const time = now();
        const events = ledger.events.filter(event => time - event.at < DAY).sort((a, b) => a.at - b.at);
        const own = events.filter(event => event.user === user);
        const recent = events.filter(event => time - event.at < WINDOW);
        const ownRecent = recent.filter(event => event.user === user);
        const retries = [[events, daily, DAY], [own, userDaily, DAY], [recent, burst, WINDOW], [ownRecent, userBurst, WINDOW]]
          .filter(([items, limit]) => items.length >= limit)
          .map(([items, , window]) => Math.max(1, Math.ceil((items[0].at + window - time) / 1000)));
        // Denying from a cached copy is safe: the stored ledger can only hold more events, not fewer.
        if (retries.length) return { allowed: false, retryAfter: Math.max(...retries) };
        const next = [...events, { at: time, user }];
        const file = bucket.file(NAME);
        await file.save(JSON.stringify({ version: 1, events: next }), { resumable: false, contentType: "application/json", preconditionOpts: { ifGenerationMatch: ledger.generation }, metadata: { cacheControl: "no-store" } });
        const generation = file.metadata?.generation;
        cached = generation === undefined || generation === null ? null : { generation: String(generation), events: next };
        return { allowed: true };
      } catch (error) {
        cached = null;
        const code = Number(error.code);
        if (!CONTENTION.includes(code) && !TRANSIENT.includes(code)) throw error;
        lastCode = code;
      }
    }
    if (TRANSIENT.includes(lastCode)) throw new Error("AI usage storage is unavailable");
    throw Object.assign(new Error("AI usage ledger is busy"), { code: "quota_busy" });
  };
}
module.exports = { createAiQuota };
