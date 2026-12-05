// Small IndexedDB wrapper. The workspace lives in projects/sources/cards/meta; full source
// text lives in `texts` (keyed by sourceId) so it is written once, not on every save.
// embeddings, edges, annotations, and versions are created now and filled by later parts.
// The guided tour (?tutorial=1) uses a database of its own, so practice never touches real projects.
import { tutorialMode, tutorialDb } from "./tutorial/mode.js";
let DB_NAME = tutorialMode ? tutorialDb : "lattice";
export let accountId = null;
export let accountEpoch;
export function configureAccount(id, epoch) {
  if (opening) throw new Error("Choose the account before opening storage");
  accountId = tutorialMode ? null : id || null;
  accountEpoch = tutorialMode ? undefined : epoch;
  DB_NAME = tutorialMode ? tutorialDb : accountId ? `lattice-account-${accountId}${epoch && epoch !== "legacy" ? `-${epoch}` : ""}` : "lattice";
}
let closed = false;
export async function removeAccountCache() {
  if (!accountId) return;
  closed = true;
  if (opening) (await opening).close();
  const prefix = `lattice-account-${accountId}`;
  const databases = indexedDB.databases ? await indexedDB.databases() : [{ name: DB_NAME }, { name: prefix }];
  await Promise.all(databases.filter(db => db.name === prefix || db.name?.startsWith(`${prefix}-`)).map(db => new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(db.name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Close other Lattice tabs, then reload to finish clearing this device."));
  })));
  localStorage.removeItem(`lattice-user-preferences-${accountId}`);
}
export function markChange(tx) {
  if (!accountId) return;
  const store = tx.objectStore("meta");
  const request = store.get("cloud-sync");
  request.onsuccess = () => { const old = request.result || { key: "cloud-sync", generation: "0", seq: 0 }; store.put({ ...old, dirty: true, seq: old.seq + 1 }); };
}
export async function syncInfo(update) {
  const db = await open();
  const tx = db.transaction("meta", update ? "readwrite" : "readonly");
  const store = tx.objectStore("meta");
  const old = await result(store.get("cloud-sync")) || { key: "cloud-sync", generation: "0", seq: 0, dirty: false };
  if (!update) return old;
  store.put({ ...old, ...update(old), key: "cloud-sync" });
  await done(tx);
}
export async function readGuestStores() {
  if (indexedDB.databases && !(await indexedDB.databases()).some(db => db.name === "lattice")) return null;
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open("lattice"); request.onupgradeneeded = () => { request.transaction.abort(); resolve(null); }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  if (!db) return null;
  try {
    if (!allStores.every(name => db.objectStoreNames.contains(name))) return null;
    const tx = db.transaction(allStores, "readonly");
    return Object.fromEntries(await Promise.all(allStores.map(async name => [name, await result(tx.objectStore(name).getAll())])));
  } finally { db.close(); }
}
const DB_VERSION = 1;
export const workspaceStores = ["projects", "sources", "cards", "meta"];
export const allStores = [...workspaceStores, "texts", "embeddings", "edges", "annotations", "versions"];

let opening = null;
function open() {
  if (closed) return Promise.reject(new Error("Account storage is closed. Reload before continuing."));
  opening ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("projects", { keyPath: "id" });
      db.createObjectStore("sources", { keyPath: ["projectId", "id"] });
      db.createObjectStore("cards", { keyPath: ["projectId", "id"] });
      db.createObjectStore("meta", { keyPath: "key" });
      db.createObjectStore("texts", { keyPath: "sourceId" });
      for (const name of ["embeddings", "edges", "annotations", "versions"]) db.createObjectStore(name, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

const done = tx => new Promise((resolve, reject) => {
  tx.oncomplete = () => { if (tx.mode === "readwrite") window.dispatchEvent(new Event("lattice:storage-changed")); resolve(); };
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new DOMException("Transaction aborted", "AbortError"));
});
const result = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

// Reads every record of the given stores: { storeName: [records] }.
export async function readStores(names) {
  const db = await open();
  const tx = db.transaction(names, "readonly");
  const entries = await Promise.all(names.map(async name => [name, await result(tx.objectStore(name).getAll())]));
  return Object.fromEntries(entries);
}

// Replaces the contents of the given stores in one transaction.
export async function replaceStores(records, changed = true) {
  const db = await open();
  const names = [...new Set([...Object.keys(records), "meta"])];
  const tx = db.transaction(names, "readwrite");
  const priorSync = changed ? await result(tx.objectStore("meta").get("cloud-sync")) : null;
  for (const name of Object.keys(records)) {
    const store = tx.objectStore(name);
    store.clear();
    for (const record of records[name]) store.put(record);
  }
  if (changed) {
    if (priorSync) tx.objectStore("meta").put(priorSync);
    markChange(tx);
  }
  return done(tx);
}

// Saves the workspace records and drops texts whose source no longer exists.
export async function saveWorkspaceRecords(records) {
  const db = await open();
  const tx = db.transaction([...workspaceStores, "texts"], "readwrite");
  const priorSync = await result(tx.objectStore("meta").get("cloud-sync"));
  for (const name of workspaceStores) {
    const store = tx.objectStore(name);
    store.clear();
    for (const record of records[name]) store.put(record);
  }
  if (priorSync) tx.objectStore("meta").put(priorSync);
  markChange(tx);
  const live = new Set(records.sources.map(source => source.id));
  const texts = tx.objectStore("texts");
  texts.getAllKeys().onsuccess = event => event.target.result.forEach(key => { if (!live.has(key)) texts.delete(key); });
  return done(tx);
}

export async function putText(sourceId, pages) {
  const db = await open();
  const tx = db.transaction(["texts", "meta"], "readwrite");
  tx.objectStore("texts").put({ sourceId, pages: pages.map(({ label, text }) => ({ label, text: String(text) })) });
  markChange(tx);
  return done(tx);
}

export async function getText(sourceId) {
  const db = await open();
  return result(db.transaction("texts").objectStore("texts").get(sourceId));
}

export async function clearAll() {
  return replaceStores(Object.fromEntries(allStores.map(name => [name, []])));
}

// Records of one project in a store keyed by `id` (embeddings, edges).
export async function readProjectRecords(name, projectId) {
  const db = await open();
  const records = await result(db.transaction(name).objectStore(name).getAll());
  return records.filter(record => record.projectId === projectId);
}

export async function putRecords(name, records) {
  if (!records.length) return;
  const db = await open();
  const tx = db.transaction([...new Set([name, "meta"])], "readwrite");
  for (const record of records) tx.objectStore(name).put(record);
  markChange(tx);
  return done(tx);
}

export async function deleteRecords(name, ids) {
  if (!ids.length) return;
  const db = await open();
  const tx = db.transaction([...new Set([name, "meta"])], "readwrite");
  for (const id of ids) tx.objectStore(name).delete(id);
  markChange(tx);
  return done(tx);
}
