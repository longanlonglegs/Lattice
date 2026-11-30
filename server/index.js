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

const { createAiLimits } = require("./ai-limits");
const limitAi = createAiLimits();
const { createAuth } = require("./auth");
const { createCloudWorkspace } = require("./cloud-workspace");
const auth = createAuth();
const cloudWorkspace = createCloudWorkspace({ auth });
const aiRoutes = { "/api/evidence-analysis": analyzeEvidence, "/api/extract-cards": extractCards, "/api/split-hypothesis": splitHypothesis, "/api/embed": embedTexts, "/api/relate": relatePairs };

const root = path.resolve(__dirname, "..");
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".wasm": "application/wasm" };

const server = http.createServer((req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  const requestedPath = req.url.split("?")[0];
  const pathname = ["/", "/research", "/research/"].includes(requestedPath) ? "/index.html" : requestedPath;
  if (pathname.startsWith("/api/auth/")) return auth.route(req, res, pathname);
  if (pathname === "/api/workspace") return cloudWorkspace(req, res);
  if (req.method === "POST" && aiRoutes[pathname]) return limitAi(req, res, aiRoutes[pathname]);
  if (req.method === "POST" && pathname === "/api/research") return researchRoute(req, res);
  if (req.method === "POST" && pathname === "/api/fetch-source") return fetchSource(req, res);
  if (req.method === "POST" && pathname === "/api/lookup-doi") return lookupDoiRoute(req, res);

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
  fs.createReadStream(file).pipe(res);
});
if (require.main === module) {
  const host = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
  server.listen(process.env.PORT || 4173, host, () => console.log(`Lattice is listening on ${host}:${process.env.PORT || 4173}`));
}
module.exports = server;
