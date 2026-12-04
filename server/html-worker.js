const { parentPort, workerData } = require("node:worker_threads");
const { MAX_SOURCE_CHARS } = require("./config");
const { normalizeForMatch } = require("./routes/extract");
const { metaContent, pageMeta, decodeEntities, htmlToText } = require("./routes/fetch-source");

const html = Buffer.from(workerData.bytes).toString("utf8");
const url = new URL(workerData.url);
const title = (metaContent(html, ["citation_title", "og:title", "dc.title"]) || decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/\s+/g, " ").trim() || url.hostname).slice(0, 1000);
const rawMeta = pageMeta(html, url);
const meta = Object.fromEntries(Object.entries(rawMeta).map(([key, value]) => [key, Array.isArray(value) ? value.slice(0, 50).map(item => item.slice(0, 1000)) : value.slice(0, 1000)]));
const abstract = metaContent(html, ["citation_abstract", "dc.description", "og:description", "description"]);
let text = htmlToText(html);
if (abstract && !normalizeForMatch(text).includes(normalizeForMatch(abstract).slice(0, 200))) text = `${abstract}\n${text}`;
parentPort.postMessage({ title, meta, pdfUrl: metaContent(html, ["citation_pdf_url"]).slice(0, 8192), text: text.slice(0, MAX_SOURCE_CHARS), truncated: text.length > MAX_SOURCE_CHARS });
