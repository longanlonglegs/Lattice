// The guided tour, in the order a new user meets Lattice: project setup, reviewing cards, adding evidence, the idea
// map, Insights and the AI read, revising the hypothesis, and research. Self-explanatory controls (signing in, the
// New project button, map controls, export, help) are only mentioned, not stepped through, so it stays short.
// Each step points at a real element of the app and, on Next, does what the user would have done.
//
// A step has: chapter, title, text; target (a selector or a function returning the element to spotlight);
// pointing: false for big panels (no ghost cursor); prepare(ctx) runs before it is shown (navigation);
// enter(ctx) runs once it is shown (typing into fields); action(ctx) is what Next does; until(ctx) says the
// step is complete, so the tour moves on by itself when the user does it, or waits for background work after
// Next. wait: true disables Next while background work runs (busy names it): with ready(ctx), Next comes back
// once ready holds and the step finishes on until; without it, the step finishes on until by itself (or, with
// stay: true, waits for Next). allow lists where the user may click (default: the target; "*" anywhere);
// intercept swallows a click on the target instead of letting the app act on it.
import { practice, claims } from "./content.js";
import { showView } from "../views.js";
import { showTab, openDrawer } from "../project-shell.js";
import { select } from "../web/web-view.js";
import { setAttentionOpen } from "../web/attention.js";

const $ = selector => document.querySelector(selector);
const shown = selector => { const node = $(selector); return Boolean(node && !node.classList.contains("hidden") && !node.hidden); };
const webCard = claim => [...document.querySelectorAll("#web-cards .web-card")].find(node => node.__data__?.card?.claim === claim) || null;
const obStep = number => $("#onboarding-view").dataset.obStep === String(number) && shown("#onboarding-view");
const obSection = () => $(`[data-ob-section="${$("#onboarding-view").dataset.obStep || 1}"]`);
const deckVisible = () => !$("#review-deck").classList.contains("hidden");
const deckDone = ctx => ctx.pending() === 0 && !ctx.deckOpen();
// The deck's Accept all button once cards are waiting; the import queue while they're still being read.
const deckOrQueue = () => (deckVisible() ? $("#review-deck .deck-all") : $("#import-queue"));
const deck = { target: deckOrQueue, anchor: "#review-deck .deck-panel", side: "right", allow: ["#review-deck .deck-actions"] };
const acceptAll = ctx => ctx.click("#review-deck .deck-all");
// For a step that waits for cards to arrive: they have arrived (remembered, since accepting them empties the deck).
const cardsIn = count => ctx => { if (!ctx.mem.arrived && ctx.pending() >= count && ctx.deckOpen() && ctx.importsIdle()) ctx.mem.arrived = true; return Boolean(ctx.mem.arrived); };
const cardsAccepted = ctx => Boolean(ctx.mem.arrived) && deckDone(ctx);

export const chapters = ["Welcome", "Set up a project", "Review cards", "Add evidence", "Explore the idea map", "Insights and the AI read", "Update your hypothesis", "Find more", "You’re ready"];

export const steps = [
  // ---------- Welcome ----------
  {
    chapter: 0,
    prepare: () => showView("projects"),
    title: "Welcome to Lattice",
    text: "Let’s walk through Lattice with a practice project about bean plants and sunlight. Your own projects aren’t touched, and the AI’s answers are written in advance, so nothing is sent anywhere. It takes about three minutes.",
    nextLabel: "Start the tour",
    keys: "Press <kbd>Esc</kbd> at any time to leave the tour."
  },

  // ---------- Set up a project ----------
  {
    chapter: 1,
    prepare: async ctx => { if (!shown("#onboarding-view")) { showView("projects"); ctx.click(".new-project-cta"); await ctx.wait(300); } },
    target: obSection,
    pointing: false,
    allow: [".ob-footer"],
    title: "A question and your best guess",
    text: "Every project is one question you want to answer, plus your hypothesis: what you currently expect. Ours is simple: more sun means taller beans, and pot colour doesn’t matter. Lattice reads every piece of evidence against it.",
    enter: async ctx => {
      if (obStep(1)) {
        await ctx.type("#ob-name", practice.name);
        ctx.click(`#ob-colours [data-colour="${practice.colour}"]`);
        ctx.click("#ob-next");
      }
      await ctx.type("#ob-question", practice.question);
      await ctx.type("#ob-hypothesis", practice.hypothesis);
    },
    action: ctx => ctx.click("#ob-next"),
    until: () => obStep(3)
  },
  {
    chapter: 1,
    target: '[data-ob-section="3"]',
    pointing: false,
    allow: [".ob-footer"],
    title: "Add work you’ve already done",
    text: "Got notes from an experiment? Add them here. These are from a small one: a bean on a sunny windowsill and a bean in a dark cupboard. Lattice tags them as My experiment, so they stay separate from published sources.",
    enter: async ctx => {
      await ctx.type("#ob-work-label", practice.experiment.label);
      await ctx.type("#ob-work-text", practice.experiment.text);
      if (!$("#ob-work-list li")) ctx.click("#ob-add-text");
    },
    action: ctx => ctx.click("#ob-next"),
    until: () => obStep(4)
  },
  {
    chapter: 1,
    target: '[data-ob-section="4"]',
    pointing: false,
    allow: [".ob-footer"],
    title: "See where your data goes, then create",
    text: "Lattice spells out what stays on your device and what is sent to the AI before anything is created. Tick the box once you’ve read it, then create the project. In this practice run, nothing is sent.",
    action: ctx => { if (!$("#ob-ack").checked) ctx.click("#ob-ack"); ctx.click("#ob-submit"); },
    until: () => shown("#workspace") && !shown("#onboarding-view")
  },

  // ---------- Review cards ----------
  {
    chapter: 2,
    ...deck,
    title: "Check each card",
    text: "Lattice splits your hypothesis into guesses you can test one at a time, and pulls the findings from your notes. Each card is one claim with its quote, checked word for word against the source. Nothing joins your project until you accept it. Accept them all for now.",
    keys: "In the deck: <kbd>→</kbd> accept, <kbd>←</kbd> reject.",
    wait: true,
    busy: "Reading your notes and splitting your hypothesis…",
    ready: cardsIn(4),
    action: acceptAll,
    until: cardsAccepted
  },

  // ---------- Add evidence ----------
  {
    chapter: 3,
    prepare: () => { if (!shown("#evidence-drawer")) openDrawer(); },
    target: "#link-panel",
    title: "Add outside evidence",
    text: "Add evidence (top of the project) brings in what others have found. Paste a link or a DOI and Lattice reads the page or PDF for you. This made-up study grew 60 bean seedlings in different amounts of light.",
    enter: ctx => ctx.type("#source-input", practice.link),
    action: ctx => ctx.click("#analyze-button"),
    until: () => !shown("#evidence-drawer")
  },
  {
    chapter: 3,
    prepare: ctx => { if (!shown("#evidence-drawer")) openDrawer(); ctx.click('.source-tab[data-tab="text"]'); },
    target: "#evidence-drawer .drawer-panel",
    pointing: false,
    title: "Or paste text",
    text: "You can also upload a file or paste text, and say whether it’s an outside source or your own experiment. Here’s a short reading on why seedlings stretch in the dark. Browsing in Chrome? The Lattice extension saves any passage you select.",
    enter: async ctx => { $("#evidence-origin").value = "external"; await ctx.type("#source-text", practice.reading.text); },
    action: ctx => ctx.click("#text-button"),
    until: () => !shown("#evidence-drawer")
  },
  {
    chapter: 3,
    ...deck,
    title: "Accept the new cards",
    text: "Both sources are read one after the other while you keep working, and every card links back to where it came from. Five new cards: three from the study and two from the reading. Accept them all.",
    wait: true,
    busy: "Extracting cards…",
    ready: ctx => {
      const arrived = cardsIn(5)(ctx);
      if (arrived && !ctx.mem.marked) { ctx.mark("evidence"); ctx.mem.marked = true; }
      return arrived;
    },
    action: acceptAll,
    until: cardsAccepted
  },

  // ---------- Explore the idea map ----------
  {
    chapter: 4,
    prepare: () => showTab("web"),
    target: "#web-canvas",
    pointing: false,
    title: "Lattice connects your ideas",
    text: "Each idea is compared with your guesses (the dark cards) and with similar ideas from other sources. The AI decides whether one supports, contradicts, refines, repeats or explains the other, and the legend above shows which line is which.",
    wait: true,
    busy: "Connecting your ideas…",
    until: ctx => ctx.settled("evidence")
  },
  {
    chapter: 4,
    prepare: async ctx => { ctx.click("#web-fit"); await ctx.wait(500); },
    target: () => webCard(claims.e1),
    title: "Every card shows where it came from",
    text: "A green dot is your own experiment and a violet dot is an outside source. This is your cupboard bean. Click a card to read its quote and see why each line was drawn. Drag to pan and scroll to zoom.",
    action: () => { const card = webCard(claims.e1); if (card) select(card.__data__.id, true); },
    until: () => shown("#web-side")
  },
  {
    chapter: 4,
    prepare: () => { select(null); setAttentionOpen(true); },
    target: "#web-attention",
    pointing: false,
    title: "Disagreements are where you learn",
    text: "Attention collects what needs a closer look. Your cupboard bean grew taller than the windowsill bean, which disagrees with the study. And nothing tests the pot colour guess yet."
  },

  // ---------- Insights and the AI read ----------
  {
    chapter: 5,
    prepare: () => { setAttentionOpen(false); select(null); showTab("insights"); },
    target: "#ai-open",
    title: "Insights, and an AI read",
    text: "Insights lays out the evidence for and against each guess, where sources clash, and what’s missing, from your cards alone. For a written summary, ask for an AI read.",
    action: ctx => ctx.click("#ai-open"),
    until: () => $("#ai-dialog").open
  },
  {
    chapter: 5,
    target: "#ai-dialog .ai-consent",
    anchor: "#ai-dialog",
    side: "right",
    allow: ["#ai-dialog"],
    title: "It asks first",
    text: "The read uses only your cards and the connections Lattice found, and it always asks before sending anything. Tick the box and run it. Here the read is written in advance.",
    action: ctx => { if (!$("#ai-consent").checked) ctx.click("#ai-consent"); ctx.click("#ai-analyze-button"); },
    until: ctx => shown("#ins-loading") || Boolean(ctx.project().aiAnalysis?.overview)
  },
  {
    chapter: 5,
    target: "#ai-dialog",
    pointing: false,
    allow: ["#ai-dialog"],
    title: "The AI reads your web",
    text: "It looks at each guess, the evidence for and against it, and the connections between them. A real read can take a minute; this one is quicker.",
    wait: true,
    busy: "Reading your web…",
    until: ctx => Boolean(ctx.project().aiAnalysis?.overview) && !shown("#ins-loading")
  },
  {
    chapter: 5,
    target: "#ins-guesses",
    pointing: false,
    title: "Read the AI’s verdict",
    text: "Each guess now has a verdict that cites its cards, with next steps. The first is mixed: plants in the dark do grow taller, but pale and weak. Below, it explains why sources clash and lists what’s untested."
  },

  // ---------- Update your hypothesis ----------
  {
    chapter: 6,
    prepare: ctx => { showTab("history"); ctx.mark("revision"); },
    target: "#workspace .brief-panel",
    pointing: false,
    allow: ["#record-version"],
    title: "Change your mind, on the record",
    text: "Height alone was the wrong measure, so let’s update the hypothesis: more sun means healthier, sturdier plants. Recording keeps a dated version with your note, and Lattice splits the new hypothesis into fresh guesses.",
    enter: async ctx => {
      await ctx.type("#working-hypothesis", practice.revised, { replace: true });
      $(".record-context").open = true;
      await ctx.type("#version-note", practice.revisionNote);
    },
    busy: "Splitting your hypothesis…",
    nextLabel: "Record this version",
    action: ctx => ctx.click("#record-version"),
    until: ctx => ctx.deckOpen() && ctx.pending() >= 3
  },
  {
    chapter: 6,
    ...deck,
    title: "Review the new guesses",
    text: "Three guesses this time. The old ones stay in your version history, which shows what changed word by word, but they leave the map. Accept the new ones.",
    action: acceptAll,
    until: deckDone
  },
  {
    chapter: 6,
    prepare: () => showTab("web"),
    target: "#web-canvas",
    pointing: false,
    title: "The map updates itself",
    text: "Lattice checks your evidence against the new guesses. Before, the cupboard bean fought your hypothesis. Now it supports one of its guesses: the disagreement turned into a better idea.",
    wait: true,
    busy: "Connecting your ideas…",
    ready: ctx => ctx.settled("revision")
  },

  // ---------- Find more ----------
  {
    chapter: 7,
    prepare: () => showView("research"),
    target: "#research-results",
    pointing: false,
    allow: ["#research-view"],
    title: "Find what to read next",
    text: "Research suggests papers from your hypothesis and sources, and turns your gaps into topics to search. The + button brings a paper into the project. These practice papers are made up.",
    wait: true,
    busy: "Finding papers…",
    ready: () => Boolean($("#research-results .research-paper"))
  },

  // ---------- Finish ----------
  {
    chapter: 8,
    final: true,
    title: "That’s the whole loop",
    text: "A question and a guess, evidence checked against its quotes, a map of how ideas relate, an AI read, and a better hypothesis. Sign in from the person icon to sync across devices, export a report from the project header, and replay this tour from the ? button or the menu.",
    nextLabel: "Start my own project",
    altLabel: "Keep exploring",
    skipLabel: false
  }
];
