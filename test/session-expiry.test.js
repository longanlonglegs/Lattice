// An account's browser copy may hold work that never reached the cloud, so start-up must only remove it when the
// person asked for that (sign-out or deletion here) or the server confirms the account's data was deleted.
// Runs the real src/account.js start-up against the real auth server code. Tests share one process, in order.
const test = require("node:test");
const assert = require("node:assert/strict");
const { DAY, hostedServer, installBrowser, seedAccountDatabase, databaseNames, projectsIn, startApp } = require("./helpers/browser-account");

const DB = "lattice-account-researcher"; // epoch "legacy" adds no suffix
const thesis = { id: "thesis", title: "Three months of thesis notes" };
const unsynced = { generation: "0", seq: 42, dirty: true };
const remembered = epoch => ({ "lattice-last-account": JSON.stringify({ id: "researcher", epoch }) });

test("an expired session keeps the account's unsynced browser data and asks the person to sign in again", async () => {
  const server = hostedServer();
  const device = await server.signIn();
  const { items, reloads, element } = installBrowser({ server, cookie: device.cookie, localStorageItems: remembered(device.epoch) });
  await seedAccountDatabase(DB, { projects: [thesis], sync: unsynced });
  server.clock.now += 7 * DAY + 60000;
  assert.equal((await server.session(device.cookie)).user, null, "the server reports no signed-in user");

  assert.equal(await startApp(reloads), "started", "start-up continues without reloading");
  assert.deepEqual(await projectsIn(DB), [thesis], "the unsynced project is still in the browser");
  assert.ok(items.has("lattice-last-account"), "the account is still remembered, so signing in again reopens its copy");
  assert.match(element("#toast").textContent, /sign-in has ended/i);
});

test("'Sign out on all devices' elsewhere does not delete this device's unsynced work", async () => {
  const server = hostedServer();
  const laptop = await server.signIn();
  const phone = await server.signIn();
  const { reloads } = installBrowser({ server, cookie: laptop.cookie, localStorageItems: remembered(laptop.epoch) });
  assert.equal((await server.post(phone, "logout-all")).status, 200);
  assert.equal((await server.session(laptop.cookie)).user, null, "the laptop's session is revoked");

  assert.equal(await startApp(reloads), "started");
  assert.deepEqual(await projectsIn(DB), [thesis], "the laptop's project survives");
});

test("an interrupted sign-out on this device is still finished on the next start-up", async () => {
  const server = hostedServer();
  const { items, reloads } = installBrowser({ server, cookie: "", localStorageItems: { ...remembered("legacy"), "lattice-clear-account": JSON.stringify({ id: "researcher", epoch: "legacy" }) } });
  assert.equal(await startApp(reloads), "reloaded");
  assert.ok(!(await databaseNames()).includes(DB), "the confirmed sign-out removed the account's copy");
  assert.equal(items.get("lattice-clear-account"), undefined);
});

test("after the account's data was deleted from another device, signing in here clears the old copy", async () => {
  const server = hostedServer();
  const other = await server.signIn();
  await seedAccountDatabase(DB, { projects: [thesis], sync: unsynced });
  assert.equal((await server.post(other, "delete-data", { confirm: "DELETE" })).status, 200);
  const laptop = await server.signIn(); // a fresh sign-in after the deletion has a new storage epoch
  assert.notEqual(laptop.epoch, "legacy");
  const { reloads } = installBrowser({ server, cookie: laptop.cookie, localStorageItems: remembered("legacy") });
  assert.equal(await startApp(reloads), "reloaded");
  assert.ok(!(await databaseNames()).includes(DB), "the deleted account's old copy is removed, as the deletion promised");
});
