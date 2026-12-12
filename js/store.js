// IndexedDB persistence. Everything stays on the device.
//  projects: { id, name, w, h, bg, created, updated, thumb(Blob), layers:[{id,name,visible,opacity,blend}], active }
//  layers:   key `${projectId}:${layerId}` -> PNG Blob (straight alpha)
//  strokes:  autoIncrement { projectId, t, tool, brush, rgb, size, opacity, flow, seed, layerId, pts(Float32Array) }
//            -> raw material for 9:16 Reels timelapse / replay.
//  kv:       settings (calibration, finger tool, etc.)
//  snapshots: reserved for version snapshots.

const DB_NAME = 'strova', DB_VER = 1;
let dbp = null;

function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('layers')) d.createObjectStore('layers');
      if (!d.objectStoreNames.contains('strokes')) d.createObjectStore('strokes', { autoIncrement: true }).createIndex('project', 'projectId');
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('snapshots')) d.createObjectStore('snapshots', { autoIncrement: true }).createIndex('project', 'projectId');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

function tx(stores, mode, fn) {
  return db().then((d) => new Promise((res, rej) => {
    const t = d.transaction(stores, mode);
    const out = fn(t);
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  }));
}

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const store = {
  async listProjects() {
    const d = await db();
    const all = await req(d.transaction('projects').objectStore('projects').getAll());
    return all.sort((a, b) => b.updated - a.updated);
  },
  async getProject(id) { const d = await db(); return req(d.transaction('projects').objectStore('projects').get(id)); },
  putProject(p) { return tx(['projects'], 'readwrite', (t) => t.objectStore('projects').put(p)); },

  putLayers(projectId, entries /* [[layerId, blob]] */) {
    return tx(['layers'], 'readwrite', (t) => { const s = t.objectStore('layers'); for (const [id, b] of entries) s.put(b, `${projectId}:${id}`); });
  },
  async getLayer(projectId, layerId) { const d = await db(); return req(d.transaction('layers').objectStore('layers').get(`${projectId}:${layerId}`)); },
  deleteLayers(projectId, ids) {
    return tx(['layers'], 'readwrite', (t) => { const s = t.objectStore('layers'); for (const id of ids) s.delete(`${projectId}:${id}`); });
  },

  addStroke(projectId, rec) { return tx(['strokes'], 'readwrite', (t) => t.objectStore('strokes').add({ projectId, ...rec })); },
  async getStrokes(projectId) {
    const d = await db();
    return req(d.transaction('strokes').objectStore('strokes').index('project').getAll(projectId));
  },

  async deleteProject(id) {
    const p = await this.getProject(id);
    if (p?.kind === '3d') { await this.delPrefix(`s3d:${id}`); await this.delPrefix(`s3dg:${id}:`); await this.delPrefix(`s3dt:${id}:`); }
    await tx(['projects', 'layers', 'strokes'], 'readwrite', (t) => {
      t.objectStore('projects').delete(id);
      for (const l of p?.layers || []) t.objectStore('layers').delete(`${id}:${l.id}`);
      const idx = t.objectStore('strokes').index('project');
      idx.openKeyCursor(IDBKeyRange.only(id)).onsuccess = (e) => { const c = e.target.result; if (c) { t.objectStore('strokes').delete(c.primaryKey); c.continue(); } };
    });
  },

  // Full copy of a project under a new id (artwork layers, replay strokes, or a 3D scene with its geometry and textures).
  async duplicateProject(id, name) {
    const p = await this.getProject(id); if (!p) throw new Error('Project not found');
    const nid = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const copy = { ...p, id: nid, name: name || `${p.name} copy`, created: Date.now(), updated: Date.now() };
    if (p.kind === '3d') {
      for (const pre of [`s3dg:${id}:`, `s3dt:${id}:`]) { // chunked so huge imports don't build one giant transaction
        const ks = await this.keys(pre);
        for (let i = 0; i < ks.length; i += 200) { const part = ks.slice(i, i + 200), vals = await this.getMany(part); await this.setMany(part.map((k, j) => [k.replace(`:${id}:`, `:${nid}:`), vals[j]])); }
      }
      const scene = await this.get(`s3d:${id}`, null); if (scene) await this.set(`s3d:${nid}`, scene);
    } else {
      const d = await db();
      const layers = await Promise.all((p.layers || []).map((l) => req(d.transaction('layers').objectStore('layers').get(`${id}:${l.id}`)).then((b) => [l.id, b])));
      await this.putLayers(nid, layers.filter(([, b]) => b));
      const strokes = await this.getStrokes(id);
      if (strokes.length) await tx(['strokes'], 'readwrite', (t) => { const s = t.objectStore('strokes'); for (const r of strokes) s.add({ ...r, projectId: nid }); });
    }
    await this.putProject(copy);
    return copy;
  },

  // Version snapshots: metadata (+ the .strova blob when OPFS is unavailable), keyed by rec.key.
  putSnapshot(rec) { return tx(['snapshots'], 'readwrite', (t) => t.objectStore('snapshots').put(rec, rec.key)); },
  async listSnapshots(projectId) { const d = await db(); return req(d.transaction('snapshots').objectStore('snapshots').index('project').getAll(projectId)); },
  deleteSnapshot(key) { return tx(['snapshots'], 'readwrite', (t) => t.objectStore('snapshots').delete(key)); },

  // 3D Studio: a project's scene lives in kv under `s3d:<id>`, its geometry chunks under `s3dg:<id>:<gid>` and imported
  // texture images under `s3dt:<id>:<tid>` (written once, never rewritten: autosave stays small).
  setMany(entries) { return tx(['kv'], 'readwrite', (t) => { const s = t.objectStore('kv'); for (const [k, v] of entries) s.put(v, k); }); },
  async getMany(keys) { const d = await db(), s = d.transaction('kv').objectStore('kv'); return Promise.all(keys.map((k) => req(s.get(k)))); },
  async keys(prefix) { const d = await db(); return req(d.transaction('kv').objectStore('kv').getAllKeys(IDBKeyRange.bound(prefix, prefix + '\uffff'))); },
  delMany(keys) { return tx(['kv'], 'readwrite', (t) => { const s = t.objectStore('kv'); for (const k of keys) s.delete(k); }); },
  delPrefix(prefix) { return tx(['kv'], 'readwrite', (t) => t.objectStore('kv').delete(IDBKeyRange.bound(prefix, prefix + '\uffff'))); },

  async get(key, def) { const d = await db(); const v = await req(d.transaction('kv').objectStore('kv').get(key)); return v === undefined ? def : v; },
  set(key, val) { return tx(['kv'], 'readwrite', (t) => t.objectStore('kv').put(val, key)); },
};

// Ask Safari not to evict our data.
export async function requestPersistence() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* ignore */ }
}
