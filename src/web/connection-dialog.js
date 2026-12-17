import { escapeHtml, toast } from "../util.js";
import { currentProject, persist } from "../state.js";
import { connectIdeas, projectEdges, webCards } from "../pipeline.js";
import { edgeEnds, relationTypes } from "../relations.js";
import { originOf } from "../origins.js";
import { shortCitation } from "../records.js";
import { icon } from "../icons.js";
import { ideaText } from "./idea-text.js";

// The editor outlives the selected node's panel if analysis redraws the map.
export function openConnection(project, card) {
  const choices = webCards(project).filter(item => item.id !== card.id);
  if (!choices.length) return;
  const sources = new Map(project.sources.map(source => [source.id, source]));
  const dialog = document.createElement("dialog");
  dialog.className = "connection-dialog";
  dialog.setAttribute("aria-labelledby", "connection-title");
  dialog.innerHTML = `
    <header>
      <button type="button" data-back aria-label="Back to connection" hidden>${icon("arrowDown")}</button>
      <h2 id="connection-title" tabindex="-1" autofocus>Connect ideas</h2>
      <button type="button" data-close aria-label="Close">${icon("close")}</button>
    </header>
    <form>
      <div class="connection-body">
        <div data-end="from"></div>
        <div class="connection-verb">
          <span class="link-direction" aria-hidden="true">${icon("arrowDown")}</span>
          <label class="connection-select">
            <span class="sr-only">Relationship</span>
            <span class="connection-line" aria-hidden="true"></span>
            <select id="connection-type">${Object.entries(relationTypes).map(([value, type]) =>
              `<option value="${value}">${type.from}</option>`).join("")}</select>
          </label>
          <button type="button" data-swap aria-label="Reverse link direction" title="Reverse link direction">
            <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 13V3M2 6l3-3 3 3m3-3v10m-3-3 3 3 3-3"/></svg>
          </button>
        </div>
        <div data-end="to"></div>
      </div>
      <div class="connection-actions">
        <button data-remove type="button">Remove link</button>
        <button class="ghost-button" type="button" data-cancel>Cancel</button>
        <button class="primary" type="submit">Save link</button>
      </div>
    </form>
    <div class="connection-picker" hidden>
      <input id="connection-choice" type="search" autocomplete="off" placeholder="Search ideas or sources" aria-label="Search ideas or sources">
      <div class="connection-results"></div>
    </div>`;
  const find = selector => dialog.querySelector(selector);
  const relation = find("#connection-type");
  const remove = find("[data-remove]");
  const picker = find(".connection-picker");
  const search = find("#connection-choice");
  const results = find(".connection-results");
  let other, reversed;

  function metadata(item) {
    const origin = originOf(item.origin);
    const citation = shortCitation(sources.get(item.sourceId)?.meta);
    return `<span class="connection-origin" style="--origin:${origin.colour}" data-shape="${origin.shape}">${origin.label}${citation ? " · " + escapeHtml(citation) : ""}</span>`;
  }

  function renderEnds() {
    const pair = reversed ? [other, card] : [card, other];
    dialog.querySelectorAll("[data-end]").forEach((end, i) => {
      const item = pair[i];
      const change = item === other && choices.length > 1;
      end.innerHTML = `<div class="connection-meta">${metadata(item)}
        ${change ? '<button type="button" data-change>Change idea</button>' : ""}</div>
        <div class="connection-claim">${ideaText(item.claim, true)}</div>`;
    });
  }

  function showRelation() {
    const type = relationTypes[relation.value];
    find(".connection-verb").style.setProperty("--rel", type.colour);
    find(".connection-line").dataset.kind = relation.value;
    find("[data-swap]").hidden = !type.arrow;
    find(".link-direction").classList.toggle("symmetric", !type.arrow);
  }

  function choose(item) {
    other = item;
    const edge = projectEdges(project).find(link =>
      (link.a === card.id && link.b === other.id) || (link.b === card.id && link.a === other.id));
    // Preserve existing direction even if the user opens the opposite endpoint.
    reversed = edge ? edgeEnds(edge).from === other.id : card.origin === "hypothesis";
    relation.value = edge?.relation || "supports";
    remove.hidden = !edge?.manual;
    find('[type="submit"]').textContent = edge?.manual ? "Update link" : "Save link";
    renderEnds();
    showRelation();
  }

  const options = choices.map(item => {
    const source = sources.get(item.sourceId);
    const text = [ideaText(item.claim), item.short, originOf(item.origin).label, source?.title, shortCitation(source?.meta)].join(" ");
    return { item, text: text.toLowerCase() };
  });
  function filter() {
    const terms = search.value.toLowerCase().trim().split(/\s+/);
    results.innerHTML = options.filter(option => terms.every(term => option.text.includes(term))).map(({ item }) =>
      `<button type="button" data-choice="${escapeHtml(item.id)}" aria-pressed="${item === other}">
        <span class="connection-meta">${metadata(item)}${item === other ? icon("check") : ""}</span>
        <span class="connection-claim">${ideaText(item.claim, true)}</span>
      </button>`).join("") || '<p role="status">No matching ideas. Try another term.</p>';
    results.scrollTop = 0;
  }
  function showPicker(open) {
    find("#connection-title").textContent = open ? "Choose an idea" : "Connect ideas";
    find("[data-back]").hidden = !open;
    find("form").hidden = open;
    picker.hidden = !open;
    if (open) {
      search.value = "";
      filter();
      search.focus();
    } else find("[data-change]").focus();
  }
  function save(type) {
    const [from, to] = reversed ? [other, card] : [card, other];
    if (currentProject() !== project || !connectIdeas(project, from.id, to.id, type)) {
      dialog.close();
      toast("The evidence changed. Open the idea again to link it.");
      return;
    }
    persist();
    dialog.close();
    toast(type ? "Connection saved." : "Your link was removed.");
  }

  relation.addEventListener("change", showRelation);
  find("[data-swap]").addEventListener("click", () => { reversed = !reversed; renderEnds(); });
  find("form").addEventListener("click", event => {
    if (event.target.closest("[data-change]")) showPicker(true);
  });
  search.addEventListener("input", filter);
  search.addEventListener("keydown", event => {
    if (event.key === "ArrowDown") { event.preventDefault(); results.querySelector("button")?.focus(); }
  });
  results.addEventListener("click", event => {
    const row = event.target.closest("[data-choice]");
    if (!row) return;
    const item = choices.find(choice => String(choice.id) === row.dataset.choice);
    if (item && item !== other) choose(item);
    showPicker(false);
  });
  find("[data-back]").addEventListener("click", () => showPicker(false));
  dialog.addEventListener("cancel", event => {
    if (!picker.hidden) { event.preventDefault(); showPicker(false); }
  });
  find("form").addEventListener("submit", event => { event.preventDefault(); save(relation.value); });
  for (const button of dialog.querySelectorAll("[data-close],[data-cancel]")) button.addEventListener("click", () => dialog.close());
  remove.addEventListener("click", () => save(null));
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (document.activeElement === document.body) document.querySelector("#web-side [data-connect]")?.focus({ preventScroll:true });
  }, { once:true });
  choose(choices[0]);
  document.body.append(dialog);
  dialog.showModal();
}
