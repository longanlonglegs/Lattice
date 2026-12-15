import { serverFetch } from "./server-api.js";
import { researchAccess } from "./account.js";
import { tutorialMode } from "./tutorial/mode.js";
import { icon } from "./icons.js";
// Adding evidence: links, files, pasted text, and browser captures, then card extraction.
import { $, toast, plural } from "./util.js";
import { nextCardId, card, currentProject, persist, saveWorkspace, recordActivity } from "./state.js";
import { renderProject } from "./workspace.js";
import { closeDrawer } from "./project-shell.js";
import { requestReview } from "./review.js";
import { mergeMeta, pdfInfoMeta } from "./records.js";
import { basicPassages } from "./basic-passages.js";
import { putText } from "./db.js";
import { enqueueImport, throwIfCancelled } from "./imports.js";
import { webCards } from "./pipeline.js";
import { extractionMode, originOf, pickableOrigins } from "./origins.js";

// Guests can extract passages locally. Keep link imports discoverable, and
// offer sign-in only when the server actually has Google sign-in configured.
export function initSourceTabs() {
  const access = researchAccess();
  const guest = !tutorialMode && !access.signedIn;
  const link = $('.source-tab[data-tab="link"]');
  const panel = $("#link-panel");
  if (guest) {
    link.parentElement.append(link);
    link.insertAdjacentHTML("beforeend", icon("lock"));
    link.title = access.enabled ? "Sign in to import links" : "Link imports unavailable";
    panel.classList.add("requires-account");
    panel.insertAdjacentHTML("beforeend", access.enabled
      ? '<p>Sign in to import a link or DOI. You can also paste text or upload a file on this device.</p><button type="button" class="primary" data-link-signin>Sign in</button>'
      : "<p>Link imports are unavailable here. Upload a file or paste text to add evidence.</p>");
    panel.querySelector("[data-link-signin]")?.addEventListener("click", () => { closeDrawer(); $("#privacy-signin").click(); });
  }
  const tabs = [...document.querySelectorAll(".source-tab")];
  function selectTab(tab) {
    tabs.forEach(button => {
      const selected = tab === button;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      $("#" + button.dataset.tab + "-panel").classList.toggle("hidden", !selected);
    });
    $("#origin-picker").classList.toggle("hidden", tab === link);
  }
  tabs.forEach((tab, index) => {
    const panelId = tab.dataset.tab + "-panel";
    tab.id = panelId + "-tab";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panelId);
    $("#" + panelId).setAttribute("role", "tabpanel");
    $("#" + panelId).setAttribute("aria-labelledby", tab.id);
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", event => {
      const nextIndex = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (nextIndex == null) return;
      event.preventDefault();
      const next = tabs[(nextIndex + tabs.length) % tabs.length];
      selectTab(next);
      next.focus();
    });
  });
  selectTab(guest ? $('.source-tab[data-tab="text"]') : link);
}

export const maxAiChars = 60000;

// Basic (rule-based) extraction, used only when AI extraction is unavailable.
function basicCards(pages, source, limit) {
  return basicPassages(pages, source, limit).map(({ text, label }) =>
    card(nextCardId(), text, [{ text, location: `${label || "Source"} · ${source.title}` }], source.id, source.origin));
}
export function claimsFromText(text, source, page = "") {
  return basicCards([{ text, label: page }], source, 3);
}
export function capPages(pages) {
  const capped = [];
  let total = 0;
  for (const { label, text } of pages) {
    if (total >= maxAiChars) return { pages: capped, truncated: true };
    // Line breaks are kept: they separate a paper's title, author, and journal lines.
    const clean = String(text).replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
    if (clean) capped.push({ label, text: clean.slice(0, maxAiChars - total) });
    total += clean.length;
  }
  return { pages: capped, truncated: total > maxAiChars };
}
export async function extractCards(project, source, pages, mode, signal) {
  const capped = capPages(pages);
  try {
    const response = await serverFetch("/api/extract-cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, title: source.title, url: source.originalUrl || "", question: project.question, hypothesis: project.hypothesis, guesses: webCards(project).filter(item => item.origin === "hypothesis").map(item => item.claim), pages: capped.pages, truncated: capped.truncated }), signal });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "AI extraction is unavailable");
    if (!payload.cards?.length) throw new Error("AI found no passages it could anchor");
    return { method: "ai", truncated: payload.truncated, info: payload.source_info, cards: payload.cards.map(item => ({ ...card(nextCardId(), item.claim, item.quotes.map(quote => ({ text: quote.quote, location: `${quote.page} · ${source.title}` })), source.id, source.origin), ...(item.short ? { short: item.short } : {}) })) };
  } catch (error) {
    if (signal?.aborted) throw error; // cancelled: don't fall back to basic extraction
    return { method: "basic", reason: error.message, cards: basicCards(pages, source, 6) };
  }
}
// Adds a source and its extracted cards to a project. Cards accumulate; nothing is replaced.
export async function ingestSource(project, source, pages, { mode = "content", activity, signal }) {
  const result = await extractCards(project, source, pages, mode, signal);
  throwIfCancelled(signal); // nothing is added once an import is cancelled
  source.extraction = result.method;
  source.addedAt = new Date().toISOString();
  // Own work gets no metadata. For external sources, details printed in the text only fill gaps.
  if (source.origin === "external") source.meta = mergeMeta(source.meta, result.info);
  source.detail = `${source.detail} · ${result.method === "ai" ? "AI extraction" : "basic extraction"}`;
  project.sources.push(source);
  project.cards.push(...result.cards);
  // The full text is kept so edited quotes can be checked against it later.
  putText(source.id, pages).catch(error => console.error("Could not store source text", error));
  recordActivity(activity[0], activity[1], activity[2], project);
  project.aiAnalysis = null;
  project.placeholder = false;
  project.updatedAt = new Date().toISOString();
  if (project === currentProject()) { saveWorkspace(); renderProject(); if (result.cards.length) requestReview(); } else persist();
  return result;
}
export function announce(result, source, truncated = false) {
  const count = plural(result.cards.length, "card");
  if (!result.cards.length) toast(`${source.title} was saved, but no usable passages were found.`);
  else if (result.method === "ai") toast(`${count} from ${source.title} ready to review.${result.truncated || truncated ? " Only the first ~60k characters were read." : ""}`);
  else if (!tutorialMode && !researchAccess().signedIn) toast(`${count} ready to review. Passages were extracted on this device.`);
  else toast(`Used basic extraction (${result.reason}). ${count} added.`);
}
export async function readPdf(file, signal) {
  const pdfjsLib = await import("../node_modules/pdfjs-dist/legacy/build/pdf.mjs").catch(() => {
    throw Object.assign(new Error("Lattice’s PDF reader is missing. Run npm install in the Lattice folder, restart the server, and reload."), { missingReader: true });
  });
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url).toString();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
  try {
    const pages = [];
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
      throwIfCancelled(signal);
      const page = await pdf.getPage(pageNo);
      // PDF.js includes word spaces. Adjacent spans may be pieces of a single word.
      const text = (await page.getTextContent()).items.map(item => item.str + (item.hasEOL ? "\n" : "")).join("").trim();
      if (text) pages.push({ pageNo, text });
    }
    const info = (await pdf.getMetadata().catch(() => null))?.info || {};
    return { pages, info: { title: info.Title, author: info.Author, date: info.CreationDate } };
  } finally {
    await pdf.destroy();
  }
}

// Queues the extraction of already-read pages into a project (used by every way of adding evidence).
export function queueSource(project, source, pages, options) {
  enqueueImport({
    title: source.title,
    projectTitle: project.title,
    run: async (signal, setNote) => {
      setNote("Extracting cards…");
      const result = await ingestSource(project, source, pages, { ...options, signal });
      announce(result, source, options.truncated);
      return result.cards.length ? `${plural(result.cards.length, "card")}${result.method === "ai" ? "" : " (basic extraction)"}` : "No usable passages";
    }
  });
}

export function addLocalFile(file) {
  if (!file) return toast("Choose a PDF, Markdown, or text file first.");
  const project = currentProject();
  const origin = $("#evidence-origin").value;
  const ownWork = origin !== "external";
  const where = ownWork ? originOf(origin).label.toLowerCase() : "imported locally";
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const source = { id: crypto.randomUUID(), title: file.name, kind: ownWork ? "work" : isPdf ? "pdf" : "text", origin, detail: `${Math.max(1, Math.round(file.size / 1024))} KB · ${where}` };
  const activity = ["import", ownWork ? `Added ${where}: ${source.title}` : `Imported ${source.title}`];
  enqueueImport({
    title: file.name,
    projectTitle: project.title,
    run: async (signal, setNote) => {
      let pages;
      try {
        if (isPdf) {
          setNote("Reading PDF…");
          const { pages: pdfPages, info } = await readPdf(file, signal);
          if (!ownWork) source.meta = pdfInfoMeta(info);
          pages = pdfPages.map(({ pageNo, text }) => ({ label: `p. ${pageNo}`, text }));
          source.detail = `${plural(pdfPages.length, "page")} · ${where}`;
        } else {
          const text = await file.text();
          source.capturedText = text;
          pages = [{ label: ownWork ? "Your text" : "Imported text", text }];
        }
      } catch (error) {
        if (signal.aborted) throw error;
        toast(error.missingReader ? error.message : `Lattice could not read ${file.name}. Try a text-based PDF or Markdown file.`);
        throw new Error("Couldn't read this file");
      }
      if (!pages.length) throw new Error("No selectable text (scanned PDFs aren't supported)");
      setNote("Extracting cards…");
      const result = await ingestSource(project, source, pages, { mode: extractionMode(origin), activity: [...activity, source.detail], signal });
      announce(result, source);
      return result.cards.length ? plural(result.cards.length, "card") : "No usable passages";
    }
  });
  $("#file-input").value = "";
  closeDrawer();
}

export function addPastedText() {
  const text = $("#source-text").value.trim();
  if (!text) return toast("Paste text first.");
  const origin = $("#evidence-origin").value;
  const ownWork = origin !== "external";
  const label = originOf(origin).label;
  const source = { id: crypto.randomUUID(), title: ownWork ? `${label} notes` : "Pasted text", kind: ownWork ? "work" : "text", origin, detail: ownWork ? `${label} · pasted text` : "Imported locally", capturedText: text };
  queueSource(currentProject(), source, [{ label: ownWork ? "Your text" : "Pasted text", text }], { mode: extractionMode(origin), activity: ["import", ownWork ? `Added ${label.toLowerCase()} notes` : "Added pasted text", "Imported locally"] });
  $("#source-text").value = "";
  closeDrawer();
}

export function addUrlSource() {
  const value = $("#source-input").value.trim();
  if (!value) return toast("Add a URL or DOI first.");
  const project = currentProject();
  enqueueImport({
    title: value.replace(/^https?:\/\//, ""),
    projectTitle: project.title,
    run: async (signal, setNote) => {
      setNote("Reading link…");
      let fetched;
      try {
        const response = await serverFetch("/api/fetch-source", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: value }), signal });
        fetched = await response.json().catch(() => ({}));
        if (!response.ok || !fetched.pages?.length) throw new Error(fetched.error || "Lattice couldn't read that link");
      } catch (error) {
        if (signal.aborted) throw error;
        // Unreadable links are still kept as a reference.
        const source = { id: crypto.randomUUID(), title: value.replace(/^https?:\/\//, ""), kind: "url", origin: "external", detail: "Link saved locally · not read", originalUrl: value };
        project.sources.push(source);
        recordActivity("import", "Saved a source link", source.title, project);
        if (project === currentProject()) { saveWorkspace(); renderProject(); } else persist();
        toast(`${error.message}. The link was saved, but no cards were created.`);
        return "Link saved, but it couldn't be read";
      }
      let host = "";
      try { host = new URL(fetched.finalUrl).hostname.replace(/^www\./, ""); } catch { host = "link"; }
      const extent = fetched.format === "pdf" ? plural(fetched.totalPages, "page") : "web page";
      const source = { id: crypto.randomUUID(), title: fetched.title || value.replace(/^https?:\/\//, ""), kind: "url", origin: "external", detail: `${host} · ${extent}`, originalUrl: value, fetched: true, meta: mergeMeta({ url: fetched.finalUrl }, fetched.meta, pdfInfoMeta(fetched.pdfInfo), fetched.crossref) };
      setNote("Extracting cards…");
      const result = await ingestSource(project, source, fetched.pages, { mode: "link", activity: ["import", `Read ${source.title}`, host], signal });
      announce(result, source, fetched.truncated);
      return result.cards.length ? plural(result.cards.length, "card") : "No usable passages";
    }
  });
  $("#source-input").value = "";
  closeDrawer();
}

export function receiveBrowserCapture(payload) {
  const selection = String(payload?.selection || "").trim();
  const url = String(payload?.url || "").trim();
  if (!selection || !url) return;
  if (!currentProject()) return toast("Create a project first, then capture passages into it.");
  const title = String(payload?.title || new URL(url).hostname).trim();
  // The extension lets the user say where the passage comes from; anything unknown counts as an external source.
  const origin = pickableOrigins.includes(payload?.origin) ? payload.origin : "external";
  const source = { id: crypto.randomUUID(), title, kind: "web", origin, detail: url, originalUrl: url, capturedText: selection };
  toast("Web passage captured. Extracting cards…");
  queueSource(currentProject(), source, [{ label: "Web capture", text: selection }], { mode: extractionMode(origin), activity: ["capture", `Captured ${origin === "external" ? "a passage" : originOf(origin).label.toLowerCase()} from ${title}`, url] });
}
