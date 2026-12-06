// Project-by-project merging for cloud sync. Pure functions: no DOM or storage, so node:test can import this.
//
// Each device remembers a fingerprint of every project as it was at the last successful sync (the "base").
// When the cloud has moved on, a project is taken from whichever side changed it since the base. Only a project
// changed on both sides (or changed on one side and deleted on the other) is a real conflict for the user.

import { joinWorkspace } from "./records.js";

// Stores that hold a project's research and are kept in step across devices. Embeddings are a cache that is
// cheap to rebuild, and annotations/versions are unused, so they stay on each device.
export const syncedStores = ["projects", "sources", "cards", "meta", "texts", "edges"];
export const localOnlyStores = ["embeddings", "annotations", "versions"];

// JSON with object keys sorted, so equal content always gives equal text.
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}

// A fast 53-bit string hash (cyrb53). Synchronous, so the in-memory workspace can be checked without awaiting.
function hash(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Fingerprint of one project in its in-memory shape ({ ...fields, sources: [], cards: [] }). A project's
// position in the list ("order") is left out, so reordering projects is not a change to any of them.
export function projectFingerprint(project) {
  const { order, ...fields } = project;
  return hash(canonical(fields));
}

// { projectId: fingerprint } for a set of store records.
export function fingerprints(records) {
  if (!records?.projects) return {};
  return Object.fromEntries(joinWorkspace(records).projects.map(project => [project.id, projectFingerprint(project)]));
}

// Decides each project's side. `base` is the fingerprints at the last sync, or null when unknown.
// Returns { take: { id: "local" | "remote" | "drop" }, conflicts: [ids], fromRemote: [ids that change locally] }.
export function planMerge(localPrints, remotePrints, base) {
  const take = {}, conflicts = [], fromRemote = [];
  for (const id of new Set([...Object.keys(localPrints), ...Object.keys(remotePrints)])) {
    const local = localPrints[id], remote = remotePrints[id], before = base ? base[id] : null;
    if (local === remote) take[id] = "local";
    else if (!base) conflicts.push(id);
    else if (local === before) { take[id] = remote === undefined ? "drop" : "remote"; fromRemote.push(id); }
    else if (remote === before) take[id] = local === undefined ? "drop" : "local";
    else conflicts.push(id);
  }
  return { take, conflicts, fromRemote };
}

// The records of the given projects from one side, for every synced store except meta.
// Texts belong to a project through their source.
export function recordsOf(records, ids) {
  const wanted = new Set(ids);
  const sourceProject = new Map((records.sources || []).map(source => [source.id, source.projectId]));
  return {
    projects: (records.projects || []).filter(item => wanted.has(item.id)),
    sources: (records.sources || []).filter(item => wanted.has(item.projectId)),
    cards: (records.cards || []).filter(item => wanted.has(item.projectId)),
    texts: (records.texts || []).filter(item => wanted.has(sourceProject.get(item.sourceId))),
    edges: (records.edges || []).filter(item => wanted.has(item.projectId))
  };
}
