// Remember an intentional app entry; a direct marketing-page visit always stays here.
document.querySelectorAll('a[href^="/#"]').forEach(link => link.addEventListener("click", () => {
  try { localStorage.setItem("lattice-welcomed", "1"); } catch { /* App links work without storage. */ }
}));

const demo = document.querySelector(".idea-demo");
const caption = demo?.querySelector("#map-caption");
const findings = [...(demo?.querySelectorAll(".map-node") || [])];
const traces = [...(demo?.querySelectorAll(".map-trace") || [])];
const descriptions = {
  a: "Paper A · A finding about temperature",
  b: "Paper B · A finding about oxygen",
  c: "Your experiment · A different pattern to investigate",
  d: "Next question · A direction to explore"
};
const defaultCaption = caption?.textContent || "";
let selected = null;

function highlight(connection) {
  if (!demo || !caption) return;
  if (connection) demo.dataset.active = connection;
  else delete demo.dataset.active;
  findings.forEach(node => {
    const active = node.dataset.connection === connection;
    node.classList.toggle("is-active", active);
    node.setAttribute("aria-pressed", String(node.dataset.connection === selected));
  });
  traces.forEach(trace => trace.classList.toggle("is-active", trace.dataset.connection === connection));
  caption.textContent = connection ? `Illustrative example · ${descriptions[connection]}` : defaultCaption;
}

findings.forEach(node => {
  const connection = node.dataset.connection;
  node.addEventListener("pointerenter", () => highlight(connection));
  node.addEventListener("pointerleave", () => highlight(selected));
  node.addEventListener("focus", () => highlight(connection));
  node.addEventListener("blur", () => highlight(selected));
  node.addEventListener("click", () => {
    selected = selected === connection ? null : connection;
    highlight(selected);
  });
  node.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    selected = null;
    highlight(null);
    node.blur();
  });
});
