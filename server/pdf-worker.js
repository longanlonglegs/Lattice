const { parentPort, workerData } = require("node:worker_threads");
const { MAX_SOURCE_CHARS } = require("./config");
async function pdfPages(bytes) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: true, verbosity: 0 }).promise;
  try {
    const pages = [];
    let total = 0;
    let lastRead = 0;
    for (let pageNo = 1; pageNo <= Math.min(pdf.numPages, 100) && total < MAX_SOURCE_CHARS; pageNo += 1) {
      lastRead = pageNo;
      const page = await pdf.getPage(pageNo);
      const text = (await page.getTextContent()).items.map(item => item.str + (item.hasEOL ? " " : "")).join("").replace(/\s+/g, " ").trim();
      if (text) { pages.push({ label: `p. ${pageNo}`, text: text.slice(0, MAX_SOURCE_CHARS - total) }); total += text.length; }
    }
    const info = (await pdf.getMetadata().catch(() => null))?.info || {};
    const pdfInfo = { title: String(info.Title || "").trim(), author: String(info.Author || "").trim(), date: String(info.CreationDate || "") };
    return { pages, totalPages: pdf.numPages, truncated: lastRead < pdf.numPages || total > MAX_SOURCE_CHARS, pdfInfo };
  } finally {
    await pdf.destroy();
  }
}

pdfPages(workerData).then(result => parentPort.postMessage(result)).catch(() => { throw new Error("PDF could not be read"); });
