const { empty } = require('../../server/account-store');
function memoryAccounts() {
  const values = new Map();
  return {
    values,
    read: async id => structuredClone(values.get(id) || empty()),
    async update(id, change) { const value = change(structuredClone(values.get(id) || empty())); values.set(id, value); return structuredClone(value); },
    async deleteData(id) { values.set(id, { ...empty(), epoch: 'deleted' }); }
  };
}
function memoryStorage() {
  const objects = new Map(); let sequence = 0;
  const storage = { objects, beforeSave: null, bucket: () => ({ file(name, pinned = {}) { return {
    metadata: {},
    async getMetadata() { const object = objects.get(name); if (!object) throw Object.assign(new Error(), { code: 404 }); return [{ generation: object.generation, size: object.bytes.length, metadata: object.metadata }]; },
    async download() { const object = objects.get(name); if (!object || (pinned.generation && pinned.generation !== object.generation)) throw Object.assign(new Error(), { code: 404 }); return [Buffer.from(object.bytes)]; },
    async save(bytes, options) {
      if (storage.beforeSave) await storage.beforeSave(name, bytes, options);
      if (String(options.preconditionOpts.ifGenerationMatch) !== (objects.get(name)?.generation || '0')) throw Object.assign(new Error(), { code: 412 });
      const generation = String(++sequence); objects.set(name, { bytes, generation, metadata: options.metadata?.metadata }); this.metadata.generation = generation;
    }
  }; } }) };
  return storage;
}
module.exports = { memoryAccounts, memoryStorage };
