import { APP_VERSION, showHistory } from './whatsnew.js';
// Projects (gallery) screen.

import { sizeDialog, MAX_SIDE } from './canvas.js';
import { store } from './store.js';
import { BRUSHES } from './brushes.js';
import { $, $$, toast, modal, showMenu, relTime, esc } from './ui.js';

export const PRESETS = {
  square: { name: 'Square', w: 2048, h: 2048 },
  a4: { name: 'A4', w: 2480, h: 3508 },
  post: { name: 'IG Post', w: 1080, h: 1350 },
  story: { name: 'IG Story', w: 1080, h: 1920 },
};

export class Projects {
  constructor(app) {
    this.app = app; this.view = 'grid'; this.query = ''; this.section = 'projects'; this.urls = []; this.sort = 'updated';
    store.get('projectSort', 'updated').then((v) => { if (v !== this.sort) { this.sort = v; this.render(); } });
    $('#btn-new').setAttribute('data-menu-anchor', '');
    this.ws = 'draw'; store.get('workspace', 'draw').then((w) => { if (w !== this.ws) this.setWorkspace(w); });
    $('#btn-new').onclick = () => { const m = $(this.ws === '3d' ? '#new-menu-3d' : '#new-menu'); m.hidden = !m.hidden; };
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.new-wrap')) { $('#new-menu').hidden = true; $('#new-menu-3d').hidden = true; } });
    $$('#ws-switch [data-ws]').forEach((b) => b.addEventListener('click', () => this.setWorkspace(b.dataset.ws)));
    $$('#new-menu-3d [data-new3d]').forEach((b) => b.addEventListener('click', () => { $('#new-menu-3d').hidden = true; b.dataset.new3d === 'import' ? $('#file-3d').click() : this.create3d(b.dataset.new3d); }));
    $('#file-3d').addEventListener('change', async (ev) => {
      const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
      if (!/\.(skp|glb|gltf|obj|stl|zip)$/i.test(f.name)) return toast('Choose a .skp, .glb, .gltf, .obj (or .obj .zip) or .stl file');
      const id = await this.create3d('empty', f.name.replace(/\.[^.]+$/, ''), false);
      await this.app.openProject(id); this.app.studio?.importFile(f);
    });
    $$('#new-menu [data-preset]').forEach((b) => b.addEventListener('click', () => { $('#new-menu').hidden = true; this.create(b.dataset.preset); }));
    $('#new-menu [data-import-project]').addEventListener('click', () => { $('#new-menu').hidden = true; $('#file-project').click(); });
    $('#file-project').addEventListener('change', async (ev) => {
      const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
      try { const { importProject } = await import('./exporters.js'); const p = await importProject(f); toast(`Opened “${p.name}”`); this.app.openProject(p.id); }
      catch (err) { console.error(err); toast(err.message || 'Could not open that file'); }
    });
    $$('#view-toggle button').forEach((b) => b.addEventListener('click', () => {
      this.view = b.dataset.view; $$('#view-toggle button').forEach((x) => x.classList.toggle('active', x === b)); this.render();
    }));
    $('#search').addEventListener('input', (e) => { this.query = e.target.value.trim().toLowerCase(); this.render(); });
    $('#search-wrap').addEventListener('click', () => $('#search').focus());
    $('#see-all').onclick = () => this.nav('recent');
    $('#btn-proj-more').setAttribute('data-menu-anchor', '');
    const sortBy = (v) => { this.sort = v; store.set('projectSort', v); this.render(); };
    $('#btn-proj-more').onclick = (e) => showMenu($('#more-menu'), [
      { header: 'Sort projects' },
      { label: 'Recently edited', check: this.sort === 'updated', action: () => sortBy('updated') },
      { label: 'Newest first', check: this.sort === 'created', action: () => sortBy('created') },
      { label: 'Name (A–Z)', check: this.sort === 'name', action: () => sortBy('name') },
      { sep: true },
      { label: this.ws === '3d' ? 'Import a 3D model…' : 'Import a .strova project…', action: () => $(this.ws === '3d' ? '#file-3d' : '#file-project').click() },
      { label: 'Settings', action: () => this.nav('settings') },
    ], e.currentTarget);
    $$('.nav-item').forEach((b) => b.addEventListener('click', () => this.nav(b.dataset.nav)));
  }

  nav(section) {
    this.section = section;
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.nav === section));
    $('#projects-title').textContent = { projects: 'Projects', recent: 'Recent', templates: 'Templates', brushes: 'Brushes', assets: 'Assets', settings: 'Settings' }[section];
    this.render();
  }

  setWorkspace(ws) {
    this.ws = ws === '3d' ? '3d' : 'draw'; store.set('workspace', this.ws);
    $$('#ws-switch [data-ws]').forEach((b) => b.classList.toggle('active', b.dataset.ws === this.ws));
    $('#proj-empty').innerHTML = this.ws === '3d' ? 'No 3D models yet. Tap <b>New Project</b> for an empty scene or a furnished room, or open a SketchUp file.' : 'No projects yet. Tap <b>New Project</b> to start.';
    this.render();
  }

  async create3d(template = 'empty', name = null, open = true) {
    const all = (await store.listProjects()).filter((p) => p.kind === '3d');
    const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    const label = { room: 'Room', 'shop-small': 'Clothing shop', 'shop-boutique': 'Fashion boutique', 'shop-showroom': 'Garment showroom', 'shop-minimal': 'Minimal boutique', 'shop-empty': 'Retail room', 'shop-shoes': 'Shoe store', 'shop-accessories': 'Accessories boutique', 'shop-mens': 'Menswear store', lobby: 'Lobby', 'studio-apt': 'Studio apartment', kitchen: 'Kitchen', living: 'Living room', bedroom: 'Bedroom', office: 'Home office', cafe: 'Café', space: 'Empty space' }[template];
    const p = { id, kind: '3d', name: name || `${label || '3D Model'} ${all.length + 1}`, w: 0, h: 0, layers: [], created: Date.now(), updated: Date.now(), template };
    await store.putProject(p);
    if (open) this.app.openProject(id);
    return id;
  }

  async render() {
    const body = $('#projects-body'), other = $('#settings-body');
    if (this.section === 'settings') { body.hidden = true; other.hidden = false; return this.renderSettings(other); }
    if (this.section === 'templates') { body.hidden = true; other.hidden = false; return this.renderTemplates(other); }
    if (this.section === 'brushes') { body.hidden = true; other.hidden = false; return this.renderBrushes(other); }
    if (this.section === 'assets') { body.hidden = true; other.hidden = false; other.innerHTML = '<p class="empty">Imported images and saved palettes will appear here.</p>'; return; }
    body.hidden = false; other.hidden = true;

    this.urls.forEach(URL.revokeObjectURL); this.urls = [];
    let list = (await store.listProjects()).filter((p) => (this.ws === '3d') === (p.kind === '3d'));
    if (this.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    else if (this.sort === 'created') list.sort((a, b) => (b.created || 0) - (a.created || 0));
    if (this.query) list = list.filter((p) => p.name.toLowerCase().includes(this.query));
    const recentRow = $('#recent-row'), grid = $('#proj-grid');
    const showRecentRow = this.section === 'projects' && !this.query;
    recentRow.parentElement.querySelectorAll('.row-head')[0].hidden = !showRecentRow;
    recentRow.hidden = !showRecentRow;
    recentRow.innerHTML = ''; grid.innerHTML = '';
    grid.className = 'proj-grid' + (this.view === 'list' ? ' list' : '');
    if (showRecentRow) list.slice(0, 4).forEach((p) => recentRow.append(this.card(p)));
    list.forEach((p) => grid.append(this.card(p)));
    $('#proj-empty').hidden = list.length > 0;
  }

  card(p) {
    const c = document.createElement('div'); c.className = 'card';
    let src = '';
    if (p.thumb) { src = URL.createObjectURL(p.thumb); this.urls.push(src); }
    c.innerHTML = `<div class="thumb">${src ? `<img src="${src}" alt="">` : ''}${p.kind === '3d' ? '<span class="badge3d">3D</span>' : ''}</div>
      <div class="meta"><div><b>${esc(p.name)}</b><small>${relTime(p.updated)}</small></div>
      <button class="del" data-menu-anchor aria-label="Project options"><svg><use href="#i-more"/></svg></button></div>`;
    c.addEventListener('click', (e) => { if (!e.target.closest('.del')) this.app.openProject(p.id); });
    c.querySelector('.del').onclick = (e) => {
      e.stopPropagation();
      showMenu($('#more-menu'), [
        { header: p.kind === '3d' ? '3D model' : `${p.w} × ${p.h}` },
        { label: 'Open', action: () => this.app.openProject(p.id) },
        { label: 'Rename…', action: () => this.rename(p) },
        { label: 'Duplicate', action: () => this.duplicate(p) },
        { label: 'Save As…', action: () => this.saveAs(p) },
        { label: 'Export…', action: () => this.exportFrom(p) },
        { sep: true },
        { label: 'Delete', danger: true, action: () => this.remove(p) },
      ], e.currentTarget);
    };
    return c;
  }

  async rename(p) {
    const { promptText } = await import('./editor.js');
    const n = await promptText('Rename Project', p.name);
    if (n) { p.name = n; await store.putProject(p); this.render(); }
  }

  async duplicate(p, name) {
    toast('Duplicating…', 900);
    try { const c = await store.duplicateProject(p.id, name); toast(`Created “${c.name}”`); this.render(); return c; }
    catch (err) { console.error(err); toast('Could not duplicate — storage may be full'); return null; }
  }
  async saveAs(p) {
    const { promptText } = await import('./editor.js');
    const n = await promptText('Save As', `${p.name} copy`); if (!n) return;
    const c = await this.duplicate(p, n); if (c) this.app.openProject(c.id);
  }
  // open the project and show its export choices
  async exportFrom(p) {
    await this.app.openProject(p.id);
    if (p.kind === '3d') { const b = this.app.studio?.q('[data-a="export"]'); if (b) this.app.studio.action('export', b); }
    else { const b = $('#tb-share'); if (b && this.app.editor) setTimeout(() => this.app.editor.shareMenu(b), 150); }
  }

  async remove(p) {
    const ok = await modal(`<h2>Delete “${esc(p.name)}”?</h2><p>${p.kind === '3d' ? 'This permanently removes the 3D model, its imported geometry and textures' : 'This permanently removes the artwork and its history'} from this iPad. It can’t be undone.</p>
      <div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" data-close="yes" style="background:#ff6b6b;color:#fff">Delete</button></div>`);
    if (ok !== 'yes') return;
    await store.deleteProject(p.id); toast('Deleted'); this.render();
  }

  async create(presetKey) {
    let preset = PRESETS[presetKey];
    if (presetKey === 'custom') {
      await this.app.getEditor?.().catch(() => null); // learn the GPU's real max texture size first
      const r = await sizeDialog({ title: 'Custom canvas', w: 3000, h: 3000, dpi: 300, maxSide: MAX_SIDE(this.app.maxTex), okLabel: 'Create' });
      preset = r && { name: 'Custom', w: r.w, h: r.h, dpi: r.dpi };
      if (!preset) return;
    }
    const max = MAX_SIDE(this.app.maxTex);
    const w = Math.max(16, Math.min(max, Math.round(preset.w))), h = Math.max(16, Math.min(max, Math.round(preset.h)));
    const all = await store.listProjects();
    const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    const p = { id, name: `Untitled ${all.length + 1}`, w, h, bg: [1, 1, 1, 1], created: Date.now(), updated: Date.now(), layers: [], preset: presetKey, dpi: preset.dpi || 300 };
    await store.putProject(p);
    this.app.openProject(id);
  }

  renderTemplates(el) {
    el.innerHTML = `<div class="proj-grid" style="margin-top:20px">${Object.entries(PRESETS).map(([k, p]) => `
      <div class="card" data-k="${k}"><div class="thumb"><span style="background:#fff;border-radius:4px;height:70%;aspect-ratio:${p.w}/${p.h}"></span></div>
      <div class="meta"><div><b>${p.name}</b><small>${p.w} × ${p.h}</small></div></div></div>`).join('')}</div>`;
    el.querySelectorAll('[data-k]').forEach((c) => c.onclick = () => this.create(c.dataset.k));
  }

  renderBrushes(el) {
    const cats = [...new Set(BRUSHES.map((b) => b.cat))];
    el.innerHTML = cats.map((c) => `<h2 class="row-title">${c}</h2><div class="settings-list">${BRUSHES.filter((b) => b.cat === c).map((b) =>
      `<div class="setting"><div><b>${b.name}</b><small>Pressure → size ${Math.round(b.pressureSize * 100)}%, opacity ${Math.round(b.pressureOpacity * 100)}% · tilt ${b.tiltSize ? 'shading' : 'off'}</small></div></div>`).join('')}</div>`).join('');
  }

  async renderSettings(el) {
    const cal = await store.get('calibration', null);
    let usage = '';
    try { const e = await navigator.storage.estimate(); usage = `${(e.usage / 1048576).toFixed(1)} MB used on this device`; } catch { /* */ }
    el.innerHTML = `<div class="settings-list">
      <div class="setting"><div><b>Account</b><small>Sign-in is a placeholder. Everything is stored only on this iPad.</small></div></div>
      <div class="setting"><div><b>Pressure calibration</b><small>${cal && !cal.skipped ? `Calibrated (curve ${cal.gamma.toFixed(2)})` : 'Not calibrated'} — recalibrate from the editor’s ••• menu</small></div>
        <button class="btn-secondary" id="reset-cal">Reset</button></div>
      <div class="setting"><div><b>Storage</b><small>${usage || 'IndexedDB'}</small></div></div>
      <div class="setting"><div><b>Gestures</b><small>2-finger tap undo · 3-finger tap redo · 4-finger tap hide UI · pinch zoom · twist rotate · touch-and-hold quick menu</small></div></div>
      <div class="setting"><div><b>What’s new</b><small>Strova ${APP_VERSION} — see what changed in every update</small></div><button class="btn-secondary" id="wn-hist">Update history</button></div>
    </div>`;
    el.querySelector('#wn-hist').onclick = () => showHistory();
    el.querySelector('#reset-cal').onclick = async () => { await store.set('calibration', null); toast('Calibration will run next time you open a canvas'); this.render(); };
  }
}
