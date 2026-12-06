import { accountId, accountEpoch } from "./db.js";
import { tutorialMode } from "./tutorial/mode.js";

let pendingSession;
function failure(message, status) { return Object.assign(new Error(message), { status }); }

// Refresh the session before sending research. Account binding prevents an old
// tab from sending its project under a different Google account's session.
export async function serverFetch(path, options = {}) {
  // The guided tour is signed out on purpose; its sandbox answers every /api/ request in the page with prepared
  // practice data, so nothing reaches the server (which checks sign-in on its own regardless).
  if (tutorialMode) return fetch(path, options);
  if (!accountId) throw failure("Sign in with Google to use server AI, paper search, and link imports. Your existing work stays on this device.", 401);
  pendingSession ||= fetch("/api/auth/session", { cache: "no-store", signal: AbortSignal.timeout(10000) })
    .then(async response => { if (!response.ok) throw failure("Could not check your sign-in. Please try again.", response.status); return response.json(); })
    .finally(() => { pendingSession = null; });
  const session = await pendingSession;
  if (!session.enabled || session.user?.id !== accountId) throw failure("Your sign-in changed or expired. Reload and sign in before continuing.", 401);
  if (session.epoch !== accountEpoch || session.deleting) throw failure("Your account data changed. Reload before continuing.", 401);
  if (session.eligibilityRequired) throw Object.assign(failure("Confirm the age and permission notice in Privacy & data before using connected services.", 403), { code: "consent_required" });
  const permission = ["/api/research", "/api/lookup-doi"].includes(path) ? "search" : path === "/api/fetch-source" ? null : "ai";
  if (permission && !session.permissions?.[permission]) throw Object.assign(failure(`Enable ${permission === "ai" ? "AI assistance" : "paper discovery"} in Privacy & data to continue.`, 403), { code: "consent_required" });
  return fetch(path, { ...options, headers: { ...options.headers, "Content-Type": "application/json", "X-CSRF-Token": session.csrf, "X-Lattice-Account": accountId, "X-Lattice-Epoch": accountEpoch } });
}
