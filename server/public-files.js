const path = require("node:path");
const fs = require("node:fs");
const files = new Set(["index.html", "landing.html", "privacy.html", "use.html", "policy.css", "THIRD_PARTY_NOTICES.txt", "favicon.svg", "tokens.css", "styles.css", "workspace-polish.css", "typography.css", "app-layout.css", "landing.css", "journey.css", "research.css", "evidence-check.css", "report.css", "shell.css", "work-pages.css", "map-ui.css", "docs/fonts/inter.woff2", "docs/fonts/newsreader-italic.woff2", "tutorial.css", "node_modules/d3/dist/d3.min.js", "node_modules/pdfjs-dist/legacy/build/pdf.mjs", "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"]);
function publicFile(root, pathname) {
  let name;
  try { name = decodeURIComponent(pathname).slice(1); } catch { return null; }
  if (name.split("/").some(part => part.startsWith(".") || part.includes("\\"))) return null;
  if (!files.has(name) && !/^src\/[\w/-]+\.js$/.test(name) && !/^docs\/images\/[\w.-]+\.(png|jpg|svg|webp)$/.test(name)) return null;
  const file = path.resolve(root, name);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
  return fs.realpathSync(file).startsWith(`${fs.realpathSync(root)}${path.sep}`) ? file : null;
}
module.exports = { publicFile };
