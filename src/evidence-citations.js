// Resolve saved AI prose against real cards without inventing evidence links.
export function evidenceCitations(text, ids, cards) {
  const known = new Map([...cards.values()].map(card => [String(card.id), card]));
  const references = [];
  const numberFor = id => {
    if (!known.has(id)) return null;
    if (!references.includes(id)) references.push(id);
    return references.indexOf(id) + 1;
  };
  (ids || []).forEach(id => numberFor(String(id)));
  let prefix = '';
  const parts = String(text || '').split(/(\b\d{10,}\b)/g).filter(Boolean).map(value => {
    if (!/^\d{10,}$/.test(value)) { prefix += value; return { text: value }; }
    const number = numberFor(value);
    const citationContext = /(?:evidence|references?|citations?)\s*[:#]?[\s\d,[\]]*$/i.test(prefix);
    prefix += value;
    return number ? { id: value, number } : { text: citationContext ? '[reference unavailable]' : value };
  });
  return { parts, cards: references.map(id => known.get(id)) };
}
