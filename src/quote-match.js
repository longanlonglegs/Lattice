// The server and the editor must agree on which passages occur in the source.
// Ignore layout and prose punctuation, but keep numbers, units and operators.
// Protect exponents and subscripts before folding PDF ligatures with NFKC.
export function quoteText(value) {
  const clean = String(value ?? "")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g, "^$&")
    .replace(/[₀₁₂₃₄₅₆₇₈₉₊₋]+/g, "_$&")
    .normalize("NFKC").toLowerCase()
    .replace(/[−–]/g, "-");
  const tokens = clean.match(/[\p{L}\p{M}]+|\p{N}+(?:[.,]\p{N}+)*|[.,]\p{N}+|[\p{Sm}\p{Sc}%‰°*/^_~]|-(?=\s*(?:[.,]?\p{N}|\s\p{L}))/gu);
  return tokens?.join(" ") || "";
}

export const normalizeForMatch = value => quoteText(value).replaceAll(" ", "");

export function quotePieces(quote, allowSkippedSentences = true) {
  const separator = allowSkippedSentences ? /\s*(?:…|\.{3})\s*|(?<=[.!?])\s+/ : /\s*(?:…|\.{3})\s*/;
  return String(quote ?? "").split(separator)
    .map(text => ({ text, norm: quoteText(text) })).filter(piece => piece.norm);
}

// Whole tokens prevent a quote starting at "5" in "15". Also guard the
// boundaries of each excerpt against dropping the sign in −5 or the % in 5%.
function findPiece(text, norm, from) {
  for (let at = text.indexOf(norm, from); at >= 0; at = text.indexOf(norm, at + 1)) {
    const end = at + norm.length;
    if ((at && text[at - 1] !== " ") || (end < text.length && text[end] !== " ")) continue;
    if (/^[.,]?\p{N}/u.test(norm) && /[-+±<>≤≥≈~^_]/.test(text[at - 2])) continue;
    if (/\p{N}$/u.test(norm) && /[%‰°^_]/.test(text[end + 1])) continue;
    return at;
  }
  return -1;
}

// Pieces must appear in order on one page. Make any omitted text visible.
export function locateQuote(pieces, pageText) {
  let from = 0;
  let quote = "";
  for (const piece of pieces) {
    const at = findPiece(pageText, piece.norm, from);
    if (at < 0) return null;
    quote += quote ? (at === from ? " " : " … ") + piece.text : piece.text;
    from = at + piece.norm.length + 1;
  }
  return quote || null;
}
