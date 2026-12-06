const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { analyzeEvidence } = require("./routes/analysis");
const { extractCards } = require("./routes/extract");
const { fetchSource } = require("./routes/fetch-source");
const { lookupDoiRoute } = require("./routes/lookup-doi");
const { splitHypothesis } = require("./routes/hypothesis");
const { embedTexts, relatePairs } = require("./routes/relations");
const { researchRoute } = require("./routes/research");

const { publicFile } = require("./public-files");
const { readJson, sendJson } = require("./json");
const { createServiceAccess, createRequestLimits, clientAddress } = require("./service-access");
const { createAiQuota } = require("./ai-quota");

const { createAiLimits } = require("./ai-limits");
const { createAuth } = require("./auth");
const { createCloudWorkspace } = require("./cloud-workspace");
function createServer({ auth = createAuth(), reserveAi = createAiQuota(), services = {}, cloudWorkspace = createCloudWorkspace({ auth }), trustProxy = Boolean(process.env.K_SERVICE) } = {}) {
  const limitAi = createAiLimits();
  const authorize = createServiceAccess({ auth });
  const limitImports = createRequestLimits({ burst: 20, concurrent: 1, totalConcurrent: 2 });
  const limitSearch = createRequestLimits({ burst: 60 });
  // A snapshot can be 20 MiB: serialize these on the 512 MiB beta instance.
  const limitWorkspace = createRequestLimits({ burst: 600, concurrent: 1, totalConcurrent: 1 });
  // Sign-in is limited per visitor address (generous, since a classroom can share one address); account
  // actions (sign out, settings, deletion) per signed-in account. Neither is shared site-wide, so no one
  // can use up the limit for everyone else.
  const limitSignIn = createRequestLimits({ burst: 60, windowMs: 60000, concurrent: 4, totalConcurrent: 16, maxKeys: 5000 });
  const limitAccount = createRequestLimits({ burst: 30, windowMs: 60000, concurrent: 2, totalConcurrent: 16, maxKeys: 5000 });
  const authPosts = new Set(["/api/auth/google", "/api/auth/logout", "/api/auth/logout-all", "/api/auth/preferences", "/api/auth/delete-data"]);
  const aiRoutes = { "/api/evidence-analysis": analyzeEvidence, "/api/extract-cards": extractCards, "/api/split-hypothesis": splitHypothesis, "/api/embed": embedTexts, "/api/relate": relatePairs, ...services };

  const root = path.resolve(__dirname, "..");
  const mime = { ".txt": "text/plain; charset=utf-8", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
  const compressible = new Set([".html", ".js", ".mjs", ".css", ".svg", ".txt"]);
  // Gzipped copies of static files, made once per file version. The served set is a fixed allowlist.
  const gzipped = new Map();
  function gzipOf(file, tag) {
    const hit = gzipped.get(file);
    if (hit?.tag === tag) return hit.body;
    const body = zlib.gzipSync(fs.readFileSync(file), { level: 9 });
    gzipped.set(file, { tag, body });
    return body;
  }
  const matches = (header, tag) => String(header || "").split(",").some(item => item.trim().replace(/^W\//, "") === tag || item.trim() === "*");

  async function handle(req, res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    res.setHeader("X-Frame-Options", "DENY");
    // Scripts only from this site and Google sign-in; WebAssembly is allowed for pdf.js decoders.
    res.setHeader("Content-Security-Policy", "script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (process.env.APP_ORIGIN?.startsWith("https:")) res.setHeader("Strict-Transport-Security", "max-age=31536000");
    const requestedPath = req.url.split("?")[0];
    const pathname = ["/", "/research", "/research/"].includes(requestedPath) ? "/index.html" : requestedPath;
    if (pathname.startsWith("/api/auth/")) {
      const run = () => auth.route(req, res, pathname);
      // Requests that fail the cheap checks (wrong route, wrong origin, no CSRF token) are refused by the
      // route without being counted. The small body is read before a slot is taken, so a slow upload
      // cannot hold one.
      if (req.method !== "POST" || !authPosts.has(pathname) || !auth.enabled || !auth.csrf(req)) return run();
      req.jsonBody = await readJson(req, pathname === "/api/auth/google" ? 20000 : 2048);
      const account = auth.sessionAccount(req);
      return account ? limitAccount(account, req, res, run) : limitSignIn(clientAddress(req, trustProxy), req, res, run);
    }
    if (pathname === "/api/workspace") {
      const user = await auth.user(req);
      if (!user) return cloudWorkspace(req, res);
      return limitWorkspace(user.id, req, res, cloudWorkspace);
    }
    const service = aiRoutes[pathname] || { "/api/research": researchRoute, "/api/fetch-source": fetchSource, "/api/lookup-doi": lookupDoiRoute }[pathname];
    if (service) {
      if (req.method !== "POST") { sendJson(res, 405, { error: "Method not allowed" }); return; }
      const user = await authorize(req, res);
      if (!user) return;
      const permission = aiRoutes[pathname] ? "ai" : pathname === "/api/fetch-source" ? null : "search";
      if (permission && !user.permissions?.[permission]) { sendJson(res, 403, { error: `Enable ${permission === "ai" ? "AI assistance" : "paper discovery"} in Privacy & data to continue.`, code: "consent_required" }); return; }
      const run = async () => {
        req.servicePermissions = user.permissions;
        // Validate and bound input before charging the durable allowance.
        req.jsonBody = await readJson(req, aiRoutes[pathname] ? 1024 * 1024 : 8192);
        if (aiRoutes[pathname]) {
          let quota;
          try { quota = await reserveAi(user.id); }
          catch (error) {
            if (error.code === "quota_busy") { res.setHeader("Retry-After", "5"); sendJson(res, 429, { error: "Lattice’s server AI is busy. Retrying shortly.", code: "quota_busy", retryAfter: 5 }); return; }
            sendJson(res, 503, { error: "AI usage checks are temporarily unavailable. Please try again later." }); return;
          }
          if (!quota.allowed) { res.setHeader("Retry-After", String(quota.retryAfter)); sendJson(res, 429, { error: "The AI usage allowance has been reached. Please try again later.", retryAfter: quota.retryAfter }); return; }
        }
        return service(req, res);
      };
      if (aiRoutes[pathname]) return limitAi(req, res, run);
      return (pathname === "/api/fetch-source" ? limitImports : limitSearch)(user.id, req, res, run);
    }

    if (pathname === "/healthz" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"ok":true}'); return;
    }
    if (!["GET", "HEAD"].includes(req.method)) { res.writeHead(405); res.end("Method not allowed"); return; }
    const file = publicFile(root, pathname);
    if (!file) { res.writeHead(404); res.end("Not found"); return; }
    if (!file.startsWith(`${root}${path.sep}`) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end("Not found"); return;
    }
    // Revalidated on every visit (no-cache) so a deploy shows at once, but unchanged files cost a 304, not a
    // download. Vendored libraries change only with package versions, so they may be reused for a day.
    const stat = fs.statSync(file);
    const extension = path.extname(file);
    const gzip = compressible.has(extension) && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
    const tag = `"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}${gzip ? "-gz" : ""}"`;
    const headers = {
      "Content-Type": mime[extension] || "application/octet-stream",
      "Cache-Control": pathname.startsWith("/node_modules/") ? "public, max-age=86400" : "no-cache",
      ETag: tag,
      "Last-Modified": stat.mtime.toUTCString(),
      ...(compressible.has(extension) ? { Vary: "Accept-Encoding" } : {})
    };
    if (matches(req.headers["if-none-match"], tag)) { res.writeHead(304, headers); res.end(); return; }
    if (gzip) {
      const body = gzipOf(file, tag);
      res.writeHead(200, { ...headers, "Content-Encoding": "gzip", "Content-Length": body.length });
      res.end(req.method === "HEAD" ? undefined : body); return;
    }
    res.writeHead(200, { ...headers, "Content-Length": stat.size });
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
  }
  const server = http.createServer((req, res) => {
    handle(req, res).catch(error => {
      if (res.headersSent || res.destroyed) { res.destroy(); return; }
      sendJson(res, error.status || 500, { error: error.status ? error.message : "The server could not complete that request." });
    });
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  server.maxRequestsPerSocket = 100;
  return server;
}
const server = createServer();
if (require.main === module) {
  const host = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
  server.listen(process.env.PORT || 4173, host, () => console.log(`Lattice is listening on ${host}:${process.env.PORT || 4173}`));
  if (process.env.GOOGLE_CLIENT_ID && !process.env.ALLOWED_EMAILS) console.warn("ALLOWED_EMAILS is not set: any Google account can sign in and use the shared AI allowance.");
}
module.exports = server;

module.exports.createServer = createServer;
