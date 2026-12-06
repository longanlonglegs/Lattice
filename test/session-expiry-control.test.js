// With a valid session, start-up keeps the account's browser data and, for an account that has never chosen its
// AI, search and cloud settings, opens Privacy & data to ask. A separate file, so src/db.js starts fresh.
const test = require("node:test");
const assert = require("node:assert/strict");
const { hostedServer, installBrowser, seedAccountDatabase, projectsIn, startApp } = require("./helpers/browser-account");

test("with a valid session, start-up keeps the data and asks an account with no saved choices to make them", async () => {
  const DB = "lattice-account-researcher";
  const thesis = { id: "thesis", title: "Three months of thesis notes" };
  const server = hostedServer();
  const device = await server.signIn();
  assert.equal((await server.session(device.cookie)).consentChosen, false);
  const { reloads, element } = installBrowser({ server, cookie: device.cookie, localStorageItems: { "lattice-last-account": JSON.stringify({ id: "researcher", epoch: device.epoch }) } });
  await seedAccountDatabase(DB, { projects: [thesis], sync: { generation: "0", seq: 42, dirty: true } });

  assert.equal(await startApp(reloads), "started");
  assert.equal(reloads.count, 0);
  assert.deepEqual(await projectsIn(DB), [thesis]);
  assert.equal(global.location.hash, "privacy", "Privacy & data opens");
  assert.match(element("#privacy-feedback").textContent, /Choose what Lattice may do/);
});
