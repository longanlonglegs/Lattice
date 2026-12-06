const crypto = require("node:crypto");
const { OAuth2Client } = require("google-auth-library");
const { readJson, sendJson } = require("./json");
const { createAccountStore } = require("./account-store");

// ALLOWED_EMAILS limits who can sign in: a comma-separated list of addresses and/or "@domain" entries.
// When it is empty, any verified Google account can sign in.
function parseAllowlist(value) {
  return String(value || "").split(",").map(item => item.trim().toLowerCase()).filter(Boolean);
}

function createAuth({ clientId = process.env.GOOGLE_CLIENT_ID, secret = process.env.SESSION_SECRET, origin = process.env.APP_ORIGIN, verify, now = Date.now, accounts = createAccountStore(), allowedEmails = process.env.ALLOWED_EMAILS } = {}) {
  const enabled = Boolean(clientId && secret?.length >= 32 && origin);
  const allowlist = parseAllowlist(allowedEmails);
  const allowed = email => {
    if (!allowlist.length) return true;
    const address = String(email || "").toLowerCase();
    return allowlist.some(entry => entry.startsWith("@") ? address.endsWith(entry) : address === entry);
  };
  const secure = origin?.startsWith("https:");
  const prefix = secure ? "__Host-" : "";
  const sessionName = `${prefix}lattice-session`, challengeName = `${prefix}lattice-challenge`;
  const client = new OAuth2Client(clientId);
  const verifyToken = verify || (async token => (await client.verifyIdToken({ idToken: token, audience: clientId })).getPayload());
  const sign = value => { const body = Buffer.from(JSON.stringify(value)).toString("base64url"); return `${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`; };
  function decode(value) {
    try {
      const [body, signature, extra] = String(value || "").split(".");
      if (!body || !signature || extra) return null;
      const expected = crypto.createHmac("sha256", secret).update(body).digest();
      const actual = Buffer.from(signature, "base64url");
      if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
      const data = JSON.parse(Buffer.from(body, "base64url"));
      return data.exp > now() ? data : null;
    } catch { return null; }
  }
  const cookies = req => Object.fromEntries((req.headers.cookie || "").split(";").map(item => item.trim().split(/=(.*)/s).slice(0, 2)));
  const cookie = (name, value, age) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? "; Secure" : ""}`;
  const digest = value => crypto.createHash("sha256").update(value).digest("hex");
  const eligible = control => control.eligibility?.version === 1;
  const effectivePermissions = control => eligible(control) ? control.permissions : { ai: false, search: false, cloud: false };
  async function identity(req, allowDeleting = false) {
    const session = enabled && decode(cookies(req)[sessionName]);
    if (session?.kind !== "session" || typeof session.sid !== "string" || !session.user?.id || !allowed(session.user.email)) return null;
    const control = await accounts.read(session.user.id);
    if (!(control.sessions[digest(session.sid)] > now()) || control.epoch !== session.epoch || (control.deleting && !allowDeleting)) return null;
    return { session, control };
  }
  // Sessions issued before revocable sessions existed carry no sid or epoch. On the session check, a still-valid
  // one is exchanged once for a revocable session with the same expiry, unless the account has since been
  // signed out everywhere or deleted. Other routes never accept the old format.
  async function upgradeLegacy(req) {
    const old = enabled && decode(cookies(req)[sessionName]);
    if (old?.kind !== "session" || old.sid !== undefined || old.epoch !== undefined || typeof old.user?.id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(old.user.id) || !allowed(old.user.email)) return null;
    const sid = crypto.randomBytes(32).toString("base64url");
    try {
      const control = await accounts.update(old.user.id, value => {
        if (value.epoch !== "legacy" || value.legacyRevoked || value.deleting) throw Object.assign(new Error("Sign in again to continue."), { status: 401 });
        const sessions = Object.fromEntries(Object.entries(value.sessions).filter(([, expiry]) => expiry > now()).sort((a, b) => b[1] - a[1]).slice(0, 9));
        sessions[digest(sid)] = old.exp;
        return { ...value, sessions };
      });
      const session = { kind: "session", user: old.user, sid, epoch: control.epoch, exp: old.exp };
      return { session, control, cookie: cookie(sessionName, sign(session), Math.max(1, Math.floor((old.exp - now()) / 1000))) };
    } catch (error) { if (error.status === 401) return null; throw error; }
  }
  // The account named by a request's validly signed session cookie, checked by signature only (no storage
  // read). It only gives each account its own request limit; it grants nothing.
  function sessionAccount(req) {
    const session = enabled && decode(cookies(req)[sessionName]);
    return session?.kind === "session" && typeof session.user?.id === "string" ? session.user.id : null;
  }
  async function user(req) { const found = await identity(req); return found ? { ...found.session.user, epoch: found.control.epoch, permissions: effectivePermissions(found.control), eligibilityRequired: !eligible(found.control) } : null; }
  function csrf(req) {
    const challenge = enabled && decode(cookies(req)[challengeName]);
    return req.headers.origin === origin && req.headers["content-type"]?.split(";")[0] === "application/json" && challenge?.kind === "challenge" && req.headers["x-csrf-token"] === challenge.nonce;
  }
  async function route(req, res, pathname) {
    if (pathname === "/api/auth/session" && req.method === "GET") {
      if (!enabled) { sendJson(res, 200, { enabled: false, user: null }); return; }
      let challenge = decode(cookies(req)[challengeName]);
      if (challenge?.kind !== "challenge") challenge = { kind: "challenge", nonce: crypto.randomBytes(32).toString("base64url"), exp: now() + 3600000 };
      const challengeCookie = cookie(challengeName, sign(challenge), 3600);
      const found = await identity(req, true) || await upgradeLegacy(req);
      res.setHeader("Set-Cookie", found?.cookie ? [challengeCookie, found.cookie] : challengeCookie);
      // consentChosen is false until the person has saved their AI, search and cloud choices at least once;
      // eligibilityRequired until they have confirmed the age and permission notice.
      sendJson(res, 200, { enabled, clientId, user: found?.session.user || null, epoch: found?.control.epoch, permissions: found ? effectivePermissions(found.control) : undefined, consentChosen: found ? Boolean(found.control.consentVersion) : undefined, eligibilityRequired: found ? !eligible(found.control) : true, deleting: found?.control.deleting || false, csrf: challenge.nonce }); return;
    }
    if (!["/api/auth/google", "/api/auth/logout", "/api/auth/logout-all", "/api/auth/preferences", "/api/auth/delete-data"].includes(pathname) || req.method !== "POST") { sendJson(res, 404, { error: "Not found" }); return; }
    if (!enabled) { sendJson(res, 503, { error: "Google sign-in is not available yet." }); return; }
    if (!csrf(req)) { sendJson(res, 403, { error: "Please refresh the page and try again." }); return; }
    if (pathname !== "/api/auth/google") {
      const found = await identity(req, true);
      if (!found) { sendJson(res, 401, { error: "Sign in again to manage your account." }); return; }
      const { session, control } = found;
      if (req.headers["x-lattice-account"] !== session.user.id || req.headers["x-lattice-epoch"] !== control.epoch) { sendJson(res, 401, { error: "Your account changed. Reload before continuing." }); return; }
      const body = await readJson(req, 2048);
      const update = change => accounts.update(session.user.id, value => {
        if (value.epoch !== session.epoch || !(value.sessions[digest(session.sid)] > now())) throw Object.assign(new Error("Sign in again to continue."), { status: 401 });
        return change(value);
      });
      if (pathname.endsWith("preferences")) {
        if (!body.permissions || Object.keys(body.permissions).length !== 3 || !["ai", "search", "cloud"].every(key => typeof body.permissions[key] === "boolean")) { sendJson(res, 400, { error: "Choose a setting for each connected service." }); return; }
        const saved = await update(value => {
          if (value.deleting) throw Object.assign(new Error("Finish deleting your account data before changing settings."), { status: 409 });
          if (Object.values(body.permissions).some(Boolean) && !eligible(value) && body.eligibilityConfirmed !== true) throw Object.assign(new Error("Confirm you are 13 or older and have a parent or guardian’s permission if under 18."), { status: 403 });
          const eligibility = eligible(value) ? value.eligibility : body.eligibilityConfirmed === true ? { version: 1, confirmedAt: new Date(now()).toISOString() } : undefined;
          return { ...value, eligibility, permissions: body.permissions, consentVersion: 1, consentUpdatedAt: new Date(now()).toISOString() };
        });
        sendJson(res, 200, { permissions: effectivePermissions(saved), eligibilityRequired: !eligible(saved) }); return;
      }
      if (pathname.endsWith("delete-data")) {
        if (body.confirm !== "DELETE") { sendJson(res, 400, { error: "Type DELETE to confirm." }); return; }
        // Keep this session available to retry a failed deletion; all others are revoked immediately.
        await update(value => ({ ...value, deleting: true, permissions: { ai: false, search: false, cloud: false }, sessions: { [digest(session.sid)]: session.exp } }));
        await accounts.deleteData(session.user.id, control.epoch);
      } else {
        await update(value => { const sessions = { ...value.sessions }; delete sessions[digest(session.sid)]; return pathname.endsWith("logout-all") ? { ...value, sessions: {}, legacyRevoked: true } : { ...value, sessions }; });
      }
      res.setHeader("Set-Cookie", cookie(sessionName, "", 0)); sendJson(res, 200, { ok: true }); return;
    }
    try {
      const body = await readJson(req, 20000);
      if (body.eligibilityConfirmed !== true) { sendJson(res, 403, { error: "Lattice is for ages 13 and up. If you are under 18, ask a parent or guardian for permission before signing in." }); return; }
      if (typeof body.credential !== "string" || body.credential.length > 16000) throw new Error("Invalid credential");
      const payload = await verifyToken(body.credential);
      if (!payload || payload.nonce !== req.headers["x-csrf-token"] || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub) || !payload.email_verified) throw new Error("Invalid identity");
      if (!allowed(payload.email)) throw Object.assign(new Error("This Lattice beta is invite-only, and this Google account is not on the list."), { status: 403 });
      const account = { id: payload.sub, name: String(payload.name || "Google account").slice(0, 120), email: String(payload.email || "").slice(0, 254) };
      const sid = crypto.randomBytes(32).toString("base64url"), exp = now() + 7 * 86400000;
      const control = await accounts.update(account.id, value => {
        const sessions = Object.fromEntries(Object.entries(value.sessions).filter(([, expiry]) => expiry > now()).sort((a, b) => b[1] - a[1]).slice(0, 9));
        sessions[digest(sid)] = exp;
        return { ...value, sessions, eligibility: eligible(value) ? value.eligibility : { version: 1, confirmedAt: new Date(now()).toISOString() } };
      });
      res.setHeader("Set-Cookie", cookie(sessionName, sign({ kind: "session", user: account, sid, epoch: control.epoch, exp }), 7 * 86400));
      sendJson(res, 200, { user: account, epoch: control.epoch, permissions: control.permissions, consentChosen: Boolean(control.consentVersion) });
    } catch (error) { sendJson(res, error.status || 401, { error: error.status ? error.message : "Google sign-in could not be verified. Please try again." }); }
  }
  return { enabled, allowlisted: allowlist.length > 0, user, csrf, route, sessionAccount };
}
module.exports = { createAuth };
