import { accountId } from "./db.js";
import { initAccount, saveToCloudSoon } from "./account.js";
// Entry point: wires up events and opens the first view.
import { initResearch, searchResearchFocus, renderResearchNeeds } from "./research.js";
import { $, toast } from "./util.js";
import { initWorkspace, currentProject, saveWorkspace } from "./state.js";
import { renderProjectsGrid, openProject, renderProjectNav } from "./projects.js";
import { viewSections, currentView, showView } from "./views.js";
import { renderProject, exportMarkdown, toggleActivityList } from "./workspace.js";
import { projectTabs, showTab, openDrawer, closeDrawer } from "./project-shell.js";
import { renderCards } from "./cards.js";
import { recordFromForm, renderVersionStatus } from "./history.js";
import { onPipelineChange, schedulePipeline, resetPipeline } from "./pipeline.js";
import { renderPipelineStatus, initTabHotkeys } from "./project-shell.js";
import { initWebControls, renderWeb, resetWeb } from "./web/web-view.js";
import { renderInsights, analyzeEvidence } from "./insights.js";
import { renderSourceLibrary } from "./library.js";
import { initReviewKeys, requestReview } from "./review.js";
import { downloadBackup, restoreBackup, deleteWorkspace, exportProject, importProject } from "./privacy.js";
import { ob, renderOnboarding, openOnboarding, validateObStep, addObText, addObFiles, saveSettings, createProject, deleteProject, focusObStep, clearObError } from "./onboarding.js";
import { addLocalFile, addPastedText, addUrlSource, receiveBrowserCapture } from "./ingest.js";
import { tutorialMode } from "./tutorial/mode.js";
import { installTutorialSandbox } from "./tutorial/sandbox.js";
import { initTutorial } from "./tutorial/tutorial.js";

// The guided tour runs this same app against a practice database and a stand-in for the AI server.
if (tutorialMode) await installTutorialSandbox();
await initAccount().catch(error => {
  const blocker = document.querySelector("#account-blocker");
  blocker.hidden = false;
  blocker.querySelector("p").textContent = error.message;
  blocker.querySelector("button").addEventListener("click", () => location.reload());
  return new Promise(() => {});
});
await initWorkspace();
// One project toolbar serves every workspace tab and project research view.
const projectActions = $("#workspace .ws-header-actions");
projectActions.querySelector("[data-add-evidence]").setAttribute("aria-label", "Add evidence");
$(".top-actions").prepend(projectActions);
if (!tutorialMode && !location.hash && !accountId && !currentProject() && location.pathname === "/") {
  let welcomed = false;
  try { welcomed = localStorage.getItem("lattice-welcomed") === "1"; } catch { /* Show welcome when storage is unavailable. */ }
  if (!welcomed) { location.replace("/landing.html"); await new Promise(() => {}); }
}
initResearch();
document.addEventListener("click", event => {
  const back = event.target.closest("[data-research-back]");
  if (back) { showTab(back.dataset.researchBack); showView("workspace"); return; }
  const link = event.target.closest("[data-research-focus], [data-research-query]");
  if (!link) return;
  const project = currentProject();
  if (!project) return;
  const focus = link.dataset.researchFocus;
  const text = link.dataset.researchQuery || (focus === "question" ? project.question : project.hypothesis) || project.question || project.hypothesis || "";
  showView("research");
  searchResearchFocus(text, link.dataset.researchFrom || focus || "your project");
});

let activeTab = "link";

document.querySelectorAll(".source-tab").forEach(tab => tab.addEventListener("click", () => {
  activeTab = tab.dataset.tab; document.querySelectorAll(".source-tab").forEach(item => item.classList.toggle("selected", item === tab));
  ["link", "upload", "text"].forEach(name => $("#" + name + "-panel").classList.toggle("hidden", name !== activeTab));
  $("#origin-picker").classList.toggle("hidden", activeTab === "link");
}));
window.addEventListener("message", event => {
  if (event.origin !== window.location.origin || event.data?.type !== "LATTICE_EXTENSION_CAPTURE") return;
  receiveBrowserCapture(event.data.payload);
});
document.addEventListener("click", event => {
  const open = event.target.closest("[data-open-project]");
  if (open) return openProject(open.dataset.openProject);
  const settings = event.target.closest("[data-project-settings]");
  if (settings) return openOnboarding("edit", settings.dataset.projectSettings);
  if (event.target.closest("[data-new-project]")) openOnboarding("create");
});
$("#project-chip").addEventListener("click", () => showView("projects"));
$("#project-settings").addEventListener("click", () => openOnboarding("edit", currentProject().id));
$("#projects-search").addEventListener("input", renderProjectsGrid);
$("#ob-cancel").addEventListener("click", () => showView(currentView));
$("#ob-next").addEventListener("click", () => { if (!validateObStep(ob.step)) return; ob.step += 1; renderOnboarding(); focusObStep(); });
$("#ob-back").addEventListener("click", () => { ob.step -= 1; renderOnboarding(); focusObStep(); });
$("#ob-ack").addEventListener("change", clearObError);
$("#ob-question").addEventListener("input", clearObError);
$("#ob-upload").addEventListener("click", () => $("#ob-file").click());
$("#ob-add-text").addEventListener("click", addObText);
$("#ob-file").addEventListener("change", event => addObFiles([...event.target.files]));
$("#ob-form").addEventListener("submit", event => { event.preventDefault(); if (ob.mode === "create") createProject(); else saveSettings(); });
$("#ob-form").addEventListener("keydown", event => { if (event.key === "Enter" && event.target.tagName === "INPUT" && event.target.type !== "checkbox") event.preventDefault(); });
$("#ob-delete").addEventListener("click", deleteProject);
document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => showView(button.dataset.view)));
// Under 850 px the sidebar becomes a menu: the ☰ button opens it, and choosing anything (or the backdrop) closes it.
const setMenu = open => { document.body.classList.toggle("nav-open", open); $("#menu-button").setAttribute("aria-expanded", String(open)); $("#menu-button").setAttribute("aria-label", open ? "Close menu" : "Open menu"); };
$("#menu-button").addEventListener("click", () => setMenu(!document.body.classList.contains("nav-open")));
$("#nav-backdrop").addEventListener("click", () => setMenu(false));
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.body.classList.contains("nav-open")) {
    setMenu(false); $("#menu-button").focus();
  }
});
// On wide screens the sidebar opens on hovering the Lattice mark; a click toggles it too (for touch), and a click elsewhere closes it.
$("#brand-peek").addEventListener("click", () => setMenu(!document.body.classList.contains("nav-open")));
document.addEventListener("click", event => { if (document.body.classList.contains("nav-open") && !event.target.closest(".sidebar, #brand-peek, #menu-button")) setMenu(false); });
document.querySelector(".sidebar").addEventListener("click", event => { if (event.target.closest("button, a")) setMenu(false); });
$("#brand-home").addEventListener("click", event => { event.preventDefault(); showView("workspace"); });
$("#how-it-works").addEventListener("click", () => showView("how"));
document.querySelectorAll("[data-project-tab]").forEach(button => button.addEventListener("click", () => { showTab(button.dataset.projectTab); if (currentView !== "workspace") showView("workspace"); }));
document.querySelectorAll("[data-goto]").forEach(button => button.addEventListener("click", () => showTab(button.dataset.goto)));
document.querySelectorAll("[data-add-evidence]").forEach(button => button.addEventListener("click", openDrawer));
$("#drawer-close").addEventListener("click", closeDrawer);
$("#evidence-drawer").addEventListener("click", event => { if (event.target === event.currentTarget) closeDrawer(); });
document.addEventListener("keydown", event => { if (event.key === "Escape") closeDrawer(); });
$("#cards-origin-filter").addEventListener("change", renderCards);
$("#source-library-project-filter").addEventListener("change", renderSourceLibrary);
$("#source-library-search").addEventListener("input", renderSourceLibrary);
$("#backup-button").addEventListener("click", downloadBackup);
$("#restore-input").addEventListener("change", event => restoreBackup(event.target.files[0]));
$("#delete-workspace").addEventListener("click", deleteWorkspace);
$("#export-project").addEventListener("click", exportProject);
$("#import-project-input").addEventListener("change", event => importProject(event.target.files[0]));
["#project-title", "#research-question", "#working-hypothesis"].forEach(selector => {
  $(selector).addEventListener("input", () => { $("#save-status").textContent = "Saving…"; saveWorkspace(); renderInsights(); renderVersionStatus(); });
  // Every keystroke is saved on this device; the cloud copy updates when the field is left (or after a pause).
  $(selector).addEventListener("change", saveToCloudSoon);
});
// Another device's changes were merged into this one: redraw from the updated workspace.
window.addEventListener("lattice:workspace-merged", () => {
  resetPipeline(); resetWeb();
  renderProject(); renderProjectNav();
  if (currentView === "projects") renderProjectsGrid();
  schedulePipeline();
  toast("Updated with changes from your other device.");
});
$("#record-version").addEventListener("click", recordFromForm);
$("#activity-toggle").addEventListener("click", toggleActivityList);
initWebControls();
initTabHotkeys();
initReviewKeys();
$("#cards-review-button").addEventListener("click", requestReview);
$("#pipeline-status").addEventListener("click", event => {
  const state = event.currentTarget.dataset.state;
  if (state === "privacy") showView("privacy");
  else if (state === "sign-in") showView("settings");
  else schedulePipeline(0);
});
window.addEventListener("lattice:permissions-changed", () => schedulePipeline(0));
$("#choose-project-import").addEventListener("click", () => $("#import-project-input").click());
$("#choose-backup-restore").addEventListener("click", () => $("#restore-input").click());
// New relations update the web and the card list (unless a card is being edited, to keep its focus).
onPipelineChange(() => {
  if (!currentProject()) return;
  renderPipelineStatus(); renderWeb(); renderInsights({ tabs: false });
  if (currentView === "research") renderResearchNeeds();
  if (!document.activeElement?.closest("#cards-grid")) renderCards();
});
$("#version-link-list").addEventListener("change", () => { $("#version-link-count").textContent = `(${document.querySelectorAll("#version-link-list input:checked").length} selected)`; });
$("#ai-consent").addEventListener("change", () => renderInsights({ tabs: false }));
$("#ai-analyze-button").addEventListener("click", analyzeEvidence);
$("#markdown-export").addEventListener("click", exportMarkdown);
$("#analyze-button").addEventListener("click", addUrlSource);
$("#upload-button").addEventListener("click", () => addLocalFile($("#file-input").files[0]));
$("#text-button").addEventListener("click", addPastedText);

// The hash remembers the view and, for a project, its tab: #workspace/cards
const [hashView, hashTab] = (window.location.hash.slice(1) || (window.location.pathname.replace(/\/$/, "") === "/research" ? "research" : "")).split("/");
renderProject();
if (currentProject()) showTab(hashTab === "sources" ? "cards" : projectTabs.includes(hashTab) ? hashTab : "web");
showView(Object.keys(viewSections).filter(view => view !== "onboarding").includes(hashView) ? hashView : "workspace");
requestReview(); // cards left waiting in an earlier session
initTutorial(); // the first-run offer, "Take the tour" buttons, or the tour itself

// Native disclosure keeps occasional canvas controls out of the main toolbar.
const mapOptions = $("#map-options");
document.addEventListener("click", event => {
  if (!mapOptions.contains(event.target) || event.target.closest("#web-reset")) mapOptions.open = false;
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && mapOptions.open) {
    mapOptions.open = false;
    mapOptions.querySelector("summary").focus();
  }
});
