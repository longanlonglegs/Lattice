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
const deckVisible = () => !$("#review-deck").classList.contains("hidden");
const deckDone = ctx => ctx.pending() === 0 && !ctx.deckOpen();
// The deck's Accept all button once cards are waiting; the import queue while they're still being read.
const deckOrQueue = () => (deckVisible() ? $("#review-deck .deck-all") : $("#import-queue"));
const deck = { target: deckOrQueue, anchor: "#review-deck .deck-panel", side: "right", allow: ["#review-deck .deck-actions"] };
const acceptAll = ctx => ctx.click("#review-deck .deck-all");
// For a step that waits for cards to arrive: they have arrived (remembered, since accepting them empties the deck).
const cardsIn = count => ctx => { if (!ctx.mem.arrived && ctx.pending() >= count && ctx.deckOpen() && ctx.importsIdle()) ctx.mem.arrived = true; return Boolean(ctx.mem.arrived); };
const cardsAccepted = ctx => Boolean(ctx.mem.arrived) && deckDone(ctx);

export const chapters = ["Welcome", "Set up a project", "Review cards", "Add evidence", "Idea map", "Insights", "Revise the hypothesis", "Research", "Report"];

export const steps = [
  // ---------- Welcome ----------
  {
    chapter: 0,
    prepare: () => showView("projects"),
    title: "Which seedling grew taller?",
    text: "Two bean seedlings received the same amount of water for three weeks. Choose a light condition to see the measured heights.",
    prediction: true,
    nextLabel: "Follow the evidence",
    altLabel: "Skip to setup",
    skipLabel: false,
    keys: "3-minute demo · Fictional data and simulated AI responses"
  },

  // ---------- Set up a project ----------
  {
    chapter: 1,
    prepare: async ctx => { if (!shown("#onboarding-view")) { showView("projects"); ctx.click(".new-project-cta"); await ctx.wait(300); } },
    target: '[data-ob-section="2"]',
    pointing: false,
    title: "Define the research question",
    text: "This project tests whether more sunlight increases seedling height. Record your working hypothesis so you can compare it with the evidence.",
    enter: async ctx => {
      await ctx.type("#ob-name", practice.name);
      ctx.click(`#ob-colours [data-colour="${practice.colour}"]`);
      await ctx.type("#ob-question", practice.question);
      await ctx.type("#ob-hypothesis", practice.hypothesis);
    }
  },
  {
    chapter: 1,
    prepare: () => { $('[data-ob-section="3"]').open = true; },
    target: '[data-ob-section="3"]',
    pointing: false,
    title: "Add your lab observations",
    text: "The lab notes compare seedlings grown on a windowsill and in darkness. Lattice keeps your observations separate from published findings.",
    enter: async ctx => {
      await ctx.type("#ob-work-label", practice.experiment.label);
      await ctx.type("#ob-work-text", practice.experiment.text);
      if (!$("#ob-work-list li")) ctx.click("#ob-add-text");
    }
  },
  {
    chapter: 1,
    target: '[data-ob-section="4"]',
    pointing: false,
    allow: [".ob-footer"],
    title: "Review how Lattice uses your data",
    text: "Check what stays on your device and what Lattice sends to OpenAI. Select the checkbox and create the project. This demo sends no data to OpenAI.",
    action: ctx => { if (!$("#ob-ack").checked) ctx.click("#ob-ack"); ctx.click("#ob-submit"); },
    until: () => shown("#workspace") && !shown("#onboarding-view")
  },

  // ---------- Review cards ----------
  {
    chapter: 2,
    ...deck,
    title: "Verify the claims",
    text: "Review the two predictions and two observations. Lattice checks each quoted passage word for word against the source. Accept all four cards for this demo.",
    keys: "<kbd>→</kbd> Accept card · <kbd>←</kbd> Reject card",
    wait: true,
    busy: "Preparing predictions and observations…",
    ready: cardsIn(4),
    action: acceptAll,
    until: cardsAccepted
  },

  // ---------- Add evidence ----------
  {
    chapter: 3,
    prepare: () => { if (!shown("#evidence-drawer")) openDrawer(); },
    target: "#link-panel",
    title: "Import a study",
    text: "In Add evidence, enter a link or DOI. This fictional study compares 60 bean seedlings grown under three light levels for four weeks.",
    enter: ctx => ctx.type("#source-input", practice.link),
    action: ctx => ctx.click("#analyze-button"),
    until: () => !shown("#evidence-drawer")
  },
  {
    chapter: 3,
    prepare: ctx => { if (!shown("#evidence-drawer")) openDrawer(); ctx.click('.source-tab[data-tab="text"]'); },
    target: "#evidence-drawer .drawer-panel",
    pointing: false,
    title: "Add a source passage",
    text: "Paste text or upload a file and identify it as an external source or your own experiment. This fictional reading explains why seedlings stretch in darkness.",
    enter: async ctx => { $("#evidence-origin").value = "external"; await ctx.type("#source-text", practice.reading.text); },
    action: ctx => ctx.click("#text-button"),
    until: () => !shown("#evidence-drawer")
  },
  {
    chapter: 3,
    ...deck,
    title: "Review the imported findings",
    text: "Each card links to its source. Review and accept all five findings, three from the study and two from the reading.",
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
    title: "Map the evidence",
    text: "Dark cards show the predictions in your hypothesis. Lines show how the AI links each finding to a prediction or another finding. Open Layers to inspect or filter those links.",
    wait: true,
    busy: "Connecting your ideas…",
    until: ctx => ctx.settled("evidence")
  },
  {
    chapter: 4,
    prepare: async ctx => { ctx.click("#web-fit"); await ctx.wait(500); },
    target: () => webCard(claims.e1),
    title: "Trace a finding to its source",
    text: "Green marks your experiments and violet marks external sources. Open this observation to check the original passage and the reasoning behind each connection.",
    action: () => { const card = webCard(claims.e1); if (card) select(card.__data__.id, true); },
    until: () => shown("#web-side")
  },
  {
    chapter: 4,
    prepare: () => { select(null); setAttentionOpen(true); },
    target: "#web-attention",
    pointing: false,
    title: "Identify conflicts and gaps",
    text: "Attention flags a discrepancy. The seedling in darkness grew taller in the lab, while the study found greater height in full sun. Neither source tested pot colour."
  },

  // ---------- Insights and the AI read ----------
  {
    chapter: 5,
    prepare: () => { setAttentionOpen(false); select(null); showTab("insights"); },
    target: "#ai-open",
    title: "Compare the evidence",
    text: "Insights groups supporting and conflicting findings for each prediction and flags gaps. Select Run AI read for a summary with citations.",
    action: ctx => ctx.click("#ai-open"),
    until: () => $("#ai-dialog").open
  },
  {
    chapter: 5,
    target: "#ai-dialog .ai-consent",
    anchor: "#ai-dialog",
    side: "right",
    allow: ["#ai-dialog"],
    title: "Review the data request",
    text: "Check which project details the AI read uses, then confirm and run it. This demo uses a prewritten response and sends nothing to OpenAI.",
    action: ctx => { if (!$("#ai-consent").checked) ctx.click("#ai-consent"); ctx.click("#ai-analyze-button"); },
    until: ctx => shown("#ins-loading") || Boolean(ctx.project().aiAnalysis?.overview)
  },
  {
    chapter: 5,
    target: "#ai-dialog",
    pointing: false,
    allow: ["#ai-dialog"],
    title: "Assess each prediction",
    text: "The AI read compares each prediction with the evidence and identifies conflicting findings. A live analysis can take about a minute.",
    wait: true,
    busy: "Comparing findings…",
    until: ctx => Boolean(ctx.project().aiAnalysis?.overview) && !shown("#ins-loading")
  },
  {
    chapter: 5,
    target: "#ins-guesses",
    pointing: false,
    title: "Check the cited evidence",
    text: "The evidence on height is mixed. The seedling in darkness grew taller but had a weak stem. Check the citations and suggested measurements before revising the hypothesis."
  },

  // ---------- Update your hypothesis ----------
  {
    chapter: 6,
    prepare: ctx => { showTab("history"); ctx.mark("revision"); },
    target: "#workspace .brief-panel",
    pointing: false,
    allow: ["#record-version"],
    title: "Record a revised hypothesis",
    text: "The revised hypothesis separates early height gain from plant health. Record a dated version with a note explaining why the measures changed.",
    enter: async ctx => {
      await ctx.type("#working-hypothesis", practice.revised, { replace: true });
      $(".record-context").open = true;
      await ctx.type("#version-note", practice.revisionNote);
    },
    busy: "Identifying testable predictions…",
    nextLabel: "Record this version",
    action: ctx => ctx.click("#record-version"),
    until: ctx => ctx.deckOpen() && ctx.pending() >= 3
  },
  {
    chapter: 6,
    ...deck,
    title: "Review the revised predictions",
    text: "Accept the three new predictions. The map uses the latest version, and the version history preserves the original wording and shows each change.",
    action: acceptAll,
    until: deckDone
  },
  {
    chapter: 6,
    prepare: () => showTab("web"),
    target: "#web-canvas",
    pointing: false,
    title: "Reassess the same observation",
    text: "The taller seedling in darkness challenged the original prediction. It supports the revised prediction that seedlings stretch early in low light.",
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
    title: "Find relevant papers",
    text: "Research suggests papers and search topics based on your hypothesis, sources and gaps. Use + to add a paper to the project. All papers here are fictional.",
    wait: true,
    busy: "Finding papers…",
    ready: () => Boolean($("#research-results .research-paper"))
  },

  // ---------- Finish ----------
  {
    chapter: 8,
    prepare: () => showView("report"),
    target: "#report-view",
    pointing: false,
    title: "Prepare a cited report",
    text: "Check the references for each finding, write your methods and conclusion, then print or download the report. All sources in this demo are fictional."
  },
  {
    chapter: 8,
    final: true,
    title: "Ready for your own question?",
    text: "Start a new project with a research question, then add a paper or your lab notes. The fictional demo data stays separate from your work.",
    nextLabel: "Start my own project",
    altLabel: "Keep exploring",
    skipLabel: false
  }
];
