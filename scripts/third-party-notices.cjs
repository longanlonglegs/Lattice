// Generate from the installed production packages, including bundled PDF.js notices.
// Run again inside the release container: optional native packages differ by platform.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const root = path.resolve(__dirname, "..");
const lockBytes = fs.readFileSync(path.join(root, "package-lock.json"));
const lock = JSON.parse(lockBytes);
const entries = [], skipped = [], review = [];
const known = new Set(["MIT", "Apache-2.0", "BSD-3-Clause", "ISC", "Unlicense"]);
function notices(directory, prefix = "") {
  return fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(item => {
    if (item.isSymbolicLink() || item.name === "node_modules" || item.name.startsWith(".")) return [];
    const relative = path.join(prefix, item.name), full = path.join(directory, item.name);
    if (item.isDirectory()) return notices(full, relative);
    return /^(licen[cs]e|copying|notice|copyright)([._-]|$)/i.test(item.name) ? [{ file: relative, text: fs.readFileSync(full, "utf8") }] : [];
  });
}
for (const [location, entry] of Object.entries(lock.packages).sort(([a], [b]) => a.localeCompare(b))) {
  if (!location || entry.dev) continue;
  const directory = path.join(root, location), manifest = path.join(directory, "package.json");
  if (!fs.existsSync(manifest)) {
    if (!entry.optional) throw new Error(`Install required production dependency: ${location}`);
    skipped.push({ location, version: entry.version, reason: "Optional package not installed on this platform" }); continue;
  }
  const pkg = JSON.parse(fs.readFileSync(manifest));
  if (pkg.version !== entry.version) throw new Error(`Installed version differs from lockfile: ${location}`);
  const files = notices(directory);
  if (pkg.name === "@nodable/entities" && pkg.version === "3.1.0") {
    files.push({ file: "Upstream LICENSE at npm gitHead ac48e7ea591da372be023a481875c747535812b3 (https://github.com/nodable/val-parsers/blob/ac48e7ea591da372be023a481875c747535812b3/LICENSE)", text: fs.readFileSync(path.join(__dirname, "licences/nodable-entities-3.1.0.txt"), "utf8") });
  }
  if (pkg.name.startsWith("@napi-rs/canvas-")) {
    const parent = JSON.parse(fs.readFileSync(path.join(root, "node_modules/@napi-rs/canvas/package.json")));
    if (parent.version !== pkg.version) throw new Error("Canvas binary and wrapper versions differ; review upstream licences");
    files.push({ file: `Canvas upstream LICENSE v${pkg.version} (wrapper and binary share the upstream repository)`, text: fs.readFileSync(path.join(root, "node_modules/@napi-rs/canvas/LICENSE"), "utf8") });
    review.push(`${pkg.name}: verify additional native Skia and linked-library notices before distributing binaries; upstream MIT notice alone is not a complete native-component audit`);
  }
  // This package includes the complete MIT notice only in its README.
  if (pkg.name === "data-uri-to-buffer" && pkg.version === "4.0.1") {
    const readme = fs.readFileSync(path.join(directory, "README.md"), "utf8");
    const start = readme.indexOf("(The MIT License)");
    if (start < 0) throw new Error("Expected data-uri-to-buffer licence section missing");
    files.push({ file: "README.md (licence section)", text: readme.slice(start) });
  }
  const licence = pkg.license || entry.license || "UNKNOWN";
  const repository = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url || "";
  if (!known.has(licence)) review.push(`${pkg.name}: review declared licence ${licence}`);
  if (!files.length) review.push(`${pkg.name}: package ships no licence text; obtain upstream notices before distribution`);
  entries.push({ name: pkg.name, version: pkg.version, location, licence, repository, files });
}
const header = "Lattice — third-party notices\n\nThese notices apply to the third-party components listed below, not to Lattice's own code.\nGenerated from installed production dependencies. Package declarations are not legal clearance.\nNative binaries may bundle additional components requiring upstream review.\n\n";
// The self-hosted Latin subsets are distributed with the app, outside node_modules.
const fonts = ["inter", "newsreader"].map(name =>
  "Font: " + name + "\n" + fs.readFileSync(path.join(__dirname, "licences", name + ".txt"), "utf8")
).join("\n");
const text = header + fonts + "\n" + entries.map(pkg => `${"=".repeat(72)}\n${pkg.name}@${pkg.version}\nDeclared licence: ${pkg.licence}\n${pkg.repository}\n\n${pkg.files.length ? pkg.files.map(file => `--- ${file.file} ---\n${file.text}`).join("\n\n") : "No licence text included in the installed package. See upstream repository.\n"}`).join("\n\n");
fs.writeFileSync(path.join(root, "THIRD_PARTY_NOTICES.txt"), text.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").trimEnd() + "\n");
fs.mkdirSync(path.join(root, "docs"), { recursive: true });
fs.writeFileSync(path.join(root, "docs/dependency-inventory.json"), JSON.stringify({ lockSha256: crypto.createHash("sha256").update(lockBytes).digest("hex"), platform: `${process.platform}-${process.arch}`, scope: "Installed production npm packages; excludes OS/runtime and unlisted native-binary components", packages: entries.map(({ files, ...pkg }) => ({ ...pkg, noticeFiles: files.map(file => file.file) })), skipped, review }, null, 2) + "\n");
console.log(`Collected notices for ${entries.length} production packages; ${skipped.length} optional packages not installed; ${review.length} items need review.`);
for (const item of review) console.log(item);
