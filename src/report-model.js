// The screen, printed report and text download share one source of truth.
import { cleanMeta, compareCitation, reference, shortCitation, sourceDoi, usableQuotes } from "./records.js";

const text = value => typeof value === "string" ? value.trim() : "";
export const practiceNotice = "Practice project. The examples and references are fictional.";

function sourceLink(meta, source) {
  const doi = sourceDoi(source);
  if (/^10\.\d{4,9}\/\S+$/i.test(doi)) return `https://doi.org/${doi}`;
  for (const candidate of [meta.url, source.originalUrl, source.url]) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href;
    } catch { /* Try the next saved link. */ }
  }
  return "";
}

function sourceDetails(source, number, practice) {
  const meta = cleanMeta(source.meta);
  const title = meta.title || text(source.title);
  const ownWork = source.origin === "experiment" || source.kind === "work";
  const check = source.citationCheck;
  const differences = check?.doi && check.doi === sourceDoi(source)
    ? compareCitation(source, check.meta).filter(field => field.status === "different")
    : [];
  return {
    number, sourceId: source.id,
    label: shortCitation(meta) || title,
    citation: reference({ ...meta, doi: "", url: "" }, title) + (ownWork ? " (own work)" : ""),
    link: practice ? "" : sourceLink(meta, source),
    warning: differences.length ? `Crossref lists different details (${differences.map(field => field.label).join(", ")}).` : "",
    needsDetails: !ownWork && (!meta.title || !meta.authors?.length || !meta.year),
    findings: []
  };
}

function passage(quote, source) {
  let location = text(quote.location);
  // Imports append the filename to the page label. It is already in the reference.
  const suffix = ` · ${source.title}`;
  if (location.endsWith(suffix)) location = location.slice(0, -suffix.length);
  return { text: text(quote.text), location };
}

export function buildReport(project, researchNeeds = () => []) {
  const sources = new Map(project.sources.filter(source => source.id).map(source => [source.id, source]));
  const groups = new Map();
  const included = [];
  let skipped = 0, pending = 0;
  for (const card of project.cards) {
    if (card.superseded || card.origin === "hypothesis") continue;
    if (card.state === "pending") pending++;
    if (card.state !== "approved") continue;
    const source = sources.get(card.sourceId);
    const quotes = usableQuotes(card);
    if (!source || !(text(source.title) || text(source.meta?.title)) || !quotes.length || !text(card.claim)) {
      skipped++;
      continue;
    }
    if (!groups.has(source.id)) groups.set(source.id, sourceDetails(source, groups.size + 1, project.practice));
    groups.get(source.id).findings.push({ claim: text(card.claim), quotes: quotes.map(quote => passage(quote, source)) });
    included.push(card);
  }

  // Recalculate gaps from current, reviewed evidence. Never print a stale AI interpretation
  // or count a source excluded from the report as support for a hypothesis.
  const hypothesis = text(project.hypothesis);
  const last = project.versions?.at(-1);
  const guesses = project.cards.filter(card => card.origin === "hypothesis" && !card.superseded && card.state === "approved");
  const current = hypothesis && (!last || text(last.hypothesis) === hypothesis) && guesses.length;
  const needs = current ? researchNeeds({ ...project, cards: [...included, ...guesses], aiAnalysis: null }) : [];
  return {
    title: text(project.title) || "Research report",
    practice: project.practice === true,
    question: text(project.question),
    hypothesis,
    methods: text(project.report?.methods),
    conclusion: text(project.report?.conclusion),
    groups: [...groups.values()],
    gaps: [...new Set(needs.map(need => text(need.title)).filter(Boolean))],
    skipped, pending
  };
}

// Basic extraction uses a verbatim passage as the finding. Quote it once, with its location.
export function citedFinding(finding) {
  const direct = finding.quotes.find(quote => quote.text === finding.claim);
  return {
    statement: direct ? `“${finding.claim}”` : finding.claim,
    location: direct?.location,
    passages: finding.quotes.filter(quote => quote !== direct)
  };
}

export function reportText(report) {
  const lines = [report.title];
  if (report.practice) lines.push(practiceNotice);
  function section(heading, body) {
    if (body) lines.push("", heading, body);
  }
  section("Research question", report.question);
  section("Hypothesis", report.hypothesis);
  section("Methods", report.methods);
  const findings = report.groups.flatMap(group => group.findings.map(finding => {
    const { statement, location, passages } = citedFinding(finding);
    return [`${statement} [${group.number}]${location ? ` · ${location}` : ""}`,
      ...passages.map(quote => `  “${quote.text}”${quote.location ? ` · ${quote.location}` : ""}`)].join("\n");
  }));
  section("Findings", findings.join("\n\n"));
  section("Evidence gaps", report.gaps.map(gap => `- ${gap}`).join("\n"));
  section("Conclusion", report.conclusion);
  section("References", report.groups.map(group => `[${group.number}] ${group.citation}${group.link ? ` · ${group.link}` : ""}${group.warning ? `\n  ${group.warning}` : ""}`).join("\n"));
  return lines.join("\n") + "\n";
}
