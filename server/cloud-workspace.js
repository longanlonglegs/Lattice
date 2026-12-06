const { Storage } = require("@google-cloud/storage");
const { sendJson, readJson } = require("./json");
const stores = ["projects", "sources", "cards", "meta", "texts", "embeddings", "edges", "annotations", "versions"];
function validRecords(records) {
  if (!records || Array.isArray(records) || Object.keys(records).length !== stores.length || !stores.every(key => Array.isArray(records[key]) && records[key].length <= 50000)) return false;
  const validId = value => typeof value === "string" ? value.length > 0 && value.length <= 512 : typeof value === "number" && Number.isFinite(value);
  for (const name of stores) {
    const seen = new Set();
    for (const record of records[name]) {
      if (!record || typeof record !== "object" || Array.isArray(record)) return false;
      const fields = name === "meta" ? ["key"] : name === "texts" ? ["sourceId"] : ["sources", "cards"].includes(name) ? ["projectId", "id"] : ["id"];
      if (!fields.every(key => validId(record[key]))) return false;
      const id = JSON.stringify(fields.map(key => record[key]));
      if (seen.has(id)) return false;
      seen.add(id);
    }
  }
  return records.projects.every(project => typeof project.id === "string" && typeof project.title === "string");
}
function createCloudWorkspace({ auth, bucketName = process.env.WORKSPACE_BUCKET, storage = new Storage() }) {
  return async (req, res) => {
    const user = await auth.user(req);
    if (!user) { sendJson(res, 401, { error: "Sign in to access your cloud projects." }); return; }
    if (req.headers["x-lattice-account"] !== user.id) { sendJson(res, 401, { error: "Your signed-in account changed. Reload before continuing." }); return; }
    if (req.headers["x-lattice-epoch"] !== user.epoch) { sendJson(res, 401, { error: "Your account data changed. Reload before continuing." }); return; }
    if (!bucketName) { sendJson(res, 503, { error: "Cloud saving is unavailable." }); return; }
    const bucket = storage.bucket(bucketName);
    const name = `users/${user.id}/workspace.json`;
    const file = bucket.file(name);
    try {
      if (req.method === "GET") {
        let metadata;
        try { [metadata] = await file.getMetadata(); }
        catch (error) { if (Number(error.code) !== 404) throw error; sendJson(res, 200, { generation: "0", records: null }); return; }
        if (Number(metadata.size) > 20 * 1024 * 1024) throw new Error("Stored workspace exceeds the size limit");
        // If this generation disappears during a concurrent save, retry later rather than returning an empty workspace.
        const [bytes] = await bucket.file(name, { generation: metadata.generation }).download();
        sendJson(res, 200, { generation: metadata.generation, records: JSON.parse(bytes.toString()) });
        return;
      }
      if (req.method !== "PUT") { sendJson(res, 405, { error: "Method not allowed" }); return; }
      if (!auth.csrf(req)) { sendJson(res, 403, { error: "Refresh the page before saving." }); return; }
      if (!user.permissions?.cloud) { sendJson(res, 403, { error: "Cloud saving is off. Enable it in Privacy & data to sync changes.", code: "consent_required" }); return; }
      const body = await readJson(req, 20 * 1024 * 1024);
      if (!validRecords(body.records) || !/^\d{1,20}$/.test(body.generation || "")) { sendJson(res, 400, { error: "Invalid workspace." }); return; }
      // Match the version read by this client; never silently replace another device's changes.
      await file.save(JSON.stringify(body.records), { resumable: false, contentType: "application/json", preconditionOpts: { ifGenerationMatch: body.generation }, metadata: { cacheControl: "no-store", metadata: { deletionEpoch: "" } } });
      // save() populates this File's metadata with the exact newly written generation.
      sendJson(res, 200, { generation: String(file.metadata.generation) });
    } catch (error) {
      if (Number(error.code) === 412) sendJson(res, 409, { error: "Another device saved newer changes. Your work is safe in this browser. Download a backup before loading the cloud version." });
      else if (error.message === "Request too large") sendJson(res, 413, { error: "This workspace exceeds the 20 MB cloud saving limit. Export a backup and reduce its size." });
      else if (error.status) sendJson(res, error.status, { error: error.message });
      else sendJson(res, 503, { error: "Cloud saving is temporarily unavailable. Your changes are still in this browser." });
    }
  };
}
module.exports = { createCloudWorkspace, validRecords };
