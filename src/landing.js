// A deliberate entry can skip the welcome page next time.
document.querySelectorAll('a[href^="/#"]').forEach(link => link.addEventListener("click", () => {
  try { localStorage.setItem("lattice-welcomed", "1"); } catch { /* The links still work without storage. */ }
}));

const navToggle = document.querySelector(".mobile-links");
function setNavigation(open) {
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute("aria-label", open ? "Close navigation" : "Show navigation");
  document.querySelector(".site-header").classList.toggle("expanded", open);
}
navToggle.addEventListener("click", () => {
  const opening = navToggle.getAttribute("aria-expanded") !== "true";
  setNavigation(opening);
  if (opening) document.querySelector("#landing-nav a").focus();
});
document.querySelector(".site-header").addEventListener("focusout", event => {
  if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setNavigation(false);
});
document.addEventListener("click", event => {
  if (!navToggle.contains(event.target)) setNavigation(false);
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && navToggle.getAttribute("aria-expanded") === "true") {
    setNavigation(false);
    navToggle.focus();
  }
});

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const ease = "cubic-bezier(.18,.8,.23,1)";
const chapters = Array.from(document.querySelectorAll("[data-stage]"));
const examples = Array.from(document.querySelectorAll("[data-example]"));
const dots = document.querySelectorAll(".page-steps i");
const preview = document.querySelector(".example-page");
const controls = document.querySelector(".page-controls");
let current = 0;
let turns = [];

// Reserve space for the longest description as the column and fonts change.
if ("ResizeObserver" in window) {
  const column = chapters[0].parentElement;
  const size = document.createElement("div");
  size.className = "chapter-size";
  size.setAttribute("aria-hidden", "true");
  size.append(...chapters.map(chapter => chapter.querySelector("p").cloneNode(true)));
  column.prepend(size);
  new ResizeObserver(([entry]) => {
    column.style.setProperty("--chapter-height", entry.contentRect.height + "px");
  }).observe(size);
}

// Keep tap, arrow, swipe and keyboard navigation on the same example.
function choose(index) {
  const next = (index + chapters.length) % chapters.length;
  if (next === current) return;
  const direction = Math.sign(index - current);
  const shouldAnimate = !reduced.matches && typeof preview.animate === "function";
  const before = shouldAnimate && chapters.map(chapter => chapter.getBoundingClientRect().top);
  turns.forEach(turn => turn.cancel());
  turns = [];
  current = next;
  chapters.forEach((chapter, i) => {
    chapter.open = i === next;
    examples[i].hidden = i !== next;
    dots[i].classList.toggle("current", i === next);
  });
  if (!shouldAnimate) return;
  const after = chapters.map(chapter => chapter.getBoundingClientRect().top);
  chapters.forEach((chapter, i) => {
    const dy = before[i] - after[i];
    if (dy) turns.push(chapter.animate([{ transform:"translateY(" + dy + "px)" }, { transform:"none" }], { duration:260, easing:ease }));
  });
  turns.push(chapters[next].querySelector("p").animate([{ opacity:0 }, { opacity:1 }], { duration:180, delay:60, fill:"backwards" }));
  turns.push(examples[next].animate([
    { transform:"translateX(" + direction * 22 + "px) rotate(" + direction * .85 + "deg)", opacity:.4 },
    { transform:"none", opacity:1 }
  ], { duration:310, easing:ease }));
}
dots[0].classList.add("current");
controls.hidden = false;
chapters.forEach((chapter, i) => {
  const summary = chapter.querySelector("summary");
  summary.addEventListener("click", event => { event.preventDefault(); choose(i); });
  summary.addEventListener("keydown", event => {
    const target = { ArrowDown:i + 1, ArrowRight:i + 1, ArrowUp:i - 1, ArrowLeft:i - 1, Home:0, End:chapters.length - 1 }[event.key];
    if (typeof target !== "number") return;
    event.preventDefault();
    choose(target);
    chapters[current].querySelector("summary").focus({ preventScroll:true });
  });
});
for (const button of controls.querySelectorAll("[data-offset]")) {
  button.addEventListener("click", () => choose(current + Number(button.dataset.offset)));
}
let swipe = null;
preview.addEventListener("touchstart", event => {
  swipe = event.touches.length === 1 && !event.target.closest("a, button") ? event.touches[0] : null;
}, { passive:true });
preview.addEventListener("touchcancel", () => { swipe = null; });
preview.addEventListener("touchend", event => {
  if (!swipe) return;
  const dx = event.changedTouches[0].clientX - swipe.clientX;
  const dy = event.changedTouches[0].clientY - swipe.clientY;
  swipe = null;
  if (Math.abs(dx) > Math.max(52, Math.abs(dy) * 1.5)) choose(current - Math.sign(dx));
}, { passive:true });

const cite = document.querySelector(".cite");
const passage = document.querySelector("#passage");
cite.addEventListener("click", () => {
  passage.hidden = !passage.hidden;
  cite.setAttribute("aria-expanded", String(!passage.hidden));
  cite.title = passage.hidden ? "Show the original passage" : "Hide the original passage";
  cite.setAttribute("aria-label", cite.title + " for citation 1");
});

// The mask reveals the dotted line at the exact distance the plane has flown.
// Sample the path once. Rotation follows its tangent, including the loop.
const route = document.querySelector("#flight-route");
const plane = document.querySelector(".plane");
const ink = document.querySelector("#flight-ink use");
const replay = document.querySelector(".fly-again");
const length = route.getTotalLength();
let frames;
let flight = [];
function fly() {
  flight.forEach(animation => animation.cancel());
  replay.hidden = reduced.matches || !plane.animate;
  if (replay.hidden) return;
  if (!frames) {
    let previous = 0;
    frames = Array.from({ length:121 }, (_, i) => {
      const progress = i / 120;
      const distance = length * progress;
      const a = route.getPointAtLength(Math.max(distance - 1, 0));
      const b = route.getPointAtLength(Math.min(distance + 1, length));
      const p = route.getPointAtLength(distance);
      const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + 36;
      previous += ((angle - previous + 900) % 360) - 180;
      const rotation = previous - (angle - 360 * Math.round(angle / 360)) * Math.pow(progress, 16);
      const transform = `translate(${p.x}px,${p.y}px) rotate(${rotation}deg) scale(${.42 + .58 * progress}) translate(-279px,-53px)`;
      return { transform, opacity:Math.min(1, progress * 9) };
    });
  }
  ink.style.strokeDasharray = String(length);
  const timing = { duration:1590, easing:"cubic-bezier(.2,.45,.34,1)" };
  flight = [
    plane.animate(frames, timing),
    ink.animate([{ strokeDashoffset:length }, { strokeDashoffset:0 }], timing)
  ];
}
replay.addEventListener("click", fly);
fly();

const hero = document.querySelector(".hero");
const view = document.querySelector(".panorama");
const birds = document.querySelector(".birds");
const paper = document.querySelector(".flight");
let pending = false;
let active = true;
function moveScene() {
  pending = false;
  const bounds = hero.getBoundingClientRect();
  const t = reduced.matches ? 0 : Math.min(1, Math.max(0, -bounds.top / bounds.height));
  view.style.transform = `translateY(${t * 12}%)`;
  birds.style.transform = `translate(${t * 43}%,${t * -48}%)`;
  paper.style.transform = `translate(${t * 52}%,${t * -39}%)`;
}
function scheduleScene() {
  if (!pending && active && !reduced.matches) {
    pending = true;
    requestAnimationFrame(moveScene);
  }
}
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === hero) {
        active = entry.isIntersecting;
        if (active) scheduleScene();
      } else if (entry.isIntersecting) {
        entry.target.classList.add("in-frame");
        observer.unobserve(entry.target);
      }
    }
  }, { rootMargin:"0px 0px -12% 0px" });
  for (const section of document.querySelectorAll("main > section")) observer.observe(section);
}
addEventListener("scroll", scheduleScene, { passive:true });
addEventListener("resize", scheduleScene);
reduced.addEventListener("change", () => {
  turns.forEach(turn => turn.cancel());
  fly();
  moveScene();
});
