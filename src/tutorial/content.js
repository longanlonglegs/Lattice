// The practice project used by the guided tour: a deliberately simple question about bean plants and sunlight.
// Everything here is fictional and labelled as such. The "AI" answers below are written in advance; the tour's
// mock server (mock-api.js) hands them back with realistic delays so the real app runs its real progress screens.

export const practice = {
  name: "Sunlight and bean plants",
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
  [C.s1a, C.g1, "supports", 0.93, "The study's full-sun beans grew taller than shaded ones, as the guess predicts."],
  [C.s1b, C.g1, "supports", 0.7, "Thicker stems and more leaves point to more growth in full sun."],
  [C.s1c, C.g1, "explains", 0.84, "Photosynthesis gives a reason why more light could mean more growth."],
  [C.e1, C.g1, "contradicts", 0.88, "In your experiment, the plant with almost no light grew taller."],
  [C.s2a, C.g1, "refines", 0.82, "Adds a condition: plants with very little light can grow tall too, by stretching thin."],
  [C.e2, C.g1, "refines", 0.74, "Suggests sunlight changes how healthy a plant is, not only how tall it gets."],
  [C.e1, C.s1a, "contradicts", 0.87, "Your cupboard bean grew taller with less light; the study found full-sun beans grew taller."],
  [C.s2a, C.e1, "explains", 0.9, "Etiolation explains why the cupboard bean grew taller but thin."],
  [C.s2b, C.e1, "explains", 0.81, "Auxin building up in the dark explains the cupboard bean's extra height."],
  [C.e2, C.s1b, "same", 0.86, "Both say plants with more light grow sturdier, with more leaves."],
  [C.s1b, C.g3, "supports", 0.91, "Thicker stems and more leaves in full sun are signs of sturdier plants."],
  [C.e2, C.g3, "supports", 0.9, "Your windowsill bean was the greener, sturdier plant."],
  [C.s1c, C.g3, "explains", 0.83, "Photosynthesis explains why more light builds more stem and leaf."],
  [C.s1a, C.g3, "supports", 0.72, "Full-sun plants also grew more over four weeks."],
  [C.s2a, C.g4, "supports", 0.93, "Seedlings in darkness grow unusually tall as they search for light."],
  [C.e1, C.g4, "supports", 0.9, "Your cupboard bean grew taller than the windowsill bean."],
  [C.s2b, C.g4, "explains", 0.86, "Auxin building up in the dark explains the stretching."],
  [C.s1a, C.g4, "refines", 0.7, "Over four weeks, plants with more light ended up taller, so the stretch may not last."]
];

// Pairs of evidence that should be compared with each other share a "topic" in the fake embeddings, so the real
// pipeline picks them as each other's nearest ideas.
export const topics = [[C.e1, C.s1a], [C.s2a, C.e1], [C.s2b, C.e1], [C.e2, C.s1b]];

// The pre-written AI read, per hypothesis guess.
export const guessReads = {
  [C.g1]: {
    verdict: "mixed",
    agreement: "The study found full-sun beans grew about 40% taller over four weeks, with thicker stems and more leaves, and photosynthesis explains why light helps.",
    agree: [C.s1a, C.s1b, C.s1c],
    disagreement: "Your cupboard bean grew taller in the dark, and the reading on etiolation says seedlings in darkness stretch tall and thin.",
    disagree: [C.e1, C.s2a],
    revision: "Bean plants grow healthier and sturdier with more sunlight, even though plants in the dark can stretch taller at first.",
    suggestions: [
      { action: "Measure leaves and stem thickness as well as height", reason: "Height alone can't tell a strong plant from a stretched one.", priority: "now" },
      { action: "Keep the experiment going for longer than three weeks", reason: "The study ran for four weeks; stretching in the dark may not last.", priority: "next" }
    ]
  },
  [C.g2]: {
    verdict: "untested",
    agreement: "",
    agree: [],
    disagreement: "",
    disagree: [],
    revision: "",
    suggestions: [{ action: "Grow two beans in a dark pot and a light pot, with the same light and water", reason: "No card says anything about pot colour yet.", priority: "later" }]
  },
  [C.g3]: {
    verdict: "supported",
    agreement: "Your windowsill bean and the study's full-sun beans were both sturdier, with more leaves, and photosynthesis explains why.",
    agree: [C.e2, C.s1b, C.s1c, C.s1a],
    disagreement: "",
    disagree: [],
    revision: "",
    suggestions: [{ action: "Repeat the experiment with five plants in each spot", reason: "One plant per spot could be down to chance.", priority: "next" }]
  },
  [C.g4]: {
    verdict: "supported",
    agreement: "Your cupboard bean stretched taller, as etiolation predicts, and auxin building up in the dark explains it.",
    agree: [C.e1, C.s2a, C.s2b],
    disagreement: "Over four weeks the study's full-sun beans ended up taller, so the stretch may not last.",
    disagree: [C.s1a],
    revision: "",
    suggestions: [{ action: "Measure both plants every few days", reason: "That shows when the plant in the light catches up.", priority: "now" }]
  }
};

export const overviews = {
  first: "Sources agree that beans with more light grow sturdier, with thicker stems and more leaves. They disagree on height: the study found full-sun beans grew about 40% taller, while your cupboard bean grew taller in the dark. The reading on etiolation suggests why: seedlings in darkness stretch tall and thin. Nothing tests the pot colour yet.",
  revised: "With the updated hypothesis, the evidence lines up. More light gave greener, sturdier plants in both the study and your experiment, and the bean in the dark stretched taller at first, which etiolation explains. The pot colour is still untested, and one plant per spot is a small sample."
};

export const contradiction = {
  pair: [C.e1, C.s1a],
  title: "Does more light mean taller?",
  explanation: "Your cupboard bean grew taller with almost no light, but the study's full-sun beans grew about 40% taller than shaded ones.",
  resolve: "The cupboard bean was pale and floppy, which matches etiolation: stretching, not healthy growth. Compare plants over a longer time, and measure leaves and stem thickness as well as height."
};

export const gaps = [
  { title: "Pot colour is untested", explanation: "No source or experiment says anything about pot colour.", research: "Grow two identical beans side by side, one in a dark pot and one in a light pot.", related: [C.g2] },
  { title: "Only one plant per spot", explanation: "Your experiment used one bean in each spot, so chance could explain the difference.", research: "Repeat with five or more plants in each spot.", related: [C.e1, C.e2] }
];

// Paper suggestions for the Research view. All fictional; 10.5555 is Crossref's prefix reserved for tests.
export const papers = [
  { title: "Shade, stretch and strength: stem growth of bean seedlings in low light", authors: ["Priya Nair", "Tom Becker"], year: "2022", venue: "Practice Journal of Plant Growth (fictional)", doi: "10.5555/lattice-tour.101", abstract: "Bean plants grown with less sunlight grew taller stems in the first two weeks but had thinner stems and fewer leaves. Plants in full sunlight caught up in height by week four." },
  { title: "Does pot colour change soil temperature and plant growth?", authors: ["Jonas Weber"], year: "2021", venue: "Practice Notes in Horticulture (fictional)", doi: "10.5555/lattice-tour.102", abstract: "Dark pots in direct sunlight warmed the soil by up to 4 °C. Bean plants in dark pots grew slightly faster in cool weather and slightly slower in hot weather." },
  { title: "Measuring plant health beyond height: a classroom guide", authors: ["Grace Mensah", "Ola Sørensen", "Ken Ito"], year: "2023", venue: "Practice Science Teaching Review (fictional)", doi: "10.5555/lattice-tour.103", abstract: "Height alone misleads when plants stretch for light. We suggest counting leaves, measuring stem thickness and recording leaf colour when comparing bean plants grown in sunlight and shade." },
  { title: "How much sunlight do bean plants need?", authors: ["Rosa Delgado"], year: "2019", venue: "Practice Garden Science (fictional)", doi: "10.5555/lattice-tour.104", abstract: "Bean plants given six or more hours of sunlight a day grew the most leaves and pods. Below three hours, plants grew tall and spindly." }
].map(paper => ({ ...paper, url: `https://doi.org/${paper.doi}` }));
