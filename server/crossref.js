// Shared Crossref settings. Crossref serves clients that give a contact address from its faster "polite"
// pool, so set CROSSREF_MAILTO to an address that can be contacted about the site's traffic.
function crossrefHeaders() {
  const mailto = String(process.env.CROSSREF_MAILTO || "").trim();
  const contact = /^[^\s@;()]+@[^\s@;()]+\.[^\s@;()]+$/.test(mailto) ? `; mailto:${mailto}` : "";
  const site = /^https?:\/\/[^\s;()]+$/.test(process.env.APP_ORIGIN || "") ? process.env.APP_ORIGIN : "self-hosted";
  return { "User-Agent": `Lattice research assistant (${site}${contact})`, Accept: "application/json" };
}

// A small in-memory cache with a time limit and a size cap (oldest entries leave first).
function createCache({ ttlMs = 600000, max = 200, now = Date.now } = {}) {
  const entries = new Map();
  return {
    get(key) {
      const hit = entries.get(key);
      if (!hit) return undefined;
      if (hit.until <= now()) { entries.delete(key); return undefined; }
      return hit.value;
    },
    set(key, value) {
      entries.delete(key);
      if (entries.size >= max) entries.delete(entries.keys().next().value);
      entries.set(key, { value, until: now() + ttlMs });
    },
    clear() { entries.clear(); }
  };
}

module.exports = { crossrefHeaders, createCache };
