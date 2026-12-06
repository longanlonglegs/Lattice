# Google Cloud Run

Public URL: https://lattice-441375003667.asia-southeast1.run.app

Current live revision (7 December 2026): `lattice-00021-wik`, 100% traffic. Includes the shared project toolbar, consistent Research navigation, and the Research keyboard shortcut; 192 tests and lint passed. [Deployment record](deployments/2026-12-07-layout.md).

Lattice runs as a Node container, with Google sign-in and private account snapshots in Cloud Storage. Browser-only projects remain in IndexedDB.

- Project: `river-key-455406-r2`
- Region: `asia-southeast1` (Singapore)
- Service: `lattice`
- Runtime identity: `lattice-runtime@river-key-455406-r2.iam.gserviceaccount.com`
- Container port: 8080
- Scaling: 0–1 instances, concurrency 20
- Resources: 1 CPU, 512 MiB
- Internal container health endpoint: `/healthz` (Google’s public gateway returns 404 for this path; use `/` for public reachability checks)

## Redeploy

From the repository root, with the Google Cloud CLI signed in, on a clean checkout of the commit to release
(CI must be green for it). Each image is tagged with its commit, so the live revision is traceable and an
earlier one can be redeployed to roll back:

```sh
TAG=$(git rev-parse --short HEAD)
IMAGE=asia-southeast1-docker.pkg.dev/river-key-455406-r2/cloud-run-source-deploy/lattice:$TAG

gcloud builds submit --tag=$IMAGE --project=river-key-455406-r2 --region=asia-southeast1

gcloud run deploy lattice --image=$IMAGE --project=river-key-455406-r2 --region=asia-southeast1 --allow-unauthenticated --service-account=lattice-runtime@river-key-455406-r2.iam.gserviceaccount.com --port=8080 --memory=512Mi --cpu=1 --min-instances=0 --max-instances=1 --concurrency=20 --timeout=300
```

To roll back, run the `gcloud run deploy` line with an earlier commit's tag (`gcloud artifacts docker tags list
asia-southeast1-docker.pkg.dev/river-key-455406-r2/cloud-run-source-deploy/lattice` lists them).

The Docker build copies only the application and its public assets. Local `.env`
files and credentials are excluded from the upload. The server serves only an
allowlist of public files, not the repository contents.

## AI configuration

The runtime needs `OPENAI_API_KEY`, `GOOGLE_CLIENT_ID`, `SESSION_SECRET`,
`APP_ORIGIN`, and `WORKSPACE_BUCKET`. Keys and the session secret stay in Secret
Manager. Never put them in client code, images, Git, or documentation.

Two more settings are recommended for the public beta:

- `ALLOWED_EMAILS`: who may sign in, as a comma-separated list of addresses and/or
  `@domain` entries (for example `ana@example.org,@school.edu`). It is checked at
  sign-in and on every request, so removing someone takes effect at once. When it is
  unset, any verified Google account can sign in and share the AI allowance below,
  and the server logs a warning at start-up.
- `CROSSREF_MAILTO`: a contact address sent to Crossref with paper searches and DOI
  lookups, which puts Lattice in Crossref's faster "polite" pool. Identical searches
  are also answered from a 10-minute in-memory cache.

Set a monthly budget and usage alert in the OpenAI dashboard as well: the AI
allowance below counts requests, not money.

Hosted AI, paper search, DOI lookup and URL import now require a verified Google
session, a matching account header, and same-origin CSRF protection. Missing auth
configuration fails closed. The landing page, sign-in, help and local/manual work
remain available. Local development needs its own OAuth client/origin and test
bucket to exercise hosted features; there is no anonymous production bypass.

Opening the hosted URL starts a separate browser workspace. Use the app's backup
export/import to move an existing localhost project to the hosted origin.

## Shared server AI

The runtime reads `OPENAI_API_KEY` from the `lattice-openai-api-key` Secret Manager secret. Only the runtime service account has been granted access to this secret. Add the key using the Google Cloud console; never put it in frontend code or source control.

All five AI endpoints reserve allowance in `security/ai-usage.json` in the workspace
bucket before contacting OpenAI. Defaults: **200 requests per rolling 24 hours
across the service, 100 per account, 40 per 10 minutes globally, 20 per account**.
Generation-conditional writes share these limits across instances and restarts.
The last ledger read is kept in memory and every write is conditional on its
generation, so a typical reservation is a single Cloud Storage write. Write
collisions and Cloud Storage rate limits are retried with short random backoff;
if the ledger stays busy the request returns 429 with `code: "quota_busy"` and
`Retry-After: 5`, and the app retries by itself. Storage outages fail closed with
503; limits return 429 and Retry-After, and the app retries after it. The
ledger contains timestamps and SHA-256 account identifiers, not research content.
Entries older than 24 hours are removed on the next successful reservation;
provider recovery retention may retain prior ledger copies. Do not delete this
object to troubleshoot an outage: doing so resets the allowance.

Failed provider attempts consume allowance. These are request limits, not a
currency spending cap. Responses requests use `store: false`, a maximum of 8,000
output tokens and a 90-second timeout; embeddings time out after 30 seconds.
`store: false` does not remove provider abuse-monitoring retention.

Per-process concurrency/backpressure also bounds AI (4 in flight), URL imports
(2 globally, 1 per account; 20 per account per 10 minutes), searches (60 per
account per 10 minutes), cloud sync (600 per account per 10 minutes, one snapshot
request at a time per instance to bound memory; busy saves retry), and sign-in
POSTs (30 globally per minute). These extra guards reset on restart; only the AI
ledger is durable. Keep max instances at 1 for the beta. Edge-level bot/DDoS
controls and a provider-side budget policy remain separate operational work.

URL imports allow only public HTTP(S) destinations on standard ports, with all
DNS answers checked and the connection pinned to a verified address. Redirects
and citation PDF links receive the same checks. Downloads stop at 25 MiB, reject
compressed bodies and have a 25-second deadline per fetch chain. PDF and HTML
parsing run in workers with a 15-second deadline and bounded JS heap. PDF parsing
stops at 100 pages; extracted text stops at 60,000 characters. Workers are not an
OS sandbox or a total native-memory guarantee.

## Google sign-in and account syncing

Google Identity Services web client: `441375003667-hik37kupo1t92m8ornun2i5725bsigdd.apps.googleusercontent.com`. Its authorized JavaScript origin is the public Cloud Run URL. Only basic identity is requested, not Drive/Gmail. The backend verifies Google ID tokens (audience, signature, expiry via the official library) and the login nonce, then issues a seven-day HttpOnly Secure SameSite cookie. `SESSION_SECRET` is bound to `lattice-session-key:1` in Secret Manager. `APP_ORIGIN` must exactly match the website origin.

`WORKSPACE_BUCKET=lattice-441375003667-workspaces` is private, uses uniform access and public access prevention, and grants the runtime `roles/storage.objectUser`. Storage paths derive only from the verified account ID; requests must also match the active account header. Each account has one JSON workspace snapshot, capped at 20 MB. Writes require CSRF protection and a matching Cloud Storage generation, so conflicting devices return 409 rather than overwriting each other. Uploads are gzip-compressed (the 20 MB cap applies to the decompressed snapshot) and leave out embeddings, which each device rebuilds. Changes upload about 5 seconds after editing pauses, when a text field is left, or when the tab is hidden; failed uploads retry with increasing delays. This is snapshot syncing, not simultaneous collaborative editing. On a 409 the app merges project by project: each device remembers a fingerprint of every project as of its last sync, so a project changed on only one device is taken from that device. Only a project changed on both devices (or changed on one and deleted on the other) pauses syncing; the user can keep this device's version with Sync now, or use a backup and Load cloud version.

Browser IndexedDB caches are separated by Google account ID. Guest projects stay in the original database; the account dialog can explicitly copy them into an empty account. Existing accounts can use project export/import. A browser lock prevents two tabs editing the same account cache at once. Sign-out now revokes the session server-side and clears the account cache in the current browser. Server owners retain administrative access to the storage bucket. Cloud deletion replaces live snapshots; provider recovery retention can retain previous copies temporarily.


## Stage 2: privacy controls and deployment notes

The account control ledger lives at `security/accounts/<sha256-google-id>.json` in
`WORKSPACE_BUCKET`. It stores versioned permissions, at most ten session hashes
and expiry times, a storage epoch, and minimal deletion metadata. Conditional GCS
writes prevent concurrent logins or settings updates from losing revocations.
Storage failures fail closed. No additional IAM grants or secrets are needed.

**Rollout:** a still-valid session cookie from before this change is exchanged
once, on the next session check, for a revocable session with the same expiry, so
existing users are not signed out by the deploy. The exchange is refused after
Sign out on all devices or account deletion, and no other route accepts the old
format. Permissions still start off: until a person has saved their choices once,
the app opens Privacy & data and asks them to choose AI assistance, paper discovery
and cloud saving. Existing research is not deleted. The initial
`legacy` cache epoch reuses the existing account database. Enabling cloud saving
reconciles its generation with the saved cloud snapshot before uploading; conflicts
pause syncing and offer backup/load controls. Account data deletion changes the
epoch so a subsequent sign-in cannot reuse a deleted account's cached workspace.

`POST /api/auth/preferences`, `/logout`, `/logout-all`, and `/delete-data` require
CSRF protection, an exact account and epoch header, and a live durable session.
AI and search check their separate permissions before reading the request payload
or charging quota. Workspace PUT requires cloud consent; GET remains available
for a user-requested download of an existing cloud copy.

Deletion first disables services and revokes other sessions, then conditionally
replaces the live workspace with an empty tombstone (even if no snapshot existed).
It finishes by rotating the storage epoch, resetting permissions and revoking the
remaining session. In-flight stale saves fail generation checks. Workspace
metadata is read before rechecking the deletion fence, so a delayed duplicate
deletion cannot remove a new workspace. Failure leaves deletion fenced and
retryable from the same session or after Google reauthentication. Keep deletion
markers: removing them can permit old browser caches to be reused.

The browser records confirmed cleanup intent before sign-out/deletion, closes its
IndexedDB connection, removes account databases and the local display name, then
reloads. Interrupted cleanup resumes on reload. A session that merely expired or
was revoked from another device never clears anything: the account's browser copy
stays (it may hold unsynced work) and the app asks the person to sign in again. The
copy is cleared only by an explicit sign-out or deletion on this device, or when
the server confirms the account's data was deleted elsewhere (a new storage epoch).
Guest storage stays separate. Remote sign-out blocks future server requests but
cannot erase offline browser copies. If the account check itself fails (offline,
or Cloud Storage unavailable), the app opens the last account's copy on this device
read-write, with cloud saving, AI and search paused, instead of blocking.

Static files are served with ETags and revalidated on each visit (`no-cache`, so a
deploy shows at once and unchanged files cost a 304), gzip-compressed when the
browser accepts it; vendored libraries under `node_modules/` may be cached for a
day. The Content-Security-Policy allows scripts only from the site itself and
Google sign-in.

Bucket recovery retention was checked on **5 December 2026**: location
`ASIA-SOUTHEAST1`, soft-delete duration **604800 seconds (7 days)**, no configured
object versioning or retention lock. Active deletion does not purge provider
recovery copies. Review the public privacy page if these settings change. There
is no automatic project inactivity deletion. This release does not establish
OpenAI Zero Data Retention or institutional/legal clearance for school deployment.

## Stage 4 release preparation (6 December 2026)

The `google_stuff` continuation adds age/guardian-permission self-declaration, fixes link-import DOI enrichment to honour paper-discovery permission, removes remote font imports and publisher abstract redistribution, and adds `/use.html` and `/THIRD_PARTY_NOTICES.txt`. Docker runs `scripts/third-party-notices.cjs` after installing production dependencies so notices match the release platform. Preserve `scripts/licences/` in build context. Review native Skia/linked-library and base-image notices separately; this generator is not legal clearance.

Existing accounts without the declaration can still access privacy/export/deletion controls, but hosted services remain disabled until they confirm in Privacy & data or at sign-in. No birthday or identity document is collected. The declaration does not independently verify parental permission.

Deployed on 6 December 2026 as `lattice-privacy-6c30315`, receiving 100% of traffic. Cloud Build passed all 148 tests and lint on Node 22, built the release container and generated Linux library notices; preview and live non-destructive checks passed. The previous revision `lattice-security-7fcb8de` is retained for rollback. See [deployment record](deployments/2026-12-06-privacy.md). The [commercial-readiness gates](commercial-readiness.md), retention/restore exercises and legal/operational reviews still apply. Draft customer terms in `docs/terms-draft.md` are intentionally not publicly served.
