// The workspace (all projects), its storage in IndexedDB, and project-level helpers.
import { $, toast } from "./util.js";
import { renderProjectNav } from "./projects.js";
import { readStores, saveWorkspaceRecords, workspaceStores, accountId } from "./db.js";
import { joinWorkspace, migrateWorkspace, splitWorkspace } from "./records.js";
import { originOf } from "./origins.js";
import { tutorialMode } from "./tutorial/mode.js";

export const storageKey = "lattice-local-workspace-v1";
export const defaultTitle = "Untitled project";
// Mirrors --project-* in tokens.css (test/tokens.test.js keeps them in step).
export const projectColours = { terracotta: "#e5533d", amber: "#f08c00", olive: "#7a9a01", sage: "#14ae5c", teal: "#0f9fa8", blue: "#0c8ce9", plum: "#9747ff", rose: "#e03e8c" };
export const colourKeys = Object.keys(projectColours);
let cardSeq = Date.now() * 100;
export const nextCardId = () => ++cardSeq;

// quotes: [{ text, location }]
export function card(id, claim, quotes, sourceId = "", origin = "external") {
  return { id, claim, quotes, sourceId, origin, state: "pending", note: "" };
}
export function newProject(title = defaultTitle, fields = {}) {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), title, colour: "sage", question: "", hypothesis: "", cards: [], sources: [], activities: [], versions: [], aiAnalysis: null, createdAt: now, updatedAt: now, ...fields };
}
// Loads from IndexedDB. The first time, it copies the old localStorage workspace over;
// that key is left in place as a backup until the next version, so a flag stops it coming back
// once IndexedDB is in use (for example after every project has been deleted).
const migratedKey = "lattice-indexeddb-ready";
async function loadWorkspace() {
  const stored = await readStores(workspaceStores);
  let ready = false;
  try { ready = localStorage.getItem(migratedKey) === "1"; } catch { /* storage blocked: treat as not migrated */ }
  if (accountId || tutorialMode || stored.projects.length || ready) return { workspace: joinWorkspace(stored) };
  let saved = null;
  let legacy = null;
  try { saved = JSON.parse(localStorage.getItem(storageKey) || "null"); } catch { /* unreadable: ignore */ }
  if (saved?.projects?.length) return { workspace: saved, migrated: true };
  try { legacy = JSON.parse(localStorage.getItem("lattice-phase-zero-session") || "null"); } catch { localStorage.removeItem("lattice-phase-zero-session"); }
  if (!legacy) return { workspace: { activeId: null, projects: [] } };
  const project = newProject(defaultTitle, { question: legacy.question || "", cards: legacy.cards?.length ? legacy.cards : [] });
  return { workspace: { activeId: project.id, projects: [project] }, migrated: true };
}

export let loaded = null;
export let workspace = null;
export function setWorkspace(next) { workspace = migrateWorkspace({ activeId: null, ...next, projects: Array.isArray(next.projects) ? next.projects : [] }); }
export async function initWorkspace() {
  loaded = await loadWorkspace();
  setWorkspace(loaded.workspace);
  // Earlier versions made an empty "Untitled project" on first run; drop it if it was never used.
  const before = workspace.projects.length;
  workspace.projects = workspace.projects.filter(project => !isPristinePlaceholder(normalizeProject(project)));
  if (loaded.migrated || workspace.projects.length !== before) await saveNow();
  try { if (!accountId && !tutorialMode) localStorage.setItem(migratedKey, "1"); } catch { /* storage blocked */ }
}

export function normalizeProject(project) {
  project.cards = Array.isArray(project.cards) ? project.cards : [];
  project.sources = Array.isArray(project.sources) ? project.sources : [];
  project.activities = Array.isArray(project.activities) ? project.activities : [];
  project.versions = Array.isArray(project.versions) ? project.versions : [];
  project.stickies = Array.isArray(project.stickies) ? project.stickies : [];
  project.question = typeof project.question === "string" ? project.question : "";
  project.hypothesis = typeof project.hypothesis === "string" ? project.hypothesis : "";
  project.colour = projectColours[project.colour] ? project.colour : "sage";
  project.updatedAt = project.updatedAt || project.createdAt || new Date().toISOString();
  project.aiAnalysis = project.aiAnalysis && typeof project.aiAnalysis === "object" ? project.aiAnalysis : null;
  project.webLayout = project.webLayout && typeof project.webLayout === "object" ? project.webLayout : {};
  return project;
}
// The open project, or null when the workspace has no projects.
export const currentProject = () => {
  let project = workspace.projects.find(item => item.id === workspace.activeId);
  if (!project) { project = workspace.projects[0]; workspace.activeId = project?.id || null; }
  return project ? normalizeProject(project) : null;
};
export const projectsByRecent = () => workspace.projects.map(normalizeProject).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
export const isPristinePlaceholder = project => project.placeholder && project.title === defaultTitle && !project.question && !project.hypothesis && !project.sources?.length && !project.cards?.length;

// Saves run one at a time; changes made during a save are written by one more save after it.
// saveNow() resolves true once a save holding every change made so far is on disk, or false if that save failed.
let saving = null;
let queued = null;
function storageError(error) {
  console.error(error);
  toast(error?.name === "QuotaExceededError"
    ? "Lattice ran out of browser storage, so your latest change wasn't saved. Free up disk space or remove large sources, then try again."
    : "Lattice couldn't save your latest change to browser storage. Download a backup from Privacy & data to be safe.");
}
export function saveNow() {
  if (saving) {
    // A save is running with an older copy; write once more after it, for this change and any others meanwhile.
    queued ||= saving.then(() => { queued = null; return saveNow(); });
    return queued;
  }
  saving = saveWorkspaceRecords(splitWorkspace(workspace))
    .then(() => true, error => { storageError(error); return false; })
    .finally(() => { saving = null; });
  return saving;
}
// Resolves once everything changed so far is on disk.
export async function flushSaves() {
  while (saving || queued) await (queued || saving);
}
export function persist() {
  window.dispatchEvent(new Event("lattice:project-updated"));
  const saved = saveNow();
  renderProjectNav();
  return saved;
}
let saveToken = 0;
export function saveWorkspace() {
  const project = currentProject();
  if (!project) return;
  project.title = $("#project-title").value.trim() || defaultTitle;
  project.question = $("#research-question").value.trim();
  project.hypothesis = $("#working-hypothesis").value.trim();
  project.updatedAt = new Date().toISOString();
  // Report the outcome of the save that holds this edit, and only for the latest edit.
  const token = ++saveToken;
  $("#save-status").textContent = "Saving…";
  return persist().then(ok => {
    if (token === saveToken) $("#save-status").textContent = ok ? "Saved locally" : "Not saved";
    return ok;
  });
}
export const sourceCode = source => ({ pdf: "PDF", text: "TXT", web: "WEB", work: "YOU", hypothesis: "HYP" }[source.kind] || "URL");
export function sourceKind(source) {
  if (source.origin && source.origin !== "external") return originOf(source.origin).label;
  return { pdf: "PDF", text: "Pasted text", web: "Web capture" }[source.kind] || "Saved link";
}
export const isOwnWork = source => Boolean(source.origin && source.origin !== "external");
export function recordActivity(type, text, detail = "", project = currentProject()) {
  project.activities.unshift({ id: crypto.randomUUID(), type, text, detail, createdAt: new Date().toISOString() });
}
