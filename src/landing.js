// A deliberate entry can skip the welcome page next time.
document.querySelectorAll('a[href^="/#"]').forEach(link => link.addEventListener("click", () => {
  try { localStorage.setItem("lattice-welcomed", "1"); } catch { /* The links still work without storage. */ }
}));

// Keep the visible example and its explanation in sync, including keyboard activation.
const chapters = document.querySelectorAll("[data-stage]");
const examples = document.querySelectorAll("[data-example]");
for (const chapter of chapters) {
  chapter.querySelector("summary").addEventListener("click", event => {
    event.preventDefault();
    for (const item of chapters) item.open = item === chapter;
    for (const example of examples) example.hidden = example.dataset.example !== chapter.dataset.stage;
  });
}
