// The Projects page and the sidebar's recent-projects list.
import { $, escapeHtml, plural, relativeTime } from "./util.js";
import { projectColours, workspace, currentProject, projectsByRecent, persist } from "./state.js";
import { icon } from "./icons.js";
import { showView } from "./views.js";
import { renderProject } from "./workspace.js";
import { showTab } from "./project-shell.js";

export function renderProjectNav() {
  const project = currentProject();
  const projects = projectsByRecent();
  const colour = project ? projectColours[project.colour] : "transparent";
  $("#project-chip-title").textContent = project ? project.title : "No project";
  $("#project-chip").title = project ? `Switch project: ${project.title}` : "Choose a project";
  $("#project-chip").setAttribute("aria-label", $("#project-chip").title);
  $("#project-chip-dot").style.background = colour;
  $("#ws-colour-dot").style.background = colour;
  $("#projects-nav-count").textContent = projects.length;
  $("#recent-projects").parentElement.classList.toggle("no-recents", !projects.length);
  $("#recent-projects").innerHTML = projects.slice(0, 4).map(item => `<button class="recent-project ${item.id === project?.id ? "active" : ""}" data-open-project="${escapeHtml(item.id)}" type="button"><i class="color-dot" style="background:${projectColours[item.colour]}"></i><span>${escapeHtml(item.title)}</span></button>`).join("");
  renderProjectsGrid();
}
export function renderProjectsGrid() {
  const query = $("#projects-search").value.trim().toLowerCase();
  const projects = projectsByRecent();
  const matches = projects.filter(item => [item.title, item.question].some(value => value.toLowerCase().includes(query)));
  $(".projects-controls").hidden = projects.length === 0;
  $("#projects-summary").textContent = plural(projects.length, "project");
  $("#projects-grid").innerHTML = matches.length ? matches.map(item => {
    const waiting = item.cards.filter(entry => entry.state === "pending" && !entry.superseded).length;
    const evidence = item.cards.filter(entry => entry.state === "approved" && !entry.superseded).length;
    const current = item.id === workspace.activeId;
    return `<article class="project-card ${current ? "current" : ""}" style="--project-colour:${projectColours[item.colour]}">
      <button class="project-open" data-open-project="${escapeHtml(item.id)}" type="button">
        <span class="project-card-top">${icon("folder")}<span>${current ? "Current project" : `Edited ${relativeTime(item.updatedAt)}`}</span></span>
        <strong class="project-name">${escapeHtml(item.title)}</strong>
        <span class="project-question ${item.question ? "" : "empty"}">${escapeHtml(item.question || "No research question yet")}</span>
        <span class="project-stats"><span><b>${item.sources.length}</b> source${item.sources.length === 1 ? "" : "s"}</span><span><b>${evidence}</b> card${evidence === 1 ? "" : "s"}</span><span><b>${waiting}</b> to review</span></span>
      </button>
      <div class="project-card-footer"><small>${current ? `Edited ${relativeTime(item.updatedAt)}` : `Created ${new Date(item.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`}</small><button data-project-settings="${escapeHtml(item.id)}" type="button">Settings</button></div>
    </article>`;
  }).join("") : !projects.length ? `<div class="project-welcome">
    <div class="welcome-content">
      <strong>What would you like to investigate?</strong>
      <p>Start with a research question or explore a sample study with linked sources and a cited report.</p>
      <div class="empty-links">
        <button class="primary" type="button" data-new-project>${icon("plus")} Start a project</button>
        <a href="/?tutorial=1&amp;sample=1#workspace/web">${icon("folder")} Explore sample</a>
      </div>
    </div>
  </div>` : `<div class="empty-sources"><strong>No matching projects.</strong><p>Try another name or research question.</p></div>`;
}
export function openProject(id, tab) {
  const project = workspace.projects.find(item => item.id === id);
  if (!project) return;
  tab ||= project.cards.some(item => item.state === "pending" && !item.superseded) ? "cards" :
    project.sources.length ? "web" : "research";
  workspace.activeId = id;
  persist(); renderProject();
  if (tab === "research") showView("research");
  else { showTab(tab); showView("workspace"); }

}
