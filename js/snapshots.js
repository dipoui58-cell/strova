// Version snapshots: a full copy of the project (layers, masks, groups, guides, animation settings) saved as
// a .strova package. Payloads go to the Origin Private File System when the browser can write files there,
// otherwise into IndexedDB. Metadata (name, time, size, thumbnail) is always in IndexedDB.
import { store } from './store.js';
import { exportProject, importProject } from './exporters.js';

const OPFS = !!(navigator.storage?.getDirectory && self.FileSystemFileHandle?.prototype?.createWritable);
export const SNAPSHOT_BACKEND = OPFS ? 'private file storage (OPFS)' : 'IndexedDB';
const AUTO_KEEP = 5;

async function folder(projectId, create) {
  const root = await navigator.storage.getDirectory();
  const s = await root.getDirectoryHandle('snapshots', { create: true });
  return s.getDirectoryHandle(projectId, { create });
}

export const snapshots = {
  async list(projectId, { all = false } = {}) { return (await store.listSnapshots(projectId)).filter((r) => all || !r.recovery).sort((a, b) => b.t - a.t); },

  async save(editor, name, { auto = false, imageDataToBlob, recovery = false, skipSave = false } = {}) {
    if (!skipSave) await editor.save();
    const p = editor.project, blob = await exportProject(editor, imageDataToBlob, { strokes: false });
    const key = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    const rec = { key, projectId: p.id, name, t: Date.now(), auto, recovery, size: blob.size, thumb: p.thumb, layers: editor.engine.doc.layers.length, where: 'idb' };
    if (OPFS) {
      try {
        const fh = await (await folder(p.id, true)).getFileHandle(`${key}.strova`, { create: true });
        const w = await fh.createWritable(); await w.write(blob); await w.close(); rec.where = 'opfs';
      } catch (err) { console.warn('OPFS write failed, using IndexedDB', err); }
    }
    if (rec.where === 'idb') rec.blob = blob;
    await store.putSnapshot(rec);
    if (recovery) { for (const r of (await this.list(p.id, { all: true })).filter((x) => x.recovery && x.key !== key)) await this.remove(r); }
    if (auto) { const autos = (await this.list(p.id)).filter((r) => r.auto); for (const r of autos.slice(AUTO_KEEP)) await this.remove(r); }
    return rec;
  },

  async blob(rec) {
    if (rec.where === 'opfs') return (await (await folder(rec.projectId, false)).getFileHandle(`${rec.key}.strova`)).getFile();
    return rec.blob;
  },

  async remove(rec) {
    if (rec.where === 'opfs') { try { await (await folder(rec.projectId, false)).removeEntry(`${rec.key}.strova`); } catch { /* already gone */ } }
    await store.deleteSnapshot(rec.key);
  },

  // Replace the project's content with the snapshot (same project id) or open it as a new project.
  async restore(rec, { asCopy = false } = {}) {
    const b = await this.blob(rec);
    if (!b) throw new Error('Snapshot data is missing');
    return importProject(b, { into: asCopy ? null : rec.projectId });
  },
};
