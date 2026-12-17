// The practice project used by the guided tour: a deliberately simple question about bean plants and sunlight.
// Everything here is fictional and labelled as such. The "AI" answers below are written in advance; the tour's
// mock server (mock-api.js) hands them back with realistic delays so the real app runs its real progress screens.

export const practice = {
  name: "Light exposure and seedling growth",
  colour: "sage",
  question: "Do bean plants grow taller when they get more sunlight?",
  hypothesis: "Bean plants grow taller with more sunlight. The colour of the pot makes no difference.",
  revised: "Bean plants grow healthier and sturdier with more sunlight, even though plants in the dark stretch taller at first. The colour of the pot makes no difference.",
  revisionNote: "My cupboard bean grew taller but weak, so height alone isn't the right measure.",
  experiment: {
    label: "Windowsill vs cupboard beans",
    text: "I planted two bean seeds in identical pots on 3 March. One pot sat on a sunny windowsill and the other in a dark cupboard, and both got 50 ml of water every two days. After three weeks the cupboard plant was taller, 24 cm against 18 cm for the windowsill plant. The cupboard plant was pale yellow and its stem flopped over, while the windowsill plant was dark green with six strong leaves."
  },
  link: "https://example.org/bean-light-study",
  study: {
    title: "Light level and growth of common bean seedlings",
    authors: ["Maya Rivera", "Lin Chen"],
    year: "2020",
    venue: "Journal of Classroom Botany (fictional)",
    text: "Light level and growth of common bean seedlings\nMaya Rivera, Lin Chen\nJournal of Classroom Botany (fictional), 2020\nWe grew 60 bean seedlings under three light levels for four weeks. Plants in full sun were on average 40% taller after four weeks than plants in partial shade. Plants in full sun also had thicker stems and more leaves. Light is the energy source for photosynthesis, so plants with more light can build more stem and leaf tissue."
  },
  reading: {
    title: "Why seedlings stretch in the dark",
    authors: ["Ada Okoye"],
    year: "2019",
    venue: "Practice reading (fictional)",
    text: "Why seedlings stretch in the dark. Seedlings that sprout in darkness grow unusually tall and thin, a response called etiolation. The stem stretches quickly as the plant searches for light, while its leaves stay small and yellow. This stretching is driven by a growth hormone, auxin, which builds up when light is missing. Once the seedling reaches light, stem growth slows and the plant turns green."
  }
};

// The claims every card and guess in the practice project uses, so relations and the AI read can find them by text.
const C = {
  e1: "The bean kept in a dark cupboard grew taller than the one on a sunny windowsill: 24 cm against 18 cm after three weeks.",
  e2: "The windowsill bean was dark green with six strong leaves, while the cupboard bean was pale yellow and floppy.",
  s1a: "Bean plants in full sun grew about 40% taller over four weeks than plants in partial shade.",
  s1b: "Bean plants in full sun had thicker stems and more leaves than plants in partial shade.",
  s1c: "More light lets plants photosynthesise more, so they can build more stem and leaf tissue.",
  s2a: "Seedlings kept in darkness grow unusually tall and thin as they search for light, a response called etiolation.",
  s2b: "The stretching happens because the growth hormone auxin builds up when light is missing.",
  g1: "Bean plants grow taller with more sunlight.",
  g2: "The colour of the pot makes no difference to how bean plants grow.",
  g3: "Bean plants grow healthier and sturdier with more sunlight.",
  g4: "Bean plants kept in the dark stretch taller at first."
};
export const claims = C;

// Cards "extracted" from each practice source. Every quote appears word for word in the source text.
export const extracted = {
  experiment: {
    info: { title: "", authors: [], year: "", venue: "", doi: "" },
    cards: [
      { claim: C.e1, short: "Cupboard bean grew taller than windowsill bean", quotes: ["After three weeks the cupboard plant was taller, 24 cm against 18 cm for the windowsill plant."] },
      { claim: C.e2, short: "Windowsill bean was greener and sturdier", quotes: ["The cupboard plant was pale yellow and its stem flopped over, while the windowsill plant was dark green with six strong leaves."] }
    ]
  },
  study: {
    info: { title: practice.study.title, authors: practice.study.authors, year: practice.study.year, venue: practice.study.venue, doi: "" },
    cards: [
      { claim: C.s1a, short: "Full-sun beans grew 40% taller in four weeks", quotes: ["Plants in full sun were on average 40% taller after four weeks than plants in partial shade."] },
      { claim: C.s1b, short: "Full-sun beans had thicker stems, more leaves", quotes: ["Plants in full sun also had thicker stems and more leaves."] },
      { claim: C.s1c, short: "More light fuels more growth", quotes: ["Light is the energy source for photosynthesis, so plants with more light can build more stem and leaf tissue."] }
    ]
  },
  reading: {
    info: { title: practice.reading.title, authors: practice.reading.authors, year: practice.reading.year, venue: practice.reading.venue, doi: "" },
    cards: [
      { claim: C.s2a, short: "In the dark, seedlings stretch tall and thin", quotes: ["Seedlings that sprout in darkness grow unusually tall and thin, a response called etiolation."] },
      { claim: C.s2b, short: "Auxin build-up in the dark drives stretching", quotes: ["This stretching is driven by a growth hormone, auxin, which builds up when light is missing."] }
    ]
  }
};

// Which practice source a block of text is, by phrases only it contains.
export function practiceSourceOf(text) {
  if (/planted two bean seeds/i.test(text)) return "experiment";
  if (/60 bean seedlings/i.test(text)) return "study";
  if (/etiolation/i.test(text)) return "reading";
  return null;
}

// How the hypothesis is split into guesses, for each version the tour writes.
export const splits = [
  { hypothesis: practice.hypothesis, guesses: [
    { guess: C.g1, quote: "Bean plants grow taller with more sunlight." },
    { guess: C.g2, quote: "The colour of the pot makes no difference." }
  ] },
  { hypothesis: practice.revised, guesses: [
    { guess: C.g3, quote: "Bean plants grow healthier and sturdier with more sunlight" },
    { guess: C.g4, quote: "plants in the dark stretch taller at first" },
    { guess: C.g2, quote: "The colour of the pot makes no difference." }
  ] }
];

// How pairs of ideas relate: [from, to, relation, confidence, rationale]. Pairs not listed are judged "none".
export const relations = [
  [C.s1a, C.g1, "supports", 0.93, "The study found greater mean height in full sun than in partial shade, as predicted."],
  [C.s1b, C.g1, "supports", 0.7, "The full-sun group had thicker stems and more leaves, two additional measures of growth."],
  [C.s1c, C.g1, "explains", 0.84, "Photosynthesis offers a mechanism for greater growth with more light."],
  [C.e1, C.g1, "contradicts", 0.88, "In the lab, the seedling in darkness grew taller than the one on the windowsill."],
  [C.s2a, C.g1, "refines", 0.82, "Etiolation can increase early stem length in low light."],
  [C.e2, C.g1, "refines", 0.74, "Leaf colour and stem strength provide additional measures of plant health."],
  [C.e1, C.s1a, "contradicts", 0.87, "The lab recorded greater height in darkness. The study found greater mean height in full sun than in partial shade."],
  [C.s2a, C.e1, "explains", 0.9, "Etiolation could explain the taller, weaker stem observed in darkness."],
  [C.s2b, C.e1, "explains", 0.81, "The reading links auxin accumulation in darkness to rapid stem elongation."],
  [C.e2, C.s1b, "same", 0.86, "Both sources associate greater light exposure with sturdier plants and more leaves."],
  [C.s1b, C.g3, "supports", 0.91, "The study found thicker stems and more leaves in full sun."],
  [C.e2, C.g3, "supports", 0.9, "The seedling on the windowsill had greener leaves and a stronger stem."],
  [C.s1c, C.g3, "explains", 0.83, "Photosynthesis supplies energy for stem and leaf growth."],
  [C.s1a, C.g3, "supports", 0.72, "The full-sun group also grew taller over four weeks."],
  [C.s2a, C.g4, "supports", 0.93, "The reading describes rapid stem elongation in seedlings grown in darkness."],
  [C.e1, C.g4, "supports", 0.9, "After three weeks, the seedling in darkness was taller than the one on the windowsill."],
  [C.s2b, C.g4, "explains", 0.86, "The reading identifies auxin accumulation as a possible mechanism for stem elongation."],
  [C.s1a, C.g4, "refines", 0.7, "After four weeks, seedlings in full sun were taller than those in partial shade. The timing of measurements may affect the comparison."]
];

// Pairs of evidence that should be compared with each other share a "topic" in the fake embeddings, so the real
// pipeline picks them as each other's nearest ideas.
export const topics = [[C.e1, C.s1a], [C.s2a, C.e1], [C.s2b, C.e1], [C.e2, C.s1b]];

// The pre-written AI read, per hypothesis guess.
export const guessReads = {
  [C.g1]: {
    verdict: "mixed",
    agreement: "After four weeks, seedlings in full sun were about 40% taller on average than those in partial shade. They also had thicker stems and more leaves.",
    agree: [C.s1a, C.s1b, C.s1c],
    disagreement: "The seedling in darkness grew taller in the lab. The reading describes how etiolation can cause stems to elongate in darkness.",
    disagree: [C.e1, C.s2a],
    revision: "Bean plants grow healthier and sturdier with more sunlight, even though plants in the dark can stretch taller at first.",
    suggestions: [
      { action: "Record leaf count and stem thickness alongside height", reason: "A taller stem can also be a sign of etiolation.", priority: "now" },
      { action: "Extend the observation period beyond three weeks", reason: "The study ran for four weeks. Matching its duration would help assess whether early elongation persists.", priority: "next" }
    ]
  },
  [C.g2]: {
    verdict: "untested",
    agreement: "",
    agree: [],
    disagreement: "",
    disagree: [],
    revision: "",
    suggestions: [{ action: "Grow two seedlings, one in a dark pot and one in a light pot, under equal light and water conditions", reason: "No source tests the effect of pot colour.", priority: "later" }]
  },
  [C.g3]: {
    verdict: "supported",
    agreement: "The windowsill seedling had six strong green leaves. The study also found thicker stems and more leaves in full sun.",
    agree: [C.e2, C.s1b, C.s1c, C.s1a],
    disagreement: "",
    disagree: [],
    revision: "",
    suggestions: [{ action: "Repeat the experiment with five plants per condition", reason: "One plant per condition leaves individual variation unaccounted for.", priority: "next" }]
  },
  [C.g4]: {
    verdict: "supported",
    agreement: "The seedling in darkness grew taller. The reading links this pattern to etiolation and auxin accumulation.",
    agree: [C.e1, C.s2a, C.s2b],
    disagreement: "The four-week study compared full sun with partial shade. The lab compared a sunny windowsill with darkness over three weeks.",
    disagree: [C.s1a],
    revision: "",
    suggestions: [{ action: "Measure both plants every few days", reason: "Repeated measurements can show whether the height difference narrows over time.", priority: "now" }]
  }
};

export const overviews = {
  first: "The study found that seedlings in full sun were about 40% taller on average than those in partial shade after four weeks. In the lab, the seedling in darkness was taller after three weeks, yet its stem was weak. Etiolation may explain the difference. Neither comparison tests pot colour.",
  revised: "Both the lab notes and the study associate greater light exposure with sturdier plants. The early height gain in darkness is consistent with etiolation. The lab used only one seedling per condition, and the effect of pot colour remains untested."
};

export const contradiction = {
  pair: [C.e1, C.s1a],
  title: "How does light exposure affect height?",
  explanation: "In the lab, the seedling in darkness was taller after three weeks. In the study, seedlings in full sun were about 40% taller than those in partial shade after four weeks.",
  resolve: "The weak stem and pale leaves are consistent with etiolation. Compare the same light conditions over a longer period and record leaf count, stem thickness and height."
};

export const gaps = [
  { title: "Effect of pot colour", explanation: "The available evidence does not test whether pot colour affects growth.", research: "Grow two comparable seedlings side by side, one in a dark pot and one in a light pot.", related: [C.g2] },
  { title: "One seedling per condition", explanation: "The lab used one seedling per condition. Individual variation could explain the difference.", research: "Repeat with five or more plants per condition.", related: [C.e1, C.e2] }
];

// Paper suggestions for the Research view. All fictional; 10.5555 is Crossref's prefix reserved for tests.
export const papers = [
  { title: "Shade, stretch and strength: stem growth of bean seedlings in low light", authors: ["Priya Nair", "Tom Becker"], year: "2022", venue: "Practice Journal of Plant Growth (fictional)", doi: "10.5555/lattice-tour.101", abstract: "Bean plants grown with less sunlight grew taller stems in the first two weeks but had thinner stems and fewer leaves. Plants in full sunlight caught up in height by week four." },
  { title: "Does pot colour change soil temperature and plant growth?", authors: ["Jonas Weber"], year: "2021", venue: "Practice Notes in Horticulture (fictional)", doi: "10.5555/lattice-tour.102", abstract: "Dark pots in direct sunlight warmed the soil by up to 4 °C. Bean plants in dark pots grew slightly faster in cool weather and slightly slower in hot weather." },
  { title: "Measuring plant health beyond height: a classroom guide", authors: ["Grace Mensah", "Ola Sørensen", "Ken Ito"], year: "2023", venue: "Practice Science Teaching Review (fictional)", doi: "10.5555/lattice-tour.103", abstract: "Height alone misleads when plants stretch for light. We suggest counting leaves, measuring stem thickness and recording leaf colour when comparing bean plants grown in sunlight and shade." },
  { title: "How much sunlight do bean plants need?", authors: ["Rosa Delgado"], year: "2019", venue: "Practice Garden Science (fictional)", doi: "10.5555/lattice-tour.104", abstract: "Bean plants given six or more hours of sunlight a day grew the most leaves and pods. Below three hours, plants grew tall and spindly." }
].map(paper => ({ ...paper, url: `https://doi.org/${paper.doi}` }));
