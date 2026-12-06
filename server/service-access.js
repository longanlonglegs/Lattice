const net = require("node:net");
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

// The address a request came from, for per-visitor limits. On Cloud Run (K_SERVICE is set) the front end
// appends the address it received the request from as the last X-Forwarded-For entry, after anything the
// caller sent, so only that last entry is used. Elsewhere the header is ignored and the socket address is
// used. IPv6 addresses are grouped by /64, the block one home or device is normally given, so a caller
// cannot get a fresh limit by rotating addresses inside its own block.
function clientAddress(req, trustProxy = Boolean(process.env.K_SERVICE)) {
  const forwarded = trustProxy ? String(req.headers?.["x-forwarded-for"] || "").split(",").pop().trim() : "";
  const address = (forwarded || req.socket?.remoteAddress || "").replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, "").replace(/%.*$/, "").toLowerCase();
  if (net.isIPv4(address)) return address;
  if (!net.isIPv6(address)) return `other:${address.slice(0, 64)}`;
  const [head, tail = ""] = address.split("::");
  const left = head ? head.split(":") : [], right = address.includes("::") && tail ? tail.split(":") : [];
  const groups = address.includes("::") ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right] : left;
  return `${groups.slice(0, 4).map(group => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

// Bounded process-local backpressure for imports, searches, login and storage.
// This is separate from the durable, cross-instance AI quota. When `maxKeys` keys are being tracked, the
// oldest idle one is forgotten to make room, so a flood of new keys cannot lock everyone else out.
function createRequestLimits({ burst = 60, windowMs = 600000, concurrent = 4, totalConcurrent = 12, maxKeys = 2000, now = Date.now } = {}) {
  const accounts = new Map();
  let total = 0;
  return async function limited(key, req, res, handler) {
    const time = now();
    for (const [id, entry] of accounts) if (entry.until <= time && !entry.active) accounts.delete(id);
    let entry = accounts.get(key);
    if (!entry) {
      if (accounts.size >= maxKeys) {
        const idle = [...accounts].find(([, item]) => !item.active);
        if (!idle) { res.setHeader("Retry-After", "60"); sendJson(res, 429, { error: "Server busy. Please try again shortly." }); return; }
        accounts.delete(idle[0]);
      }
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
module.exports = { createServiceAccess, createRequestLimits, clientAddress };
