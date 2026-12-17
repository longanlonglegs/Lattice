import { configureAccount, allStores, readStores, replaceStores, syncInfo, readGuestStores, removeAccountCache, putRecords, putText, deleteRecords } from "./db.js";
import { confirmAction } from "./confirm-action.js";
import { tutorialMode } from "./tutorial/mode.js";
import { toast } from "./util.js";
import { joinWorkspace } from "./records.js";
import { syncedStores, localOnlyStores, fingerprints, projectFingerprint, planMerge, recordsOf } from "./cloud-merge.js";
let session = { enabled: false, user: null }, timer, running, paused = false, signingOut = false;
// Show the correct discovery controls even before a search. serverFetch checks
// the live session and its permissions again before sending any search terms.
export function researchAccess() {
  return { enabled: session.enabled, signedIn: Boolean(session.user),
    allowed: Boolean(session.user && session.permissions?.search && !session.deleting && !session.eligibilityRequired) };
}
let retryDelay = 0; // grows after each failed cloud save that may succeed later
let conflicts = null; // { ids, titles } while projects changed on two devices wait for the user
const SAVE_DELAY = 5000; // wait for a pause in editing before uploading
const dialog = () => document.querySelector("#account-dialog");
const message = text => { const node = document.querySelector("#account-message"); node.textContent = text; node.hidden = !text; };
let googleLoading, opening = false;
function progress(text) { const node = document.querySelector("#account-progress"); node.textContent = text; node.hidden = !text; }
async function action(button, task) {
  if (button.disabled) return;
  button.disabled = true;
  try { await task(); } catch (error) { message(error.message || "Something went wrong. Please try again."); }
  finally { button.disabled = false; }
}
function status(text) { document.querySelector("#account-sync").textContent = text; document.querySelector("#cloud-status").textContent = session.user ? text : ""; }
async function api(path, options = {}) {
  let response;
  try { response = await fetch(path, { signal: AbortSignal.timeout(90000), ...options, headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrf || "", "X-Lattice-Account": session.user?.id || "", "X-Lattice-Epoch": session.epoch || "", ...options.headers } }); }
  catch { throw new Error("The connection was interrupted. Reload to check your account before trying again."); }
  let body;
  try { body = await response.json(); } catch { throw new Error("Could not connect to Lattice. Please try again."); }
  if (!response.ok) { const error = new Error(body.error || "Could not connect. Please try again."); error.status = response.status; error.code = body.code; error.retryAfter = body.retryAfter; throw error; }
  return body;
}
// Compresses a JSON body with gzip where the browser can, which shrinks source text several times over.
async function encodeJson(value) {
  const text = JSON.stringify(value);
  if (typeof CompressionStream !== "function") return { body: text, headers: {} };
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return { body: new Uint8Array(await new Response(stream).arrayBuffer()), headers: { "Content-Encoding": "gzip" } };
}
const lastAccount = () => { try { const value = JSON.parse(localStorage.getItem("lattice-last-account") || "null"); return typeof value?.id === "string" ? value : null; } catch { return null; } };
// What goes to the cloud: the research itself. Embeddings are rebuilt on each device, and the unused
// stores stay empty, so typing in a project does not re-send hundreds of kilobytes of vectors.
function upload(records) {
  return Object.fromEntries(allStores.map(name => [name, localOnlyStores.includes(name) ? [] : name === "meta" ? records.meta.filter(item => item.key !== "cloud-sync") : records[name] || []]));
}
const syncedOf = records => Object.fromEntries(syncedStores.map(name => [name, Array.isArray(records?.[name]) ? records[name] : []]));
// Replaces this device's research with the cloud copy. This device's embeddings are kept as a cache.
async function installCloud(remote) {
  const records = syncedOf(remote.records);
  await replaceStores({ ...records, meta: [...records.meta.filter(item => item.key !== "cloud-sync"), { key: "cloud-sync", generation: remote.generation, seq: 0, dirty: false, base: fingerprints(records) }] }, false);
}
// Failures that may pass on their own: no connection, rate limits and server errors.
const transient = error => error.status === undefined || error.status === 429 || error.status >= 500;
function scheduleRetry(error) {
  retryDelay = Math.min(retryDelay ? retryDelay * 2 : 10000, 300000);
  const wait = Math.max(retryDelay, (Number(error?.retryAfter) || 0) * 1000);
  clearTimeout(timer);
  timer = setTimeout(() => { timer = null; syncCloud(); }, wait);
}
export async function syncCloud({ keepLocal = false } = {}) {
  if (!session.user || !session.permissions?.cloud || signingOut || (paused && !keepLocal)) return;
  if (running) return running;
  running = (async () => {
    // A merge with another device's changes is followed by one more upload; a few rounds settle any race.
    for (let round = 0; round < 3; round++) if (await syncOnce(keepLocal && round === 0) !== "merged") return;
  })().finally(() => { running = null; });
  return running;
}
async function syncOnce(keepLocal) {
  const records = await readStores(allStores);
  const info = records.meta.find(item => item.key === "cloud-sync");
  if (!info?.dirty) return "clean";
  status("Saving to cloud…");
  try {
    // Refresh CSRF and session before writing; never save into a different account.
    const fresh = await api("/api/auth/session");
    if (fresh.user?.id !== session.user.id || fresh.epoch !== session.epoch || fresh.deleting) { paused = true; throw new Error("Your sign-in or account data changed. Reload this page to continue."); }
    session.csrf = fresh.csrf;
    session.permissions = fresh.permissions;
    if (!session.permissions.cloud) { status("Saved on this device"); return "off"; }
    if (keepLocal) throw Object.assign(new Error("Resolving with this device's version"), { status: 409 });
    const { body, headers } = await encodeJson({ generation: info.generation, records: upload(records) });
    const saved = await api("/api/workspace", { method: "PUT", body, headers });
    // What was just uploaded is now the common starting point for the next merge.
    await syncInfo(current => ({ generation: saved.generation, dirty: current.seq !== info.seq, base: fingerprints(records) }));
    retryDelay = 0; paused = false; conflicts = null;
    status("Saved to cloud"); message("");
    return "saved";
  } catch (caught) {
    let error = caught;
    if (error.status === 409) {
      try { return await mergeWithCloud(keepLocal); }
      catch (mergeError) { error = mergeError; }
    }
    if ([401, 403, 413].includes(error.status)) paused = true;
    status(paused ? "Sync paused" : "Saved on this device"); message(error.message);
    if (!paused && !signingOut && transient(error)) scheduleRetry(error);
    return "failed";
  }
}
// Another device saved first. Take each project from the side that changed it since the last sync; projects
// changed on both sides wait for the user (or, with keepLocal, keep this device's version).
async function mergeWithCloud(keepLocal) {
  const remote = await api("/api/workspace");
  const remoteRecords = syncedOf(remote.records);
  const state = await import("./state.js");
  if (!state.workspace) throw new Error("Lattice is still opening your projects.");
  // Write the in-memory workspace first, so storage and memory match while the merge is worked out.
  await state.flushSaves(); await state.saveNow();
  const local = await readStores(allStores);
  const info = local.meta.find(item => item.key === "cloud-sync") || {};
  const localPrints = fingerprints(local), remotePrints = fingerprints(remoteRecords);
  const plan = planMerge(localPrints, remotePrints, info.base || null);
  if (plan.conflicts.length && !keepLocal) {
    const titleOf = id => (local.projects.find(item => item.id === id) || remoteRecords.projects.find(item => item.id === id))?.title || "Untitled project";
    conflicts = { ids: plan.conflicts, titles: plan.conflicts.map(titleOf) };
    paused = true;
    status("Sync needs review");
    message(`${conflicts.titles.map(title => `“${title}”`).join(", ")} changed here and on another device. Download a backup, then choose Sync now to keep this device’s version, or load the cloud version.`);
    return "conflict";
  }
  for (const id of plan.conflicts) plan.take[id] = localPrints[id] === undefined ? "drop" : "local";
  if (plan.fromRemote.length && !(await applyRemote(state, plan, local, remoteRecords, localPrints))) {
    // A project the other device changed was edited here meanwhile; look again after a short pause.
    clearTimeout(timer); timer = setTimeout(() => { timer = null; syncCloud(); }, 3000);
    status("Saved on this device");
    return "retry";
  }
  // The cloud copy is now the common starting point; this device's merged state uploads against it.
  await syncInfo(() => ({ generation: remote.generation, base: remotePrints, dirty: true }));
  paused = false; conflicts = null; message("");
  return "merged";
}
// Brings the other device's projects into this one: memory first, in one synchronous step, and only if none
// of them changed here since they were read; then their source text and connections.
async function applyRemote(state, plan, local, remoteRecords, localPrints) {
  const incoming = new Map(joinWorkspace(remoteRecords).projects.map(project => [project.id, project]));
  const projects = state.workspace.projects;
  for (const id of plan.fromRemote) {
    const current = projects.find(project => project.id === id);
    if ((current ? projectFingerprint(current) : undefined) !== localPrints[id]) return false;
  }
  const next = projects.slice();
  for (const id of plan.fromRemote) {
    const index = next.findIndex(project => project.id === id);
    if (plan.take[id] === "drop") { if (index >= 0) next.splice(index, 1); }
    else if (index >= 0) next[index] = incoming.get(id);
    else next.push(incoming.get(id));
  }
  state.setWorkspace({ activeId: state.workspace.activeId, projects: next });
  if (!(await state.saveNow())) throw new Error("Lattice couldn't save the other device's changes on this one.");
  const taken = plan.fromRemote.filter(id => plan.take[id] === "remote");
  const arriving = recordsOf(remoteRecords, taken), leaving = recordsOf(local, plan.fromRemote);
  const arrivingEdges = new Set(arriving.edges.map(edge => edge.id));
  await deleteRecords("edges", leaving.edges.map(edge => edge.id).filter(id => !arrivingEdges.has(id)));
  await putRecords("edges", arriving.edges);
  for (const text of arriving.texts) await putText(text.sourceId, Array.isArray(text.pages) ? text.pages : []);
  const dropped = new Set(plan.fromRemote.filter(id => plan.take[id] === "drop"));
  if (dropped.size) await deleteRecords("embeddings", local.embeddings.filter(item => dropped.has(item.projectId)).map(item => item.id));
  window.dispatchEvent(new CustomEvent("lattice:workspace-merged", { detail: { projects: plan.fromRemote } }));
  return true;
}
function queueSave(delay = SAVE_DELAY) {
  if (!session.user || !session.permissions?.cloud || paused || signingOut) return;
  clearTimeout(timer); timer = setTimeout(() => { timer = null; syncCloud(); }, delay);
}
// Uploads soon, e.g. when the user leaves a text field, instead of after the usual pause.
export function saveToCloudSoon() { queueSave(500); }
async function startGoogle() {
  if (window.google?.accounts?.id) return;
  if (googleLoading) return googleLoading;
  googleLoading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => { clearTimeout(timeout); script.remove(); reject(new Error("Google sign-in could not load. Check your connection and try again.")); };
    const timeout = setTimeout(fail, 15000);
    script.src = "https://accounts.google.com/gsi/client"; script.async = true;
    script.onload = () => { clearTimeout(timeout); window.google?.accounts?.id ? resolve() : fail(); };
    script.onerror = fail; document.head.append(script);
  }).finally(() => { googleLoading = null; });
  return googleLoading;
}
async function openAccount() {
  if (!dialog().open) dialog().showModal();
  if (session.user || opening) return;
  if (!document.querySelector("#account-eligibility").checked) return;
  opening = true;
  message(""); progress("Loading secure sign-in…");
  const retry = document.querySelector("#account-google-retry");
  const container = document.querySelector("#google-signin");
  retry.hidden = true; container.replaceChildren();
  try {
    const fresh = await api("/api/auth/session");
    if (fresh.user) { location.reload(); return; }
    session = fresh;
    if (!session.enabled) throw new Error("Sign-in is temporarily unavailable. You can still work on this device.");
    await startGoogle();
    if (!dialog().open || !document.querySelector("#account-eligibility").checked) return;
    window.google.accounts.id.initialize({ client_id: session.clientId, nonce: session.csrf, auto_select: false, callback: async ({ credential }) => {
      container.hidden = true; progress("Signing in securely…"); message("");
      try {
        const signed = await api("/api/auth/google", { method: "POST", body: JSON.stringify({ credential, eligibilityConfirmed: document.querySelector("#account-eligibility").checked }) });
        if (!signed.consentChosen) location.hash = "privacy";
        location.reload();
      }
      catch (error) { progress(""); message(error.message); retry.hidden = false; }
    } });
    container.hidden = false;
    window.google.accounts.id.renderButton(container, { theme: "outline", size: "large", text: "continue_with", shape: "pill", width: Math.min(384, dialog().clientWidth - 56) });
  } catch (error) { message(error.message); retry.hidden = false; }
  finally { opening = false; progress(""); }
}
export async function initAccount() {
  document.querySelector("#settings-account").addEventListener("click", openAccount);
  document.querySelector("#account-close").addEventListener("click", () => dialog().close());
  document.querySelector("#account-guest").addEventListener("click", () => dialog().close());
  document.querySelector("#account-google-retry").addEventListener("click", openAccount);
  document.querySelector("#account-eligibility").addEventListener("change", event => {
    document.querySelector("#google-signin").hidden = !event.target.checked;
    if (event.target.checked) openAccount();
  });
  document.querySelector("#account-retry").addEventListener("click", event => action(event.currentTarget, async () => {
    if (conflicts) {
      if (!confirm(`Keep this device’s version of ${conflicts.titles.map(title => `“${title}”`).join(", ")}? The other device’s changes to ${conflicts.ids.length === 1 ? "it" : "them"} will be replaced. Other projects are merged as usual.`)) return;
      clearTimeout(timer); timer = null;
      await syncCloud({ keepLocal: true }); return;
    }
    if (paused) { message("Download a backup before loading the cloud version, or reload to sign in again."); return; }
    clearTimeout(timer); timer = null; retryDelay = 0;
    await syncCloud();
  }));
  document.querySelector("#account-backup").addEventListener("click", () => document.querySelector("#backup-button").click());
  document.querySelector("#account-load").addEventListener("click", event => action(event.currentTarget, async () => {
    if (!confirm("Replace this device’s account projects with the saved cloud version? Download a backup first if this device has unsynced changes.")) return;
    paused = true; clearTimeout(timer);
    try { if (running) await running; const remote = await api("/api/workspace"); await installCloud(remote); conflicts = null; location.reload(); } catch (error) { message(error.message); }
  }));
  document.querySelector("#account-signout").addEventListener("click", () => { dialog().close(); requestSignOut(false); });
  let offline = false;
  try { session = await api("/api/auth/session"); }
  catch { offline = true; session = { enabled: false, user: null }; }
  const last = tutorialMode ? null : lastAccount();
  // Offline (or the server could not check the account), open what this device has: the last account's copy
  // if there is one, otherwise the browser-only projects. Nothing syncs until the check succeeds again.
  if (offline) configureAccount(last?.id, last?.epoch);
  else configureAccount(session.user?.id, session.epoch);
  // Remove an account's browser copy only after an explicit sign-out or deletion (finished here if a reload
  // interrupted it), or once the server confirms this account's data was deleted from another device.
  // An expired or revoked session never removes anything: the work stays until the person signs in again.
  const deletedElsewhere = Boolean(session.user) && last?.id === session.user.id && last.epoch !== session.epoch;
  let pendingRemoval = null;
  // The guided tour never reads or acts on the real app's account bookkeeping.
  if (!tutorialMode) try { pendingRemoval = JSON.parse(localStorage.getItem("lattice-clear-account") || "null"); } catch { /* unreadable: ignore */ }
  if (!pendingRemoval && deletedElsewhere) pendingRemoval = last;
  // The guided tour is always signed out; it must not act on the real app's account bookkeeping.
  if (pendingRemoval?.id && !tutorialMode) {
    configureAccount(pendingRemoval.id, pendingRemoval.epoch);
    await removeAccountCache();
    localStorage.removeItem("lattice-clear-account");
    localStorage.removeItem("lattice-last-account");
    location.reload(); return new Promise(() => {});
  }
  if (session.user) try { localStorage.setItem("lattice-last-account", JSON.stringify({ id: session.user.id, epoch: session.epoch })); } catch { /* storage blocked */ }
  if (offline) {
    document.querySelector("#cloud-status").textContent = "Offline · saved on this device";
    toast("Lattice couldn’t reach its server, so it opened what’s saved on this device. Cloud saving, AI and paper search are paused.", { label: "Retry", run: () => location.reload() });
    window.addEventListener("online", () => toast("You’re back online. Reload to reconnect.", { label: "Reload", run: () => location.reload() }));
  } else if (!session.user && last && !tutorialMode) {
    toast("Your sign-in has ended. Your account’s projects are still on this device; sign in again to open them.", { label: "Sign in", run: openAccount });
  }
  renderAccountPrivacy();
  document.querySelector("#privacy-signin").addEventListener("click", openAccount);
  document.querySelector("#privacy-signout").addEventListener("click", () => requestSignOut(false));
  document.querySelector("#privacy-signout-all").addEventListener("click", () => requestSignOut(true));
  document.querySelector("#privacy-permissions").addEventListener("submit", savePermissions);
  const preferenceKey = `lattice-user-preferences-${tutorialMode ? "tutorial" : session.user?.id || "guest"}`;
  let nickname = "";
  try { nickname = localStorage.getItem(preferenceKey) || ""; } catch { /* Storage may be blocked. */ }
  const applyProfile = () => {
    const name = nickname || session.user?.name || "Your profile";
    document.querySelector("#settings-user-name").textContent = name;
    const avatar = document.querySelector("#settings-avatar");
    avatar.textContent = nickname || session.user?.name ? Array.from(name)[0].toUpperCase() : "";
    document.querySelector("#account-button").title = `User settings: ${name}`;
    document.querySelector("#account-button").setAttribute("aria-label", `User settings: ${name}`);
    if (session.user) document.querySelector("#account-name").textContent = name;
  };
  document.querySelector("#user-display-name").value = nickname;
  document.querySelector("#settings-user-email").textContent = session.user?.email || "Not signed in";
  document.querySelector("#settings-storage").textContent = session.user ? (session.permissions.cloud ? "Cloud saving is on." : "Cloud saving is off. Projects stay on this device.") : "Sign in to choose AI, search and cloud saving.";
  document.querySelector("#settings-account").textContent = session.user ? "Manage account" : "Sign in with Google";
  document.querySelector("#user-preferences-form").addEventListener("submit", event => {
    event.preventDefault();
    const value = document.querySelector("#user-display-name").value.trim();
    const feedback = document.querySelector("#user-preference-status");
    try { localStorage.setItem(preferenceKey, value); nickname = value; applyProfile(); feedback.textContent = "Preferences saved"; }
    catch { feedback.textContent = "Could not save. Check your browser storage settings."; }
  });
  document.querySelector("#user-display-name").addEventListener("input", () => { document.querySelector("#user-preference-status").textContent = ""; });
  applyProfile();
  document.querySelector("#account-name").textContent = session.user ? (nickname || session.user.name || "Your account") : "Sign in to Lattice";
  document.querySelector("#account-email").textContent = session.user?.email || "Sign in to manage your projects and connected services.";
  document.querySelector("#signed-in-actions").hidden = !session.user;
  document.querySelector("#signed-out-actions").hidden = Boolean(session.user);
  document.querySelector("#account-local-note").textContent = session.user ? "Signing out clears this account’s research from this browser. Export any unsynced work first." : "AI, paper discovery and cloud saving are off until you enable them in Privacy & data.";
  // One writer per account/browser prevents stale tabs overwriting local snapshots (offline copies included).
  const writer = session.user?.id || (offline ? last?.id : null);
  if (writer && navigator.locks) await new Promise((resolve, reject) => {
    navigator.locks.request(`lattice-account-${writer}`, { ifAvailable: true }, lock => {
      if (!lock) { reject(new Error("This account is already open in another Lattice tab. Close that tab, then reload here.")); return; }
      resolve(); return new Promise(() => {});
    }).catch(reject);
  });
  if (!session.user) return;
  // Until the person has made their choices once, open Privacy & data to ask what Lattice may do.
  if ((session.consentChosen === false || session.eligibilityRequired) && !session.deleting) {
    location.hash = "privacy";
    document.querySelector("#privacy-feedback").textContent = `${session.eligibilityRequired ? "Confirm the age and permission notice, then choose" : "Choose"} what Lattice may do with your research. AI assistance, paper discovery and cloud saving stay off until you turn them on.`;
  }
  if (session.deleting) {
    paused = true;
    location.hash = "privacy";
    document.querySelector("#privacy-feedback").textContent = "Deletion is unfinished. Use Delete account data below to retry. Cloud saving and AI are paused.";
  }
  const info = await syncInfo();
  try {
    if (session.permissions.cloud && !session.deleting) {
    const remote = await api("/api/workspace");
    // Unsynced changes here are merged with any newer cloud changes on the first upload.
    if (!info.dirty) await installCloud(remote);
    status(info.dirty ? "Changes waiting to sync" : "Saved to cloud");
    } else status("Saved on this device");
  } catch (error) { status("Saved on this device"); message(error.message); }
  const guest = await readGuestStores();
  const own = await readStores(["projects"]);
  const importButton = document.querySelector("#account-import");
  importButton.hidden = !guest?.projects.length || Boolean(own.projects.length);
  importButton.addEventListener("click", event => action(event.currentTarget, async () => {
    if (!confirm("Copy your browser-only projects, source text, and notes to this account? They will sync only if cloud saving is enabled.")) return;
    if ((await readStores(["projects"])).projects.length) { message("Export browser projects and import them individually to keep your account projects safe."); return; }
    // Reload straight away: the copy is marked unsynced and uploads once the page has loaded it.
    try { clearTimeout(timer); timer = null; signingOut = true; if (running) await running; const info = await syncInfo(); await replaceStores({ ...guest, meta: [...guest.meta.filter(item => item.key !== "cloud-sync"), info] }); location.reload(); } catch (error) { signingOut = false; message(error.message); }
  }));
  window.addEventListener("lattice:storage-changed", () => queueSave());
  window.addEventListener("online", () => { retryDelay = 0; queueSave(1000); });
  // Leaving the tab uploads at once rather than after the usual pause.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && timer) { clearTimeout(timer); timer = null; syncCloud(); } });
  window.addEventListener("beforeunload", event => { if (running || timer) { event.preventDefault(); event.returnValue = ""; } });
  queueSave();
}

export function renderAccountPrivacy() {
  const signedIn = Boolean(session.user);
  document.querySelector("#privacy-account-state").textContent = signedIn ? session.user.email : "Working on this device";
  document.querySelector("#privacy-signin").hidden = signedIn;
  document.querySelector("#privacy-permissions-fields").disabled = !signedIn || session.deleting;
  document.querySelector("#privacy-access").hidden = !signedIn;
  document.querySelector("#privacy-guest-note").hidden = signedIn;
  document.querySelector("#privacy-eligibility-row").hidden = !signedIn || !session.eligibilityRequired;
  for (const key of ["ai", "search", "cloud"]) document.querySelector(`#permission-${key}`).checked = Boolean(session.permissions?.[key]);
}
async function refreshIdentity() {
  const fresh = await api("/api/auth/session");
  if (fresh.user?.id !== session.user?.id || fresh.epoch !== session.epoch) throw new Error("Your sign-in changed. Reload before continuing.");
  session.csrf = fresh.csrf;
}
async function savePermissions(event) {
  event.preventDefault();
  const button = document.querySelector("#privacy-save");
  const feedback = document.querySelector("#privacy-feedback");
  const permissions = Object.fromEntries(["ai", "search", "cloud"].map(key => [key, document.querySelector(`#permission-${key}`).checked]));
  const cloudChanged = permissions.cloud !== session.permissions.cloud;
  button.disabled = true; feedback.textContent = "Saving preferences…";
  try {
    const { flushSaves } = await import("./state.js");
    await flushSaves();
    await refreshIdentity();
    const saved = await api("/api/auth/preferences", { method: "POST", body: JSON.stringify({ permissions, eligibilityConfirmed: document.querySelector("#privacy-eligibility").checked }) });
    session.permissions = saved.permissions;
    session.eligibilityRequired = saved.eligibilityRequired;
    if (!permissions.cloud) { clearTimeout(timer); if (running) await running; status("Saved on this device"); }
    feedback.textContent = "Preferences saved.";
    window.dispatchEvent(new Event("lattice:permissions-changed"));
    if (cloudChanged) location.reload();
  } catch (error) { feedback.textContent = error.message; }
  finally { button.disabled = false; renderAccountPrivacy(); }
}
async function finishExit(path, body = {}) {
  await refreshIdentity();
  signingOut = true; clearTimeout(timer);
  if (running) await running;
  // Write the cleanup intent before revoking the session so a reload can finish it.
  localStorage.setItem("lattice-clear-account", JSON.stringify({ id: session.user.id, epoch: session.epoch }));
  try { await api(path, { method: "POST", body: JSON.stringify(body) }); }
  catch (error) { localStorage.removeItem("lattice-clear-account"); signingOut = false; throw error; }
  window.google?.accounts?.id?.disableAutoSelect();
  await removeAccountCache();
  localStorage.removeItem("lattice-clear-account");
  localStorage.removeItem("lattice-last-account");
  location.replace("/#privacy"); location.reload();
}
function requestSignOut(everywhere) {
  confirmSignOut(everywhere).catch(error => { message(error.message); if (!dialog().open) dialog().showModal(); });
}
async function confirmSignOut(everywhere) {
  const { flushSaves } = await import("./state.js");
  await flushSaves(); await syncCloud();
  const info = await syncInfo();
  confirmAction({
    title: everywhere ? "Sign out on all devices?" : "Sign out of Lattice?",
    description: `${info.dirty ? "This device has unsynced work. Cancel and download a backup to keep it. " : "Your saved cloud projects will stay in your account. "}This account’s browser copy will be removed here.${everywhere ? " Other sessions will lose access; offline copies on other devices cannot be erased remotely." : " Browser-only guest projects are kept separately."}`,
    label: everywhere ? "Sign out everywhere" : "Sign out & clear device",
    run: () => finishExit(everywhere ? "/api/auth/logout-all" : "/api/auth/logout")
  });
}
export function confirmDeleteAccountData() {
  confirmAction({ title: "Delete your account data?", description: "This removes all account projects, sources, cards and notes from active cloud storage and this browser, resets permissions, and signs out every device. Download a backup first. Cloud recovery copies may remain for seven days. Guest projects and files you exported are not removed.", label: "Delete account data", typed: true,
    run: async () => { const { flushSaves } = await import("./state.js"); await flushSaves(); await finishExit("/api/auth/delete-data", { confirm: "DELETE" }); }
  });
}
