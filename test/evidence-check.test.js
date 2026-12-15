const test = require("node:test");
const assert = require("node:assert/strict");
const { verifiedCards } = require("../server/routes/extract");
const { installBrowser } = require("./helpers/browser-account");

let allowSearch = false;
const citation = { title: "Thermal effects", authors: ["One Person"], year: "2020", doi: "10.1234/ABC" };
const browser = installBrowser({ server: null, cookie: "", routes: {
  "/api/auth/session": () => [200, { enabled: true, user: { id: "student" }, epoch: "legacy", permissions: { search: allowSearch }, csrf: "token" }],
  "/api/lookup-doi": ({ doi }) => doi === citation.doi ? [200, { meta: citation }] : [404, {}]
} });

test("source and editor verification reject numerically or mathematically altered excerpts", async () => {
  const { quoteInPages } = await import("../src/records.js");
  for (const [original, altered] of [["−5.2", "5.2"], ["5.2", "52"], ["< 0.05", "> 0.05"], ["≤ 0.05", "0.05"], ["10²", "102"], ["50%", "50"], ["15", "5"], ["2/3", "23"], ["+3", "−3"], ["1.2 × 10⁻³", "1.2 × 10³"]]) {
    const suffix = " was the result reported after seven days of observation.";
    const pages = [{ text: original + suffix, label: "p. 2" }];
    const accepted = quote => verifiedCards([{ quote, claim: "Claim." }], pages).length;
    assert.equal(accepted(original + suffix), 1);
    assert.equal(accepted(altered + suffix), 0, original + " changed to " + altered);
    assert.equal(quoteInPages(original + suffix, pages), true);
    assert.equal(quoteInPages(altered + suffix, pages), false);
  }
  assert.equal(quoteInPages("The rate was 17", [{ text: "The rate was 17%." }]), false);
  assert.equal(quoteInPages("Final rate −5.2% per day", [{ text: "Final rate -5.2 % per day." }]), true);
});

test("citation comparisons preserve the saved reference and distinguish missing from differing fields", async () => {
  const { compareCitation, sourceDoi } = await import("../src/records.js");
  const source = { originalUrl: "https://doi.org/10.1234/abc?private=1#test", meta: { title: "Thermal effects.", year: "2021", authors: ["A. Student"] } };
  const before = structuredClone(source);
  const fields = compareCitation(source, citation);
  assert.equal(sourceDoi(source), "10.1234/abc");
  assert.equal(sourceDoi({ originalUrl: "https://example.edu/10.1234/abc" }), "");
  assert.equal(sourceDoi({ meta: { doi: "doi:10.1234/ABC" } }), citation.doi);
  assert.deepEqual(fields.filter(field => field.status === "different").map(field => field.key), ["authors", "year"]);
  assert.deepEqual(fields.filter(field => field.status === "incomplete").map(field => field.key), ["venue"]);
  assert.deepEqual(source, before);
});

test("citation checks require account and search permission, send only the DOI and distinguish a missing record", async () => {
  const { lookupCitation } = await import("../src/citation-check.js");
  await assert.rejects(lookupCitation(citation.doi), { status: 401 });
  assert.equal(browser.requests.length, 0);
  const db = await import("../src/db.js");
  db.configureAccount("student", "legacy");
  await assert.rejects(lookupCitation(citation.doi), { status: 403 });
  assert.equal(browser.requests.some(entry => entry.path === "/api/lookup-doi"), false);
  allowSearch = true;
  assert.deepEqual(await lookupCitation(citation.doi), citation);
  assert.deepEqual(browser.requests.at(-1).body, { doi: citation.doi });
  await assert.rejects(lookupCitation("10.1234/unknown"), /No Crossref record/);
});

test("an edited passage is excluded immediately and can rejoin analysis only on a match", async () => {
  const { editQuote } = await import("../src/quote-editor.js");
  const { currentProject, setWorkspace } = await import("../src/state.js");
  const { putText } = await import("../src/db.js");
  const { inputsForAi } = await import("../src/insights.js");
  const { webCards } = await import("../src/pipeline.js");
  const original = "The measured change in mass was −3.5%.";
  const wrong = "The measured change in mass was 35%.";
  const source = { id: "src", title: "Paper" };
  const item = { id: 1, claim: "Change in mass", origin: "external", state: "approved", sourceId: source.id, quotes: [{ text: original, location: "p. 1" }] };
  setWorkspace({ activeId: "p", projects: [{ id: "p", title: "Study", sources: [source], cards: [item] }] });
  await putText(source.id, [{ label: "p. 2", text: original }]);
  const project = currentProject();
  const card = project.cards[0];
  const update = text => new Promise(resolve => editQuote(card, 0, text, resolve));
  const invalid = update(wrong);
  assert.equal(webCards(project).length, 0);
  assert.equal(inputsForAi().evidence.length, 0);
  await invalid;
  assert.equal(card.quotes[0].missing, true);
  card.quotes.push({ text: "Other verified quote", location: "p. 3" });
  assert.equal(inputsForAi().evidence[0].quote, "Other verified quote");
  assert.equal(inputsForAi().evidence[0].page, "p. 3");
  await update(original);
  assert.equal(card.quotes[0].missing, undefined);
  assert.equal(card.quotes[0].location, "p. 2 · Paper");
  assert.equal(inputsForAi().evidence[0].quote, original + " … Other verified quote");
});

test("basic extraction and hypothesis splitting keep decimal values and final lines", async () => {
  const { claimsFromText } = await import("../src/ingest.js");
  const { sentenceGuesses } = await import("../src/records.js");
  const text = "The temperature decreased by 5.3 °C. The estimated change was −3.5%";
  const expected = ["The temperature decreased by 5.3 °C.", "The estimated change was −3.5%"];
  assert.deepEqual(claimsFromText(text, { id: "s", title: "Source" }).map(card => card.claim), expected);
  assert.deepEqual(sentenceGuesses(text).map(item => item.guess), expected);
});
