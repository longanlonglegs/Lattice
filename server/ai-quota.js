const { createHash } = require("node:crypto");
const { Storage } = require("@google-cloud/storage");
const DAY = 86400000, WINDOW = 600000;

// One small ledger, updated with a generation precondition, shares the allowance
// across instances and restarts. Only hashes of account IDs and timestamps are
// recorded. Failures must never grant an unmetered provider request.
function createAiQuota({ bucketName = process.env.WORKSPACE_BUCKET, storage = new Storage({ retryOptions: { totalTimeout: 10, maxRetries: 2 } }), now = Date.now, daily = 200, userDaily = 100, burst = 40, userBurst = 20 } = {}) {
  return async function reserve(userId) {
    if (!bucketName) throw new Error("AI usage storage is not configured");
    const bucket = storage.bucket(bucketName);
    const name = "security/ai-usage.json";
    const user = createHash("sha256").update(userId).digest("hex");
    for (let attempt = 0; attempt < 5; attempt++) {
      const file = bucket.file(name);
      let generation = "0", events = [];
      try {
        let metadata;
        try { [metadata] = await file.getMetadata(); }
        catch (error) { if (Number(error.code) !== 404) throw error; }
        if (metadata) {
          generation = metadata.generation;
          if (Number(metadata.size) > 1024 * 1024) throw new Error("Invalid usage ledger");
          const [bytes] = await bucket.file(name, { generation }).download();
          const ledger = JSON.parse(bytes.toString());
          if (ledger.version !== 1 || !Array.isArray(ledger.events) || ledger.events.length > 10000 || !ledger.events.every(event => Number.isFinite(event.at) && /^[a-f0-9]{64}$/.test(event.user))) throw new Error("Invalid usage ledger");
          events = ledger.events;
        }
        const time = now();
        events = events.filter(event => time - event.at < DAY).sort((a, b) => a.at - b.at);
        const own = events.filter(event => event.user === user);
        const recent = events.filter(event => time - event.at < WINDOW);
        const ownRecent = recent.filter(event => event.user === user);
        const retries = [[events, daily, DAY], [own, userDaily, DAY], [recent, burst, WINDOW], [ownRecent, userBurst, WINDOW]]
          .filter(([items, limit]) => items.length >= limit)
          .map(([items, , window]) => Math.max(1, Math.ceil((items[0].at + window - time) / 1000)));
        if (retries.length) return { allowed: false, retryAfter: Math.max(...retries) };
        events.push({ at: time, user });
        await file.save(JSON.stringify({ version: 1, events }), { resumable: false, contentType: "application/json", preconditionOpts: { ifGenerationMatch: generation }, metadata: { cacheControl: "no-store" } });
        return { allowed: true };
      } catch (error) {
        // A pinned generation may disappear when another instance writes it.
        if (![404, 412].includes(Number(error.code))) throw error;
      }
    }
    throw new Error("AI usage ledger is busy");
  };
}
module.exports = { createAiQuota };
