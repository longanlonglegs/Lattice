import { $ } from "./util.js";
import { schoolPreview } from "./tutorial/mode.js";
import { showView } from "./views.js";

// Keep a single set of controls for the keyboard shortcuts, tour and mobile layout.
export function initNavigation() {
  const wide = matchMedia("(min-width: 1024px)");
  const sidebar = $("#sidebar");
  const tabs = $(".project-tabs");
  const menu = $("#menu-button");
  const fold = $("#fold-sidebar");
  const slot = $("#project-navigation");
  const dock = document.createComment("Project navigation on compact screens");
  tabs.before(dock);
  let collapsed = false;
  try { collapsed = localStorage.getItem("lattice-sidebar") === "closed"; } catch { /* Storage is optional. */ }

  const settings = sidebar.querySelector(".settings-nav");
  const labels = sidebar.querySelectorAll(".main-nav .nav-item, .help-button, .sidebar-new, .settings-nav summary");
  for (const item of labels) {
    const name = [...item.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (!name) continue;
    const span = document.createElement("span");
    span.className = "rail-label";
    span.textContent = name.textContent.trim();
    name.replaceWith(span);
    item.title = span.textContent;
    item.setAttribute("aria-label", span.textContent);
  }
  for (const tab of tabs.querySelectorAll(".step")) tab.setAttribute("aria-label", tab.querySelector("strong").textContent);

  function layout() {
    const fixed = !schoolPreview && wide.matches;
    const focused = document.activeElement;
    document.body.classList.toggle("sidebar-fixed", fixed);
    document.body.classList.toggle("sidebar-compact", fixed && collapsed);
    fold.setAttribute("aria-expanded", String(!collapsed));
    fold.title = collapsed ? "Expand sidebar" : "Collapse sidebar";
    fold.setAttribute("aria-label", fold.title);
    const open = fixed || document.body.classList.contains("nav-open");
    menu.setAttribute("aria-expanded", String(open));
    menu.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    sidebar.inert = !open;
    if (fixed && tabs.parentElement !== slot) slot.append(tabs);
    if (!fixed && tabs.parentElement === slot) dock.after(tabs);
    if (tabs.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
  }
  function closeMenu() {
    document.body.classList.remove("nav-open");
    layout();
  }
  let endMotion;
  function setCollapsed(value) {
    clearTimeout(endMotion);
    document.body.classList.add("sidebar-moving");
    endMotion = setTimeout(() => document.body.classList.remove("sidebar-moving"), 300);
    collapsed = value;
    try { localStorage.setItem("lattice-sidebar", value ? "closed" : "open"); } catch { /* Session only. */ }
    closeMenu();
    fold.focus({ preventScroll:true });
  }
  fold.addEventListener("click", () => setCollapsed(!collapsed));
  settings.querySelector("summary").addEventListener("click", event => {
    if (!wide.matches || !collapsed) return;
    event.preventDefault();
    setCollapsed(false);
    settings.open = true;
    settings.querySelector("summary").focus({ preventScroll:true });
  });
  menu.addEventListener("click", () => {
    if (wide.matches) return;
    document.body.classList.toggle("nav-open");
    layout();
    if (!sidebar.inert) sidebar.querySelector(".nav-item").focus();
  });
  $("#nav-backdrop").addEventListener("click", closeMenu);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && document.body.classList.contains("nav-open")) {
      closeMenu();
      menu.focus();
    }
  });
  document.addEventListener("click", event => {
    if (!document.body.classList.contains("nav-open") || menu.contains(event.target)) return;
    if (!sidebar.contains(event.target) || event.target.closest("button, a")) closeMenu();
  });
  $("#brand-home").addEventListener("click", event => {
    event.preventDefault();
    showView("projects");
  });
  wide.addEventListener("change", closeMenu);
  layout();
}
