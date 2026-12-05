const { createHash, randomUUID } = require("node:crypto");
const { Storage } = require("@google-cloud/storage");
const permissions = () => ({ ai: false, search: false, cloud: false });
const empty = () => ({ version: 1, epoch: "legacy", permissions: permissions(), sessions: {}, deleting: false });
const unavailable = () => Object.assign(new Error("Account controls are temporarily unavailable. Please try again."), { status: 503 });

// The account ledger contains permissions, session hashes and expiry times, never research or Google profile data.
function createAccountStore({ bucketName = process.env.WORKSPACE_BUCKET, storage = new Storage({ retryOptions: { totalTimeout: 10, maxRetries: 2 } }) } = {}) {
  function bucket() { if (!bucketName) throw unavailable(); return storage.bucket(bucketName); }
  const name = id => `security/accounts/${createHash("sha256").update(id).digest("hex")}.json`;
  async function read(id, attempt = 0) {
    try {
      let metadata;
      try { [metadata] = await bucket().file(name(id)).getMetadata(); }
      catch (error) { if (Number(error.code) !== 404) throw error; return { generation: "0", value: empty() }; }
      if (Number(metadata.size) > 65536) throw unavailable();
      const [bytes] = await bucket().file(name(id), { generation: metadata.generation }).download();
      const value = JSON.parse(bytes.toString());
      if (value.version !== 1 || typeof value.epoch !== "string" || !value.sessions || !value.permissions || !["ai", "search", "cloud"].every(key => typeof value.permissions[key] === "boolean")) throw unavailable();
      return { generation: metadata.generation, value };
    } catch (error) { if (Number(error.code) === 404 && attempt < 4) return read(id, attempt + 1); throw unavailable(); }
  }
  async function update(id, change) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const { generation, value } = await read(id);
      const next = change(value);
      try {
        await bucket().file(name(id)).save(JSON.stringify(next), { resumable: false, contentType: "application/json", preconditionOpts: { ifGenerationMatch: generation }, metadata: { cacheControl: "no-store" } });
        return next;
      } catch (error) { if (Number(error.code) !== 412) throw unavailable(); }
    }
    throw unavailable();
  }
  async function eraseWorkspace(id, epoch) {
    const path = `users/${id}/workspace.json`;
    for (let attempt = 0; attempt < 8; attempt++) {
      const file = bucket().file(path);
      let metadata;
      try { [metadata] = await file.getMetadata(); }
      catch (error) { if (Number(error.code) !== 404) throw unavailable(); }
      // Read the workspace generation BEFORE checking the deletion fence. An older
      // deletion request cannot erase work created after another request finishes.
      const { value } = await read(id);
      if (value.epoch !== epoch || !value.deleting) return;
      if (metadata?.metadata?.deletionEpoch === epoch) return;
      const records = Object.fromEntries(["projects", "sources", "cards", "meta", "texts", "embeddings", "edges", "annotations", "versions"].map(key => [key, []]));
      try {
        await file.save(JSON.stringify(records), { resumable: false, contentType: "application/json", preconditionOpts: { ifGenerationMatch: metadata?.generation || "0" }, metadata: { cacheControl: "no-store", metadata: { deletionEpoch: epoch } } });
        return;
      } catch (error) { if (Number(error.code) !== 412) throw unavailable(); }
    }
    throw unavailable();
  }
  async function deleteData(id, epoch) {
    await eraseWorkspace(id, epoch);
    return update(id, value => value.epoch !== epoch ? value : { version: 1, epoch: randomUUID(), permissions: permissions(), sessions: {}, deleting: false, deletedAt: new Date().toISOString() });
  }
  return { read: async id => (await read(id)).value, update, deleteData };
}
module.exports = { createAccountStore, empty };
