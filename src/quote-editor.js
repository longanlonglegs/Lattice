import { getText } from "./db.js";
import { findPassage } from "./records.js";
import { currentProject, persist } from "./state.js";

const pending = new WeakMap();
export const quoteWarning = quote => pending.has(quote) ? "Checking passage…"
  : quote.missing ? "Unverified passage · Excluded from analysis and reports" : "";

// Exclude the edit synchronously. A late lookup must never validate a newer
// edit, even if the user has switched projects or left the review deck.
export function editQuote(item, index, value, display) {
  const project = currentProject();
  const quote = item.quotes[index];
  if (quote.text === value) return;
  quote.text = value;
  quote.missing = true;
  item.quoteRevision = (item.quoteRevision || 0) + 1;
  clearTimeout(pending.get(quote));
  const timer = setTimeout(async () => {
    const pages = item.origin === "hypothesis"
      ? [{ label: quote.location, text: project.versions.find(version => version.id === item.versionId)?.hypothesis }]
      : (await getText(item.sourceId).catch(() => null))?.pages;
    if (pending.get(quote) !== timer) return;
    pending.delete(quote);
    const found = findPassage(value, pages, quote.location);
    if (found) {
      delete quote.missing;
      item.quoteRevision += 1;
      const source = project.sources.find(source => source.id === item.sourceId);
      if (found.label && source) quote.location = [found.label, source.title].filter(Boolean).join(" · ");
      persist();
    }
    if (currentProject() === project && project.cards.includes(item)) display();
  }, 250);
  pending.set(quote, timer);
}
