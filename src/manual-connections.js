// Student decisions travel in the project backup and account snapshot. The
// analysis cache is separate, so removing a decision restores any AI suggestion.
import { pairId, relationTypes, edgeIsCurrent } from "./relations.js";

export function recordedLinks(project, cards, automated, signature) {
  const links = new Map(automated.map(edge => [edge.id, edge]));
  if (Array.isArray(project.manualConnections)) {
    for (const item of project.manualConnections) {
      if (!item || !Object.hasOwn(relationTypes, item.relation) || item.a === item.b) continue;
      const a = cards.get(item.a), b = cards.get(item.b);
      if (!a || !b || !edgeIsCurrent(item, signature(a), signature(b))) continue;
      const pair = pairId(a.id, b.id);
      if (pair.a !== item.a || pair.b !== item.b) continue;
      links.set(pair.id, {
        ...pair, relation: item.relation, direction: item.direction === "b_to_a" ? "b_to_a" : "a_to_b",
        rationale: "Linked by you.", manual: true, confidence: 1
      });
    }
  }
  return [...links.values()];
}

export function updateLink(project, cards, from, to, relation, signature) {
  if (from === to || !cards.has(from) || !cards.has(to)) return false;
  if (relation && !Object.hasOwn(relationTypes, relation)) return false;
  const pair = pairId(from, to);
  const previous = Array.isArray(project.manualConnections) ? project.manualConnections : [];
  const next = previous.filter(item => item && (item.a !== pair.a || item.b !== pair.b));
  if (relation) next.push({ ...pair, relation, direction: pair.a === from ? "a_to_b" : "b_to_a",
    aText: signature(cards.get(pair.a)), bText: signature(cards.get(pair.b)) });
  project.manualConnections = next;
  return true;
}
