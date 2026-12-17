import { serverFetch } from "./server-api.js";
import { researchAccess } from "./account.js";
import { projectResearchNeeds } from "./insights.js";
import { $, escapeHtml, plural } from "./util.js";
import { currentProject } from "./state.js";
import { icon } from "./icons.js";
import { recommendationContext, rankRecommendations, paperSaved, focusQuery, topicTitle } from "./research-recommendations.js";
import { openDrawer } from "./project-shell.js";
import { tutorialMode } from "./tutorial/mode.js";

let projectId, context, mode, request, refreshTimer;
let papers = [];
let submitted = ""; // An empty query means project recommendations.
let lastSearch;
let needsKey;
const input = () => $("#research-query");
const results = () => $("#research-results");
const projectAction = () => currentProject()
  ? '<button type="button" class="research-link" data-goto="cards">View evidence →</button>'
  : '<button type="button" class="research-link" data-new-project>Start a project →</button>';

function discoveryMode() {
  if (tutorialMode) return "connected";
  if (navigator.onLine === false) return "offline";
  return researchAccess().allowed ? "connected" : "external";
}

function indexes(query) {
  const q = encodeURIComponent(query);
  return [
    ["Google Scholar", "Papers across disciplines", q ? `https://scholar.google.com/scholar?q=${q}` : "https://scholar.google.com/"],
    ["Semantic Scholar", "Research papers and their citations", q ? `https://www.semanticscholar.org/search?q=${q}` : "https://www.semanticscholar.org/"],
    ["PubMed", "Medicine and life sciences", q ? `https://pubmed.ncbi.nlm.nih.gov/?term=${q}` : "https://pubmed.ncbi.nlm.nih.gov/"],
    ["arXiv", "Preprints in maths, physics and computing", q ? `https://arxiv.org/search/?query=${q}&searchtype=all` : "https://arxiv.org/"]
  ];
}

function renderIndexLinks() {
  if (mode === "offline" || tutorialMode) return;
  const directory = mode === "external";
  const links = indexes(input().value.trim()).slice(directory ? 1 : 0);
  const container = directory ? $("#research-indexes") : $("#research-places");
  container.innerHTML = links.map(([name, subject, url]) =>
    `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"><span>${name}${directory ? `<small>${subject}</small>` : ""}</span>${icon("external")}</a>`).join("");
}

function asideGroup(selector, title, html) {
  const group = $(selector);
  group.previousElementSibling.textContent = title;
  group.previousElementSibling.hidden = group.hidden = !html;
  group.innerHTML = html;
}

function renderAside() {
  const project = currentProject();
  const plans = context.plans.map((plan, index) =>
    `<button type="button" class="research-direction" data-plan="${index}"><span><small>${plan.label}</small>${escapeHtml(plan.detail)}</span><span aria-hidden="true">→</span></button>`).join("");
  if (!project) {
    asideGroup("#research-directions", "Save your sources", `<p>Keep papers and quotes together in a project.</p>${projectAction()}`);
  } else if (mode === "offline") {
    asideGroup("#research-directions", "Your project", projectAction());
  } else if (plans) {
    asideGroup("#research-directions", "From your project", plans);
  } else {
    asideGroup("#research-directions", "Your project", '<p>Set a question to get search ideas.</p><button type="button" class="research-link" data-goto="history">Write a question →</button>');
  }
  const connected = mode === "connected" && !tutorialMode;
  asideGroup("#research-places", "Search elsewhere", connected ? " " : "");
  $(".research-info").hidden = !connected;
  renderResearchNeeds();
  renderIndexLinks();
}

export function renderResearchNeeds() {
  const project = currentProject();
  const needs = projectResearchNeeds(project).map(need => ({
    title: topicTitle(need.title),
    kind: need.ai ? "Evidence gap" : need.kind === "Untested" ? "Untested hypothesis" : "Independent evidence"
  }));
  const key = JSON.stringify([project?.id, needs, mode]);
  if (needsKey === key) return;
  needsKey = key;
  $(".research-needs").hidden = !needs.length || mode === "offline";
  $("#research-needs-count").textContent = needs.length;
  const topic = need => `<button type="button" class="research-direction" data-research-query="${escapeHtml(need.title)}" data-research-from="insights"><span><small>${need.kind}</small>${escapeHtml(need.title)}</span><span aria-hidden="true">→</span></button>`;
  $("#research-needs-list").innerHTML = needs.slice(0, 3).map(topic).join("") +
    (needs.length > 3 ? `<details class="research-more-topics"><summary>${needs.length - 3} more</summary>${needs.slice(3).map(topic).join("")}</details>` : "");
}

function renderControls() {
  const project = currentProject();
  const first = !tutorialMode && project?.question && !project.sources.length && !submitted && mode !== "offline";
  $("#first-paper").hidden = !first;
  $("#first-paper p").textContent = first ? project.question : "";
  $("#research-title").textContent = first ? "Find your first paper" : "Find papers";
  const connected = mode === "connected";
  if (tutorialMode) input().placeholder = "Try “shade”";
  const submit = $("#research-submit");
  const label = mode === "external" ? "Google Scholar" : "Search";
  submit.innerHTML = mode === "external" ? `${label} ${icon("external")}` : label;
  submit.setAttribute("aria-label", mode === "external" ? "Search Google Scholar in a new tab" : "Search papers");
  submit.title = submit.getAttribute("aria-label");
  submit.disabled = mode === "offline";
  $("#research-form").hidden = mode === "offline";
  $("#research-period").hidden = !connected || tutorialMode;
  $("#research-return").classList.toggle("hidden", !submitted || !context.plans.length || mode === "offline");
  $("#research-return").textContent = tutorialMode ? "Show recommendations" : connected ? "Recommendations" : "Reset topic";
  $("#research-list-title").textContent = mode === "offline" ? "Working offline" : !connected ? "Other places to search"
    : tutorialMode ? "Practice papers" : submitted ? "Search results" : context.plans.length ? "Recommended papers" : "Paper search";
}

function renderFallback() {
  request?.abort();
  papers = [];
  lastSearch = null;
  results().removeAttribute("aria-busy");
  $("#research-status").textContent = "";
  const access = researchAccess();
  const hasProject = Boolean(currentProject());
  const offline = mode === "offline";
  const action = hasProject ? `<div class="research-import"><span><strong>Already have a paper?</strong>Upload a PDF or paste a passage.</span><button type="button" class="ghost-button" data-research-upload>${icon("upload")} Add paper</button></div>` : "";
  let note = "";
  if (offline) note = "<p>Reconnect to search for new papers.</p>";
  else if (access.signedIn) note = '<p>For recommendations here, turn on paper discovery in <button type="button" class="research-link" data-view="privacy">Privacy &amp; data</button>.</p>';
  else if (access.enabled) note = '<p><button type="button" class="research-link" data-research-signin>Sign in</button> to enable paper recommendations in Lattice.</p>';
  results().innerHTML = `${offline ? "" : '<div id="research-indexes"></div>'}${note}${action}`;
  renderControls();
  renderAside();
}

function renderPapers() {
  if (!papers.length) {
    const hint = tutorialMode ? "Try “shade” or “leaves” in the sample library." : "Try fewer keywords or search another index.";
    results().innerHTML = `<div class="research-empty"><h3>${submitted ? "No papers found" : "No new matches"}</h3><p>${hint}</p></div>`;
    return;
  }
  results().innerHTML = papers.map((paper, index) => {
    const saved = paperSaved(context.sources, paper);
    const authors = paper.authors || [];
    const byline = authors.slice(0, 3).join(", ") + (authors.length > 3 ? " et al." : "");
    const title = escapeHtml(paper.title);
    const heading = tutorialMode ? title : `<a href="${escapeHtml(paper.url)}" target="_blank" rel="noopener noreferrer">${title} ${icon("external")}</a>`;
    const meta = [byline, paper.year, paper.venue].filter(Boolean).join(" · ");
    const button = saved ? `<button class="research-add is-saved" type="button" data-goto="cards">${icon("check")} In evidence</button>` :
      `<button class="research-add" type="button" data-research-add="${index}" aria-label="Add to evidence, ${title}">${icon("plus")} Add</button>`;
    return `<article class="research-paper"><div class="research-paper-body">
      <h3>${heading}</h3>
      ${meta ? `<p class="research-paper-meta">${escapeHtml(meta)}</p>` : ""}
      ${paper.reason ? `<p class="research-reason">${escapeHtml(paper.reason)}</p>` : ""}
      ${paper.abstract ? `<details><summary>Abstract</summary><p>${escapeHtml(paper.abstract)}</p></details>` : ""}
    </div>${currentProject() ? button : ""}</article>`;
  }).join("");
}

async function loadPapers() {
  request?.abort();
  const queries = submitted ? [submitted] : context.plans.map(plan => plan.query);
  const recent = $("#research-period").value === "recent";
  const key = JSON.stringify([context.key, submitted, recent]);
  renderControls();
  renderAside();
  results().removeAttribute("aria-busy");
  if (!queries.length) {
    $("#research-status").textContent = "";
    results().innerHTML = '<div class="research-empty"><h3>Start with a topic</h3><p>Try a paper title or a few keywords. Crossref finds journal articles with a DOI.</p></div>';
    return;
  }
  if (lastSearch?.key === key && Date.now() - lastSearch.time < 600000) {
    papers = lastSearch.papers;
    $("#research-status").textContent = lastSearch.status;
    renderPapers();
    return;
  }
  const controller = new AbortController();
  request = controller;
  papers = [];
  $("#research-status").textContent = "Finding papers…";
  results().setAttribute("aria-busy", "true");
  results().innerHTML = "";
  const searches = await Promise.allSettled(queries.map(async query => {
    const response = await serverFetch("/api/research", { method: "POST", body: JSON.stringify({ query, recent }), signal: controller.signal });
    const data = await response.json();
    if (!response.ok || !Array.isArray(data.papers)) throw Object.assign(new Error(data.error || "Could not load papers."), { status: response.status });
    return data.papers;
  }));
  if (controller.signal.aborted || request !== controller) return;
  request = null;
  results().removeAttribute("aria-busy");
  const successful = searches.filter(search => search.status === "fulfilled");
  if (!successful.length) {
    const denied = searches.find(search => [401, 403].includes(search.reason?.status));
    $("#research-status").textContent = "";
    results().innerHTML = denied
      ? `<div class="research-empty"><h3>Check your access</h3><p>${escapeHtml(denied.reason.message)}</p><button class="research-link" type="button" data-view="privacy">Privacy &amp; data →</button></div>`
      : '<div class="research-empty"><h3>Crossref couldn’t load papers</h3><p>Try again or use one of the other search sites.</p><button class="research-link" type="button" data-research-retry>Try again</button></div>';
    return;
  }
  const candidates = successful.flatMap(search => search.value);
  papers = submitted ? candidates : rankRecommendations(candidates, context);
  const partial = successful.length < queries.length;
  const status = papers.length ? plural(papers.length, "paper") + (partial ? " · Some searches failed" : "") : "";
  if (!partial) lastSearch = { key, papers, status, time: Date.now() };
  $("#research-status").textContent = status || "No matches";
  renderPapers();
}

function refresh() {
  if (mode === "connected") loadPapers();
  else renderFallback();
}

function resetTopic() {
  submitted = "";
  $("#research-focus-label").classList.add("hidden");
  input().value = mode === "external" ? context.plans[0]?.query || "" : "";
  input().setCustomValidity("");
  refresh();
}

export function renderResearch() {
  const project = currentProject();
  const next = recommendationContext(project);
  const changed = context?.key !== next.key;
  const previousMode = mode;
  mode = discoveryMode();
  context = next;
  if (projectId !== (project?.id || null)) {
    projectId = project?.id || null;
    $("#research-period").value = "all";
    lastSearch = null;
    resetTopic();
  } else if (previousMode !== mode) {
    if (!input().value && !submitted && mode === "external") input().value = context.plans[0]?.query || "";
    refresh();
  } else if (changed && submitted) {
    // Importing a result should mark it as saved without replacing the student's search.
    renderAside();
    if (papers.length) renderPapers();
  } else if (changed || (!request && mode === "connected" && !lastSearch)) refresh();
  else renderResearchNeeds();
}

export function searchResearchFocus(text, from) {
  const query = focusQuery(text);
  input().value = query;
  input().setCustomValidity("");
  const label = $("#research-focus-label");
  const fromGap = from === "insights" || from === "project needs";
  label.innerHTML = `<button type="button" class="research-link" data-research-back="${fromGap ? "insights" : "history"}">← ${fromGap ? "Insights" : "Question"}</button><span>${escapeHtml(topicTitle(text))}</span>`;
  label.classList.remove("hidden");
  submitted = query.length >= 3 ? query : "";
  if (submitted) refresh();
  if (!submitted || mode === "external") input().focus();
}

export function initResearch() {
  $("#research-form").addEventListener("submit", event => {
    event.preventDefault();
    const query = input().value.trim();
    input().setCustomValidity(query.length < 3 ? "Enter at least 3 characters." : "");
    if (!input().reportValidity()) return;
    // Opening another service always requires the student to choose it explicitly.
    if (mode === "external") {
      window.open(indexes(query)[0][2], "_blank", "noopener,noreferrer");
      return;
    }
    if (mode !== "connected") return;
    submitted = query;
    loadPapers();
  });
  input().addEventListener("input", () => {
    input().setCustomValidity("");
    $("#research-focus-label").classList.add("hidden");
    renderIndexLinks();
  });
  $("#research-return").addEventListener("click", resetTopic);
  $("#research-period").addEventListener("change", loadPapers);
  for (const event of ["lattice:project-updated", "lattice:permissions-changed", "lattice:workspace-merged", "offline", "online"]) {
    window.addEventListener(event, () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        if (!$("#research-view").classList.contains("hidden")) renderResearch();
      }, event === "lattice:project-updated" ? 350 : 0);
    });
  }
  $("#research-directions").addEventListener("click", event => {
    const button = event.target.closest("[data-plan]");
    if (!button) return;
    submitted = context.plans[Number(button.dataset.plan)].query;
    $("#research-focus-label").classList.add("hidden");
    input().value = submitted;
    input().setCustomValidity("");
    refresh();
    input().focus();
  });
  results().addEventListener("click", event => {
    if (event.target.closest("[data-research-retry]")) return loadPapers();
    if (event.target.closest("[data-research-signin]")) return $("#privacy-signin").click();
    if (!currentProject()) return;
    if (event.target.closest("[data-research-upload]")) {
      $('.source-tab[data-tab="upload"]').click();
      $("#evidence-origin").value = "external";
      openDrawer();
      return;
    }
    const button = event.target.closest("[data-research-add]");
    if (!button) return;
    const paper = papers[Number(button.dataset.researchAdd)];
    if (!paper || paperSaved(recommendationContext(currentProject()).sources, paper)) return;
    // Reuse the normal import flow. The student confirms the link in the drawer.
    $('.source-tab[data-tab="link"]').click();
    $("#source-input").value = paper.url;
    openDrawer();
    $("#source-input").focus();
  });
}
