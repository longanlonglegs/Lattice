// The tour's sandbox: a stand-in for Lattice's server, so the real app can run end to end with no AI calls.
// Every /api request is answered here with the practice project's pre-written results, after a delay close to the
// real thing, so the app shows its real progress: the import queue, the review deck, "Connecting your ideas",
// and the AI read's timer. Nothing leaves the browser.
import { clearTutorialStore, sampleMode } from "./mode.js";
import { researchTerms } from "../research-recommendations.js";
import { practice, extracted, practiceSourceOf, splits, relations, topics, guessReads, overviews, contradiction, gaps, papers, claims } from "./content.js";

const key = text => String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
const jitter = (ms, spread = 0.25) => Math.round(ms * (1 - spread + Math.random() * spread * 2));

function wait(ms, signal) {
  if (sampleMode) ms = Math.min(80, ms);
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Cancelled", "AbortError"));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(timer); reject(new DOMException("Cancelled", "AbortError")); }, { once: true });
  });
}

// ---------- Extraction ----------

// Cards for text the tour didn't write (the user pasted their own): a few full sentences, quoted exactly.
function sentenceCards(pages) {
  return pages.flatMap(({ label, text }) => (String(text).replace(/\s+/g, " ").match(/[^.!?]+[.!?]+/g) || [])
    .map(sentence => sentence.trim()).filter(sentence => sentence.length > 40)
    .map(sentence => ({ claim: sentence, short: "", quotes: [{ quote: sentence, page: label }] })))
    .slice(0, 3);
}

function extractCards(body) {
  const pages = Array.isArray(body.pages) ? body.pages : [];
  const which = practiceSourceOf(pages.map(page => page.text).join(" "));
  if (!which) {
    const cards = sentenceCards(pages);
    return cards.length ? [200, { cards, source_info: { title: "", authors: [], year: "", venue: "", doi: "" }, truncated: false }] : [422, { error: "No full sentences to quote" }];
  }
  const label = pages[0]?.label || "Source";
  const { info, cards } = extracted[which];
  return [200, { cards: cards.map(item => ({ claim: item.claim, short: item.short, quotes: item.quotes.map(quote => ({ quote, page: label })) })), source_info: info, truncated: false }];
}

// ---------- Relations ----------

// Fake embeddings: evidence the tour wants compared shares a "topic" dimension; everything else is only faintly alike.
const DIMS = 64;
function vectorFor(text) {
  const vector = new Array(DIMS).fill(0);
  vector[4] = 0.3;
  const k = key(text);
  let known = false;
  topics.forEach(([a, b], index) => { if (k === key(a) || k === key(b)) { vector[index] = 1; known = true; } });
  if (!known && !Object.values(claims).some(claim => key(claim) === k)) {
    for (const word of k.split(/[^a-z0-9]+/).filter(word => word.length > 3)) {
      let hash = 0;
      for (const char of word) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
      vector[8 + (hash % (DIMS - 8))] += 0.2;
    }
  }
  return vector;
}

const directed = new Set(["supports", "refines", "explains"]);
function judge(pair) {
  const a = key(pair.a?.claim), b = key(pair.b?.claim);
  const hit = relations.find(([from, to]) => (key(from) === a && key(to) === b) || (key(from) === b && key(to) === a));
  if (!hit) return { id: pair.id, relation: "none", direction: "none", confidence: 0.9, rationale: "" };
  const [from, , relation, confidence, rationale] = hit;
  return { id: pair.id, relation, direction: directed.has(relation) ? (key(from) === a ? "a_to_b" : "b_to_a") : "none", confidence, rationale };
}

// ---------- The AI read ----------

function evidenceAnalysis(body) {
  const evidence = Array.isArray(body.evidence) ? body.evidence : [];
  const guesses = Array.isArray(body.guesses) ? body.guesses : [];
  const idOf = new Map([...evidence, ...guesses].map(item => [key(item.claim), String(item.id)]));
  const ids = list => list.map(claim => idOf.get(key(claim))).filter(Boolean);
  const revised = guesses.some(guess => key(guess.claim) === key(claims.g3));
  const pair = ids(contradiction.pair);
  return [200, { analysis: {
    overview: revised ? overviews.revised : overviews.first,
    confidence: "medium",
    guesses: guesses.map(guess => {
      const read = guessReads[Object.keys(guessReads).find(claim => key(claim) === key(guess.claim))];
      if (!read) return { guess_id: String(guess.id), verdict: "untested", agreement: "", agreement_ids: [], disagreement: "", disagreement_ids: [], revision: "", suggestions: [] };
      return { guess_id: String(guess.id), verdict: read.verdict, agreement: read.agreement, agreement_ids: ids(read.agree), disagreement: read.disagreement, disagreement_ids: ids(read.disagree), revision: read.revision, suggestions: read.suggestions };
    }),
    contradictions: !revised && pair.length === 2 ? [{ evidence_ids: pair, title: contradiction.title, explanation: contradiction.explanation, resolve: contradiction.resolve }] : [],
    gaps: gaps.map(gap => ({ title: gap.title, explanation: gap.explanation, research: gap.research, related_ids: ids(gap.related) }))
  } }];
}

// ---------- Routes ----------

// Keep practice queries on the device, including when no example paper matches.
export function searchPracticePapers(query) {
  const terms = researchTerms(query);
  if (!terms.length) terms.push(key(query));
  return papers.map(paper => {
    const fields = key([paper.title, paper.abstract, paper.venue, ...paper.authors, paper.year, paper.doi].join(" "));
    return { paper, hits: terms.filter(term => fields.includes(term)).length };
  }).filter(item => item.hits).sort((a, b) => b.hits - a.hits).map(item => item.paper);
}

let splitCount = 0;
const routes = {
  "/api/auth/session": async () => [200, { enabled: false, user: null, csrf: "" }],
  "/api/split-hypothesis": async (body, signal) => {
    await wait(jitter(splitCount++ ? 1800 : 3400, 0.1), signal);
    const split = splits.find(item => key(item.hypothesis) === key(body.hypothesis));
    return split ? [200, { guesses: split.guesses }] : [503, { error: "The practice project only knows its own hypotheses" }];
  },
  "/api/extract-cards": async (body, signal) => { await wait(jitter(2600), signal); return extractCards(body); },
  "/api/fetch-source": async (body, signal) => {
    await wait(jitter(1300), signal);
    const url = String(body.url || "").trim();
    if (key(url) === key(practice.link)) {
      const { title, authors, year, venue, text } = practice.study;
      return [200, { title, finalUrl: practice.link, format: "html", pages: [{ label: "Web page", text }], totalPages: 1, truncated: false, meta: { title, authors, year, venue }, crossref: null }];
    }
    const paper = papers.find(item => key(item.url) === key(url) || key(item.doi) === key(url));
    if (paper) return [200, { title: paper.title, finalUrl: paper.url, format: "html", pages: [{ label: "Abstract", text: paper.abstract }], totalPages: 1, truncated: false, meta: { title: paper.title, authors: paper.authors, year: paper.year, venue: paper.venue, doi: paper.doi }, crossref: null }];
    return [502, { error: "In the practice project, only the sample link and suggested papers can be read" }];
  },
  "/api/embed": async (body, signal) => { await wait(jitter(900), signal); return [200, { vectors: (body.texts || []).map(vectorFor) }]; },
  "/api/relate": async (body, signal) => { await wait(jitter(1700), signal); return [200, { results: (body.pairs || []).map(judge) }]; },
  "/api/evidence-analysis": async (body, signal) => { await wait(jitter(5200, 0.1), signal); return evidenceAnalysis(body); },
  "/api/research": async (body, signal) => { await wait(jitter(900), signal); return [200, { papers: searchPracticePapers(body.query) }]; },
  "/api/lookup-doi": async () => [404, { error: "Not found in the practice project" }]
};

function installFetch() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? String(input) : input.url, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return realFetch(input, init);
    let body = {};
    try { body = init.body ? JSON.parse(init.body) : {}; } catch { body = {}; }
    const route = routes[url.pathname];
    const [status, payload] = route ? await route(body, init.signal) : [404, { error: "Not available in the practice project" }];
    return new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } });
  };
}

// Modal dialogs sit in the browser's top layer, above anything the tour can draw, and make the rest of the page
// inert. In the sandbox they open as ordinary dialogs, centred, so the tour can point into them.
function softenDialogs() {
  const show = HTMLDialogElement.prototype.show;
  HTMLDialogElement.prototype.showModal = function () {
    this.classList.add("tour-modal");
    this.addEventListener("close", () => this.classList.remove("tour-modal"), { once: true });
    show.call(this);
  };
}

export async function installTutorialSandbox() {
  await clearTutorialStore();
  installFetch();
  if (!sampleMode) softenDialogs();
  document.documentElement.classList.add("tutorial-mode");
}
