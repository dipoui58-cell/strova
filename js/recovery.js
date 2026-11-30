// Crash recovery.
// - Session marker (localStorage, written synchronously so it survives a crash): which artwork is open,
//   whether there are unsaved changes and whether an autosave was in progress.
// - Recovery copy: every minute of editing (when something changed and no stroke is active) a full,
//   self-contained copy of the artwork is written to the snapshot store, separate from the main save.
//   Only the newest recovery copy per artwork is kept; it is deleted when the artwork is closed normally.
// - Next launch after an unexpected exit: offer the last autosave or the recovery copy.
import { snapshots } from './snapshots.js';
import { store } from './store.js';
import { modal, esc, toast } from './ui.js';

const KEY = 'strova.session', EVERY = 60_000;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const write = (s) => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* private mode */ } };

export class Recovery {
  constructor(ed, imageDataToBlob) { this.ed = ed; this.toBlob = imageDataToBlob; this.timer = 0; this.changes = 0; this.copied = 0; }

  start(p) {
    this.s = { pid: p.id, name: p.name, open: true, dirty: false, saving: false, savedAt: p.updated || Date.now(), t: Date.now() };
    write(this.s); this.changes = 0; this.copied = 0;
    clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 15_000);
  }
  update(patch) { if (!this.s) return; Object.assign(this.s, patch, { t: Date.now() }); write(this.s); }
  changed() { this.changes++; if (this.s && !this.s.dirty) this.update({ dirty: true }); }
  saving(on) { this.update(on ? { saving: true } : { saving: false, dirty: this.ed.dirtyLayers.size > 0, savedAt: Date.now() }); }

  async tick() {
    const ed = this.ed;
    if (!this.s || !ed.project || this.busy || this.changes === this.copied || ed.engine.stroke || ed.engine.wet?.active) return;
    if (Date.now() - (this.lastCopy || this.s.t - EVERY + 5000) < EVERY) return;
    this.busy = true; const n = this.changes;
    try { await snapshots.save(ed, 'Recovery copy', { recovery: true, skipSave: true, imageDataToBlob: this.toBlob }); this.copied = n; this.lastCopy = Date.now(); }
    catch (err) { console.warn('recovery copy failed', err); }
    finally { this.busy = false; }
  }

  // Normal close: no recovery needed.
  async stop() {
    clearInterval(this.timer); this.timer = 0;
    const pid = this.s?.pid; this.s = null; write(null);
    if (pid) { try { for (const r of await snapshots.list(pid, { all: true })) if (r.recovery) await snapshots.remove(r); } catch { /* ignore */ } }
  }
}

// Called on launch. Returns the project id to open (or null to show the gallery).
export async function checkRecovery() {
  const s = read();
  if (!s?.open || !s.pid) return null;
  write(null);
  const p = await store.getProject(s.pid);
  const recs = (await snapshots.list(s.pid, { all: true }).catch(() => [])).filter((r) => r.recovery);
  const rec = recs[0];
  if (!p && !rec) return null;
  const t = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const lost = s.dirty || s.saving;
  const choice = await modal(`<h2>Recover your artwork</h2>
    <p>Strova closed unexpectedly while “${esc(s.name || p?.name || 'Untitled')}” was open.
    ${lost ? `The last autosave finished at ${t(s.savedAt)}; changes after that may be missing.` : `Everything was autosaved at ${t(s.savedAt)}.`}</p>
    ${rec ? `<p>A recovery copy from ${t(rec.t)} is also available. Restoring it opens it as a new artwork, so nothing is overwritten.</p>` : ''}
    <div class="actions">${rec ? '<button class="btn-secondary" id="rc-copy">Restore recovery copy</button>' : ''}${p ? '<button class="btn-primary" id="rc-open">Open last autosave</button>' : ''}</div>`,
  (box, close) => { box.querySelector('#rc-copy')?.addEventListener('click', () => close('copy')); box.querySelector('#rc-open')?.addEventListener('click', () => close('open')); });
  if (choice === 'copy' && rec) {
    try { const np = await snapshots.restore(rec, { asCopy: true }); np.name = `${np.name} (recovered)`; await store.putProject(np); toast('Recovery copy restored as a new artwork', 2200); return np.id; }
    catch (err) { console.error(err); toast('The recovery copy could not be opened'); }
  }
  return p ? p.id : null;
}
