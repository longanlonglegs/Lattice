// Whether this page is the guided tour's sandbox, and the small bits of storage the tour uses to find its way back.
// The tour runs the real app at /?tutorial=1 against its own IndexedDB database with a mock AI server, so the
// user's projects, account, and cloud sync are never touched.
export const schoolPreview = globalThis.document?.documentElement?.hasAttribute?.("data-school-preview") === true;
export const tutorialMode = schoolPreview || Boolean(globalThis.location && new URLSearchParams(globalThis.location.search).has("tutorial"));
export const sampleMode = schoolPreview || tutorialMode && new URLSearchParams(globalThis.location.search).has("sample");
export const tutorialDb = schoolPreview ? "lattice-offline-example" : sampleMode ? "lattice-sample" : "lattice-tutorial";

const keys = { seen: "lattice-tutorial-seen", leftovers: "lattice-tutorial-leftovers", back: "lattice-tutorial-return", start: "lattice-tutorial-new-project" };
const read = (store, key) => { try { return store.getItem(key); } catch { return null; } };
const write = (store, key, value) => { try { if (value === null) store.removeItem(key); else store.setItem(key, value); } catch { /* storage blocked: the tour still works */ } };

export const tourSeen = () => read(localStorage, keys.seen) === "1";
export const markTourSeen = () => write(localStorage, keys.seen, "1");

// Deletes the sandbox database. Resolves even if another tab holds it open.
export function clearTutorialStore() {
  return new Promise(resolve => {
    try {
      const request = indexedDB.deleteDatabase(tutorialDb);
      request.onsuccess = request.onerror = () => { write(localStorage, keys.leftovers, null); resolve(); };
      request.onblocked = () => resolve();
    } catch { resolve(); }
  });
}

// Loads a URL afresh, even when it differs from the current one only by its hash (which wouldn't reload the page).
function reloadAt(url) {
  history.replaceState(null, "", url);
  location.reload();
}

// Opens the tour in this tab, remembering where to come back to. In the tour itself, starts it again.
export function launchTour() {
  markTourSeen();
  if (!tutorialMode) write(sessionStorage, keys.back, location.hash || "#projects");
  write(localStorage, keys.leftovers, "1");
  if (tutorialMode) reloadAt("/?tutorial=1");
  else location.assign("/?tutorial=1");
}

// Leaves the tour for the real app. With newProject, the real app opens the new-project form on arrival.
export function leaveTour({ newProject = false } = {}) {
  markTourSeen();
  const back = newProject ? "#projects" : read(sessionStorage, keys.back) || "#projects";
  write(sessionStorage, keys.back, null);
  if (newProject) write(sessionStorage, keys.start, "1");
  reloadAt(`/${back}`);
}

// True once, right after leaving the tour with "Start my own project".
export function takeNewProjectRequest() {
  const wanted = read(sessionStorage, keys.start) === "1";
  write(sessionStorage, keys.start, null);
  return wanted;
}

export const hasTutorialLeftovers = () => read(localStorage, keys.leftovers) === "1";
