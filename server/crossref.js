// Shared Crossref settings. Crossref serves clients that give a contact address from its faster "polite"
// pool. CROSSREF_MAILTO overrides the project's default contact address.
const DEFAULT_MAILTO = "loganwduran@gmail.com";
function crossrefHeaders() {
  const configured = String(process.env.CROSSREF_MAILTO || "").trim();
  const mailto = /^[^\s@;()]+@[^\s@;()]+\.[^\s@;()]+$/.test(configured) ? configured : DEFAULT_MAILTO;
  const site = /^https?:\/\/[^\s;()]+$/.test(process.env.APP_ORIGIN || "") ? `${process.env.APP_ORIGIN}; ` : "";
  return { "User-Agent": `Lattice/0.1 (${site}mailto:${mailto})`, Accept: "application/json" };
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
