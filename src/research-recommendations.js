// Query planning and ranking are local. No quotes, file contents or experiment notes are used.
const stop = new Set("a an the and or of for to in on at by with from as is are was were be been being that this these those it its we our you your their they may can could would should will do does how what why when which whether than then into more less most study studies research paper papers effect effects influence impact using based results show shows suggest suggests significantly compared increase increases decrease decreases high higher low lower current through between during under over not no has have had also such pdf text pasted notes untitled project".split(" "));
const normal = value => String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export function researchTerms(value) {
  const words = normal(value).match(/\bvitamin [a-z]\d*\b|[\p{L}\p{N}]+/gu) || [];
  return [...new Set(words.filter(word => word.length > 1 && word.length <= 100 && !stop.has(word) && !/^\d+$/.test(word)))].slice(0, 12);
}
export function normalizedDoi(value) {
  const doi = String(value || "").trim().toLowerCase().replace(/^(?:(?:https?:\/\/)?(?:dx\.)?doi\.org\/|doi:\s*)/, "").split(/[?#]/)[0];
  return /^10\.\d{4,9}\/\S+$/.test(doi) ? doi : "";
}

export function paperSaved(sources, paper) {
  const doi = normalizedDoi(paper.doi);
  const title = normal(paper.title);
  return sources.some(source => (doi && source.doi === doi) || (title && normal(source.title) === title));
}

export function topicTitle(text) {
  return String(text || "").replace(/^(?:Needs published evidence|Needs a second source|Find evidence):\s*/i, "").trim();
}

// Stay within Crossref’s limit without cutting off the last word.
function queryFor(terms) {
  const words = [];
  for (const term of new Set(terms)) {
    if ([...words, term].join(" ").length > 300) break;
    words.push(term);
  }
  return words.join(" ");
}

export function focusQuery(text) {
  const title = topicTitle(text).replace(/(?:Check whether published work agrees with your results\.|Look for an independent source or a replication\.)$/i, "").trim();
  return queryFor(researchTerms(title).slice(0, 10)) || (title.length <= 300 ? title : "");
}

export function recommendationContext(project) {
  const sources = (project?.sources || []).filter(source => !source.origin || source.origin === "external").map(source => {
    const title = source.meta?.title || source.title || "";
    const doi = [source.meta?.doi, source.doi, source.originalUrl, source.meta?.url, source.url].map(normalizedDoi).find(Boolean) || "";
    // A saved link with no readable title is useful for duplicate checks, not as a topic.
    const terms = /^(?:https?:\/\/|(?:dx\.)?doi\.org\/)/i.test(title) || normalizedDoi(title) ? [] : researchTerms(title);
    return { title, doi, terms };
  });
  const hypothesis = String(project?.hypothesis || "").trim();
  const question = String(project?.question || "").trim();
  const focus = researchTerms(hypothesis || question);
  const plans = [];
  function plan(label, detail, terms) {
    const query = queryFor(terms);
    if (query.length >= 3 && !plans.some(item => item.query === query)) plans.push({ label, detail, query });
  }
  plan(hypothesis ? "Hypothesis" : "Question", hypothesis || question, focus.slice(0, 8));
  for (const source of sources.filter(source => source.terms.length).slice(-3).reverse()) {
    plan("Related to a source", source.title, [...focus.slice(0, 3), ...source.terms.slice(0, 5)]);
  }
  return { hypothesis, question, sources, focus, plans, key: JSON.stringify([project?.id, hypothesis, question, sources]) };
}

export function rankRecommendations(candidates, context) {
  const seen = new Set();
  const matches = (text, terms) => terms.filter(term => (` ${text} `).includes(` ${term} `));
  return candidates.flatMap(paper => {
    const doi = normalizedDoi(paper.doi);
    if (!doi || seen.has(doi) || paperSaved(context.sources, paper)) return [];
    seen.add(doi);
    const title = normal(paper.title);
    const text = `${title} ${normal(paper.abstract)}`;
    const focusMatches = matches(text, context.focus);
    const sourceMatches = context.sources.map(source => ({ source, terms: matches(text, source.terms) })).sort((a, b) => b.terms.length - a.terms.length);
    const closest = sourceMatches[0];
    const score = matches(title, context.focus).length * 4 + focusMatches.length * 2 + Math.min(closest?.terms.length || 0, 5);
    if (score < 2) return [];
    let reason;
    if (focusMatches.length) reason = `Matches your ${context.hypothesis ? "hypothesis" : "question"} on ${focusMatches.slice(0, 3).join(", ")}.`;
    else reason = `Shares ${closest.terms.slice(0, 3).join(", ")} with “${closest.source.title}”.`;
    return [{ ...paper, score, reason }];
  }).sort((a, b) => b.score - a.score).slice(0, 12);
}
