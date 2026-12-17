import { escapeHtml } from "../util.js";

// Only presentational Markdown is supported in claims. Match the original
// text, escape each fragment once, and never create links or load images.
function inline(text, rich) {
  const pattern = /`([^`\n]+)`|\*\*(\S(?:.*?\S)?)\*\*|(?<!\w)__(\S(?:.*?\S)?)__(?!\w)|(?<![\w*])\*([^*\s](?:[^*]*?[^*\s])?)\*(?![\w*])|(?<!\w)_([^_\s](?:[^_]*?[^_\s])?)_(?!\w)|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/gu;
  const render = rich ? escapeHtml : value => value;
  let result = "", cursor = 0;
  for (const match of text.matchAll(pattern)) {
    result += render(text.slice(cursor, match.index));
    const [, code, bold, strong, italic, emphasis, label, url] = match;
    const tag = code ? "code" : bold || strong ? "strong" : "em";
    const value = render(code || bold || strong || italic || emphasis || label);
    result += label ? value + " (" + render(url) + ")" : rich ? `<${tag}>${value}</${tag}>` : value;
    cursor = match.index + match[0].length;
  }
  return result + render(text.slice(cursor));
}

export function ideaText(text, rich = false) {
  return String(text ?? "").trim().split(/\r?\n/).map(line => {
    const heading = /^#{1,6}\s+/.test(line);
    const content = inline(line.replace(/^#{1,6}\s+/, "").replace(/^\s*[-*+]\s+/, "• "), rich);
    return rich && heading ? `<strong>${content}</strong>` : content;
  }).join(rich ? "<br>" : " ");
}
