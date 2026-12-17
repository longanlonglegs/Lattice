// The tour's overlay: a spotlight that dims the page around the element being explained, a breathing blue ring
// around it, a ghost cursor that glides over and taps it, and a guide card that follows it.
// Modelled on the grammy_overlay_Test prototype and restyled in Lattice's tokens: white floating chrome, ink text,
// the one blue for focus and the primary action. It lives in a Shadow DOM so the app's styles can't reach in, and the
// layer itself ignores the pointer, so the element in the spotlight stays clickable.
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const CSS = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
.root {
  position: fixed; inset: 0; pointer-events: none;
  font: 400 var(--type-body, 14px)/1.5 var(--font-ui); color: var(--ink);
  -webkit-font-smoothing: antialiased;
  --scrim-tour: color-mix(in srgb, var(--ink) 46%, transparent);
}
button { font: inherit; color: inherit; cursor: pointer; }
.sr { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* ---------- veil (no target) and spotlight (a target) ---------- */
.veil { position: absolute; inset: 0; background: var(--scrim-tour); opacity: 0; transition: opacity .45s ease; }
.root.active:not(.has-target) .veil { opacity: 1; pointer-events: auto; }
.veil::before {
  content:""; position:absolute; inset:0; opacity:0; transition:opacity .24s ease-out;
  background: #fdfbf4 url(/docs/images/research-valley.jpg) center bottom / max(100%, 970px) auto no-repeat;
}
.root.centered .veil, .root.centered .veil::before { opacity:1; transition:none; }
.spot {
  position: absolute; left: 0; top: 0; border-radius: var(--radius-lg);
  box-shadow: 0 0 0 200vmax var(--scrim-tour);
  opacity: 0; transition: opacity .5s ease; will-change: transform;
}
.root.active.has-target:not(.lost) .spot { opacity: 1; }

/* ---------- ring ---------- */
.ring { position: absolute; left: 0; top: 0; opacity: 0; transition: opacity .35s ease; will-change: transform; }
.root.active.has-target:not(.lost) .ring { opacity: 1; }
.ring-inner { position: absolute; inset: 0; border-radius: inherit; animation: breathe 3s ease-in-out infinite; }
.halo { position: absolute; inset: 0; border-radius: inherit; box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 22%, transparent), 0 0 22px 2px color-mix(in srgb, var(--accent) 35%, transparent); }
.border {
  position: absolute; inset: 0; border-radius: inherit; padding: 2px; overflow: hidden;
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
}
.border::before {
  content: ""; position: absolute; left: 50%; top: 50%;
  width: var(--d, 200px); height: var(--d, 200px); margin: calc(var(--d, 200px) / -2) 0 0 calc(var(--d, 200px) / -2);
  background: conic-gradient(from 0deg, var(--accent), var(--accent-soft), var(--card), var(--accent-soft), var(--accent) 50%, var(--accent-strong), var(--accent));
  animation: spin 4.5s linear infinite;
}
.pulse { position: absolute; inset: 0; border-radius: var(--pr, 12px); border: 2px solid var(--accent-line-strong); opacity: 0; animation: ripple 2.8s cubic-bezier(.2, .7, .3, 1) infinite; }
.pulse.p2 { animation-delay: 1.4s; border-color: var(--accent-soft); }
.root.success .ring-inner { animation: pop .7s cubic-bezier(.2, .9, .3, 1) forwards; }
.root.success .pulse { display: none; }

/* ---------- ghost cursor ---------- */
.cursor {
  position: absolute; left: 0; top: 0; width: 26px; height: 30px; transform-origin: 3px 2px;
  opacity: 0; transition: opacity .45s ease; filter: drop-shadow(0 4px 8px color-mix(in srgb, var(--ink) 35%, transparent)); will-change: transform;
}
.root.active.has-target.pointing:not(.lost):not(.success) .cursor { opacity: 1; }
.cursor-inner { transform-origin: 3px 2px; }
.cursor path { fill: var(--accent-strong); stroke: var(--card); }
.cursor.tap .cursor-inner { animation: tap 2s ease-in-out infinite; }
.tap-ring { position: absolute; left: 3px; top: 2px; width: 30px; height: 30px; margin: -15px 0 0 -15px; border-radius: 50%; border: 2px solid var(--accent); opacity: 0; }
.cursor.tap .tap-ring { animation: tapring 2s ease-out infinite; }

/* ---------- guide card ---------- */
.bubble { position: absolute; left: 0; top: 0; width: 340px; max-width: calc(100vw - 28px); will-change: transform; }
.bubble-pop { opacity: 0; transform: scale(.96) translateY(6px); transition: opacity .25s ease, transform .35s cubic-bezier(.16, 1, .3, 1); }
.bubble.show { pointer-events: auto; }
.bubble.show .bubble-pop { opacity: 1; transform: none; }
.bubble.nudge .bubble-pop { animation: nudge .45s ease; }
.card {
  position: relative; padding: 16px 16px 14px; border-radius: var(--radius-lg);
  background: var(--card); border: 1px solid var(--line); box-shadow: var(--shadow-overlay);
}
.card:focus { outline: none; }
.card:focus-visible:not(:has(.prediction:not([hidden]))) { outline: 2px solid var(--accent); outline-offset: 2px; }
.b-head { display: flex; align-items: center; gap: 8px; }
.mark { flex: none; width: 24px; height: 24px; border-radius: var(--radius-sm); display: grid; place-items: center; background: var(--ink); color: var(--card); }
.mark svg { width: 18px; height: 18px; }
.mark .node { fill: var(--accent-soft); transform-origin: 21.5px 10px; transition: fill .3s; }
.b-name { font-weight: 600; color: var(--ink-soft); }
.b-step { font: 500 var(--type-caption, 12px)/1.4 var(--font-mono); font-variant-numeric: tabular-nums; padding: 2px 8px; border-radius: var(--radius-pill); background: var(--sunken); color: var(--muted-strong); }
.b-step:empty { display: none; }
.b-close {
  margin-left: auto; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--radius-sm);
  display: grid; place-items: center; background: transparent; color: var(--muted-strong); transition: background .12s, color .12s;
}
.b-close:hover { background: var(--sunken); color: var(--ink); }
.b-close:focus-visible, .btn:focus-visible, .link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.b-close svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
.b-chapter { margin: 10px 0 0; font-size: var(--type-caption, 12px); color: var(--muted); }
.b-chapter:empty { display: none; }
.b-title { margin: 4px 0 0; font-size: var(--type-heading, 16px); font-weight: 600; line-height: 1.3; color: var(--ink); }
.b-text { position: relative; margin: 6px 0 0; color: var(--ink-body); }
.b-ghost { visibility: hidden; }
.b-typed { position: absolute; inset: 0; }
.b-wait { display: flex; align-items: center; gap: 8px; margin: 10px 0 0; padding: 8px 10px; border-radius: var(--radius-md); background: var(--raised); color: var(--muted-strong); font-size: var(--type-caption, 12px); }
.b-wait svg { flex: none; width: 14px; height: 14px; fill: none; stroke: var(--accent); stroke-width: 1.8; stroke-linecap: round; animation: spin .8s linear infinite; }
.b-progress { height: 3px; margin: 14px 0 0; border-radius: var(--radius-pill); background: var(--track); overflow: hidden; }
.b-progress i { display: block; height: 100%; width: 0; background: var(--sage-bright); border-radius: inherit; transition: width .5s ease; }
.b-actions { display: flex; align-items: center; gap: 8px; margin-top: 12px; }
.b-actions .spacer { flex: 1; }
.btn {
  border: 1px solid transparent; border-radius: var(--radius-sm); padding: 7px 13px;
  font-size: var(--type-body, 14px); font-weight: 600; line-height: 1.2; transition: background .12s, border-color .12s, opacity .12s;
}
.btn.primary { background: var(--accent-strong); color: var(--on-accent); }
.btn.primary:hover { background: var(--accent-rust); }
.btn.primary[aria-disabled="true"] { opacity: .45; cursor: default; }
.btn.ghost { background: var(--field); border-color: var(--line-strong); color: var(--ink-soft); font-weight: 500; }
.btn.ghost:hover { background: var(--raised); border-color: var(--line-bold); }
.link { border: 0; padding: 4px 2px; background: none; color: var(--muted-strong); font-weight: 500; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--line-bold); }
.link:hover { color: var(--ink); }
.b-keys { margin: 10px 0 0; font-size: var(--type-caption, 12px); color: var(--muted); }
.b-keys:empty { display: none; }
kbd { font: 500 var(--type-caption, 12px) var(--font-mono); padding: 1px 5px; border: 1px solid var(--line-strong); border-bottom-width: 2px; border-radius: var(--radius-xs); background: var(--field); color: var(--ink-soft); }
.root.centered .bubble { width: 446px; }
.root.centered .card { padding: clamp(16px, 4vw, 24px); border-radius: 18px; max-height: calc(100dvh - 32px); overflow-y: auto; }
.root.centered .b-title { margin-top: 20px; font-size: clamp(22px, 5vw, 27px); line-height: 1.18; letter-spacing: -.035em; }
.root.centered .b-text { margin-top: 10px; text-wrap: pretty; }
.root.centered .b-actions { margin-top: 20px; flex-wrap: wrap; }
.root.centered .btn { min-height: 40px; }
.root.centered .b-keys { margin-top: 14px; text-align: center; }
.root.centered .banner { display: none; }
.prediction { margin-top: 18px; display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; }
.prediction button {
  display: grid; justify-items: center; gap: 4px; padding: 10px 4px;
  background: var(--accent-tint); border: 1px solid var(--accent-line); border-radius: 12px;
  font-size: 13px; font-weight: 550; color: var(--ink); font-variant-numeric: tabular-nums;
}
.prediction button:last-child { background: var(--raised); border-color: var(--line); }
.prediction button:is(:hover,:focus-visible,[aria-pressed=true]) { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.prediction svg { width: 100%; height: clamp(65px, 13vh, 112px); }
.prediction .seedling { transform-origin: 70px 88px; }
.prediction.revealed .seedling { transform: scaleY(1.3); }
.prediction.revealed button:last-child .seedling { transform: scaleY(1.73); color: #948235; }
@media (prefers-reduced-motion: no-preference) {
  .prediction .seedling { transition: transform .48s cubic-bezier(.22,.75,.18,1), color .4s; }
  .root.centered .card { animation: arrive .32s cubic-bezier(.22,.75,.18,1); }
  @keyframes arrive { from { transform: translateY(10px); opacity: .35; } }
}

/* ---------- burst ---------- */
.fx { position: absolute; inset: 0; }
.spark { position: absolute; width: var(--s, 6px); height: var(--s, 6px); border-radius: 50%; margin: calc(var(--s, 6px) / -2) 0 0 calc(var(--s, 6px) / -2); background: var(--c); animation: spark .8s cubic-bezier(.15, .8, .3, 1) forwards; }
.shock { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; border: 2px solid var(--accent); animation: shock .7s ease-out forwards; }

/* ---------- practice banner ---------- */
.banner {
  position: absolute; left: 50%; top: 7px; transform: translateX(-50%); display: flex; align-items: center; gap: 10px; pointer-events: auto; white-space: nowrap;
  padding: 6px 6px 6px 12px; border-radius: var(--radius-lg); background: var(--card); border: 1px solid var(--line); box-shadow: var(--shadow-float);
  font-size: var(--type-caption, 12px); color: var(--ink-soft);
}
.banner i { width: 8px; height: 8px; border-radius: 50%; background: var(--notice); flex: none; }
.banner b { font-weight: 600; }
.banner .btn { padding: 5px 10px; font-size: var(--type-caption, 12px); }

@keyframes spin { to { transform: rotate(1turn); } }
@keyframes breathe { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.025); } }
@keyframes ripple { 0% { inset: 0; opacity: .9; } 100% { inset: -16px; opacity: 0; } }
@keyframes pop { 0% { transform: scale(1); opacity: 1; } 40% { transform: scale(1.1); opacity: 1; } 100% { transform: scale(1.3); opacity: 0; } }
@keyframes tap { 0%, 45%, 100% { transform: scale(1); } 55% { transform: scale(.82) translate(1px, 1px); } 68% { transform: scale(1.04); } 76% { transform: scale(1); } }
@keyframes tapring { 0%, 52% { transform: scale(.3); opacity: 0; } 57% { opacity: .9; } 100% { transform: scale(1.5); opacity: 0; } }
@keyframes nudge { 0%, 100% { transform: none; } 25% { transform: translateX(-6px); } 50% { transform: translateX(5px); } 75% { transform: translateX(-3px); } }
@keyframes spark { 0% { transform: translate(0, 0) scale(1); opacity: 1; } 100% { transform: translate(var(--dx), var(--dy)) scale(.2); opacity: 0; } }
@keyframes shock { from { transform: scale(.5); opacity: 1; } to { transform: scale(4.5); opacity: 0; border-width: 1px; } }

@media (prefers-reduced-motion: reduce) {
  .ring-inner, .pulse, .border::before, .cursor-inner, .tap-ring, .mark .node, .b-wait svg { animation: none !important; }
  .bubble-pop, .spot, .ring, .veil, .veil::before, .cursor, .b-progress i { transition: none !important; }
  .bubble.nudge .bubble-pop { animation: none; }
}
@media (max-width: 1240px) and (min-width: 641px) { .banner .more { display: none; } }
@media (max-width: 640px) {
  .root.centered .b-actions .spacer { display: none; }
  .root.centered .b-actions .btn { padding-inline: 8px; flex: 1 1 auto; }
  .root.centered .b-keys { font-size: 11px; }
  .banner { top: auto; bottom: 8px; white-space: normal; width: calc(100vw - 16px); }
  .banner span { flex: 1; }
}
`;

const MARK = `<svg viewBox="0 0 32 32" aria-hidden="true"><g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M11 7.5V24h12"/><path d="M11 15.5 21.5 10" opacity=".55"/></g><g fill="currentColor"><circle cx="11" cy="7.5" r="2.4"/><circle cx="11" cy="15.5" r="2.2"/><circle cx="11" cy="24" r="2.4"/><circle cx="23" cy="24" r="2.4"/></g><circle class="node" cx="21.5" cy="10" r="2.9"/></svg>`;
const CLOSE = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;
const SPIN = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5a6.5 6.5 0 1 1-6.5 6.5"/></svg>`;

// The practice notebook measures 18 cm and 24 cm. The two stems start level
// and grow to that same 3:4 ratio when the reader makes a prediction.
const plant = (place, height, light) => `
  <button type="button" data-height="${height}" aria-pressed="false">
    <svg viewBox="0 0 140 116" aria-hidden="true">
      ${light ? '<circle cx="106" cy="22" r="11" fill="#ff9d44"/><path d="M28 4v95M24 43h92M112 4v95" stroke="#ccd6fd" stroke-width="2" fill="none"/>'
        : '<path d="M27 100V7h86v93M35 100V15h70v85" stroke="#d6d8df" stroke-width="2" fill="none"/>'}
      <path d="M14 100h112" stroke="#a2a7ba" stroke-width="2" stroke-linecap="round"/>
      <g class="seedling" color="#26705c" fill="currentColor">
        <path d="M70 88Q67 71 71 57" stroke="currentColor" stroke-width="3" fill="none"/>
        <path d="M71 61Q71 43 91 44Q89 60 71 61M70 68Q54 68 47 52Q67 50 70 68M69 77Q75 63 88 66Q85 78 69 77"/>
      </g>
      <path d="M54 80h32l-4 20H58Z" fill="#ce4e27"/><rect x="51" y="77" width="38" height="7" rx="2" fill="#ff7743"/>
    </svg>
    <span>${place}<b></b></span>
  </button>`;

const HTML = `
<div class="root">
  <div class="veil"></div>
  <div class="spot"></div>
  <div class="ring"><div class="ring-inner"><div class="pulse"></div><div class="pulse p2"></div><div class="halo"></div><div class="border"></div></div></div>
  <div class="fx"></div>
  <div class="cursor" aria-hidden="true"><span class="tap-ring"></span><div class="cursor-inner"><svg width="26" height="30" viewBox="0 0 30 34"><path d="M3 2 L3 26.5 L9.4 20.6 L13.8 30.6 L18.6 28.5 L14.3 18.7 L23 18.4 Z" stroke-width="2.2" stroke-linejoin="round"/></svg></div></div>
  <div class="bubble"><div class="bubble-pop">
    <div class="card" role="dialog" aria-modal="false" aria-labelledby="tour-title" aria-describedby="tour-desc" tabindex="-1">
      <div class="b-head"><span class="mark">${MARK}</span><span class="b-name">Lattice guide</span><span class="b-step"></span><button class="b-close" type="button" aria-label="Skip tour">${CLOSE}</button></div>
      <p class="b-chapter"></p>
      <h2 class="b-title" id="tour-title"></h2>
      <p class="b-text" aria-hidden="true"><span class="b-ghost"></span><span class="b-typed"></span></p>
      <p class="sr" id="tour-desc"></p>
      <div class="prediction" role="group" aria-labelledby="tour-title" hidden>
        ${plant("Windowsill", 18, true)}${plant("Cupboard", 24, false)}
      </div>
      <p class="b-wait" role="status" hidden>${SPIN}<span></span></p>
      <div class="b-progress" aria-hidden="true"><i></i></div>
      <div class="b-actions"><button class="link b-skip" type="button"></button><span class="spacer"></span><button class="btn ghost b-alt" type="button" hidden></button><button class="btn primary b-next" type="button"></button></div>
      <p class="b-keys"></p>
    </div>
  </div></div>
  <div class="banner" role="region" aria-label="Practice project" hidden><i aria-hidden="true"></i><span><b>Practice project.</b><span class="more"> Nothing here is saved to your projects or sent to AI.</span></span><button class="btn ghost b-exit" type="button">Exit tutorial</button></div>
  <p class="sr live" aria-live="polite"></p>
</div>`;

// Damped spring, slightly under-damped so motion settles with a little life.
function spring(state, prop, target, stiffness, damping, dt) {
  const velocity = "v" + prop;
  state[velocity] += (stiffness * (target - state[prop]) - damping * state[velocity]) * dt;
  state[prop] += state[velocity] * dt;
}

// Pads the target's box and keeps it on screen; nearly square targets get a round ring.
function boxFor(rect) {
  const pad = clamp(Math.min(rect.width, rect.height) * 0.2, 4, 8);
  let x = rect.left - pad, w = rect.width + pad * 2, y = rect.top - pad, h = rect.height + pad * 2;
  if (x < 3) { w -= 3 - x; x = 3; }
  if (x + w > innerWidth - 3) w = innerWidth - 3 - x;
  if (y < 3) { h -= 3 - y; y = 3; }
  if (y + h > innerHeight - 3) h = innerHeight - 3 - y;
  const circle = Math.max(w, h) / Math.max(1, Math.min(w, h)) < 1.3 && Math.max(w, h) < 64;
  return { x, y, w: Math.max(w, 8), h: Math.max(h, 8), circle, radius: circle ? Math.min(w, h) / 2 : Math.min(h / 2, 12) };
}

const ORIGINS = { right: "0% 50%", left: "100% 50%", bottom: "50% 0%", top: "50% 100%", center: "50% 50%", sheet: "50% 100%", "sheet-top": "50% 0%" };
// On a phone the card is a bottom sheet (bottomInset keeps it clear of the practice banner below it), or a sheet at
// the top, under the app bar, when the target sits where the bottom sheet would cover it.
function placeBubble(box, width, height, prefer, bottomInset = 0) {
  const margin = 14, gap = 18, vw = innerWidth, vh = innerHeight;
  if (vw < 640) {
    const x = clamp((vw - width) / 2, 8, vw - width - 8), bottom = vh - height - 12 - bottomInset, top = 64;
    const covered = box.y + box.h > bottom, fitsBelowTop = box.y >= top + height + 8;
    return covered && fitsBelowTop ? { side: "sheet-top", x, y: top } : { side: "sheet", x, y: bottom };
  }
  const cx = box.x + box.w / 2 - width / 2, cy = box.y + box.h / 2 - height / 2;
  const sides = {
    bottom: [cx, box.y + box.h + gap + 10, (x, y) => y + height <= vh - margin],
    top: [cx, box.y - gap - height, (x, y) => y >= margin],
    right: [box.x + box.w + gap, cy, x => x + width <= vw - margin],
    left: [box.x - gap - width, cy, x => x >= margin]
  };
  // Big targets (a panel, the canvas) get the card beside them, small ones below or above.
  const big = box.w > vw * 0.45 || box.h > vh * 0.45;
  const order = [...new Set([...(prefer ? [prefer] : []), ...(big ? ["right", "left", "bottom", "top"] : ["bottom", "top", "right", "left"])])];
  for (const side of order) {
    const [x, y, fits] = sides[side];
    if (fits(x, y)) return { side, x: clamp(x, margin, vw - width - margin), y: clamp(y, margin, vh - height - margin) };
  }
  // Nothing fits (the target fills the screen): sit in the bottom-right corner, over it.
  return { side: "center", x: vw - width - margin - 8, y: vh - height - margin - 8 };
}

export function createOverlay({ onNext, onAlt, onSkip, onExit }) {
  const host = document.createElement("div");
  host.id = "lattice-tour";
  host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:1000;";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${CSS}</style>${HTML}`;
  document.body.append(host);

  const $ = selector => shadow.querySelector(selector);
  const root = $(".root"), spot = $(".spot"), ring = $(".ring"), cursor = $(".cursor"), fx = $(".fx");
  const sheetInset = () => { const banner = $(".banner"); return innerWidth < 640 && !banner.hidden ? banner.offsetHeight + 8 : 0; };
  const bubble = $(".bubble"), card = $(".card"), ghost = $(".b-ghost"), typed = $(".b-typed");
  const next = $(".b-next"), alt = $(".b-alt"), skip = $(".b-skip"), wait = $(".b-wait"), live = $(".live");

  const state = {
    target: null, getTarget: null, lastRect: null, lastResolve: 0, pointing: true,
    ring: { x: 0, y: 0, w: 0, h: 0, r: 12, vx: 0, vy: 0, vw: 0, vh: 0, vr: 0 },
    cur: { x: 0, y: 0, vx: 0, vy: 0, shown: false },
    bub: { x: 0, y: 0, vx: 0, vy: 0, init: false }, side: null
  };

  next.addEventListener("click", () => { if (next.getAttribute("aria-disabled") !== "true") onNext(); });
  alt.addEventListener("click", () => onAlt?.());
  skip.addEventListener("click", () => onSkip());
  $(".b-close").addEventListener("click", () => onSkip());
  $(".b-exit").addEventListener("click", () => onExit());
  const prediction = $(".prediction");
  for (const option of prediction.querySelectorAll("button")) {
    option.addEventListener("click", () => {
      if (prediction.classList.contains("revealed")) return;
      prediction.classList.add("revealed");
      for (const plant of prediction.querySelectorAll("button")) {
        plant.setAttribute("aria-pressed", String(plant === option));
        plant.setAttribute("aria-disabled", "true");
        plant.querySelector("b").textContent = ` · ${plant.dataset.height} cm`;
      }
      const response = option.dataset.height === "24" ? "Your prediction matched the observation." : "The result differed from your prediction.";
      type(`${response} The taller seedling had paler leaves. Is height a good measure of health?`);
      live.textContent = `Windowsill 18 cm. Cupboard 24 cm. ${typed.textContent}`;
      next.focus({ preventScroll: true });
    });
  }

  // ---------- animation loop ----------
  let raf = 0, last = 0;
  const loop = now => {
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    step(dt, now);
    raf = requestAnimationFrame(loop);
  };
  const start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };

  function setSide(side) {
    if (side === state.side) return;
    state.side = side;
    $(".bubble-pop").style.transformOrigin = ORIGINS[side];
  }
  function moveBubble(x, y, dt) {
    const B = state.bub;
    if (!B.init || reducedMotion()) { B.x = x; B.y = y; B.vx = B.vy = 0; B.init = true; }
    else { spring(B, "x", x, 120, 19, dt); spring(B, "y", y, 120, 19, dt); }
    bubble.style.transform = `translate3d(${B.x}px, ${B.y}px, 0)`;
  }
  const visible = element => {
    if (!element?.isConnected) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    const style = getComputedStyle(element);
    return style.visibility !== "hidden" && style.display !== "none";
  };

  function step(dt, now) {
    const width = bubble.offsetWidth, height = bubble.offsetHeight;
    if (!state.getTarget) {
      setSide("center");
      const x = (innerWidth - width) / 2, y = Math.max(14, (innerHeight - height) / 2);
      moveBubble(x, y, dt);
      return;
    }
    let element = state.target;
    if ((!visible(element) && now - state.lastResolve > 250) || now - state.lastResolve > 1200) {
      // The app re-renders often: look the target up again.
      state.lastResolve = now;
      const fresh = state.getTarget();
      if (fresh !== element) { state.target = element = fresh; state.lastRect = null; }
    }
    const ok = visible(element);
    root.classList.toggle("lost", !ok);
    root.classList.toggle("has-target", ok);
    if (!ok) {
      state.lastRect = null; cursor.classList.remove("tap");
      setSide("center");
      moveBubble((innerWidth - width) / 2, Math.max(14, (innerHeight - height) / 2), dt);
      return;
    }
    const rect = element.getBoundingClientRect();
    const R = state.ring, C = state.cur;
    // Move rigidly with the page when it scrolls; springs only carry the travel between targets.
    if (state.lastRect) {
      const dx = rect.left - state.lastRect.left, dy = rect.top - state.lastRect.top;
      if (dx || dy) { R.x += dx; R.y += dy; C.x += dx; C.y += dy; }
    }
    state.lastRect = { left: rect.left, top: rect.top };
    const T = boxFor(rect);
    if (reducedMotion()) Object.assign(R, { x: T.x, y: T.y, w: T.w, h: T.h, r: T.radius });
    else {
      spring(R, "x", T.x, 190, 21, dt); spring(R, "y", T.y, 190, 21, dt);
      spring(R, "w", T.w, 160, 19, dt); spring(R, "h", T.h, 160, 19, dt);
      spring(R, "r", T.radius, 160, 19, dt);
    }
    const w = Math.max(R.w, 8), h = Math.max(R.h, 8);
    const radius = Math.max(0, Math.min(R.r, w / 2, h / 2)) + "px";
    const transform = `translate3d(${R.x}px, ${R.y}px, 0)`;
    for (const node of [ring, spot]) {
      node.style.transform = transform; node.style.width = w + "px"; node.style.height = h + "px"; node.style.borderRadius = radius;
    }
    ring.style.setProperty("--d", Math.hypot(w, h) * 1.15 + "px");
    ring.style.setProperty("--pr", T.circle ? "999px" : T.radius + 8 + "px");

    // The cursor's axes use different stiffness, so it glides along a gentle curve rather than a straight line.
    const tipX = T.x + Math.min(T.w * 0.6, T.h * 0.8 + 12), tipY = T.y + Math.min(T.h * 0.62, 40);
    if (reducedMotion()) { C.x = tipX; C.y = tipY; C.vx = C.vy = 0; }
    else { spring(C, "x", tipX, 75, 15, dt); spring(C, "y", tipY, 48, 12.5, dt); }
    const tilt = clamp(C.vx * 0.025, -14, 14);
    cursor.style.transform = `translate3d(${C.x - 3}px, ${C.y - 2}px, 0) rotate(${tilt}deg)`;
    const distance = Math.hypot(tipX - C.x, tipY - C.y), speed = Math.hypot(C.vx, C.vy);
    if (distance < 3 && speed < 25) cursor.classList.add("tap");
    else if (distance > 10) cursor.classList.remove("tap");

    // An anchor (a dialog around the target, say) is what the card keeps clear of, instead of the target alone.
    const anchor = state.getAnchor?.();
    // (On a phone the card can only go above or below, so it keeps clear of the target itself.)
    const place = placeBubble(anchor && visible(anchor) && innerWidth >= 640 ? boxFor(anchor.getBoundingClientRect()) : T, width, height, state.prefer, sheetInset());
    setSide(place.side);
    moveBubble(place.x, place.y, dt);
  }

  // ---------- text ----------
  function type(value) {
    ghost.textContent = value;
    $("#tour-desc").textContent = value;
    typed.textContent = value;
  }

  // ---------- burst ----------
  function burst() {
    if (reducedMotion() || !state.target?.isConnected) return;
    const rect = state.target.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const colours = ["var(--accent)", "var(--accent-soft)", "var(--accent-strong)", "var(--accent-line-strong)", "var(--card)"];
    const shock = document.createElement("div");
    shock.className = "shock"; shock.style.left = x + "px"; shock.style.top = y + "px";
    fx.append(shock);
    for (let index = 0; index < 14; index += 1) {
      const angle = (index / 14) * Math.PI * 2 + Math.random() * 0.4, distance = 26 + Math.random() * 34;
      const spark = document.createElement("span");
      spark.className = "spark"; spark.style.left = x + "px"; spark.style.top = y + "px";
      spark.style.setProperty("--dx", Math.cos(angle) * distance + "px");
      spark.style.setProperty("--dy", Math.sin(angle) * distance + "px");
      spark.style.setProperty("--c", colours[index % colours.length]);
      spark.style.setProperty("--s", 3 + Math.random() * 4 + "px");
      fx.append(spark);
    }
    for (const node of fx.children) node.addEventListener("animationend", () => node.remove(), { once: true });
  }

  return {
    host,
    contains: node => node === host || host.contains(node),
    banner(on) { $(".banner").hidden = !on; },
    // Shows one step: { target: () => Element|null, anchor: () => Element|null, side, chapter, step, title, text, progress,
    // nextLabel, skipLabel, altLabel, keys, pointing }
    show(view) {
      root.classList.add("active");
      root.classList.remove("success", "lost");
      root.classList.toggle("centered", !view.target);
      root.classList.toggle("has-target", Boolean(view.target?.()));
      root.classList.toggle("pointing", view.pointing !== false);
      const hadTarget = Boolean(state.getTarget && state.target);
      state.getTarget = view.target || null;
      state.getAnchor = view.anchor || null;
      state.prefer = view.side || null;
      state.target = view.target ? view.target() : null;
      state.lastRect = null;
      state.lastResolve = performance.now();
      if (state.target && !hadTarget) {
        // Start wide and soft, then focus in on the target.
        const T = boxFor(state.target.getBoundingClientRect());
        Object.assign(state.ring, { x: T.x - 40, y: T.y - 40, w: T.w + 80, h: T.h + 80, r: T.radius + 30, vx: 0, vy: 0, vw: 0, vh: 0, vr: 0 });
      }
      if (state.target && !state.cur.shown) {
        Object.assign(state.cur, { x: innerWidth - 80, y: innerHeight - 80, vx: 0, vy: 0, shown: true });
      }
      $(".b-step").textContent = view.step || "";
      $(".b-chapter").textContent = view.chapter || "";
      $(".b-title").textContent = view.title || "";
      prediction.hidden = !view.prediction;
      card.scrollTop = 0;
      $(".b-progress i").style.width = `${Math.round((view.progress || 0) * 100)}%`;
      $(".b-progress").hidden = view.progress == null;
      next.textContent = view.nextLabel || "Next";
      skip.textContent = view.skipLabel || "Skip tour";
      skip.hidden = view.skipLabel === false;
      alt.hidden = !view.altLabel;
      alt.textContent = view.altLabel || "";
      $(".b-keys").innerHTML = view.keys || "";
      this.waiting(false);
      type(view.text || "");
      live.textContent = `${view.step ? `Step ${view.step.replace("/", "of")}. ` : ""}${view.title || ""}. ${view.text || ""}`;
      bubble.classList.add("show");
      start();
    },
    waiting(on, label = "") {
      wait.hidden = !on;
      wait.querySelector("span").textContent = label;
      next.setAttribute("aria-disabled", String(on));
    },
    focus() { (next.getAttribute("aria-disabled") === "true" || !prediction.hidden ? card : next).focus({ preventScroll: true }); },
    success() { root.classList.add("success"); cursor.classList.remove("tap"); burst(); },
    nudge(message) {
      bubble.classList.remove("nudge"); void bubble.offsetWidth; bubble.classList.add("nudge");
      if (message) live.textContent = message;
    },
    hide() {
      root.classList.remove("active", "has-target", "lost", "success", "centered");
      bubble.classList.remove("show");
      $(".b-exit").textContent = "Start my own project";
      state.getTarget = null; state.target = null; state.cur.shown = false; state.bub.init = false;
      stop();
    },
    destroy() { this.hide(); host.remove(); }
  };
}
