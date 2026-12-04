import { configureAccount, allStores, readStores, replaceStores, syncInfo, readGuestStores } from "./db.js";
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
  const response = await fetch(path, { ...options, headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrf || "", "X-Lattice-Account": session.user?.id || "", ...options.headers } });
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
  if (!session.user || paused || signingOut) return;
  if (running) return running;
  running = (async () => {
    const records = await readStores(allStores);
    const info = records.meta.find(item => item.key === "cloud-sync");
    if (!info?.dirty) return;
    status("Saving to cloud…");
    try {
      // Refresh CSRF and session before writing; never save into a different account.
      const fresh = await api("/api/auth/session");
      if (fresh.user?.id !== session.user.id) { paused = true; throw new Error("Your sign-in changed. Reload this page to continue."); }
      session.csrf = fresh.csrf;
      const saved = await api("/api/workspace", { method: "PUT", body: JSON.stringify({ generation: info.generation, records: clean(records) }) });
      await syncInfo(current => ({ generation: saved.generation, dirty: current.seq !== info.seq }));
      status("Saved to cloud"); message("");
    } catch (error) {
      if ([401, 409, 413].includes(error.status)) paused = true;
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
  if (!session.user || paused || signingOut) return;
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
    if (!dialog().open) return;
    window.google.accounts.id.initialize({ client_id: session.clientId, nonce: session.csrf, auto_select: false, callback: async ({ credential }) => {
      container.hidden = true; progress("Signing in securely…"); message("");
      try { await api("/api/auth/google", { method: "POST", body: JSON.stringify({ credential }) }); location.reload(); }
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
  document.querySelector("#account-retry").addEventListener("click", event => action(event.currentTarget, async () => { if (paused) { message("Download a backup before loading the cloud version, or reload to sign in again."); return; } await syncCloud(); }));
  document.querySelector("#account-backup").addEventListener("click", () => document.querySelector("#backup-button").click());
  document.querySelector("#account-load").addEventListener("click", event => action(event.currentTarget, async () => {
    if (!confirm("Replace this device’s account projects with the saved cloud version? Download a backup first if this device has unsynced changes.")) return;
    paused = true; clearTimeout(timer);
    try { if (running) await running; const remote = await api("/api/workspace"); await installCloud(remote); location.reload(); } catch (error) { message(error.message); }
  }));
  document.querySelector("#account-signout").addEventListener("click", event => action(event.currentTarget, async () => {
    await syncCloud();
    const info = await syncInfo();
    if (info.dirty && !confirm("Some changes are only saved on this device. Sign out anyway? They will remain here for this account; download a backup first if needed.")) return;
    signingOut = true; clearTimeout(timer);
    try {
      const fresh = await api("/api/auth/session"); session.csrf = fresh.csrf;
      await api("/api/auth/logout", { method: "POST", body: "{}" }); window.google?.accounts?.id?.disableAutoSelect(); location.reload();
    } catch (error) { signingOut = false; message(error.message); }
  }));
  try { session = await api("/api/auth/session"); }
  catch { throw new Error("Could not check your account. Please reload when you’re connected."); }
  configureAccount(session.user?.id);
  const preferenceKey = `lattice-user-preferences-${session.user?.id || "guest"}`;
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
  document.querySelector("#settings-storage").textContent = session.user ? "Your projects sync to your Google account." : "Sign in to save projects across devices.";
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
  document.querySelector("#account-name").textContent = nickname || session.user?.name || "Your research, together.";
  document.querySelector("#account-email").textContent = session.user?.email || "Sign in to keep your projects with you.";
  document.querySelector("#signed-in-actions").hidden = !session.user;
  document.querySelector("#signed-out-actions").hidden = Boolean(session.user);
  document.querySelector("#account-local-note").textContent = session.user ? "Projects and source text sync privately to your account. Browser-only projects are kept separate." : "Browser-only projects stay on this device until you choose to copy them to your account.";
  if (!session.user) return;
  // One writer per account/browser prevents stale tabs overwriting local snapshots.
  if (navigator.locks) await new Promise((resolve, reject) => {
    navigator.locks.request(`lattice-account-${session.user.id}`, { ifAvailable: true }, lock => {
      if (!lock) { reject(new Error("This account is already open in another Lattice tab. Close that tab, then reload here.")); return; }
      resolve(); return new Promise(() => {});
    }).catch(reject);
  });
  const info = await syncInfo();
  try {
    const remote = await api("/api/workspace");
    if (!info.dirty) await installCloud(remote);
    else if (info.generation !== remote.generation) { paused = true; message("Another device has newer changes. Download a backup of this device before loading the cloud version."); }
    status(paused ? "Sync needs review" : info.dirty ? "Changes waiting to sync" : "Saved to cloud");
  } catch (error) { status("Saved on this device"); message(error.message); }
  const guest = await readGuestStores();
  const own = await readStores(["projects"]);
  const importButton = document.querySelector("#account-import");
  importButton.hidden = !guest?.projects.length || Boolean(own.projects.length);
  importButton.addEventListener("click", event => action(event.currentTarget, async () => {
    if (!confirm("Copy your browser-only projects, source text, and notes to this Google account’s private cloud storage?")) return;
    if ((await readStores(["projects"])).projects.length) { message("Export browser projects and import them individually to keep your account projects safe."); return; }
    try { const info = await syncInfo(); await replaceStores({ ...guest, meta: [...guest.meta.filter(item => item.key !== "cloud-sync"), info] }); await syncCloud(); location.reload(); } catch (error) { message(error.message); }
  }));
  window.addEventListener("lattice:storage-changed", queueSave);
  window.addEventListener("online", queueSave);
  window.addEventListener("beforeunload", event => { if (running || timer) { event.preventDefault(); event.returnValue = ""; } });
  queueSave();
}
