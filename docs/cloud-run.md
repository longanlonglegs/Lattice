# Google Cloud Run

Public URL: https://lattice-441375003667.asia-southeast1.run.app

Lattice runs as a Node container. Browser projects remain in each visitor's IndexedDB;
this deployment does not add accounts or cloud project syncing.

- Project: `river-key-455406-r2`
- Region: `asia-southeast1` (Singapore)
- Service: `lattice`
- Runtime identity: `lattice-runtime@river-key-455406-r2.iam.gserviceaccount.com`
- Container port: 8080
- Scaling: 0–1 instances, concurrency 20
- Resources: 1 CPU, 512 MiB
- Internal container health endpoint: `/healthz` (Google’s public gateway returns 404 for this path; use `/` for public reachability checks)

## Redeploy

From the repository root, with the Google Cloud CLI signed in:

```sh
gcloud builds submit --tag=asia-southeast1-docker.pkg.dev/river-key-455406-r2/cloud-run-source-deploy/lattice:public-beta --project=river-key-455406-r2 --region=asia-southeast1

gcloud run deploy lattice --image=asia-southeast1-docker.pkg.dev/river-key-455406-r2/cloud-run-source-deploy/lattice:public-beta --project=river-key-455406-r2 --region=asia-southeast1 --allow-unauthenticated --service-account=lattice-runtime@river-key-455406-r2.iam.gserviceaccount.com --port=8080 --memory=512Mi --cpu=1 --min-instances=0 --max-instances=1 --concurrency=20 --timeout=300
```

The Docker build copies only the application and its public assets. Local `.env`
files and credentials are excluded from the upload. The server serves only an
allowlist of public files, not the repository contents.

## AI configuration

The initial deployment has no OpenAI API key. Research search works without one;
AI analysis and relationship generation require `OPENAI_API_KEY` on the server.
Store that key in Google Secret Manager and grant this runtime identity access to
that individual secret, then bind it to the Cloud Run environment variable.
Never put the key in the client code, image, Git, or these instructions.

Before enabling a shared paid AI key for anonymous visitors, decide on access and
usage controls. The current app has no user authentication or per-user AI quotas.
A maximum instance count is not a spending cap.

Opening the hosted URL starts a separate browser workspace. Use the app's backup
export/import to move an existing localhost project to the hosted origin.

## Shared server AI

The runtime reads `OPENAI_API_KEY` from the `lattice-openai-api-key` Secret Manager secret. Only the runtime service account has been granted access to this secret. Add the key using the Google Cloud console; never put it in frontend code or source control.

All five AI endpoints share an in-memory allowance: 40 requests per 10 minutes, 200 per rolling day, and 4 simultaneous requests. Rejected requests return HTTP 429 with Retry-After. This counts requests, not tokens or money, resets on process restart, and is separate per instance/revision. It is not a hard spending cap or a per-user quota. Keep max instances at 1 for this beta; use persistent quotas and authentication before a wider launch.

## Google sign-in and account syncing

Google Identity Services web client: `441375003667-hik37kupo1t92m8ornun2i5725bsigdd.apps.googleusercontent.com`. Its authorized JavaScript origin is the public Cloud Run URL. Only basic identity is requested, not Drive/Gmail. The backend verifies Google ID tokens (audience, signature, expiry via the official library) and the login nonce, then issues a seven-day HttpOnly Secure SameSite cookie. `SESSION_SECRET` is bound to `lattice-session-key:1` in Secret Manager. `APP_ORIGIN` must exactly match the website origin.

`WORKSPACE_BUCKET=lattice-441375003667-workspaces` is private, uses uniform access and public access prevention, and grants the runtime `roles/storage.objectUser`. Storage paths derive only from the verified account ID; requests must also match the active account header. Each account has one JSON workspace snapshot, capped at 20 MB. Writes require CSRF protection and a matching Cloud Storage generation, so conflicting devices return 409 rather than overwriting each other. This is snapshot syncing on edits and page load, not simultaneous collaborative editing. Users resolve conflicts with a backup and Load cloud version.

Browser IndexedDB caches are separated by Google account ID. Guest projects stay in the original database; the account dialog can explicitly copy them into an empty account. Existing accounts can use project export/import. A browser lock prevents two tabs editing the same account cache at once. Sign-out clears the session but retains that account's local cache; the public privacy page explains this. Server owners retain administrative access to the storage bucket. Cloud deletion replaces live snapshots; provider recovery retention can retain previous copies temporarily.
