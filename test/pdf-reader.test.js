const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { pdfPages, htmlPage } = require("../server/pdf-reader");

function fixture(count = 1) {
  const stream = "BT /F1 12 Tf 10 100 Td (Hello research) Tj ET";
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${count} /Kids [${Array.from({ length: count }, (_, i) => `${i + 5} 0 R`).join(" ")}] >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, ...Array.from({ length: count }, () => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>")];
  let pdf = "%PDF-1.4\n"; const offsets = [0];
  objects.forEach((object, i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf);
}
test("PDF worker extracts real text and caps page processing", async () => {
  const result = await pdfPages(fixture());
  assert.equal(result.pages[0].text, "Hello research"); assert.equal(result.truncated, false);
  const long = await pdfPages(fixture(101));
  assert.equal(long.pages.length, 100); assert.equal(long.totalPages, 101); assert.equal(long.truncated, true);
});
test("malformed PDFs fail without crashing the server", async () => {
  await assert.rejects(pdfPages(Buffer.from("not a PDF")), /Document could not be read/);
});
test("a stuck parser is terminated at its deadline", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "lattice-pdf-test-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const workerPath = path.join(directory, "hang.cjs");
  await fs.writeFile(workerPath, "while (true) {}");
  await assert.rejects(pdfPages(Buffer.alloc(0), { workerPath, timeoutMs: 100 }), /timed out/);
});

test("HTML parsing runs in a worker and retains citation links and readable text", async () => {
  const content = "Readable evidence about vitamin C. ".repeat(20);
  const result = await htmlPage(Buffer.from(`<meta name="citation_title" content="A paper"><meta name="citation_pdf_url" content="/paper.pdf"><article>${content}</article>`), new URL("https://example.org/paper"));
  assert.equal(result.title, "A paper"); assert.equal(result.pdfUrl, "/paper.pdf");
  assert.equal(result.text, content.trim()); assert.equal(result.truncated, false);
});
