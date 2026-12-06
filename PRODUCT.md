# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Students and members of the general public who are new to research or entering an unfamiliar field. They need help understanding papers, organising sources and experiments, and relating evidence to a question and working hypothesis. School users include students preparing research projects or ARP. The aim is to make rigorous research practices more approachable; do not promise professional equivalence or guaranteed research outcomes.

The intended minimum age is 13. Users under 18 are asked to have a parent or guardian’s permission. This is currently a self-declaration, not verified age assurance or a complete parental-consent system.

Laptop and desktop use is primary; phones are secondary. Clear language matters for people who do not yet know the field’s terminology.

## Product Purpose

Lattice is a local-first research workspace that helps people understand how their reading and their own findings fit together. It turns papers, PDFs, pasted text, browser captures and experiment notes into evidence cards, proposes connections around the user’s hypothesis, and records how the question and hypothesis change over time.

The primary focus, confirmed on 6 December 2026, is ongoing public and school use. Success means a newcomer can organise evidence, examine disagreements, identify what they need to investigate next, and return to the sources behind a claim. Competition and showcase demos remain useful examples rather than the primary product goal.

One-liner: identify, organise and connect ideas to make research easier to follow.

## Positioning

- **Evidence linked to sources.** Cards pair a claim with source quotations and locations. Quote checks help verify wording against stored source text; they do not prove the claim is true, the paper is reliable, or the interpretation is correct.
- **The user’s question is the anchor.** Connections relate published findings and the user’s own work to hypothesis parts, rather than producing an isolated summary of each paper.
- **A persistent research record.** Hypothesis versions, notes, evidence and judged relationships remain part of the project so users can revisit their reasoning.
- **Proactive research support.** Insights surface disagreements and gaps within the project’s evidence. Research suggests relevant papers based on the current question, hypothesis and sources. Recommendations are topic matches, not proof that a hypothesis is right or an area is unexplored.
- **Explicit data choices.** Guest work stays in the browser. Signed-in users choose AI assistance, paper discovery and cloud saving separately; these services start off. Avoid absolute claims that Lattice has no accounts, no cloud database, or never transfers research.

Do not make unsupported competitor comparisons, novelty claims, privacy guarantees or claims of scientific validation.

## Operating Context

The core workflow is: create a project and question → add a working hypothesis if available → import sources or experiment notes → review and edit the evidence cards → explore their connections in the idea map → examine disagreements and gaps in Insights → find relevant papers in Research → revise and record the hypothesis → export or back up the research record.

Current project views are **Idea map**, **Evidence** (sources and cards together), **Question**, **Insights** and **Research**. Shared navigation also includes Projects, Settings, Privacy & data and How it works. Keep product names aligned with the visible interface rather than historical tab names.

Sources may be added through a link, DOI, PDF, pasted text or the optional Chrome capture extension. The capture extension supports the hosted app and localhost. It sends the selected passage, page title, URL and source-origin choice to Lattice; it does not imply unrestricted rights to reuse the material.

The hosted app runs on Google Cloud Run with private account storage in Singapore. Google sign-in requests basic identity rather than Gmail or Drive access. Logan and Daozhen operate the project in Singapore. Commercial and school release readiness is an active workstream; deployment does not imply school approval or legal clearance.

A guided tour at `/?tutorial=1` uses a separate practice database and prepared server responses. Practice work must not reach real account storage, trigger account cleanup, overwrite guest backups or consume real AI allowance.

## Capabilities and Constraints

- Existing implementation: vanilla JavaScript ES modules, HTML/CSS, d3 for the idea map, pdfjs-dist for PDFs, and a plain Node HTTP server. There is no frontend framework or frontend build step. Development uses `npm start` on `http://localhost:4173`; the production container uses Node 22.
- Hosted AI uses a server-held OpenAI key. Users are not asked to supply their own key. AI, search and cloud services require appropriate authentication and saved permissions. Manual/local work and labelled basic extraction remain available when AI is unavailable.
- AI assistance can send source text, research context, claims and relevant quotes to OpenAI. Paper discovery sends search terms or DOI lookups to Crossref. Cloud saving syncs account research to private Google Cloud storage. Show the relevant choice before enabling a service.
- Source processing is bounded to approximately 60,000 characters; longer sources may be incomplete, and the interface must disclose truncation.
- Quote verification checks text against the imported source. AI-generated claims, relationships, explanations and next steps still require human review. Do not equate a matched quotation with a verified scientific conclusion.
- Origins include External source, My experiment and My hypothesis. Historical draft records may be migrated to experiment records. Relation types are supports, contradicts, refines, same claim and explains; users review the claims rather than manually assigning stance labels.
- Paper discovery returns bibliographic metadata and publisher links. It does not redistribute publisher abstracts or grant permission to upload, process or share a paper. Importing a link is a user-requested fetch; optional Crossref enrichment follows the paper-discovery permission.
- Account research is cached separately by account and storage epoch. A session merely expiring must preserve unsynced work. Offline startup can reopen the last account’s local copy while cloud and other server services are paused. Signing out or explicitly deleting data has a separate, confirmed cleanup path.
- Cloud syncing merges independent project changes and surfaces conflicting edits for a user decision. A single-writer browser lock protects an account’s local workspace. This is not simultaneous collaborative editing.
- Privacy controls include separate service choices, export, backup, sign-out of one or all devices, and confirmed account-data deletion. Stale devices must not automatically restore deleted research. Remote sign-out cannot erase offline copies, exports or browser backups.
- Cloud recovery retention and provider/security logs have separate lifecycles. OpenAI response storage is disabled in requests, which does not establish zero data retention. Keep public notices consistent with actual configuration.
- Remaining legal, child-safety, school-contract, licence and operational work is tracked in `docs/commercial-readiness.md` and `FUTURE_WORK.md`. Do not turn those open items into compliance claims, endorsements or guarantees. Pricing and payment terms have not been confirmed; no payment flow exists.

## Brand Commitments

- Name: **Lattice**.
- Voice: clear, specific and calm. Explain technical ideas and what happens to the user’s data. Keep titles meaningful, summaries concise and longer evidence available when requested. Avoid hype and unnecessary subtitles.
- Preserve the established interface: the user confirmed on 6 December 2026 that most UI design is already fixed and good. Init records context; it is not permission for a redesign. The incumbent visual system is documented in `DESIGN.md`, `tokens.css` and `typography.css`.
- A professional research tool suitable for students and the general public. It must not feel childish; it should remain legible in longer reading sessions and demonstrations.
- Privacy transparency and clear source attribution are part of the identity. Do not fabricate approvals, proof of reliability or exclusivity.

## Evidence on Hand

- Fictional vitamin-C research project and answer key: `demo/vitamin-c/`. Label it as fictional rather than presenting it as published scientific evidence.
- Fictional bean-plant guided tour and prepared examples: `src/tutorial/content.js`. Its AI-like responses are simulated; do not present them as live provider results.
- Historical idea-map capture: `docs/images/idea-web.png`. Check freshness against the running interface before using it as a current screenshot.
- Existing public content: `landing.html`, `privacy.html`, `use.html` and the in-app guide. Current operational and deployment details: `docs/cloud-run.md` and `docs/deployments/`.
- No independently verified customer testimonials, usage metrics, institutional endorsements or research outcomes have been supplied for marketing. Do not invent them or infer them from the existence of accounts or a deployed app.

## Product Principles

1. **Make reasoning traceable.** Important claims should lead to their source context and quotations, with limitations visible.
2. **Support the researcher’s judgement.** Suggestions are leads to evaluate, and the user’s question, hypothesis and experiments remain central.
3. **Help newcomers act.** Show the disagreement, missing evidence and useful next action without overwhelming users with prose or controls.
4. **Keep work safe and recoverable.** Respect service choices, preserve unsynced work and distinguish account access problems from deliberate deletion.
5. **Be honest about uncertainty.** Clearly identify AI suggestions, basic extraction, incomplete sources, simulated examples and unresolved release constraints.

## Accessibility & Inclusion

Laptop-first with usable mobile layouts. Explain unfamiliar research language. Keep text readable, allow long names and claims to wrap, and provide access to full content rather than relying on unexplained ellipses. Maintain keyboard access, visible focus and meaningful labels for icon controls. Colours must have accompanying text, shape or line-style cues. These are product requirements, not a claim of completed accessibility certification.
