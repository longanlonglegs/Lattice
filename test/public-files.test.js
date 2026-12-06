const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { publicFile } = require("../server/public-files");
const root = path.resolve(__dirname, "..");
test("public hosting serves the app and browser dependencies", () => {
  for (const file of ["/index.html", "/use.html", "/policy.css", "/THIRD_PARTY_NOTICES.txt", "/src/main.js", "/src/tutorial/tutorial.js", "/tutorial.css", "/typography.css", "/node_modules/d3/dist/d3.min.js", "/node_modules/pdfjs-dist/legacy/build/pdf.mjs"]) assert.ok(publicFile(root, file), file);
});
test("public hosting rejects secrets, server code and traversal", () => {
  for (const file of ["/docs/terms-draft.md", "/docs/commercial-readiness.md", "/scripts/third-party-notices.cjs", "/.env", "/.git/config", "/server/openai.js", "/package.json", "/src/../server/index.js", "/src/%2e%2e/server/index.js", "/%", "/node_modules/d3/package.json"]) assert.equal(publicFile(root, file), null, file);
});
