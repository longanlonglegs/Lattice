// Switching between the top-level views and the top bar that labels them.
import { accountId } from "./db.js";
import { renderResearch } from "./research.js";
import { $ } from "./util.js";
import { renderProjectsGrid } from "./projects.js";
import { renderSourceLibrary } from "./library.js";
import { renderPrivacy } from "./privacy.js";
import { ob } from "./onboarding.js";
import { currentTab } from "./project-shell.js";
import { webShown } from "./web/web-view.js";
import { currentProject } from "./state.js";

export const viewSections = { settings: "#settings-view", research: "#research-view", projects: "#projects-view", onboarding: "#onboarding-view", workspace: "#workspace", library: "#library-view", how: "#how-view", privacy: "#privacy-view" };
export let currentView = "workspace";
export function showView(view) {
  if (view === "workspace" && !currentProject()) view = "projects"; // nothing to open yet
  if (view !== "onboarding") currentView = view;
  const hash = view === "workspace" ? `#workspace/${currentTab}` : `#${view}`;
  // Path and query are kept: <base href="/"> would otherwise resolve a bare hash to "/" and drop ?tutorial=1.
  if (view !== "onboarding" && window.location.hash !== hash) history.replaceState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
  Object.entries(viewSections).forEach(([name, selector]) => $(selector).classList.toggle("hidden", name !== view));
  document.querySelectorAll("[data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === (view === "onboarding" ? "projects" : view)));
  const tabs = $(".project-tabs");
  if (view === "research" && currentProject()) $("#research-view").prepend(tabs);
  else $("#workspace .ws-header").after(tabs);
  tabs.querySelectorAll("[data-project-tab]").forEach(button => {
    const active = view === "workspace" && button.dataset.projectTab === currentTab;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page"); else button.removeAttribute("aria-current");
  });
  const researchTab = tabs.querySelector('[data-view="research"]');
  if (view === "research") researchTab.setAttribute("aria-current", "page"); else researchTab.removeAttribute("aria-current");
  if (view === "settings" || view === "privacy") $(".settings-nav").open = true;
  updateViewContext(view);
  if (view === "projects") { $("#projects-search").value = ""; renderProjectsGrid(); }
  if (view === "library") renderSourceLibrary();
  if (view === "research") renderResearch();
  if (view === "privacy") renderPrivacy();
  if (view === "workspace" && currentTab === "web") webShown();
  window.scrollTo({ top: 0 });
}
export function updateViewContext(view) {
  const labels = { settings: "Settings / Users", research: "Research", projects: "Projects", onboarding: ob.mode === "create" ? "New project" : "Project settings", workspace: "Workspace", library: "Library", how: "How it works", privacy: "Privacy & data" };
  $("#topbar-view").textContent = labels[view] || "Workspace";
  const isWorkspace = view === "workspace" || (view === "research" && Boolean(currentProject()));
  $(".topbar .ws-header-actions").classList.toggle("hidden", !isWorkspace);
  $("#project-context").classList.toggle("hidden", !isWorkspace);
  $("#topbar-divider").classList.toggle("hidden", !isWorkspace);
  $("#topbar-status").parentElement.classList.toggle("hidden", Boolean(accountId));
  $("#topbar-status").textContent = view === "onboarding" ? "Unsaved changes" : "On this device";

}
