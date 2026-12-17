// Portable, fictional classroom walkthrough. It contains browser modules, the
// project's CSS and licensed D3, never server code, a database or credentials.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const data = (type, text) => "data:" + type + ";base64," + Buffer.from(text).toString("base64");
const icon = data("image/svg+xml", read("favicon.svg"));
// Bundle only our own self-hosted fonts and illustration for offline use.
const asset = (mime, file) => data(mime, fs.readFileSync(path.join(root, file)));
const valley = asset("image/jpeg", "docs/images/research-valley.jpg");
function inlineStyles(file) {
  return read(file)
    .replaceAll("url(favicon.svg)", "url(" + icon + ")")
    .replaceAll("url(/docs/images/research-valley.jpg)", "none")
    .replace(/url\(\/(docs\/fonts\/[a-z-]+\.woff2)\)/g, (_, font) => "url(" + asset("font/woff2", font) + ")");
}
const imports = {};
function include(file) {
  if (Object.hasOwn(imports, file)) return;
  if (!/^src\/[\w/-]+\.js$/.test(file)) throw new Error("Unexpected browser module " + file);
  imports[file] = "";
  // Use bare specifiers in data modules. Import maps allow cycles without
  // needing to inline each transitive dependency or introduce a build tool.
  const source = read(file).replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.\.?\/[^"']+\.js)\2/g,
    (_, prefix, quote, specifier) => {
      const dep = path.posix.join(path.posix.dirname(file), specifier);
      include(dep);
      return prefix + quote + dep + quote;
    });
  imports[file] = data("text/javascript", source);
}
include("src/main.js");
// Reuse the public landing page, with local destinations for the classroom file.
const hero = read("landing.html").match(/<section class="hero frame"[\s\S]*?<\/section>/)[0]
  .replace(/<p>[^<]*<\/p>/, "<p>Follow a bean plant study from a research question to a cited report. Try adding a sample paper and see how the report changes.</p>")
  .replace(/<div class="actions">[\s\S]*?<\/div>/, `<div class="actions">
    <button class="button solid" data-demo-tab="2">Explore project <span aria-hidden="true">→</span></button>
    <button class="button outline" data-demo-tab="6">Read report</button>
  </div>`)
  .replace(/<p class="fine">[^<]*<\/p>/, '<p class="fine">Fictional sources only. Reload to reset the project.</p>')
  .replace("/docs/images/research-valley.jpg", valley);
const welcome = `
  <dialog id="school-welcome" aria-label="Lattice school preview"><div tabindex="-1" autofocus></div></dialog>
  <template id="school-intro">
    <style>
      :host { display: block; font: 400 16px/1.55 var(--font-ui); color: var(--ink); }
      button { cursor: pointer; border: none; font: inherit; text-align: left; }
      .site-header small { font-size: 14px; color: var(--muted); }
      ${inlineStyles("landing.css")}
    </style>
    <header class="site-header frame">
      <span class="logo"><img src="${icon}" width="34" height="34" alt="">Lattice</span>
      <small>School preview · Offline</small>
    </header>
    ${hero}
  </template>`;
const css = `
  html[data-school-preview] :is(#sidebar, #brand-peek, #menu-button, #account-button, .topbar-help, #markdown-export, #project-settings, #project-chip b, .topbar .add-evidence, [data-tab="upload"], [data-tour-launch], .source-tabs, #ai-open, .has-tip[data-tip*="Crossref"]) { display: none !important; }
  html[data-school-preview] .topbar .workspace-brand { display: flex; }
  html[data-school-preview] .topbar .project-chip { max-width: 54vw; cursor: default; }
  html[data-school-preview] .project-chip { pointer-events: none; }
  html[data-school-preview] #school-welcome { inset: 0; margin: 0; padding: 0; border: 0; border-radius: 0; max-width: none; max-height: none; width: 100%; height: 100dvh; background: white; overflow: auto; }
  #school-welcome > div { outline: none; }
  html[data-school-preview] .topbar .top-actions { display:none !important; }
  html[data-school-preview] .sample-banner { justify-content:center; text-align:center; }
  html[data-school-preview] .topbar { justify-content:flex-start; }
  html[data-school-preview] .topbar .breadcrumb { display:flex; }
  html[data-school-preview] .sample-banner { font-size: 13px; }
  html[data-school-preview] .project-tabs.hidden { display:none !important; }
  html[data-school-preview] .research-paper a { pointer-events:none; text-decoration:none; }
  #preview-loading { padding: 32px; text-align: center; }
  .sample-mode #preview-loading { display: none; }
`;
const header = `
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; script-src data: 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
  <style>${css}</style>
  <script type="importmap">${JSON.stringify({ imports })}</script>
`;
const footer = `
  ${welcome}
  <script src="${data("text/javascript", read("node_modules/d3/dist/d3.min.js"))}"></script>
  <script type="module">
    const welcome = document.querySelector("#school-welcome");
    const intro = welcome.firstElementChild.attachShadow({ mode: "open" });
    intro.append(document.querySelector("#school-intro").content.cloneNode(true));
    intro.addEventListener("click", event => {
      const button = event.target.closest("[data-demo-tab]");
      if (!button) return;
      welcome.close();
      const step = document.querySelector('.project-tabs [aria-keyshortcuts="' + button.dataset.demoTab + '"]');
      step.click();
      step.focus();
    });
    document.addEventListener("click", event => {
      if (event.target.closest(".workspace-brand")) welcome.showModal();
      if (event.target.closest("#project-chip, .workspace-brand, a:not([download]), [data-new-project], [data-tour-launch]")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
    document.querySelector("#project-chip").disabled = true;
    document.querySelector(".workspace-brand").title = "School preview home";
    try {
      await import("src/main.js");
      welcome.showModal();
    } catch {
      document.querySelector("#preview-loading").textContent = "Save this file to your device, then open it in a recent version of Chrome or Edge with browser storage enabled.";
    }
  </script>
  <template id="licences">${read("THIRD_PARTY_NOTICES.txt").replaceAll("&","&amp;").replaceAll("<","&lt;")}</template>
`;
const html = read("index.html")
  .replace('<html lang="en">', '<html lang="en" data-school-preview>')
  .replace('<base href="/" />', "")
  .replace(/<title>.*?<\/title>/, "<title>Lattice · School preview</title>")
  .replace('href="favicon.svg"', 'href="' + icon + '"')
  .replace(/<link rel="stylesheet" href="([\w-]+\.css)" \/>/g, (_, file) => "<style>" + inlineStyles(file) + "</style>")
  .replace('<meta charset="UTF-8" />', () => '<meta charset="UTF-8" />' + header)
  .replace("<body>", '<body><p id="preview-loading">Opening the Lattice school preview…</p>')
  .replace(/<script src="node_modules\/d3[\s\S]*?<\/body>/, () => footer + "</body>");
const out = path.join(root, "dist", "Lattice School Preview.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(out);
