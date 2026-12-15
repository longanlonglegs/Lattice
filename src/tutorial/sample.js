// A disposable worked example in its own browser database, using the tour's
// fictional readings and local API. It never imports into an account.
import { card, nextCardId, newProject, setWorkspace, persist } from "../state.js";
import { schoolPreview } from "./mode.js";
import { putText } from "../db.js";
import { practice, extracted, splits } from "./content.js";

export async function openSample() {
  const createdAt = new Date().toISOString();
  const version = { id: crypto.randomUUID(), number: 1, question: practice.question, hypothesis: practice.hypothesis, note: "Starting prediction", linkedCardIds: [], createdAt };
  const project = newProject(practice.name, {
    practice: true, colour: "blue", acknowledgedAt: createdAt, question: version.question, hypothesis: version.hypothesis, versions: [version],
    report: { methods: "I grew one bean plant on a windowsill and another in a dark cupboard. I used identical pots and gave both plants 50 ml of water every two days. After three weeks I compared height, leaf colour and stem strength.", conclusion: "The cupboard plant grew taller, but its stem was weak. My results suggest height alone is a poor measure of healthy growth. I would repeat the test with more plants and record both height and leaf count." }
  });
  for (const { guess, quote } of splits[0].guesses) {
    project.cards.push({ ...card(nextCardId(), guess, [{ text: quote, location: "Hypothesis v1" }], "", "hypothesis"), versionId: version.id, state: "approved" });
  }
  for (const key of ["study", "experiment", "reading"]) {
    const { info, cards } = extracted[key];
    const { text } = practice[key];
    const origin = key === "experiment" ? "experiment" : "external";
    const source = { id: crypto.randomUUID(), title: info.title || practice.experiment.label, origin, kind: origin === "experiment" ? "work" : "text", detail: "Fictional example", capturedText: text, addedAt: createdAt, meta: info };
    project.sources.push(source);
    await putText(source.id, [{ label: "Practice passage", text }]);
    for (const item of cards) {
      const quotes = item.quotes.map(quote => ({ text: quote, location: "Practice passage · " + source.title }));
      project.cards.push({ ...card(nextCardId(), item.claim, quotes, source.id, origin), short: item.short, state: "approved" });
    }
  }
  setWorkspace({ activeId: project.id, projects: [project] });
  persist();
  document.body.classList.add("sample-mode");
  const banner = document.createElement("aside");
  banner.className = "sample-banner";
  banner.innerHTML = schoolPreview
    ? '<span><strong>School preview</strong> · Fictional data only. Reload to reset.</span>'
    : '<span><strong>Sample project</strong><span> · Fictional sources. Edits reset on reload.</span></span><a href="/#new">Start your own project →</a>';
  document.querySelector(".topbar").after(banner);
}
