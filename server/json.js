const zlib = require("node:zlib");

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...([408, 413].includes(status) ? { Connection: "close" } : {}) });
  res.end(JSON.stringify(body));
}

// Reads a JSON object body of at most `limit` bytes. A gzip body (Content-Encoding: gzip) is accepted, and the
// limit applies to its decompressed size, so a small compressed body cannot expand past it.
function readJson(req, limit = 1024 * 1024) {
  if (Object.hasOwn(req, "jsonBody")) return Promise.resolve(req.jsonBody);
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0, tooLarge = false, source = req;
    const fail = (message, status = 400) => {
      if (tooLarge) return;
      tooLarge = true; chunks.length = 0; clearTimeout(timer);
      if (source !== req) { req.unpipe?.(source); source.destroy(); req.resume?.(); }
      reject(Object.assign(new Error(message), { status }));
    };
    const timer = setTimeout(() => fail("Request body timed out", 408), 15000);
    const encoding = String(req.headers?.["content-encoding"] || "identity").trim().toLowerCase();
    if (!["identity", "gzip"].includes(encoding)) { fail("Unsupported content encoding", 415); req.resume?.(); return; }
    if (Number(req.headers?.["content-length"]) > limit) { fail("Request too large", 413); req.resume?.(); return; }
    if (encoding === "gzip") {
      source = zlib.createGunzip();
      source.on("error", () => fail("Send a valid JSON object"));
      req.pipe(source);
    }
    source.on("data", chunk => {
      if (tooLarge) return;
      bytes += Buffer.byteLength(chunk);
      if (bytes > limit) { fail("Request too large", 413); return; }
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    source.on("end", () => {
      clearTimeout(timer);
      if (tooLarge) return;
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
        const pending = [[body, 0]];
        while (pending.length) {
          const [value, depth] = pending.pop();
          if (depth > 64) throw new Error();
          for (const item of Array.isArray(value) ? value : Object.values(value)) if (item && typeof item === "object") pending.push([item, depth + 1]);
        }
        resolve(body);
      } catch { fail("Send a valid JSON object"); }
    });
    req.on("error", () => fail("Request interrupted"));
    req.on("aborted", () => fail("Request interrupted"));
  });
}

module.exports = { sendJson, readJson };
