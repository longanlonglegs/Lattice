// "Needs attention": contradictions, and hypothesis guesses with no evidence yet.
// A panel over the web; each item focuses the web on the ideas involved.
import { $, escapeHtml } from "../util.js";
import { currentProject } from "../state.js";
import { projectEdges, webCards } from "../pipeline.js";
import { needsAttention } from "../relations.js";
import { focusPair, select } from "./web-view.js";
import { icon } from "../icons.js";

let open = false;

export function setAttentionOpen(value) {
  open = value;
  renderAttention();
}

// Use the complete claim: saved short headlines can themselves end mid-sentence.
const label = card => escapeHtml(card.claim || card.short || "No claim recorded");
const finding = (card, number, project) => {
  const source = project.sources.find(item => item.id === card.sourceId);
  return `<div class="att-finding"><div class="att-finding-heading"><b>Finding ${number}</b></div><p>${label(card)}</p>${source ? `<span class="att-source">${escapeHtml(source.title)}</span>` : ""}</div>`;
};


export function renderAttention() {
  const project = currentProject();
  const cards = webCards(project);
  const byId = new Map(cards.map(card => [card.id, card]));
  const result = needsAttention(cards, projectEdges(project));
  $("#web-attention-count").textContent = result.total;
  $("#web-attention-toggle").classList.toggle("has-items", result.total > 0);
  $("#web-attention-toggle").setAttribute("aria-expanded", String(open));
  const panel = $("#web-attention");
  panel.classList.toggle("hidden", !open);
  if (!open) return;
  const section = (title, items) => items.length ? `<section class="att-section"><h4>${title} <span>${items.length}</span></h4><ul>${items.join("")}</ul></section>` : "";
  panel.innerHTML = `
    <div class="att-head"><h3>Needs attention</h3><button class="drawer-close" type="button" aria-label="Close" data-att-close>${icon("close")}</button></div>
    <p class="att-intro">${result.total ? "Compare the evidence before updating your hypothesis." : "Nothing flagged. Keep adding evidence as you research."}</p>
    ${section("Findings that disagree", result.contradictions.map(edge => {
      const a = byId.get(edge.a), b = byId.get(edge.b);
      return `<li class="att-issue"><div class="att-comparison">${finding(a, 1, project)}<div class="att-disagrees">Different conclusions</div>${finding(b, 2, project)}</div>${edge.rationale ? `<details><summary>Why these differ</summary><p>${escapeHtml(edge.rationale)}</p></details>` : ""}<button type="button" class="att-action" data-att-pair="${edge.a}|${edge.b}">Show both in map →</button></li>`;
    }))}
    ${section("Hypotheses to test", result.unsupportedGuesses.map(card => `<li class="att-issue"><p class="att-claim">${label(card)}</p><p class="att-hint">No linked evidence yet.</p><button type="button" class="att-action" data-att-card="${card.id}">View hypothesis →</button><button type="button" class="att-action" data-research-query="${escapeHtml(card.claim)}" data-research-from="idea">Find papers →</button></li>`))}`;
  panel.querySelector("[data-att-close]").addEventListener("click", () => setAttentionOpen(false));
  panel.querySelectorAll("[data-att-pair]").forEach(button => button.addEventListener("click", () => { const [a, b] = button.dataset.attPair.split("|").map(Number); setAttentionOpen(false); focusPair(a, b); }));
  panel.querySelectorAll("[data-att-card]").forEach(button => button.addEventListener("click", () => { setAttentionOpen(false); select(Number(button.dataset.attCard), true); }));
}
