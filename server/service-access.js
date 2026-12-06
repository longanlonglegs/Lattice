const { sendJson } = require("./json");

function createServiceAccess({ auth }) {
  return async function authorize(req, res) {
    if (!auth.enabled) { sendJson(res, 503, { error: "Server services are unavailable until Google sign-in is configured." }); return null; }
    const user = await auth.user(req);
    if (!user) { sendJson(res, 401, { error: "Sign in with Google to use Lattice’s server AI, paper search, and link imports." }); return null; }
    if (req.headers["x-lattice-account"] !== user.id) { sendJson(res, 401, { error: "Your signed-in account changed. Reload before continuing." }); return null; }
    if (!auth.csrf(req)) { sendJson(res, 403, { error: "Refresh the page before using server services." }); return null; }
    if (req.headers["x-lattice-epoch"] !== user.epoch) { sendJson(res, 401, { error: "Your account data changed. Reload before continuing." }); return null; }
    if (user.eligibilityRequired) { sendJson(res, 403, { error: "Confirm the age and permission notice in Privacy & data before using connected services.", code: "consent_required" }); return null; }
    return user;
  };
}

// Bounded process-local backpressure for imports, searches, login and storage.
// This is separate from the durable, cross-instance AI quota.
function createRequestLimits({ burst = 60, windowMs = 600000, concurrent = 4, totalConcurrent = 12, maxKeys = 2000, now = Date.now } = {}) {
  const accounts = new Map();
  let total = 0;
  return async function limited(key, req, res, handler) {
    const time = now();
    for (const [id, entry] of accounts) if (entry.until <= time && !entry.active) accounts.delete(id);
    let entry = accounts.get(key);
    if (!entry) {
      if (accounts.size >= maxKeys) { res.setHeader("Retry-After", "60"); sendJson(res, 429, { error: "Server busy. Please try again shortly." }); return; }
      entry = { count: 0, active: 0, until: time + windowMs }; accounts.set(key, entry);
    }
    if (entry.until <= time) { entry.count = 0; entry.until = time + windowMs; }
    if (entry.count >= burst || entry.active >= concurrent || total >= totalConcurrent) {
      const retryAfter = entry.count >= burst ? Math.max(1, Math.ceil((entry.until - time) / 1000)) : 10;
      res.setHeader("Retry-After", String(retryAfter)); sendJson(res, 429, { error: "Too many requests. Please try again shortly.", retryAfter }); return;
    }
    entry.count++; entry.active++; total++;
    try { return await handler(req, res); } finally { entry.active--; total--; }
  };
}
module.exports = { createServiceAccess, createRequestLimits };
