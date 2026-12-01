# Lattice: Project Review

*Reviewed 2026-12-01 at `main` @ `bd2d434` (Google sign-in, cloud sync, Cloud Run deployment).*

This is a review of the whole repository, ordered by priority. **Tests pass (112/112), lint is clean, and `npm audit` finds no vulnerable dependencies.** The code is generally careful: HTML is escaped, quotes are checked against their sources, the cookie and CSRF handling is sound, and the server serves only an allowlist of files. The problems below come mostly from the move to a **public, shared deployment**. A design built for one person running Lattice on their own laptop is now serving anonymous visitors on one paid server.

---

## 🔴 High priority: fix before sharing the public link widely

### 1. Anyone can spend the shared OpenAI key, and one busy user can lock everyone out
- All five AI routes ([server/index.js:33](server/index.js#L33)) work **without signing in**. Every visitor uses the same server key.
- The only brake is one in-memory allowance for the whole site ([server/ai-limits.js](server/ai-limits.js)): 40 requests per 10 minutes, 200 per day, 4 at once. It counts requests, not tokens or money, and it resets every time Cloud Run restarts the container, which happens often because the service scales to zero.
- **Rough maths:** setting up one project with ~10 sources uses about 25 AI requests (10 extractions, 1 hypothesis split, embeddings, and ~10 relate calls of 20 pairs each). That means **about 8 new projects a day across all users** before AI stops working for everyone. Recording a new hypothesis version makes every card get compared with the new guesses again, which uses more of the allowance.
- When the allowance runs out, the background pipeline gets a 429 and simply stops ([src/pipeline.js:131](src/pipeline.js#L131)). It ignores `Retry-After` and doesn't retry until the user clicks the status chip.

**Fix:** require sign-in for the AI routes. Add per-account daily quotas stored somewhere persistent (Firestore, or a small object in the existing bucket). Set a **hard monthly budget and alerts in the OpenAI dashboard**, because that's the only real spending cap. Make the pipeline wait and retry after a 429.

### 2. The link fetcher is an open proxy, and its private-address check can be bypassed
- `/api/fetch-source` needs no sign-in and has no rate limit. It will download any URL, up to **25 MB** ([server/config.js](server/config.js)), for anyone on the internet.
- The private-network check ([server/routes/fetch-source.js:90](server/routes/fetch-source.js#L90)) only compares the hostname text and never checks the IP address it resolves to. These were tested and **are allowed through**:
  - `http://[::ffff:127.0.0.1]/` (IPv4-mapped IPv6 loopback)
  - `http://localtest.me/` (a public DNS name that points to 127.0.0.1)
  - `http://metadata.google.internal/` (Google's metadata server; the impact is limited today because that server requires a header Lattice doesn't send)
  - `http://100.100.1.1/` (the carrier-grade NAT range isn't blocked)
- The instance has **512 MiB of memory and accepts 20 requests at once**. A handful of simultaneous 25 MB PDF fetches, plus pdf.js parsing, can crash it for everyone.

**Fix:** resolve the hostname first (`dns.lookup` with `all: true`), reject private, loopback, link-local, CGNAT and IPv4-mapped addresses, and connect to the IP you checked. Block `*.internal`. Require sign-in or add a per-IP rate limit, and lower the download cap or the concurrency.

### 3. The app won't open at all if the server can't be reached
[src/main.js:22-28](src/main.js#L22-L28) waits for `initAccount()` before anything else loads. If `/api/auth/session` fails (offline, a server error, or a cold-start timeout), a full-screen "Open your workspace / Reload" blocker hides **everything, including browser-only projects that need no server**. This breaks the README's "local-first" promise. A signed-in user who opens a second tab is also locked out completely.

**Fix:** when the session check fails, open the browser-only (or last-used account's cached) workspace in read/write mode and show a "Cloud sync unavailable" banner instead of blocking the app.

### 4. Cloud sync re-uploads the whole workspace after every change
- Any IndexedDB write marks the account "dirty". Two seconds later, the **entire workspace** is sent in one PUT ([src/account.js:185](src/account.js#L185), [src/account.js:197](src/account.js#L197)). That includes every project's full source text and every **embedding vector**: 512 numbers per card, roughly 10 KB of JSON each.
- Typing in the question or hypothesis saves on every keystroke ([src/main.js:101](src/main.js#L101)). Each pause in typing therefore uploads everything again.
- The **20 MB cap** will be hit at around 50–100 papers. The server reads the whole body into memory ([server/cloud-workspace.js:29](server/cloud-workspace.js#L29)), so a few large saves at once on a 512 MiB instance risk crashing it.

**Fix (in order of effort):** stop syncing embeddings, which can be rebuilt cheaply. Gzip the body. Save each project as its own object so only changed projects are uploaded. Wait longer after typing before saving, and save text fields on blur.

---

## 🟠 Medium priority

### 5. The live site isn't linked to `main`, and there's no CI
- Deploying is two `gcloud` commands run by hand ([docs/cloud-run.md](docs/cloud-run.md)). Nothing shows which commit is live.
- Every build reuses the image tag `:public-beta`, so there's no clean way to roll back to an earlier version.
- There's no `.github/workflows`, so tests and lint run only if someone remembers.

**Fix:** add a GitHub Action that runs `npm test` and `npm run lint` on every push and PR. Tag images with the commit SHA. Optionally, add a Cloud Build trigger that deploys `main`.

### 6. Old security note still applies: any website can call the API
This was already in FUTURE_WORK and is still unfixed. `readJson` ([server/json.js](server/json.js)) accepts any `Content-Type`, so another website can send a `text/plain` POST without a CORS preflight. Locally, that lets any open tab spend the user's own OpenAI key. **Fix (about one line):** reject API requests whose `Content-Type` isn't `application/json`, and check the `Origin` header.

### 7. OpenAI calls have no timeout
`callOpenAI` and `callEmbeddings` ([server/openai.js:13](server/openai.js#L13)) don't pass an `AbortSignal`. A stuck call holds one of the **4 shared AI slots** until Node's default timeout of about 5 minutes. **Fix:** add `signal: AbortSignal.timeout(90_000)`.

### 8. Crossref may throttle the whole site
Every Research visit sends up to 4 Crossref searches at once from the server's single IP, with no caching or rate limit on the server ([server/routes/research.js](server/routes/research.js)). Crossref gives better service to clients that include a contact `mailto` in their User-Agent (its "polite pool"), and Lattice doesn't send one. **Fix:** add a `CROSSREF_MAILTO` env var to the User-Agent, cache results on the server for a few minutes, and rate-limit the route.

### 9. Accounts: open sign-up and sessions that can't be revoked
- Anyone with a Google account can sign in and store up to 20 MB in the bucket. There's no allowlist and no limit on the number of accounts.
- Sessions are signed cookies valid for 7 days ([server/auth.js:49](server/auth.js#L49)). Signing out only deletes the cookie in that one browser, so a copied cookie keeps working until it expires. The only way to end every session is to rotate `SESSION_SECRET`.
- This is fine for a small beta. Decide on purpose before it grows.

---

## 🟡 Docs that say the wrong thing

These matter because some of them are privacy promises shown to users.

| Where | Says | Reality |
|---|---|---|
| [landing.html:25](landing.html#L25) | "No account. Your projects stay in your browser." | Google sign-in and cloud sync exist. |
| [README.md](README.md), "Privacy and beta safety" | "There is no Lattice account, remote database…" and lists the remote requests | Accounts and a Cloud Storage bucket exist. The list leaves out Crossref search, Google sign-in and cloud sync. |
| [README.md](README.md) | Only explains running locally | Doesn't mention the hosted site or the env vars it needs (`GOOGLE_CLIENT_ID`, `SESSION_SECRET`, `APP_ORIGIN`, `WORKSPACE_BUCKET`). |
| [docs/cloud-run.md:5-6](docs/cloud-run.md#L5-L6) | "this deployment does not add accounts or cloud project syncing" | Contradicted by the sections further down the same file. |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | Last updated 2026-10-08 | Leaves out Research mode, the Insights rework, accounts and cloud. Still lists "server serves every file" as open, but [server/public-files.js](server/public-files.js) fixed that. |
| [FUTURE_WORK.md](FUTURE_WORK.md) | "Serves every file"; "changing the relation prompt doesn't re-judge old pairs" | Both are fixed: the allowlist, and `JUDGE_VERSION` in [src/pipeline.js:16](src/pipeline.js#L16). |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Parts 0–10 to work through | All done. Archive it or replace it with the next plan. |
| [extension/](extension/) | Browser capture | Only works with `localhost` ([extension/manifest.json:7](extension/manifest.json#L7)), not the hosted site. It was also never tested inside Chrome. |

---

## 🔵 Code health

- **The riskiest code has no tests.** Nothing tests [src/account.js](src/account.js) (sync, conflicts, guest import), [src/pipeline.js](src/pipeline.js), [src/insights.js](src/insights.js) (685 lines) or [src/web/web-view.js](src/web/web-view.js) (863 lines). Sync conflict handling is where data could be lost, so it should get tests first, using `fake-indexeddb` (already a dev dependency).
- **CSS is spread across four files that override each other:** `tokens.css`, `styles.css` (1,432 lines), `workspace-polish.css` and `typography.css` (40 `!important`s). It's hard to tell which rule wins. Merge them into one set of styles, or use `@layer` deliberately.
- **Every save rewrites the whole IndexedDB workspace** (already in FUTURE_WORK). That used to be harmless. It now also triggers a cloud upload (#4) and a Research refresh, so it's worth fixing with change tracking.
- **The unused `annotations` and `versions` stores** are still created, and are now synced too.
- **Repo hygiene:** commit messages like "everything is better now" (used twice for different changes) make the history hard to follow. Work has been landing straight on `main` without PRs. `.impeccable/`, a design tool's output including a 1,453-line `design.json`, is committed; decide whether it belongs in the repo.

---

## Suggested order

1. Put the AI routes behind sign-in, and set an OpenAI budget cap (#1).
2. Harden or put sign-in in front of `/api/fetch-source` (#2).
3. Let the app open when the server can't be reached (#3).
4. Stop syncing embeddings, and wait longer before syncing typing (#4).
5. Add CI with tests and lint, and tag images with the commit SHA (#5).
6. Quick fixes: `Content-Type` check, OpenAI timeout, Crossref `mailto` (#6–#8).
7. Correct the landing page and README privacy wording, then update PROJECT_STATUS and FUTURE_WORK.
