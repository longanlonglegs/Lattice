// Pick excerpts for human review when AI is unavailable. Never rewrite a claim
// or assemble it across pages. PDF.js may flatten headings into the next line.
import { sentencesOf } from "./records.js";

const headings = ["Abstract", "Results", "Findings", "Conclusion", "Conclusions", "Introduction", "Methods", "Discussion", "References", "Bibliography"];
const names = headings.flatMap(name => [name, name.toUpperCase()]).join("|");
const sections = new RegExp(String.raw`\b(${names})\b(?:\s*[:.—–-]\s*|\s+(?=[A-Z0-9]|\[)|$)`, "g");
const metadata = /https?:|www\.|@|\b(?:doi|copyright|correspondence|affiliation|university|department of|creative commons|funding|competing interests|et al)\b|^(?:citation|editor|published|received|accepted|keywords)\s*:/i;
const finding = /\b(?:found|rose|fell|grew|changed|remained|reported|show(?:ed|s|n)?|observed|revealed|suggest(?:s|ed)?|indicate[ds]?|improved?|increased?|decreased?|reduced?|outperformed|higher|lower|greater|fewer|significantly|predicted|associated|differ(?:ed|s)?|effect|correlated|compared|conclude[ds]?)\b/i;
const measure = /\d(?:[.,]\d+)?\s*(?:%|°|\b(?:mm|cm|mg|ml|kg|hours?|days?|points?)\b)/i;

export function basicPassages(pages, source, limit = 6) {
  const paper = source.kind === "pdf" || source.kind === "url";
  const selected = [];
  let section = "";
  for (const { label, text } of pages) {
    if (!paper) {
      for (const sentence of sentencesOf(text)) {
        if (sentence.length >= 20 || measure.test(sentence)) selected.push({ label, text: sentence });
        if (selected.length === limit) return selected;
      }
      continue;
    }
    const parts = String(text).split(sections);
    for (let i = 0; i < parts.length; i += 2) {
      if (i) section = parts[i - 1].toLowerCase();
      if (section === "references" || section === "bibliography") return selected;
      if (!i && !section && parts[1]?.toLowerCase() === "abstract") continue;
      for (const sentence of sentencesOf(parts[i])) {
        if (sentence.length > 650 || metadata.test(sentence) || /\b[A-Z]\.$/.test(sentence)) continue;
        if (!/[.!?][”"’)]?$/.test(sentence) || /^[a-z]/.test(sentence)) continue;
        const measured = measure.test(sentence);
        if (!measured && (sentence.length < 20 || sentence.split(" ").length < 4)) continue;
        // Exclude title/byline fragments even when no abstract heading survived.
        const result = finding.test(sentence);
        if (!result && !measured && !/\b(?:is|are|was|were|has|have|had|can|did|does|may|could|we)\b/i.test(sentence)) continue;
        if (selected.some(item => item.text === sentence)) continue;
        const priority = /^(results|findings|conclusion)/.test(section) ? 4 : section === "abstract" ? 3 : 0;
        const score = priority + (result ? 5 : 0) + (measured ? 2 : 0);
        selected.push({ label, text: sentence, score });
        selected.sort((a, b) => b.score - a.score);
        if (selected.length > limit) selected.pop();
      }
    }
  }
  return selected;
}
