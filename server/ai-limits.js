const { sendJson } = require("./json");

// Shared per-process guardrails. These reset on restart, not a billing hard cap.
function createAiLimits({ burst = 40, daily = 200, concurrent = 4, now = Date.now } = {}) {
  let requests = [];
  let active = 0;
  return async function limited(req, res, handler) {
    const time = now();
    requests = requests.filter(at => time - at < 86400000);
    const recent = requests.filter(at => time - at < 600000);
    const retry = requests.length >= daily ? Math.ceil((requests[0] + 86400000 - time) / 1000)
      : recent.length >= burst ? Math.ceil((recent[0] + 600000 - time) / 1000) : active >= concurrent ? 30 : 0;
    if (retry) {
      res.setHeader("Retry-After", String(retry));
      sendJson(res, 429, { error: "Lattice’s shared server AI is busy or has reached its usage allowance. Please try again later.", retryAfter: retry });
      return;
    }
    requests.push(time);
    active++;
    try { await handler(req, res); } finally { active--; }
  };
}
module.exports = { createAiLimits };
