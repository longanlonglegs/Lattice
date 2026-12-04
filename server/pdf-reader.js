const path = require("node:path");
const { Worker } = require("node:worker_threads");
const { MAX_DOWNLOAD_BYTES } = require("./config");

// Parsing runs off the HTTP event loop and is terminated even if the PDF parser
// hangs. Heap limits are a guardrail, not an operating-system sandbox.
function runParser(data, { timeoutMs = 15000, workerPath = path.join(__dirname, "pdf-worker.js") } = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerPath, { workerData: data, resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 } });
    let finished = false;
    const finish = async (error, result) => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      await worker.terminate();
      if (error) reject(error); else resolve(result);
    };
    const timer = setTimeout(() => finish(new Error("Document processing timed out")), timeoutMs);
    worker.once("message", result => finish(null, result));
    worker.once("error", () => finish(new Error("Document could not be read within the processing limits")));
    worker.once("exit", () => { if (!finished) finish(new Error("Document processing stopped")); });
  });
}
function pdfPages(bytes, options) {
  if (bytes.length > MAX_DOWNLOAD_BYTES) return Promise.reject(new Error("PDF is too large"));
  return runParser(bytes, options);
}
function htmlPage(bytes, url) {
  return runParser({ bytes, url: url.href }, { workerPath: path.join(__dirname, "html-worker.js") });
}
module.exports = { pdfPages, htmlPage };
