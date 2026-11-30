import { configureAccount, allStores, readStores, replaceStores, syncInfo, readGuestStores } from "./db.js";
let session = { enabled: false, user: null }, timer, running, paused = false, signingOut = false;
const dialog = () => document.querySelector("#account-dialog");
const message = text => { document.querySelector("#account-message").textContent = text; };
function status(text) { document.querySelector("#account-sync").textContent = text; document.querySelector("#cloud-status").textContent = session.user ? text : ""; }
async function api(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrf || "", "X-Lattice-Account": session.user?.id || "", ...options.headers } });
  const body = await response.json();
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
  await new Promise((resolve, reject) => {
    const script = document.createElement("script"); script.src = "https://accounts.google.com/gsi/client"; script.async = true;
    script.onload = resolve; script.onerror = () => { script.remove(); reject(new Error("Google sign-in could not load. Check your connection and try again.")); }; document.head.append(script);
  });
}
async function openAccount() {
  dialog().showModal();
  if (session.user) return;
  message("");
  try {
    session = await api("/api/auth/session");
    if (!session.enabled) { message("Google sign-in is not available yet. Your browser projects still work."); return; }
    await startGoogle();
    window.google.accounts.id.initialize({ client_id: session.clientId, nonce: session.csrf, auto_select: false, callback: async ({ credential }) => {
      message("Signing in…");
      try { await api("/api/auth/google", { method: "POST", body: JSON.stringify({ credential }) }); location.reload(); }
      catch (error) { message(error.message); }
    } });
    window.google.accounts.id.renderButton(document.querySelector("#google-signin"), { theme: "outline", size: "large", text: "signin_with", shape: "pill" });
  } catch (error) { message(error.message); }
}
export async function initAccount() {
  document.querySelector("#account-button").addEventListener("click", openAccount);
  document.querySelector("#account-close").addEventListener("click", () => dialog().close());
  document.querySelector("#account-retry").addEventListener("click", async () => { if (paused) { message("Download a backup before loading the cloud version, or reload to sign in again."); return; } await syncCloud(); });
  document.querySelector("#account-backup").addEventListener("click", () => document.querySelector("#backup-button").click());
  document.querySelector("#account-load").addEventListener("click", async () => {
    if (!confirm("Replace this device’s account projects with the saved cloud version? Download a backup first if this device has unsynced changes.")) return;
    paused = true; clearTimeout(timer);
    try { if (running) await running; const remote = await api("/api/workspace"); await installCloud(remote); location.reload(); } catch (error) { message(error.message); }
  });
  document.querySelector("#account-signout").addEventListener("click", async () => {
    await syncCloud();
    const info = await syncInfo();
    if (info.dirty && !confirm("Some changes are only saved on this device. Sign out anyway? They will remain here for this account; download a backup first if needed.")) return;
    signingOut = true; clearTimeout(timer);
    try {
      const fresh = await api("/api/auth/session"); session.csrf = fresh.csrf;
      await api("/api/auth/logout", { method: "POST", body: "{}" }); window.google?.accounts?.id?.disableAutoSelect(); location.reload();
    } catch (error) { signingOut = false; message(error.message); }
  });
  try { session = await api("/api/auth/session"); }
  catch { document.querySelector("#account-button").textContent = "Sign in"; throw new Error("Could not check your account. Please reload when you’re connected."); }
  configureAccount(session.user?.id);
  document.querySelector("#account-button").textContent = session.user ? session.user.name : "Sign in";
  document.querySelector("#account-name").textContent = session.user?.name || "Your research, across devices";
  document.querySelector("#account-email").textContent = session.user?.email || "Sign in with Google to save projects to your account.";
  document.querySelector("#signed-in-actions").hidden = !session.user;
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
  importButton.addEventListener("click", async () => {
    if (!confirm("Copy your browser-only projects, source text, and notes to this Google account’s private cloud storage?")) return;
    if ((await readStores(["projects"])).projects.length) { message("Export browser projects and import them individually to keep your account projects safe."); return; }
    try { const info = await syncInfo(); await replaceStores({ ...guest, meta: [...guest.meta.filter(item => item.key !== "cloud-sync"), info] }); await syncCloud(); location.reload(); } catch (error) { message(error.message); }
  });
  window.addEventListener("lattice:storage-changed", queueSave);
  window.addEventListener("online", queueSave);
  window.addEventListener("beforeunload", event => { if (running || timer) { event.preventDefault(); event.returnValue = ""; } });
  queueSave();
}
