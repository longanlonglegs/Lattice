const test = require("node:test");
const assert = require("node:assert/strict");

const load = () => import("../src/report-model.js");
const finding = (id, sourceId, claim, extras = {}) => ({
  id, sourceId, claim, state: "approved", origin: "external",
  quotes: [{ text: `Passage for ${claim}`, location: "p. 3 · Study.pdf" }], ...extras
});
const project = () => ({
  id: "project", title: "Our study", question: "How much?", hypothesis: "Less than half.",
  sources: [
    { id: "work", origin: "experiment", title: "Field notes" },
    { id: "study", title: "Study.pdf", meta: { authors: ["A. Lim"], year: 2025, title: "First study", doi: "10.9999/example" } },
    { id: "unused", title: "Uncited paper" }
  ],
  cards: [
    finding(1, "study", "Result A", { note: "Private observation" }),
    finding(2, "work", "Result B", { origin: "experiment", quotes: [{ text: "Result B", location: "Day 2 · Field notes" }] }),
    finding(3, "study", "Result C"),
    finding(4, "", "Our prediction", { origin: "hypothesis" })
  ],
  report: { methods: "I sampled twice.\nThen I compared the two.", conclusion: "The result is inconclusive." }
});

test("a school report groups approved findings by source, preserving real quotes and numbered references", async () => {
  const { buildReport, reportText } = await load();
  const report = buildReport(project());
  assert.deepEqual(report.groups.map(group => group.findings.map(finding => finding.claim)), [["Result A", "Result C"], ["Result B"]]);
  const output = reportText(report);
  assert.match(output, /Research question\nHow much\?/);
  assert.match(output, /Hypothesis\nLess than half\./);
  assert.match(output, /Result A \[1\]\n {2}“Passage for Result A” · p\. 3/);
  assert.match(output, /Result C \[1\]/);
  assert.match(output, /“Result B” \[2\] · Day 2/);
  assert.equal(output.match(/Result B/g).length, 1);
  assert.match(output, /\[1\] A\. Lim \(2025\)\. First study · https:\/\/doi.org\/10.9999\/example/);
  assert.match(output, /\[2\] Field notes \(own work\)/);
  assert.match(output, /Methods\nI sampled twice\.\nThen I compared the two\./);
  assert.match(output, /Conclusion\nThe result is inconclusive\./);
  assert.doesNotMatch(output, /Private observation|Uncited paper|Our prediction|Study\.pdf/);
});

test("practice reports identify fictional references and never link to made-up DOIs", async () => {
  const { buildReport, reportText } = await load();
  const output = reportText(buildReport({ ...project(), practice: true }));
  assert.match(output, /fictional/);
  assert.doesNotMatch(output, /doi\.org|10\.9999/);
});

test("unreviewed, superseded, orphaned or unmatched material never reaches the report or its gaps", async () => {
  const { buildReport, reportText } = await load();
  const input = project();
  input.cards.push(
    finding(5, "work", "Hidden pending", { state: "pending" }),
    finding(6, "work", "Hidden rejected", { state: "rejected" }),
    finding(7, "study", "Hidden old", { superseded: true }),
    finding(8, "deleted", "Hidden orphan"),
    finding(9, "study", "Hidden unmatched", { quotes: [{ text: "Hidden quote", missing: true }] }),
    finding(10, "study", "Hidden blank", { quotes: [{ text: " " }] })
  );
  input.cards[0].quotes.push({ text: "Hidden extra", missing: true });
  input.aiAnalysis = { gaps: ["Stale claims"] };
  const report = buildReport(input, current => {
    assert.deepEqual(current.cards.map(item => item.id), [1, 2, 3, 4]);
    assert.equal(current.aiAnalysis, null);
    return [{ title: "Needs a second source" }, { title: "Needs a second source" }];
  });
  assert.equal(report.pending, 1);
  assert.equal(report.skipped, 3);
  assert.deepEqual(report.gaps, ["Needs a second source"]);
  assert.match(reportText(report), /Evidence gaps\n- Needs a second source/);
  assert.doesNotMatch(reportText(report), /Hidden|Stale claims/);
  assert.equal(input.aiAnalysis.gaps.length, 1);
  input.versions = [{ hypothesis: "Old hypothesis." }];
  assert.deepEqual(buildReport(input, () => assert.fail("outdated hypothesis")).gaps, []);
});

test("a sparse report omits blank sections, invented material and unsafe citation links", async () => {
  const { buildReport, reportText } = await load();
  const input = { title: "Notes", question: "Why?", sources: [], cards: [] };
  assert.equal(reportText(buildReport(input)), "Notes\n\nResearch question\nWhy?\n");
  input.sources.push({ id: "a", title: "My source", meta: { url: "javascript:alert(1)" }, originalUrl: "https://user:password@example.com" });
  input.cards.push(finding(1, "a", "Observation"));
  assert.equal(buildReport(input).groups[0].link, "");
  input.sources[0].originalUrl = "https://example.com/article";
  assert.equal(buildReport(input).groups[0].link, "https://example.com/article");
});

test("report writing survives local records, cloud transfer and a new project copy", async () => {
  const { splitWorkspace, joinWorkspace, migrateWorkspace, remapProjectBundle } = await import("../src/records.js");
  const { recordsOf, projectFingerprint } = await import("../src/cloud-merge.js");
  const input = project();
  const records = splitWorkspace({ activeId: input.id, projects: [input] });
  const cloud = JSON.parse(JSON.stringify(recordsOf(records, [input.id])));
  const [restored] = migrateWorkspace(joinWorkspace(cloud)).projects;
  assert.deepEqual(restored.report, input.report);
  const result = remapProjectBundle({ project: input }, { projectId: "copy", sourceId: () => crypto.randomUUID(), cardId: () => crypto.randomUUID() });
  assert.deepEqual(result.project.report, input.report);
  const before = projectFingerprint(restored);
  restored.report.conclusion = "A changed line.";
  assert.notEqual(projectFingerprint(restored), before);
});
