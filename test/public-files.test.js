const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { publicFile } = require("../server/public-files");
const root = path.resolve(__dirname, "..");
test("public hosting serves the app and browser dependencies", () => {
  for (const file of ["/index.html", "/src/main.js", "/typography.css", "/node_modules/d3/dist/d3.min.js", "/node_modules/pdfjs-dist/legacy/build/pdf.mjs"]) assert.ok(publicFile(root, file), file);
});
test("public hosting rejects secrets, server code and traversal", () => {
  for (const file of ["/.env", "/.git/config", "/server/openai.js", "/package.json", "/src/../server/index.js", "/src/%2e%2e/server/index.js", "/%", "/node_modules/d3/package.json"]) assert.equal(publicFile(root, file), null, file);
});
