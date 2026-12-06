// The guided tour's engine, and the ways into it: a first-run offer, "Take the tour" in the menu and on the How it
// works page, and the landing page. The tour itself runs at /?tutorial=1 (see sandbox.js); this module walks
// through steps.js there, moving the overlay from element to element and doing each step's action on Next.
import { tutorialMode, tourSeen, markTourSeen, launchTour, leaveTour, takeNewProjectRequest, hasTutorialLeftovers, clearTutorialStore } from "./mode.js";
import { createOverlay, reducedMotion } from "./overlay.js";
import { steps, chapters } from "./steps.js";
import { onPipelineChange, pipelineStatus } from "../pipeline.js";
import { workspace, currentProject } from "../state.js";
import { pendingCards } from "../review.js";
import { openOnboarding } from "../onboarding.js";
import { toast } from "../util.js";

const STEP_TIMEOUT = 20000; // background work that takes longer than this lets the user carry on anyway
const resolveTarget = target => typeof target === "function" ? target() : target ? document.querySelector(target) : null;
const appShell = () => document.querySelector(".app-shell");

export function initTutorial() {
  document.querySelectorAll("[data-tour-launch]").forEach(button => button.addEventListener("click", launchTour));
  if (tutorialMode) { runTour(); return; }
  if (hasTutorialLeftovers()) clearTutorialStore();
  if (takeNewProjectRequest()) { openOnboarding("create"); return; }
  if (!tourSeen() && !workspace.projects.length) offerTour();
}

// ---------- First visit ----------

function offerTour() {
  const done = () => { markTourSeen(); removeEventListener("keydown", onKey, true); appShell().inert = false; overlay.destroy(); };
  const onKey = event => { if (event.key === "Escape") { event.preventDefault(); decline(); } };
  const decline = () => { done(); toast("You can take the tour any time: choose Take the tour in the menu, or on the How it works page."); };
  const overlay = createOverlay({ onNext: () => { done(); launchTour(); }, onSkip: decline, onExit: decline });
  overlay.show({
    title: "New to Lattice?",
    text: "Take a three-minute guided tour with a practice project. You’ll see every step, from setting up a question to the AI’s read of your evidence. Nothing in it touches your own work.",
    nextLabel: "Take the tour",
    skipLabel: "Not now"
  });
  appShell().inert = true;
  addEventListener("keydown", onKey, true);
  requestAnimationFrame(() => overlay.focus());
}

// ---------- The tour ----------

function runTour() {
  let index = -1;
  let token = 0; // bumped on every step change, so work from an earlier step stops
  let active = true;
  let busy = false;
  let released = false; // a waiting step's work is ready, so Next works
  let entering = null;
  let synthetic = false; // set while the tour itself clicks something
  let poll = 0;
  const pipeline = { done: 0, busy: 0 };
  const marks = {};

  onPipelineChange(() => {
    const state = pipelineStatus().state;
    if (state === "done") pipeline.done = performance.now();
    else if (state === "embedding" || state === "relating") pipeline.busy = performance.now();
  });

  const ctx = {
    mem: {},
    fast: false,
    project: () => currentProject(),
    pending: () => currentProject() ? pendingCards(currentProject()).length : 0,
    deckOpen: () => !document.querySelector("#review-deck").classList.contains("hidden"),
    importsIdle: () => !document.querySelector("#import-queue .queue-item.running, #import-queue .queue-item.queued"),
    mark: name => { marks[name] = performance.now(); },
    // The relationship pipeline has done real work since the mark, finished it, and been quiet long enough that no
    // follow-up run is due. (Runs with nothing to do also report "done", so a busy spell after the mark is required.)
    settled: name => pipeline.busy > (marks[name] || 0) && pipeline.done >= pipeline.busy && pipelineStatus().state === "done" && performance.now() - pipeline.done > 1700,
    click(target) {
      const element = resolveTarget(target);
      if (!element) return;
      synthetic = true;
      try { element.click(); } finally { synthetic = false; }
    },
    wait(ms) {
      const mine = token;
      return new Promise(resolve => setTimeout(resolve, ctx.fast || mine !== token ? 0 : ms));
    },
    // Types into a field the way a person would, firing input events so the app saves and reacts as usual.
    async type(target, text, { replace = true } = {}) {
      const field = resolveTarget(target);
      if (!field) return;
      const mine = token;
      const start = replace ? "" : field.value;
      const words = text.length > 70;
      const pieces = words ? text.match(/\S+\s*/g) || [text] : Array.from(text);
      const set = value => { field.value = value; field.dispatchEvent(new Event("input", { bubbles: true })); };
      if (reducedMotion()) { set(start + text); return; }
      let value = start;
      for (const piece of pieces) {
        if (mine !== token) return;
        if (ctx.fast) { set(start + text); return; }
        value += piece;
        set(value);
        await new Promise(resolve => setTimeout(resolve, words ? 40 : 24));
      }
    }
  };

  const overlay = createOverlay({
    onNext: () => next(),
    onAlt: () => explore(),
    onSkip: () => (steps[index]?.final ? explore() : leaveTour()),
    onExit: () => leaveTour()
  });
  overlay.banner(true);

  function allowedFor(step) {
    if (step.allow === "*") return "*";
    if (!step.target) return [];
    return [...(step.allow || []).map(selector => document.querySelector(selector)), resolveTarget(step.target)].filter(Boolean);
  }

  async function show(nextIndex) {
    const mine = ++token;
    clearInterval(poll);
    index = nextIndex;
    busy = false;
    released = false;
    const step = steps[index];
    ctx.mem = {};
    ctx.fast = false;
    if (step.prepare) await step.prepare(ctx);
    if (mine !== token) return;
    // Centred steps act like a dialog: the page behind can't be reached until the user chooses.
    appShell().inert = !step.target;
    const target = step.target ? () => resolveTarget(step.target) : null;
    const element = target?.();
    if (element) {
      const rect = element.getBoundingClientRect();
      if (rect.top < 60 || rect.bottom > innerHeight - 40) element.scrollIntoView({ block: rect.height > innerHeight * 0.6 ? "start" : "center", behavior: reducedMotion() ? "auto" : "smooth" });
    }
    const total = steps.length;
    overlay.show({
      target,
      anchor: step.anchor ? () => resolveTarget(step.anchor) : null,
      side: step.side,
      pointing: step.pointing,
      chapter: step.chapter ? chapters[step.chapter] : "",
      step: index ? `${index + 1} / ${total}` : "",
      title: step.title,
      text: step.text,
      progress: index ? index / (total - 1) : null,
      nextLabel: step.nextLabel || (index === total - 2 ? "Finish" : "Next"),
      altLabel: step.altLabel,
      skipLabel: step.skipLabel,
      keys: step.keys
    });
    requestAnimationFrame(() => { if (mine === token) overlay.focus(); });
    if (step.wait) overlay.waiting(true, step.busy || "One moment…");
    entering = step.enter ? Promise.resolve(step.enter(ctx)).catch(error => console.warn("Tour step:", error)) : null;
    const started = performance.now();
    const holds = test => { try { return Boolean(test?.(ctx)); } catch { return false; } };
    poll = setInterval(() => {
      if (mine !== token || busy) return;
      // A waiting step lets Next through once its work is ready (or has run too long, so the user can carry on).
      if (step.wait && !released && ((step.ready ? holds(step.ready) : step.stay && holds(step.until)) || performance.now() - started > STEP_TIMEOUT)) {
        released = true;
        overlay.waiting(false);
      }
      if (!(step.wait && step.stay) && holds(step.until)) advance(true);
    }, 200);
  }

  function advance(celebrate) {
    clearInterval(poll);
    if (celebrate && steps[index].target) overlay.success();
    token += 1; // nothing from this step may act any more
    const after = token;
    setTimeout(() => { if (after === token && active) show(index + 1); }, celebrate && !reducedMotion() ? 650 : 0);
  }

  async function next() {
    const step = steps[index];
    if (busy || !step || (step.wait && !released)) return;
    if (step.final) { leaveTour({ newProject: true }); return; }
    const mine = token;
    busy = true;
    ctx.fast = true;
    overlay.finishTyping();
    try {
      if (entering) await entering;
      if (mine !== token) return;
      if (step.action) await step.action(ctx);
      if (mine !== token) return;
      // After its action, a step waits for the result (cards accepted, dialog open…) before moving on. A waiting step
      // without `ready` is already past its work, or timed out, by the time Next works.
      if (step.until && (!step.wait || step.ready) && !step.until(ctx)) {
        overlay.waiting(true, step.busy || "One moment…");
        const started = performance.now();
        while (mine === token && !step.until(ctx) && performance.now() - started < STEP_TIMEOUT) await new Promise(resolve => setTimeout(resolve, 150));
      }
      if (mine === token) advance(false);
    } finally {
      if (mine === token) busy = false;
    }
  }

  // The tour is over, but the practice project stays open to play with (the banner offers the way out).
  function explore() {
    active = false;
    token += 1;
    clearInterval(poll);
    appShell().inert = false;
    overlay.hide();
    removeEventListener("keydown", onKey, true);
    for (const type of ["pointerdown", "mousedown", "click"]) removeEventListener(type, guard, true);
  }

  // Clicks outside the spotlight are held back, so the tour can't be knocked off course; a click on the target
  // either goes through (the tour notices the result) or, for an intercepted step, counts as Next.
  function guard(event) {
    if (!active || synthetic || overlay.contains(event.target)) return;
    const step = steps[index];
    if (!step) return;
    const allowed = allowedFor(step);
    if (allowed === "*") return;
    const inside = allowed.some(element => element.contains(event.target));
    const onTarget = step.target && resolveTarget(step.target)?.contains(event.target);
    if (inside && !(step.intercept && onTarget)) {
      if (event.type === "click" && onTarget && step.clickAdvances && !step.until) setTimeout(() => advance(true), 0);
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type !== "click") return;
    if (step.intercept && onTarget) advance(true);
    else overlay.nudge("Press Next to continue, or Skip tour to leave.");
  }

  function onKey(event) {
    if (event.key !== "Escape" || !active) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    leaveTour();
  }

  for (const type of ["pointerdown", "mousedown", "click"]) addEventListener(type, guard, true);
  addEventListener("keydown", onKey, true);
  show(0);
}
