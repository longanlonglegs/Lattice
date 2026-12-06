import { tutorialMode } from "./tutorial/mode.js";
import { configureAccount, allStores, readStores, replaceStores, syncInfo, readGuestStores, removeAccountCache } from "./db.js";
import { confirmAction } from "./confirm-action.js";
let session = { enabled: false, user: null }, timer, running, paused = false, signingOut = false;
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
  if (!response.ok) { const error = new Error(body.error || "Could not connect. Please try again."); error.status = response.status; throw error; }
  return body;
}
function clean(records) { return { ...records, meta: records.meta.filter(item => item.key !== "cloud-sync") }; }
async function installCloud(remote) {
  const records = remote.records || Object.fromEntries(allStores.map(name => [name, []]));
  await replaceStores({ ...records, meta: [...records.meta.filter(item => item.key !== "cloud-sync"), { key: "cloud-sync", generation: remote.generation, seq: 0, dirty: false }] }, false);
}
export async function syncCloud() {
  if (!session.user || !session.permissions?.cloud || paused || signingOut) return;
  if (running) return running;
  running = (async () => {
    const records = await readStores(allStores);
    const info = records.meta.find(item => item.key === "cloud-sync");
    if (!info?.dirty) return;
    status("Saving to cloud…");
    try {
      // Refresh CSRF and session before writing; never save into a different account.
      const fresh = await api("/api/auth/session");
      if (fresh.user?.id !== session.user.id || fresh.epoch !== session.epoch || fresh.deleting) { paused = true; throw new Error("Your sign-in or account data changed. Reload this page to continue."); }
      session.csrf = fresh.csrf;
      session.permissions = fresh.permissions;
      if (!session.permissions.cloud) { status("Saved on this device"); return; }
      const saved = await api("/api/workspace", { method: "PUT", body: JSON.stringify({ generation: info.generation, records: clean(records) }) });
      await syncInfo(current => ({ generation: saved.generation, dirty: current.seq !== info.seq }));
      status("Saved to cloud"); message("");
    } catch (error) {
      if ([401, 403, 409, 413].includes(error.status)) paused = true;
      status(error.status === 409 ? "Sync needs review" : "Saved on this device"); message(error.message);
      if (error.status === 429 && !signingOut) {
        clearTimeout(timer);
        timer = setTimeout(() => { timer = null; syncCloud(); }, 10000);
      }
    }
  })().finally(() => { running = null; });
  return running;
}
function queueSave() {
  if (!session.user || !session.permissions?.cloud || paused || signingOut) return;
  clearTimeout(timer); timer = setTimeout(() => { timer = null; syncCloud(); }, 2000);
}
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
        if (!Object.values(signed.permissions || {}).some(Boolean)) location.hash = "privacy";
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
  document.querySelector("#account-retry").addEventListener("click", event => action(event.currentTarget, async () => { if (paused) { message("Download a backup before loading the cloud version, or reload to sign in again."); return; } await syncCloud(); }));
  document.querySelector("#account-backup").addEventListener("click", () => document.querySelector("#backup-button").click());
  document.querySelector("#account-load").addEventListener("click", event => action(event.currentTarget, async () => {
    if (!confirm("Replace this device’s account projects with the saved cloud version? Download a backup first if this device has unsynced changes.")) return;
    paused = true; clearTimeout(timer);
    try { if (running) await running; const remote = await api("/api/workspace"); await installCloud(remote); location.reload(); } catch (error) { message(error.message); }
  }));
  document.querySelector("#account-signout").addEventListener("click", () => { dialog().close(); requestSignOut(false); });
  try { session = await api("/api/auth/session"); }
  catch { throw new Error("Could not check your account. Please reload when you’re connected."); }
  configureAccount(session.user?.id, session.epoch);
  // A practice session is deliberately signed out; it must not clean up real accounts.
  if (!tutorialMode) {
    // Finish a previously confirmed cache removal even if the network response or reload was interrupted.
    const lastAccount = JSON.parse(localStorage.getItem("lattice-last-account") || "null");
    const oldEpoch = lastAccount?.id === session.user?.id && lastAccount?.epoch !== session.epoch;
    const pendingRemoval = localStorage.getItem("lattice-clear-account") || ((!session.user || oldEpoch) && lastAccount && JSON.stringify(lastAccount));
    if (pendingRemoval) {
      const saved = JSON.parse(pendingRemoval);
      if (saved.id) {
        configureAccount(saved.id, saved.epoch);
        await removeAccountCache();
        localStorage.removeItem("lattice-clear-account");
        localStorage.removeItem("lattice-last-account");
        location.reload(); return new Promise(() => {});
      }
    }
    if (session.user) localStorage.setItem("lattice-last-account", JSON.stringify({ id: session.user.id, epoch: session.epoch }));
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
    document.querySelector("#settings-avatar").textContent = name.slice(0, 1).toUpperCase();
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
  document.querySelector("#account-email").textContent = session.user?.email || "Sign in to keep your projects with you.";
  document.querySelector("#signed-in-actions").hidden = !session.user;
  document.querySelector("#signed-out-actions").hidden = Boolean(session.user);
  document.querySelector("#account-local-note").textContent = session.user ? "Signing out clears this account’s research from this browser. Export any unsynced work first." : "AI, paper discovery and cloud saving are off until you enable them in Privacy & data.";
  if (!session.user) return;
  // One writer per account/browser prevents stale tabs overwriting local snapshots.
  if (navigator.locks) await new Promise((resolve, reject) => {
    navigator.locks.request(`lattice-account-${session.user.id}`, { ifAvailable: true }, lock => {
      if (!lock) { reject(new Error("This account is already open in another Lattice tab. Close that tab, then reload here.")); return; }
      resolve(); return new Promise(() => {});
    }).catch(reject);
  });
  if (session.deleting) {
    paused = true;
    location.hash = "privacy";
    document.querySelector("#privacy-feedback").textContent = "Deletion is unfinished. Use Delete account data below to retry. Cloud saving and AI are paused.";
  }
  const info = await syncInfo();
  try {
    if (session.permissions.cloud && !session.deleting) {
    const remote = await api("/api/workspace");
    if (!info.dirty) await installCloud(remote);
    else if (info.generation !== remote.generation) { paused = true; message("Another device has newer changes. Download a backup of this device before loading the cloud version."); }
    status(paused ? "Sync needs review" : info.dirty ? "Changes waiting to sync" : "Saved to cloud");
    } else status("Saved on this device");
  } catch (error) { status("Saved on this device"); message(error.message); }
  const guest = await readGuestStores();
  const own = await readStores(["projects"]);
  const importButton = document.querySelector("#account-import");
  importButton.hidden = !guest?.projects.length || Boolean(own.projects.length);
  importButton.addEventListener("click", event => action(event.currentTarget, async () => {
    if (!confirm("Copy your browser-only projects, source text, and notes to this account? They will sync only if cloud saving is enabled.")) return;
    if ((await readStores(["projects"])).projects.length) { message("Export browser projects and import them individually to keep your account projects safe."); return; }
    try { const info = await syncInfo(); await replaceStores({ ...guest, meta: [...guest.meta.filter(item => item.key !== "cloud-sync"), info] }); await syncCloud(); location.reload(); } catch (error) { message(error.message); }
  }));
  window.addEventListener("lattice:storage-changed", queueSave);
  window.addEventListener("online", queueSave);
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
