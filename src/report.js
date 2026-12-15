// A live project report. Only the two writing fields are stored with the project.
// The findings, references and outstanding checks are always derived from the evidence.
import { $, escapeHtml as html, plural } from "./util.js";
import { currentProject, saveWorkspace } from "./state.js";
import { projectResearchNeeds } from "./insights.js";
import { graphLoaded, onPipelineChange } from "./pipeline.js";
import { icon } from "./icons.js";
import { revealSource } from "./cards.js";
import { tutorialMode } from "./tutorial/mode.js";
import { buildReport, citedFinding, practiceNotice, reportText } from "./report-model.js";

const writing = {
  methods: ["Methods", "How did you choose your sources or carry out your experiment?"],
  conclusion: ["Conclusion", "What does the evidence suggest? What are you still unsure about?"]
};
let writingNow = false;
let draft;

function editor(field) {
  const [label, prompt] = writing[field];
  return `<section class="report-row" id="report-${field}-row">
    <h2><label for="report-${field}">${label}</label></h2>
    <textarea class="report-screen" id="report-${field}" data-report-field="${field}" rows="3" placeholder="${prompt}"></textarea>
    <p class="report-print report-prose"></p>
  </section>`;
}

function reportShell() {
  return `<header class="report-toolbar report-screen">
    <h1 id="report-title">Report</h1>
    <div class="report-actions">
      <button type="button" class="ghost-button" data-report-download>${icon("download")}Download text</button>
      <button type="button" class="primary" data-report-print>Print / Save PDF</button>
    </div>
  </header>
  <article class="report-paper">
    <h1 class="report-print" id="report-project"></h1>
    <p id="report-practice" hidden>${practiceNotice}</p>
    <section class="report-row" id="report-question"></section>
    <section class="report-row" id="report-hypothesis"></section>
    ${editor("methods")}
    <section class="report-row" id="report-findings"></section>
    <section class="report-row" id="report-gaps"></section>
    ${editor("conclusion")}
    <section class="report-row" id="report-references"></section>
  </article>`;
}

function findingMarkup(group, finding, index) {
  const { statement, location, passages } = citedFinding(finding);
  const id = `report-passages-${group.number}-${index}`;
  const ref = `[${group.number}]`;
  return `<div class="report-finding">
    <p>${html(statement)} <button type="button" class="report-link report-ref report-screen" data-report-ref="${group.number}" aria-label="Reference ${group.number}, ${html(group.label)}" title="${html(group.label)}">${ref}</button><span class="report-print">${ref}</span>${location ? ` <span class="report-location">· ${html(location)}</span>` : ""}</p>
    ${passages.length ? `<button type="button" class="report-link report-toggle report-screen" aria-expanded="false" aria-controls="${id}">${icon("arrowDown")}${plural(passages.length, "source quote")}</button>
      <div class="report-passages" id="${id}">${passages.map(quote => `<blockquote>“${html(quote.text)}”${quote.location ? `<cite>${html(quote.location)}</cite>` : ""}</blockquote>`).join("")}</div>` : ""}
  </div>`;
}

function findingsMarkup(report) {
  const { groups, pending, skipped } = report;
  const count = groups.reduce((sum, group) => sum + group.findings.length, 0);
  const notices = [];
  if (pending) notices.push(`${plural(pending, "card")} awaiting review.`);
  if (skipped) notices.push(`${plural(skipped, "finding")} left out. Check the claim, source and matching quote.`);
  if (!count && !notices.length) notices.push("Accept a card in Evidence to include its finding and source here.");
  return `<div><h2>Findings</h2>${count ? `<span class="report-count report-screen">${plural(count, "finding")} from ${plural(groups.length, "source")}</span>` : ""}</div>
    <div>${notices.length ? `<div class="report-hint report-screen">${notices.join(" ")} <button type="button" class="report-link" data-goto="cards">Open evidence</button></div>` : ""}
      ${groups.map(group => `<div class="report-group">${group.findings.map((finding, index) => findingMarkup(group, finding, index)).join("")}</div>`).join("")}
    </div>`;
}

function referencesMarkup(groups) {
  return `<h2>References</h2><ol class="report-sources">${groups.map(group =>
    `<li id="report-source-${group.number}" tabindex="-1"><span>[${group.number}]</span>
      <div>${html(group.citation)}${group.link ? `<a href="${html(group.link)}" target="_blank" rel="noopener noreferrer">${html(group.link)}</a>` : ""}
        ${group.warning ? `<p>${html(group.warning)}</p>` : ""}
        ${group.warning || group.needsDetails ? `<button type="button" class="report-link report-screen" data-goto="cards" data-report-source="${html(group.sourceId)}">${group.warning ? "Review citation" : "Add citation details"}</button>` : ""}</div>
    </li>`).join("")}</ol>`;
}

function updateWriting() {
  for (const field of Object.keys(writing)) {
    const row = $(`#report-${field}-row`);
    row.querySelector("p").textContent = draft[field];
    row.classList.toggle("report-no-print", !draft[field]);
  }
  const empty = !(draft.question || draft.hypothesis || draft.methods || draft.conclusion || draft.groups.length);
  for (const button of document.querySelectorAll(".report-actions button")) button.disabled = empty;
}

function updateSection(id, content, printable = true) {
  const row = $(`#report-${id}`);
  row.hidden = !content;
  row.classList.toggle("report-no-print", !printable);
  // Keep keyboard focus and quote disclosures intact when the map updates in the background.
  if (row.reportContent !== content) {
    row.innerHTML = content;
    row.reportContent = content;
  }
}

export function renderReport() {
  const view = $("#report-view");
  let content = view.querySelector(".report-content");
  if (!content) {
    content = document.createElement("div");
    content.className = "report-content";
    view.append(content);
  }
  const project = currentProject();
  if (!project) {
    draft = null;
    delete content.dataset.project;
    content.innerHTML = `<h1 id="report-title">Report</h1><p>Start a project to collect evidence and write your report.</p><button class="primary" type="button" data-new-project>New project</button>`;
    return;
  }
  if (content.dataset.project !== project.id) {
    content.dataset.project = project.id;
    content.innerHTML = reportShell();
  }
  draft = buildReport(tutorialMode ? { ...project, practice: true } : project, projectResearchNeeds);
  // The graph starts loading on first access. Avoid briefly labelling every idea as untested.
  if (!graphLoaded(project.id)) draft.gaps = [];
  $("#report-project").textContent = draft.title;
  $("#report-practice").hidden = !draft.practice;
  for (const field of Object.keys(writing)) {
    const area = $(`#report-${field}`);
    const value = project.report?.[field];
    if (area.value !== value) area.value = typeof value === "string" ? value : "";
  }
  updateWriting();
  for (const [key, label] of [["question", "Research question"], ["hypothesis", "Hypothesis"]]) {
    updateSection(key, `<h2>${label}</h2><div>${draft[key] ? `<p class="report-prose">${html(draft[key])}</p>` : ""}
      <button type="button" class="report-link report-screen" data-goto="history">${draft[key] ? "Edit" : "Add"} ${key}</button></div>`, Boolean(draft[key]));
  }
  updateSection("findings", findingsMarkup(draft), Boolean(draft.groups.length));
  updateSection("gaps", draft.gaps.length ? `<h2>Evidence gaps</h2><div>
    <ul>${draft.gaps.map(gap => `<li>${html(gap)}</li>`).join("")}</ul>
    <button type="button" class="report-link report-screen" data-view="research">Find papers</button>
  </div>` : "");
  updateSection("references", draft.groups.length ? referencesMarkup(draft.groups) : "");
}

function downloadReport() {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([reportText(draft)], { type: "text/plain;charset=utf-8" }));
  link.download = `${draft.title.replace(/[^\p{L}\p{N} -]/gu, "").trim().slice(0, 80) || "Lattice"} - report.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function initReport() {
  const view = $("#report-view");
  const refresh = () => {
    if (!writingNow && !view.classList.contains("hidden")) renderReport();
  };
  onPipelineChange(refresh);
  window.addEventListener("lattice:workspace-merged", refresh);
  window.addEventListener("lattice:project-updated", refresh);
  view.addEventListener("input", event => {
    const field = event.target.dataset.reportField;
    if (!Object.hasOwn(writing, field)) return;
    const project = currentProject();
    if (!project || project.id !== event.target.closest(".report-content").dataset.project) return;
    project.report = { ...project.report, [field]: event.target.value };
    project.placeholder = false;
    draft[field] = event.target.value.trim();
    updateWriting();
    writingNow = true;
    try { saveWorkspace(); } finally { writingNow = false; }
  });
  view.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button || !draft) return;
    if (button.hasAttribute("data-report-download")) downloadReport();
    if (button.hasAttribute("data-report-print")) window.print();
    if (button.dataset.reportSource) requestAnimationFrame(() => revealSource(button.dataset.reportSource));
    if (button.matches(".report-toggle")) button.setAttribute("aria-expanded", String(button.getAttribute("aria-expanded") !== "true"));
    if (button.dataset.reportRef) {
      const target = document.getElementById(`report-source-${button.dataset.reportRef}`);
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center" });
    }
  });
}
