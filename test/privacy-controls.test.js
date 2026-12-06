const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { createAuth } = require('../server/auth');
const { createAccountStore } = require('../server/account-store');
const { createServer } = require('../server/index');
const { createCloudWorkspace } = require('../server/cloud-workspace');
const { memoryStorage } = require('./helpers/account-store');
const origin = 'https://test.example';
function request(method, headers = {}, body = {}) { return Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { method, headers }); }
function response() { return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, writeHead(code) { this.status = code; }, end(value) { this.body = JSON.parse(value); } }; }
function setup({ now } = {}) {
  const storage = memoryStorage();
  const accounts = createAccountStore({ bucketName: 'private', storage, ...(now ? { now } : {}) });
  let nonce;
  const options = { clientId: 'test', secret: 'x'.repeat(64), origin, accounts, verify: async () => ({ sub: 'researcher', email_verified: true, nonce }) };
  const auth = createAuth(options);
  async function login() {
    const config = response(); await auth.route(request('GET'), config, '/api/auth/session'); nonce = config.body.csrf;
    const challenge = config.headers['Set-Cookie'].split(';')[0];
    const headers = { origin, 'content-type': 'application/json', 'x-csrf-token': nonce, cookie: challenge };
    const signed = response(); await auth.route(request('POST', headers, { credential: 'test', eligibilityConfirmed: true }), signed, '/api/auth/google');
    assert.equal(signed.status, 200);
    return { ...headers, 'x-lattice-account': 'researcher', 'x-lattice-epoch': signed.body.epoch, cookie: `${challenge}; ${signed.headers['Set-Cookie'].split(';')[0]}` };
  }
  async function action(headers, path, body = {}) { const res = response(); await auth.route(request('POST', headers, body), res, `/api/auth/${path}`); return res; }
  return { storage, accounts, auth, options, login, action };
}
test('new accounts default to no transfers; preferences require CSRF, exact account and epoch', async () => {
  const { accounts, auth, login, action } = setup(); const headers = await login();
  assert.deepEqual((await accounts.read('researcher')).permissions, { ai: false, search: false, cloud: false });
  const permissions = { ai: true, search: false, cloud: true };
  assert.equal((await action(headers, 'preferences', { permissions })).status, 200);
  assert.deepEqual((await accounts.read('researcher')).permissions, permissions);
  assert.equal((await action({ ...headers, 'x-lattice-epoch': 'old' }, 'preferences', { permissions })).status, 401);
  assert.equal((await action({ ...headers, 'x-lattice-account': 'someone-else' }, 'preferences', { permissions })).status, 401);
  assert.equal((await action({ ...headers, origin: 'https://attacker.example' }, 'preferences', { permissions })).status, 403);
  assert.equal((await action(headers, 'preferences', { permissions: { ai: 'yes' } })).status, 400);
  assert.equal((await auth.user(request('GET', headers))).permissions.ai, true);
});
test('logout revokes a copied session across server instances; logout-all revokes remaining devices', async () => {
  const { options, auth, login, action } = setup(); const first = await login(), second = await login();
  const otherInstance = createAuth(options);
  assert.ok(await otherInstance.user(request('GET', first)));
  assert.equal((await action(first, 'logout')).status, 200);
  assert.equal(await otherInstance.user(request('GET', first)), null);
  assert.ok(await auth.user(request('GET', second)));
  const third = await login(); await action(second, 'logout-all');
  assert.equal(await otherInstance.user(request('GET', third)), null);
});
test('older accounts must declare eligibility before enabling services, but can withdraw permissions and delete', async () => {
  const { accounts, auth, login, action } = setup(); const headers = await login();
  await accounts.update('researcher', value => ({ ...value, eligibility: undefined, permissions: { ai: true, cloud: true, search: true } }));
  assert.deepEqual((await auth.user(request('GET', headers))).permissions, { ai: false, cloud: false, search: false });
  const enabled = { ai: true, cloud: false, search: false };
  await assert.rejects(action(headers, 'preferences', { permissions: enabled }), error => error.status === 403);
  await assert.rejects(action(headers, 'preferences', { permissions: enabled, eligibilityConfirmed: 'true' }), error => error.status === 403);
  assert.equal((await action(headers, 'preferences', { permissions: { ai: false, cloud: false, search: false } })).status, 200);
  assert.equal((await action(headers, 'preferences', { permissions: enabled, eligibilityConfirmed: true })).status, 200);
  const control = await accounts.read('researcher');
  assert.equal(control.eligibility.version, 1); assert.ok(control.eligibility.confirmedAt);
  assert.equal((await auth.user(request('GET', headers))).permissions.ai, true);
  await accounts.update('researcher', value => ({ ...value, eligibility: undefined }));
  assert.equal((await action(headers, 'delete-data', { confirm: 'DELETE' })).status, 200);
  assert.equal((await accounts.read('researcher')).eligibility, undefined);
});
test('blocked AI and search never parse research, reserve quota or reach a provider', async () => {
  const { auth, login } = setup(); const headers = await login(); let calls = 0;
  const server = createServer({ auth, reserveAi: async () => { calls++; assert.fail(); } });
  for (const path of ['/api/embed', '/api/relate', '/api/extract-cards', '/api/evidence-analysis', '/api/split-hypothesis', '/api/research', '/api/lookup-doi']) {
    const result = await new Promise(resolve => { const res = response(); const end = res.end; res.end = function(value) { end.call(this, value); resolve(this); }; const req = request('POST', headers); req.url = path; server.emit('request', req, res); });
    assert.equal(result.status, 403, path); assert.equal(result.body.code, 'consent_required');
  }
  assert.equal(calls, 0);
});
test('deletion creates a tombstone even for a new workspace and fences stale writers and sessions', async () => {
  const { accounts, storage, auth, login, action } = setup(); const first = await login(), second = await login();
  const permissions = { ai: true, search: true, cloud: true }; await action(first, 'preferences', { permissions });
  const oldUser = await auth.user(request('GET', second));
  assert.equal((await action(first, 'delete-data', { confirm: 'wrong' })).status, 400);
  assert.equal((await action(first, 'delete-data', { confirm: 'DELETE' })).status, 200);
  const saved = storage.objects.get('users/researcher/workspace.json');
  assert.ok(saved); assert.ok(Object.values(JSON.parse(saved.bytes)).every(rows => rows.length === 0));
  assert.equal(await auth.user(request('GET', second)), null);
  assert.notEqual((await accounts.read('researcher')).epoch, 'legacy');
  // Simulate a PUT authenticated just before deletion, with an old generation.
  const route = createCloudWorkspace({ auth: { user: async () => oldUser, csrf: () => true }, bucketName: 'private', storage });
  const res = response(); await route(request('PUT', second, { generation: '0', records: JSON.parse(saved.bytes) }), res);
  assert.equal(res.status, 409);
  const fresh = await login(); assert.notEqual(fresh['x-lattice-epoch'], first['x-lattice-epoch']);
  const current = response(); await createCloudWorkspace({ auth, bucketName: 'private', storage })(request('PUT', { ...fresh, 'x-lattice-epoch': 'legacy' }, {}), current); assert.equal(current.status, 401);
});
test('failed deletion stays fenced and can be retried without enabling cloud saving', async () => {
  const { accounts, storage, auth, login, action } = setup(); const headers = await login();
  storage.beforeSave = async name => { if (name.startsWith('users/')) throw Object.assign(new Error('unavailable'), { code: 503 }); };
  await assert.rejects(action(headers, 'delete-data', { confirm: 'DELETE' }), error => error.status === 503);
  assert.equal((await accounts.read('researcher')).deleting, true);
  assert.equal(await auth.user(request('GET', headers)), null);
  const config = response(); await auth.route(request('GET', headers), config, '/api/auth/session'); assert.equal(config.body.deleting, true); assert.equal(config.body.user.id, 'researcher');
  storage.beforeSave = null;
  assert.equal((await action(headers, 'delete-data', { confirm: 'DELETE' })).status, 200);
  assert.equal((await accounts.read('researcher')).deleting, false);
});
test('an already-authorized concurrent save cannot survive deletion; delayed deletion cannot erase a new workspace', async () => {
  const { accounts, storage, login, action } = setup(); const headers = await login();
  let collided = false;
  storage.beforeSave = async (name) => {
    if (name.startsWith('users/') && !collided) {
      collided = true;
      storage.objects.set(name, { generation: 'concurrent', bytes: '{"private":"old research"}' });
    }
  };
  await action(headers, 'delete-data', { confirm: 'DELETE' });
  assert.ok(collided); assert.ok(!storage.objects.get('users/researcher/workspace.json').bytes.includes('private'));
  const newEpoch = (await accounts.read('researcher')).epoch;
  storage.objects.set('users/researcher/workspace.json', { generation: 'new', bytes: '{"new":"keep me"}' });
  await accounts.deleteData('researcher', 'legacy');
  assert.equal(storage.objects.get('users/researcher/workspace.json').bytes, '{"new":"keep me"}');
  assert.equal((await accounts.read('researcher')).epoch, newEpoch);
});
test('account storage outages fail closed rather than accepting a signed cookie alone', async () => {
  // Account records are cached for 5 seconds; once that passes, an outage must refuse, not trust the cookie.
  let clock = Date.now();
  const { auth, storage, login } = setup({ now: () => clock }); const headers = await login();
  storage.bucket = () => { throw new Error('backend unavailable'); };
  assert.ok(await auth.user(request('GET', headers)), 'a session verified moments ago is served from the short cache');
  clock += 5001;
  await assert.rejects(auth.user(request('GET', headers)), error => error.status === 503);
});
test('a deletion overtaken by another deletion and new data cannot clear the new generation', async () => {
  const { accounts, storage, login, action } = setup(); const headers = await login();
  let interrupted = false;
  storage.beforeSave = async name => {
    if (!name.startsWith('users/')) return;
    storage.beforeSave = null; interrupted = true;
    await accounts.deleteData('researcher', 'legacy');
    storage.objects.set(name, { generation: 'fresh-research', bytes: '{"fresh":"must survive"}' });
  };
  await action(headers, 'delete-data', { confirm: 'DELETE' });
  assert.ok(interrupted);
  assert.equal(storage.objects.get('users/researcher/workspace.json').bytes, '{"fresh":"must survive"}');
});
test('cloud uploads require permission even when signed in; existing cloud downloads remain available', async () => {
  const { auth, storage, login } = setup(); const headers = await login();
  const route = createCloudWorkspace({ auth, storage, bucketName: 'private' });
  const denied = response(); await route(request('PUT', headers), denied); assert.equal(denied.status, 403);
  const allowed = response(); await route(request('GET', headers), allowed); assert.equal(allowed.status, 200); assert.equal(allowed.body.records, null);
});
test('concurrent account changes retry against the latest generation without dropping revocations', async () => {
  const { accounts, login } = setup(); await login();
  await Promise.all([
    accounts.update('researcher', value => ({ ...value, permissions: { ...value.permissions, ai: true } })),
    accounts.update('researcher', value => ({ ...value, sessions: {} }))
  ]);
  const value = await accounts.read('researcher'); assert.equal(value.permissions.ai, true); assert.deepEqual(value.sessions, {});
});
