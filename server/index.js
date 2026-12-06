const http = require("http");
const fs = require("fs");
const path = require("path");
const { analyzeEvidence } = require("./routes/analysis");
const { extractCards } = require("./routes/extract");
const { fetchSource } = require("./routes/fetch-source");
const { lookupDoiRoute } = require("./routes/lookup-doi");
const { splitHypothesis } = require("./routes/hypothesis");
const { embedTexts, relatePairs } = require("./routes/relations");
const { researchRoute } = require("./routes/research");

const { publicFile } = require("./public-files");
const { readJson, sendJson } = require("./json");
const { createServiceAccess, createRequestLimits } = require("./service-access");
const { createAiQuota } = require("./ai-quota");

const { createAiLimits } = require("./ai-limits");
const { createAuth } = require("./auth");
const { createCloudWorkspace } = require("./cloud-workspace");
function createServer({ auth = createAuth(), reserveAi = createAiQuota(), services = {}, cloudWorkspace = createCloudWorkspace({ auth }) } = {}) {
  const limitAi = createAiLimits();
  const authorize = createServiceAccess({ auth });
  const limitImports = createRequestLimits({ burst: 20, concurrent: 1, totalConcurrent: 2 });
  const limitSearch = createRequestLimits({ burst: 60 });
  // A snapshot can be 20 MiB: serialize these on the 512 MiB beta instance.
  const limitWorkspace = createRequestLimits({ burst: 600, concurrent: 1, totalConcurrent: 1 });
  const limitLogin = createRequestLimits({ burst: 30, windowMs: 60000, totalConcurrent: 4 });
  const aiRoutes = { "/api/evidence-analysis": analyzeEvidence, "/api/extract-cards": extractCards, "/api/split-hypothesis": splitHypothesis, "/api/embed": embedTexts, "/api/relate": relatePairs, ...services };

  const root = path.resolve(__dirname, "..");
  const mime = { ".txt": "text/plain; charset=utf-8", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".wasm": "application/wasm" };

  async function handle(req, res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (process.env.APP_ORIGIN?.startsWith("https:")) res.setHeader("Strict-Transport-Security", "max-age=31536000");
    const requestedPath = req.url.split("?")[0];
    const pathname = ["/", "/research", "/research/"].includes(requestedPath) ? "/index.html" : requestedPath;
    if (pathname.startsWith("/api/auth/")) {
      const run = () => auth.route(req, res, pathname);
      return req.method === "POST" ? limitLogin("login", req, res, run) : run();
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
          catch { sendJson(res, 503, { error: "AI usage checks are temporarily unavailable. Please try again later." }); return; }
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
    res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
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
}
module.exports = server;

module.exports.createServer = createServer;
