const crypto = require("node:crypto");
const { OAuth2Client } = require("google-auth-library");
const { readJson, sendJson } = require("./json");

function createAuth({ clientId = process.env.GOOGLE_CLIENT_ID, secret = process.env.SESSION_SECRET, origin = process.env.APP_ORIGIN, verify, now = Date.now } = {}) {
  const enabled = Boolean(clientId && secret?.length >= 32 && origin);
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
  function user(req) { const session = enabled && decode(cookies(req)[sessionName]); return session?.kind === "session" ? session.user : null; }
  function csrf(req) {
    const challenge = enabled && decode(cookies(req)[challengeName]);
    return req.headers.origin === origin && req.headers["content-type"]?.split(";")[0] === "application/json" && challenge?.kind === "challenge" && req.headers["x-csrf-token"] === challenge.nonce;
  }
  async function route(req, res, pathname) {
    if (pathname === "/api/auth/session" && req.method === "GET") {
      if (!enabled) { sendJson(res, 200, { enabled: false, user: null }); return; }
      let challenge = decode(cookies(req)[challengeName]);
      if (challenge?.kind !== "challenge") challenge = { kind: "challenge", nonce: crypto.randomBytes(32).toString("base64url"), exp: now() + 3600000 };
      res.setHeader("Set-Cookie", cookie(challengeName, sign(challenge), 3600));
      sendJson(res, 200, { enabled, clientId, user: user(req), csrf: challenge.nonce }); return;
    }
    if (!["/api/auth/google", "/api/auth/logout"].includes(pathname) || req.method !== "POST") { sendJson(res, 404, { error: "Not found" }); return; }
    if (!enabled) { sendJson(res, 503, { error: "Google sign-in is not available yet." }); return; }
    if (!csrf(req)) { sendJson(res, 403, { error: "Please refresh the page and try again." }); return; }
    if (pathname.endsWith("logout")) { res.setHeader("Set-Cookie", cookie(sessionName, "", 0)); sendJson(res, 200, { ok: true }); return; }
    try {
      const body = await readJson(req, 20000);
      if (typeof body.credential !== "string" || body.credential.length > 16000) throw new Error("Invalid credential");
      const payload = await verifyToken(body.credential);
      if (!payload || payload.nonce !== req.headers["x-csrf-token"] || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub) || !payload.email_verified) throw new Error("Invalid identity");
      const account = { id: payload.sub, name: String(payload.name || "Google account").slice(0, 120), email: String(payload.email || "").slice(0, 254) };
      res.setHeader("Set-Cookie", cookie(sessionName, sign({ kind: "session", user: account, exp: now() + 7 * 86400000 }), 7 * 86400));
      sendJson(res, 200, { user: account });
    } catch { sendJson(res, 401, { error: "Google sign-in could not be verified. Please try again." }); }
  }
  return { enabled, user, csrf, route };
}
module.exports = { createAuth };
