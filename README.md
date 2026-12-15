# Lattice — Research Copilot v1

Lattice is a deliberately focused, local-first research workflow:

1. Create a project: name and colour, research question and hypothesis, any of your own finished work (experiment logs, results), and a required privacy acknowledgement.
2. Add a paper URL, DOI, PDF, or pasted text, and say where it's from: an external source or your experiment.
3. Lattice extracts evidence cards with AI (with a rule-based fallback): each is one claim plus the exact quote it rests on.
4. Review the cards (grouped by source); edit, save, or reject each one.
5. Export the research record as Markdown.

## Guided practice tour

Choose **Take the tour** from the menu or visit `/?tutorial=1`. Practice uses a separate database and simulated server responses; no real AI calls or account syncing are performed. The merged tour preserves account cleanup records and real guest backups. The integration from `google_stuff` is live as `lattice-tour-01e3d03` (6 December 2026). See [deployment record](docs/deployments/2026-12-06-tour.md).

## Impeccable project context

`PRODUCT.md` records confirmed product facts; `DESIGN.md` records the established visual system. The current priority is ongoing public and school use. `.impeccable/config.json` sets code-first for future landing/showcase work; app screens also build directly in code. Preserve the current interface unless a redesign is explicitly requested.

Share `PRODUCT.md`, `DESIGN.md`, `.impeccable/config.json`, `.impeccable/surfaces/`, `.impeccable/design.json` and `.impeccable/critique/ignore.md` in version control, plus `.impeccable/live/config.json` if live editing is configured later. Avoid a blanket `.impeccable/` ignore. Machine-local `config.local.json` and runtime question, mock, review and critique-snapshot data stay local. Init does not enable live injection or change production security headers.

## Run it

Use Node 22 (matching the Cloud Run image).

```bash
npm ci
npm run notices
npm start
```

Then open `http://localhost:4173` (set `PORT` to use another port). `node_modules/` is not committed, so `npm install` is required after cloning: the browser loads `pdf.js` from `node_modules/`, and the server reads PDFs from links with `pdfjs-dist`, which needs the native `@napi-rs/canvas` binary for your platform. npm installs the right one automatically; if you copy `node_modules/` between machines (for example Windows → macOS), run `npm install` again so link-fetching of PDFs keeps working.

### Research mode

Open `http://localhost:4173/research`, or choose **Research** in the menu. After sign-in and enabling paper discovery in Privacy & data, a reading list loads automatically from the active project's current hypothesis (or question) and the three most recently added external paper titles. Lattice searches Crossref, ranks the returned metadata by shared topics, excludes papers already saved (by DOI or title), and gives a short matching reason for each recommendation. Suggestions are topical matches, not judgments that a paper supports or contradicts your hypothesis.

The list refreshes when you add or remove sources or change the hypothesis. Successful lists are reused for ten minutes within the current browser session, separately for each project and publication-period filter. Search manually at any time, then choose **For you** to return to the automatic list. **Past 3 years** limits publication dates. The exploration rail links each search angle to the hypothesis or source title that inspired it.

Search terms are derived locally from your hypothesis, question, and external paper titles; only those terms are sent to Crossref, never source files or full text. No AI key is required. DOI links open the papers; the plus icon opens the normal evidence-import drawer for the active project. Papers are not saved or analyzed until you choose **Extract cards**.

### Tests and lint

```bash
npm test        # unit tests (Node's built-in runner; OpenAI is stubbed, so no key or network needed)
npm run lint    # ESLint
```

Use the same Node 22 environment for development, checks and deployment. Tests live in [test/](test/).

To try every feature with ready-made (fictional) material, follow [demo/vitamin-c/README.md](demo/vitamin-c/README.md).

## Current prototype behavior

The UI is fully interactive. The **Projects** page lists every project as a card, most recently worked on first, with a colour tag and counts of sources, accepted cards, and cards waiting for review; the sidebar shows the four most recent. New projects go through a four-step setup (Basics, Research focus, Your work so far, Privacy), and **Project settings** edits the same fields later or deletes the project. Opening a project lands on its **Web** tab (the idea web, below); the other tabs are **Cards** (the review list, filterable by origin), **Sources** (with remove and **Edit details**), **Question & history** (question, hypothesis, a version history, and the research trail), and **Insights** (counts, suggested next steps, and the AI stress-test). **+ Add evidence** opens a drawer (link, upload, or paste, plus **Where is this from?**) from every tab, and the URL hash remembers the tab (for example `#workspace/cards`). Each project stores its research question, hypothesis, sources (including their full text), cards, and approval state in the browser's IndexedDB. A workspace from an older version kept in `localStorage` is copied over automatically the first time the new version loads. Cards accumulate: every new source adds cards, and removing a source removes its cards. Pasted text, Markdown, and text-based PDFs are parsed locally in the browser. Every card shows a one-sentence claim, the verbatim quote, its location (PDF cards keep their page number), and an origin badge (External source or My experiment). Editing a quote re-checks it against the stored source text and shows "Quote not found in source" if it no longer matches. For a URL or DOI, the local server fetches the page; arXiv links and publisher pages that expose a `citation_pdf_url` are read as full PDFs, and paywalled pages fall back to whatever is public (usually the abstract). If a link cannot be read, it is saved as a reference without cards. External sources also get **details** (title, authors, year, journal/venue, DOI, URL), taken cheapest first from the page's `citation_*` meta tags, the PDF's document info, a Crossref lookup by DOI (only the DOI is sent), and finally whatever title/authors/year the extraction model reads off the first page. Sources and the Library show "Authors (year) · Venue", cards show a short citation such as "Okafor & Lindqvist 2019", and **Edit details** (with **Fill from DOI**) fixes anything wrong. Your own experiments get no details, just their label and the date added. Markdown export creates a portable record of the question, hypothesis guesses, sources (as simple references), evidence with its relations and notes, the version history, and sticky notes. **Privacy & data** can back up or restore everything, or export a single project to a file and import it again (always as a copy).

## The idea web

A project opens on its **Web** tab, a canvas of cards. Your current hypothesis guesses are large dark cards on a ring in the middle, each with a tally of the evidence for and against it. Every piece of evidence is a smaller card, coloured by where it came from (external source purple, my experiment green), with a short AI-written headline. It gathers around the guess it bears on most; evidence with no link to the hypothesis sits in an outer band. Lines show how ideas relate: **supports** (green arrow), **contradicts** (red dashed), **refines** (grey arrow), **same claim** (purple double line), **explains** (orange arrow); thicker lines are more certain.

Lattice finds these relationships in the background, with no button: it embeds each claim (OpenAI `text-embedding-3-small`), pairs every idea with every current hypothesis guess and with its 3 most similar ideas from *other* sources, and asks the model how each pair relates, 20 pairs per call. The web always draws links to the hypothesis. It draws links between two pieces of evidence only when they matter (a confident contradiction, repeated claim, or explanation), or when a card has no hypothesis link, with at most 2 per card. **Show all connections** draws the rest. Every verdict is stored, so a reload makes no new API calls and editing one claim only re-checks that claim. The chip in the project header shows progress ("Connecting ideas… 40 pairs left", "Ideas up to date", or "Paused: AI not configured"; click it to retry).

Drag the background to pan, scroll to zoom, and **Fit to view** to see everything. Drag a card to pin it where you drop it (double-click to unpin); positions are saved. Hovering highlights a card's neighbours, and clicking opens a side panel with the full claim, its quotes, and every relation with the model's one-line reason, including relations that aren't drawn. The legend chips filter by origin and relation type, and the search box highlights matching ideas (Enter jumps to the first). Relations also appear under each card in the **Cards** tab.

Your own marks: add a **note** to any idea from its side panel (or a card's Edit mode in the Cards tab); annotated cards show a ✎. **Double-click empty canvas** (or click **+ Sticky note**) to drop a sticky note you can type in, recolour, drag, and delete. Notes and sticky notes are saved with the project and included in the Markdown export and backups.

**Needs attention** (toolbar button on the web) lists contradictions between pieces of evidence and hypothesis guesses no evidence has touched yet; clicking one takes you to the cards involved. The **Insights** tab counts ideas by origin and relations by type, suggests what to do next, and runs the optional AI stress-test, which now also sees your hypothesis guesses and the strongest relations.

## Adding evidence

**+ Add evidence** puts each link, file, or paste into the **import queue** (bottom right): items are read one at a time, each with its status and a **Cancel** button, while you keep working. New projects open straight away; the work you added during setup is read in the queue.

## Question and hypothesis history

Edit the question and hypothesis freely in **Question & history**. When your thinking has changed, click **Record this version**, optionally with a note on what changed and why and links to the evidence cards behind it. The timeline shows every version, newest first, with a word-by-word diff against the one before. Setup records version 1 automatically. Whenever the hypothesis changes, Lattice splits it into 1–5 separate, testable guesses (with AI; one per sentence without it). Each guess becomes a **My hypothesis** card, and the previous version's guesses are kept but marked *superseded*.

## Browser capture

The local Chrome extension in [`extension/`](extension/) adds **Save selection to Lattice** to the right-click menu, with a choice of **As an external source** or **As my experiment**. It works with Lattice on any localhost port. When Lattice is open, the extension sends only the selected text, page title, and URL to the active local project. The project’s research-memory timeline records the capture alongside imported sources and card decisions. See [`extension/README.md`](extension/README.md) to load it in Chrome.

While Lattice is reading new ideas or working out their connections (after an import, or after you edit a claim), the web shows a **"Updating connections… N pairs left"** banner and the cards involved pulse; the web stays usable meanwhile.

The **? How it works** button in the sidebar opens an illustrated guide: the journey of a source in six steps (each marked *on your device* or *sent to OpenAI*), where your data is stored and what leaves your computer, how connections are decided, how to read the web, and the controls you have.

## Reviewing new cards

Every card Lattice generates (from a source, your own work, or your hypothesis) first goes to the **review deck**, which opens by itself: one card at a time, with **Accept** (→) and **Reject** (←), **Edit** to fix the claim or quotes first, and **Accept all**. Hypothesis guesses appear as dark cards marked *Your hypothesis*, so they are never mistaken for evidence. **Later** closes the deck; the Cards tab then shows how many cards are waiting, with **Review now**. Only accepted cards join the project: the web, relationship-finding, Insights, the stress-test, and exports. Rejected cards sit in a **Rejected cards** section at the bottom of the Cards tab, where any of them can be restored.

## Grounded reasoning

Each project can include a working hypothesis. Cards are not labelled as supporting or contradicting it; each is simply a piece of evidence. The **Insights** tab shows counts of external sources, your own work, cards, and saved cards, plus rule-based next actions. It does not claim that a research area is unexplored or infer facts outside the saved project corpus.

## AI card extraction

When server AI is configured, the user is signed in and AI assistance is enabled in Privacy & data, every new source (link, PDF, text file, pasted text, or browser capture) is turned into evidence cards by the model. Each card is one of the source's **main conclusions**, a standalone scientific claim that groups related findings (for example all the storage temperatures tested, with the overall trend), so a short source usually gives 1–2 cards and a full paper 2–4. Each card carries 1–3 verbatim quotes, with page labels, that hold the supporting details and numbers. The server checks that every sentence of each quote appears in the source text, in order (skipped text is shown as " … "), drops quotes it cannot find, and discards a card left with none. Only the first ~60,000 characters of a source are sent, and the app says when a source was truncated. Links use a separate prompt that tells the model to ignore site navigation and to stay within the abstract when only the abstract is available. For your own work, the **Where is this from?** choice (in project setup and in the **+ Add evidence** drawer) picks the prompt: **My experiment** extracts the main conclusions of your work (one per effect you studied, plus any anomaly and its suspected cause); Both are phrased as your claims rather than established facts. The prompts live in `server/prompts.js` (`contentExtractionPrompt`, `linkExtractionPrompt`, `experimentExtractionPrompt`, and `analysisPrompt` for the stress-test).

Creating a project includes a privacy notice; this does not enable connected services. AI, paper discovery and cloud saving start off and are separately enabled in Privacy & data. Before hosted services can be enabled, users declare that they are 13+ and have parental permission if under 18. This is not verified age assurance. When AI is unavailable or disabled, Lattice falls back to basic rule-based extraction and labels the source "basic extraction".

## Optional AI evidence analysis

Lattice can optionally stress-test the evidence in the **Insights** tab. It is deliberately not a general research chatbot: the model receives only the active project’s research question, working hypothesis, and up to 12 non-rejected, source-anchored card excerpts (saved cards first), each marked as coming from an external source or the researcher’s own experiment. The model judges for itself how each bears on the hypothesis. Links that could not be fetched and the rest of the local workspace are not sent.

Set an API key only in the local server environment, then start the app:

```bash
# macOS / Linux
OPENAI_API_KEY="your_key" npm start
```

```powershell
# Windows PowerShell (this terminal only)
$env:OPENAI_API_KEY = "your_key"; npm start
```

To keep the key across terminals on Windows, save it as a user environment variable with `[Environment]::SetEnvironmentVariable("OPENAI_API_KEY", "your_key", "User")`, then open a new terminal (restart VS Code if you use its terminal). The key lives in your Windows user settings, not in the repo.

You may set `OPENAI_MODEL` to choose another compatible model; the default is `gpt-6.1-terra`. The API key never enters browser code or browser storage. With AI assistance enabled, imports and project changes can send source text and research context for extraction and relationship analysis. The full evidence analysis runs on request. The result is constrained to a short overview of where the sources stand, a read of each hypothesis guess (agreements, disagreements, a suggested rewording, and next steps), contradictions between two supplied cards, and research gaps; every ID is checked against the cards sent, and the read is saved locally with the project. The Insights tab also works without it, from the web's own cards and relations.

## Privacy and beta safety

The **Privacy & data** view offers separate, server-enforced AI/search/cloud permissions, export, sign-out of this or every device, and confirmed account-data deletion. Google sign-in is required for hosted services. Guest projects stay in the browser; account projects sync only with cloud saving enabled. Deletion revokes sessions and prevents stale devices from restoring deleted research, but provider recovery copies and security records have separate retention. See [privacy.html](privacy.html) and [docs/cloud-run.md](docs/cloud-run.md).

Lattice is hosted at https://lattice-441375003667.asia-southeast1.run.app; [docs/cloud-run.md](docs/cloud-run.md) covers deployment and its settings (including the optional `ALLOWED_EMAILS` sign-in allowlist). Cloud saving uploads projects, cards and source text, not embeddings, which each device rebuilds. A session that expires or is revoked from another device never removes anything from the browser: an account's browser copy is cleared only by signing out or deleting the data on that device.

Local startup supports browser-only work. Hosted features also need Google OAuth, a private workspace bucket, session signing and (for AI) a server OpenAI key; follow the Cloud Run guide. Never commit keys or paste them into browser code. No analytics or remote font imports are configured; Google sign-in loads when requested after the eligibility declaration.

Paper search returns bibliographic metadata and publisher links, not publisher abstracts. Link-import DOI enrichment also follows the saved paper-discovery permission. Upload rights still depend on the source and any publisher/school licence. See [use.html](use.html).

## Launch preparation

`landing.html` is the public-facing introduction. There is no payment flow. The current commercial-readiness audit is [docs/commercial-readiness.md](docs/commercial-readiness.md); draft customer terms are in [docs/terms-draft.md](docs/terms-draft.md) and are not published or accepted by users. Stage 3 was skipped at the owner’s request. Stage 2 privacy controls and Stage 4 technical changes from `google_stuff` are deployed as `lattice-privacy-6c30315` (6 December 2026). Commercial/school release review remains outstanding. See [deployment record](docs/deployments/2026-12-06-privacy.md).

Run `npm run notices` after dependency changes. It produces public third-party notices and a lockfile-linked inventory. Docker regenerates them for the actual release platform. Review native binary notices and OS/runtime licences separately before distributing an image or installer. Lattice’s own package is marked `UNLICENSED`; this does not change the licences of its dependencies or resolve contributor ownership. Older launch notes from the earlier framing are archived in [docs/archive/](docs/archive/).

## Status and roadmap

- [PROJECT_STATUS.md](PROJECT_STATUS.md): what is built, what is partial, and known issues.
- [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md): the part-by-part plan, centred on the idea web. Read its rules before starting a part.
- [FUTURE_WORK.md](FUTURE_WORK.md): known limitations deliberately left for later.
