// A minimal browser for running Lattice's client modules under Node, wired to the real server code.
// The server side uses the real createAuth, createAccountStore and createCloudWorkspace on in-memory
// buckets, with a clock the test controls. The browser side is fake-indexeddb, a Map-backed localStorage,
// a stub page whose elements accept any property or call, and a fetch() that hands /api/auth/* and
// /api/workspace straight to the server handlers (other paths go to an optional `routes` map).
const { Readable } = require("node:stream");
const zlib = require("node:zlib");
const { createAuth } = require("../../server/auth");
const { createAccountStore } = require("../../server/account-store");
const { createCloudWorkspace } = require("../../server/cloud-workspace");
const { memoryStorage } = require("./account-store");

const origin = "https://lattice.test";
const DAY = 86400000;

function request(method, headers = {}, body = {}) {
  const bytes = body instanceof Uint8Array ? Buffer.from(body) : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
  return Object.assign(Readable.from([bytes]), { method, headers });
}
function response() { return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, writeHead(code) { this.status = code; }, end(value) { this.body = value ? JSON.parse(value) : undefined; } }; }
const cookiePart = header => header.split(";")[0];

// Runs a handler the way server/index.js does, including its catch-all error response.
async function serve(handler, req) {
  const res = response();
  try { await handler(req, res); }
  catch (error) { res.status = error.status || 500; res.body = { error: error.status ? error.message : "The server could not complete that request." }; }
  return { status: res.status || 200, headers: res.headers, body: res.body };
}

// The hosted server's auth and cloud workspace, with a clock the test can move forward.
// `accountStorage` replaces the in-memory bucket behind the account records (e.g. to simulate an outage).
function hostedServer({ accountStorage = memoryStorage(), sub = () => "researcher", email = () => "r@example.com", allowedEmails = "" } = {}) {
  const clock = { now: Date.now() };
  const accounts = createAccountStore({ bucketName: "private", storage: accountStorage, now: () => clock.now });
  const workspaceStorage = memoryStorage();
  let nonce;
  const auth = createAuth({ clientId: "test", secret: "x".repeat(64), origin, accounts, allowedEmails, now: () => clock.now, verify: async () => ({ sub: sub(), name: "Researcher", email: email(), email_verified: true, nonce }) });
  const cloudWorkspace = createCloudWorkspace({ auth, bucketName: "private", storage: workspaceStorage });
  // Signs in one browser ("device") and returns what that browser now holds.
  async function signIn() {
    const config = response(); await auth.route(request("GET"), config, "/api/auth/session"); nonce = config.body.csrf;
    const challenge = cookiePart(config.headers["Set-Cookie"]);
    const headers = { origin, "content-type": "application/json", "x-csrf-token": nonce, cookie: challenge };
    const signed = response(); await auth.route(request("POST", headers, { credential: "google-id-token", eligibilityConfirmed: true }), signed, "/api/auth/google");
    if (signed.status !== 200) return { refused: signed.status, error: signed.body?.error };
    return { id: signed.body.user.id, cookie: `${challenge}; ${cookiePart(signed.headers["Set-Cookie"])}`, epoch: signed.body.epoch, csrf: nonce };
  }
  const deviceHeaders = device => ({ origin, "content-type": "application/json", "x-csrf-token": device.csrf, cookie: device.cookie, "x-lattice-account": device.id, "x-lattice-epoch": device.epoch });
  // A POST to /api/auth/<path> from a signed-in device, e.g. "logout-all" or "preferences".
  async function post(device, path, body = {}) { const res = response(); await auth.route(request("POST", deviceHeaders(device), body), res, `/api/auth/${path}`); return res; }
  async function session(cookie) { const res = response(); await auth.route(request("GET", { cookie }), res, "/api/auth/session"); return res.body; }
  // /api/workspace from a signed-in device.
  const workspace = (device, method = "GET", body = {}) => serve(cloudWorkspace, request(method, deviceHeaders(device), body));
  return { clock, auth, accounts, cloudWorkspace, workspaceStorage, signIn, post, session, workspace, deviceHeaders };
}

// A stand-in for any page element: every property read gives another stand-in (so classList.toggle(),
// style.x = 1 and querySelector() chains all work), values written are kept, and calls are ignored.
function element() {
  const store = {};
  return new Proxy(function () {}, {
    get(_, key) {
      if (key in store) return store[key];
      if (key === "then") return undefined;
      if (key === Symbol.iterator) return function* () {};
      if (key === Symbol.toPrimitive) return () => "";
      if (typeof key === "symbol") return undefined;
      return (store[key] = element());
    },
    set(_, key, value) { store[key] = value; return true; },
    apply: () => element()
  });
}

// Installs the browser globals. Must run before any src/ module is imported.
// `routes` answers other /api paths: { "/api/embed": (body, options) => [status, payload, headers] }.
function installBrowser({ server, cookie, localStorageItems = {}, routes = {}, offline = false }) {
  require("fake-indexeddb/auto");
  const elements = new Map();
  const items = new Map(Object.entries(localStorageItems));
  const reloads = { count: 0 };
  const requests = [];
  let reloaded;
  reloads.happened = new Promise(resolve => { reloaded = resolve; });
  global.window = new EventTarget();
  const page = element();
  page.querySelector = selector => { if (!elements.has(selector)) elements.set(selector, element()); return elements.get(selector); };
  page.getElementById = id => page.querySelector(`#${id}`);
  global.document = page;
  global.localStorage = { getItem: key => items.has(key) ? items.get(key) : null, setItem: (key, value) => items.set(key, String(value)), removeItem: key => items.delete(key) };
  global.location = { search: "", hash: "", pathname: "/", reload() { reloads.count++; reloaded(); } };
  global.confirm = () => { throw new Error("No confirmation dialog should appear here"); };
  globalThis.navigator ??= {}; // Node 20 has none; without navigator.locks, start-up skips the one-tab lock
  global.fetch = async (path, options = {}) => {
    path = String(path);
    const headers = { cookie, origin, ...Object.fromEntries(Object.entries(options.headers || {}).map(([key, value]) => [key.toLowerCase(), value])) };
    // Bodies may be gzip-compressed bytes (cloud saves); the server receives them exactly as sent.
    const raw = options.body instanceof Uint8Array ? Buffer.from(options.body) : options.body ? Buffer.from(String(options.body)) : null;
    const plain = raw && headers["content-encoding"] === "gzip" ? zlib.gunzipSync(raw) : raw;
    const body = plain ? JSON.parse(plain.toString("utf8")) : {};
    requests.push({ path, method: options.method || "GET", headers, body, bytes: raw ? raw.length : 0, plainBytes: plain ? plain.length : 0 });
    if (offline) throw new TypeError("Failed to fetch");
    let result;
    if (routes[path]) { const [status, payload, extra = {}] = await routes[path](body, options); result = { status, body: payload, headers: extra }; }
    else if (path.startsWith("/api/auth/")) result = await serve((req, res) => server.auth.route(req, res, path), request(options.method || "GET", headers, raw || {}));
    else if (path === "/api/workspace") result = await serve(server.cloudWorkspace, request(options.method || "GET", headers, raw || {}));
    else throw new Error(`Unexpected request in test: ${path}`);
    return { ok: result.status < 400, status: result.status, headers: new Map(Object.entries(result.headers || {}).map(([key, value]) => [key.toLowerCase(), value])), json: async () => result.body };
  };
  return { items, reloads, requests, element: selector => page.querySelector(selector) };
}

// The stores src/db.js creates (DB_VERSION 1).
function createStores(db) {
  db.createObjectStore("projects", { keyPath: "id" });
  db.createObjectStore("sources", { keyPath: ["projectId", "id"] });
  db.createObjectStore("cards", { keyPath: ["projectId", "id"] });
  db.createObjectStore("meta", { keyPath: "key" });
  db.createObjectStore("texts", { keyPath: "sourceId" });
  for (const name of ["embeddings", "edges", "annotations", "versions"]) db.createObjectStore(name, { keyPath: "id" });
}
const settle = tx => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });

// Writes a database as src/db.js would have left it, then closes it (as a page reload does).
async function seedAccountDatabase(name, { projects, sync }) {
  const db = await new Promise((resolve, reject) => {
    const open = globalThis.indexedDB.open(name, 1);
    open.onupgradeneeded = () => createStores(open.result);
    open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error);
  });
  const tx = db.transaction(["projects", "meta"], "readwrite");
  for (const project of projects) tx.objectStore("projects").put(project);
  if (sync) tx.objectStore("meta").put({ key: "cloud-sync", ...sync });
  await settle(tx);
  db.close();
}

const databaseNames = async () => (await globalThis.indexedDB.databases()).map(db => db.name);

// Reads a database's projects without creating it if it is missing.
async function projectsIn(name) {
  if (!(await databaseNames()).includes(name)) return null;
  const db = await new Promise((resolve, reject) => { const open = globalThis.indexedDB.open(name); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
  try { return await new Promise((resolve, reject) => { const read = db.transaction("projects").objectStore("projects").getAll(); read.onsuccess = () => resolve(read.result); read.onerror = () => reject(read.error); }); }
  finally { db.close(); }
}

// Runs the real start-up (initAccount). It either finishes, or reloads the page and never resolves.
async function startApp(reloads) {
  const { initAccount } = await import("../../src/account.js");
  return Promise.race([initAccount().then(() => "started"), reloads.happened.then(() => "reloaded")]);
}

module.exports = { DAY, origin, request, response, serve, hostedServer, installBrowser, seedAccountDatabase, databaseNames, projectsIn, startApp };
