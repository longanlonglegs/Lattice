# Future work

## Live update — 6 December 2026

Latest `main` changes incorporated into `google_stuff` at `4d9f45e` are deployed as `lattice-sync-4d9f45e`, serving 100% of traffic. All 192 tests and lint passed on production Node 22; public release assets and access protections passed live checks. [Deployment and rollback record](docs/deployments/2026-12-06-sync.md).


## Main integration — 6 December 2026

Merged `origin/main` (guided practice tour, `8533e14`) into `google_stuff`. Preserved account epochs, service permissions, privacy guidance and library notices. Practice mode skips real account cleanup, uses separate preferences/storage, and preserves guest backups during deletion. Included tutorial styles in the container. Validation: 149 tests and lint pass locally and on production Node 22 in Cloud Build. Deployed as `lattice-tour-01e3d03`, receiving 100% of traffic after preview and public checks. See [deployment record](docs/deployments/2026-12-06-tour.md).


Known limitations recorded for later. These are not part of [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## Commercial and school release blockers
*Updated 2026-12-06.* See [docs/commercial-readiness.md](docs/commercial-readiness.md) for owners and evidence. Technical changes from `google_stuff` are live as `lattice-privacy-6c30315`; production Node 22 tests and non-destructive smoke checks passed. See [deployment record](docs/deployments/2026-12-06-privacy.md). Still required: legal/operator and business-registration review; contributor/IP and name clearance; DPO appointment; signed provider and school data-processing arrangements; stronger teen-safety controls and consent/age-assurance assessment; native binary/OS licence review before distribution; production rollback, retention and incident-response verification. Do not describe the product as legally cleared or certified. Stage 3 is intentionally skipped.

## Every save rewrites the whole workspace
*Recorded 2026-10-06.*

Each change (even one keystroke in a card) rewrites every project, source, and card record in IndexedDB in one transaction. Full source texts are stored separately and are not rewritten, so this is cheap at current sizes (hundreds of cards). With thousands of cards, typing could start to feel slow. A possible fix later: write only the records that changed (dirty tracking) and debounce text-field saves.

## Quotes from older sources can't be re-checked
*Recorded 2026-10-06.*

Full source text is stored only for sources imported after Part 2. Cards from earlier sources never show the "quote not found in source" badge, because there's nothing to check against. A possible fix later: offer "re-import to enable quote checks" on those sources.

## Long sources are only partly read (60k-character cap)
*Recorded 2026-10-06.*

Card extraction sends only the **first ~60,000 characters** of a source to the AI (`MAX_SOURCE_CHARS` in `server/config.js`, `maxAiChars` in `src/ingest.js`), which is roughly 15–20 pages of a paper. Anything after that is never turned into cards. For long papers, theses, and reports, this usually means the discussion, limitations, and conclusions are missed. Fetched PDFs also stop being parsed once the cap is reached. The app tells the user when a source was cut short, but doesn't read the rest.

A possible fix later: split long sources into chunks (for example by page or section), extract from each chunk, and merge or deduplicate the cards.

## Resolved: public file exposure and cross-site API calls
*Updated 2026-12-06.* Stage 1 replaced arbitrary file serving with an allow-list and added Google authentication, account binding, Origin/CSRF checks and request bounds. Stage 2 adds durable session revocation and separate service permissions. These are no longer outstanding issues; regression tests cover them. A changed relation prompt also re-judges old pairs once: each edge stores the judge version (`JUDGE_VERSION` in [src/pipeline.js](src/pipeline.js)).

## Source details: gaps left on purpose
*Recorded 2026-10-06 (Part 4B).*

- **No automatic Crossref lookup for uploads or pastes.** Crossref runs automatically only for links. If the extraction model reads a DOI off an uploaded PDF, it is stored, but the other fields aren't looked up until the user clicks **Fill from DOI** in Edit details. A possible fix later: look up a newly found DOI after extraction when authors, year, or venue are missing.
- **Author names are split by simple rules.** A single author written "Smith, John" in one string (for example in PDF document info) is read as two names, because commas separate authors there. Lists from meta tags and Crossref are unaffected. Edit details fixes it by hand.
- **PDF document info is often junk.** Only a few placeholder titles ("Untitled", "Microsoft Word - …") are ignored; other auto-generated titles or authors (for example a word-processor user name) are kept until the user edits them.

## Explain why ideas disagree
*Recorded 2026-10-06. Feature idea, not a known limitation.*

The idea web (Parts 6–7) will show *that* two ideas contradict each other, but not *why*. Researchers often learn the most from that "why". For example, in the demo, Okafor finds temperature dominates while Haddad finds dissolved oxygen dominates. The likely reason is different conditions: sealed bottles measured over weeks versus air-saturated juice in the first 72 hours. Experiment 3's anomaly is likely explained by copper contamination (Ivanova).

**Idea:** for a `contradicts` edge (or one the user picks), the AI suggests possible reasons for the disagreement:
- **Different conditions or scope:** temperature range, time window, sample type, packaging.
- **Different methods:** measurement technique, model fitted (first-order vs biphasic), sampling schedule.
- **A hidden factor named elsewhere in the project:** for example copper, or oxygen.
- **Different definitions or units.**
- **Only one side being well supported:** for example a draft claim against several sources.

Each suggested reason should cite the cards and quotes it rests on, use only the project's own evidence (the same rule as the stress-test), and be labelled as a hypothesis to check, not a finding.

**Where it could live:** a "Why might these disagree?" button in the web's side panel for a contradiction, and in "Needs attention" (Part 9). Results are cached on the edge so they aren't regenerated. A suggested reason could optionally be saved as a note (Part 8), or turned into a new hypothesis guess (Part 5).

**Privacy and cost:** it sends the two claims, their quotes, and a few related cards to OpenAI. That's one short call, run only when the user asks for it.

## Hypothesis versions: simplifications
*Recorded 2026-10-06 (Part 5).*

- **Any change to the hypothesis replaces all its guesses.** Even fixing a typo marks every current guess superseded and splits the hypothesis again, so saves, rejections, and edits on those guesses don't carry over. A possible fix later: keep a guess whose wording is unchanged (or nearly unchanged) instead of replacing it.
- **Linked evidence can disappear from the timeline.** A version stores card IDs. If the card's source is removed later, the link silently drops out of the timeline. A possible fix later: store a copy of the claim in the version.
- **Projects created before Part 5 have no version 1** until the user records one. Insights suggests doing so.

## Relationship pipeline and idea web: limits
*Recorded 2026-10-07 (Parts 6 and 7).*

- **Ideas from the same source are never compared.** A paper's own claims (or a draft's) don't get relations between them, which keeps the web focused on cross-source connections. Some within-source links (for example a mechanism and the result it explains, both in one paper) are therefore missing.
- **Evidence that bears on several guesses draws long lines across the ring.** Lines to hubs other than a card's home are faint (and light up on hover), but with many guesses the centre can still get busy.
- **At "Fit to view" the text is small** on a large project; you zoom in to read. A future option: collapse each hub's evidence into a count until you zoom in.
- **Relating is slow-ish.** Each relate call (20 pairs) takes about 30–60 s with `gpt-5-mini`; three run at once. A first import of many sources keeps the chip busy for a few minutes.
- **Superseded hypothesis guesses are always hidden from the web.** The plan said "hidden by default"; there is no toggle to show them yet.
- **The 300-idea smoothness check ran in headless Chrome**, where frame timing isn't representative. Rendering is SVG; switch to canvas if real projects feel slow.

## Parts 9–10: what was left simple
*Recorded 2026-10-08.*

- **Contradictions can't be dismissed.** Needs attention lists every contradiction between ideas until one side changes; there's no "resolved" or "not relevant" mark yet. The "explain why ideas disagree" idea above would fit here.
- **The import queue runs one item at a time** and isn't saved: closing the tab drops waiting items (anything finished is already saved).
- **The extension was not tested inside Chrome** in this session (only the app's side, by simulating its message). Load it unpacked and try a capture from each menu item before relying on it.
- **The `annotations` and `versions` IndexedDB stores are unused**; stickies and versions live on the project record. They could be dropped in a future database version.
