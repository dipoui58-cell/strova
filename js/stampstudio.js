// Stamp Studio: browse / search / favourite 400 procedural stamps (+ your own), and the Stamp tool.
//  - Tap: places a stamp that stays editable (drag inside = move, drag a corner = scale + rotate,
//    Flip / Done / Cancel in the bar). Tapping elsewhere or switching tools commits it.
//  - Scatter: drag to spray stamps along the path (spacing, randomness, Pencil pressure).
//  - Colour / Mono (your colour) / Outline modes; size, opacity, rotation, flip, randomness.
//  - Every placement is one undo step on the current layer.
import { COLLECTIONS, CUSTOM, addCustom, removeCustom, getStamp, stampCanvas, stampVariant, searchStamps, LICENSE_TEXT, STAMP_SIZE } from './stamps/index.js';
import { $, toast, modal, esc } from './ui.js';
import { store } from './store.js';
import { Slider, fmt } from './slider.js';
import { decodeImage } from './imageio.js';
import { parseABR } from './abr.js';

export const STAMP_DEFAULT = { id: 'clouds-0', mode: 'color', size: 360, opacity: 100, rot: 0, flipX: false, flipY: false, random: .35, spacing: .7, scatter: false, pressure: true };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const MAXSIDE = 1024;

export class StampStudio {
  constructor(ed) {
    this.ed = ed; this.e = ed.engine; this.cat = COLLECTIONS[0].name; this.query = ''; this.favs = new Set(); this.pending = null;
    this.build();
    store.get('favStamps', []).then((f) => { this.favs = new Set(f); });
    this.loadCustom();
  }
  get o() { return (this.ed.prefs.stamp ||= { ...STAMP_DEFAULT }); }
  save() { this.ed.savePrefs(); }

  // ---------- UI ----------
  build() {
    const el = this.el = document.createElement('section'); el.id = 'stamp-studio'; el.className = 'panel ui'; el.hidden = true;
    el.innerHTML = `<div class="panel-head"><h3>Stamp Studio</h3><div class="ss-head-btns"><button class="icon-btn" id="ss-import" aria-label="Import stamps">＋</button><button class="icon-btn" id="ss-close" aria-label="Close">✕</button></div></div>
      <input type="search" id="ss-search" placeholder="Search 400 stamps" autocomplete="off">
      <div class="ss-body"><nav id="ss-cats" data-scroll></nav><div id="ss-grid" data-scroll></div></div>
      <div class="ss-ctrl">
        <div class="ss-top"><canvas id="ss-prev" width="160" height="160"></canvas><div class="ss-segs">
          <div class="seg" id="ss-mode"><button data-v="color">Color</button><button data-v="mono">Mono</button><button data-v="outline">Outline</button></div>
          <div class="seg" id="ss-place"><button data-v="tap">Tap</button><button data-v="scatter">Scatter</button></div>
          <div class="ss-toggles"><button id="ss-fx">Flip H</button><button id="ss-fy">Flip V</button><button id="ss-pr">Pressure</button></div>
        </div></div>
        <div id="ss-sliders"></div>
        <div class="ss-actions"><button class="btn-secondary" id="ss-make">Create from artwork</button><button class="btn-secondary" id="ss-lic">Licenses</button></div>
      </div>
      <input type="file" id="ss-file" accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg,.abr" multiple hidden>`;
    $('#screen-editor').append(el);
    const bar = this.bar = document.createElement('div'); bar.id = 'stamp-bar'; bar.className = 'ui'; bar.hidden = true;
    bar.innerHTML = '<button data-a="fx">Flip H</button><button data-a="fy">Flip V</button><button data-a="cancel">Cancel</button><button data-a="done" class="primary">Done</button>';
    $('#screen-editor').append(bar);
    bar.onclick = (ev) => { const a = ev.target.closest('[data-a]')?.dataset.a; if (!a || !this.pending) return; if (a === 'done') this.commit(); else if (a === 'cancel') this.discard(); else { this.pending[a === 'fx' ? 'flipX' : 'flipY'] ^= true; this.updatePending(); } };
    $('#ss-close').onclick = () => this.close();
    $('#ss-search').addEventListener('input', (ev) => { this.query = ev.target.value; this.renderGrid(); });
    $('#ss-import').onclick = () => $('#ss-file').click();
    $('#ss-file').addEventListener('change', async (ev) => { const f = [...ev.target.files]; ev.target.value = ''; await this.importFiles(f); });
    $('#ss-make').onclick = () => this.createFromArtwork();
    $('#ss-lic').onclick = () => modal(`<h2>Stamp licenses</h2><p>${esc(LICENSE_TEXT)}</p><p>Collections: ${COLLECTIONS.map((c) => esc(c.name)).join(', ')} — 25 stamps each. Full list: STAMPS-LICENSE.md in the app files.</p><div class="actions"><button class="btn-primary" data-close>OK</button></div>`);
    for (const id of ['ss-mode', 'ss-place']) $(`#${id}`).onclick = (ev) => { const v = ev.target.closest('[data-v]')?.dataset.v; if (!v) return; if (id === 'ss-mode') this.o.mode = v; else this.o.scatter = v === 'scatter'; this.save(); this.syncCtrl(); this.updatePending(); };
    $('#ss-fx').onclick = () => { this.o.flipX = !this.o.flipX; this.save(); this.syncCtrl(); };
    $('#ss-fy').onclick = () => { this.o.flipY = !this.o.flipY; this.save(); this.syncCtrl(); };
    $('#ss-pr').onclick = () => { this.o.pressure = !this.o.pressure; this.save(); this.syncCtrl(); };
    // lazy thumbnails: draw cards only when they scroll into view, a few per frame
    this.io = new IntersectionObserver((ents) => { for (const en of ents) if (en.isIntersecting) { this.io.unobserve(en.target); this.queueThumb(en.target); } }, { root: null, rootMargin: '120px' });
    this.thumbQ = []; this.thumbT = 0;
  }

  open() { this.ed.togglePanel?.('brush-panel', false); this.el.hidden = false; this.renderCats(); this.renderGrid(); this.syncCtrl(); }
  close() { this.el.hidden = true; }
  toggle() { this.el.hidden ? this.open() : this.close(); }

  renderCats() {
    const cats = [['Favorites', '★'], ['My Stamps', '✎'], ...COLLECTIONS.map((c) => [c.name, `<svg><use href="#${c.icon}"/></svg>`])];
    $('#ss-cats').innerHTML = cats.map(([n, ic]) => `<button data-c="${esc(n)}" class="${n === this.cat && !this.query ? 'active' : ''}"><span class="ss-ic">${ic}</span><span>${esc(n)}</span></button>`).join('');
    $('#ss-cats').onclick = (ev) => { const b = ev.target.closest('[data-c]'); if (!b) return; this.cat = b.dataset.c; this.query = ''; $('#ss-search').value = ''; this.renderCats(); this.renderGrid(); };
  }
  items() {
    if (this.query.trim()) return searchStamps(this.query);
    if (this.cat === 'Favorites') return [...CUSTOM, ...COLLECTIONS.flatMap((c) => c.stamps)].filter((s) => this.favs.has(s.id));
    if (this.cat === 'My Stamps') return CUSTOM;
    return COLLECTIONS.find((c) => c.name === this.cat)?.stamps || [];
  }
  renderGrid() {
    const grid = $('#ss-grid'), list = this.items(); this.thumbQ = [];
    if (!list.length) { grid.innerHTML = `<p class="lib-empty">${this.query ? 'No stamps match.' : this.cat === 'Favorites' ? 'Tap ☆ on any stamp to add it here.' : 'Tap ＋ to import PNG, SVG or .abr, or use “Create from artwork”.'}</p>`; return; }
    grid.innerHTML = list.map((s) => `<button class="ss-card ${s.id === this.o.id ? 'active' : ''}" data-id="${esc(s.id)}"><canvas width="112" height="112"></canvas><span class="ss-name">${esc(s.name)}</span><span class="ss-fav ${this.favs.has(s.id) ? 'on' : ''}" data-fav>${this.favs.has(s.id) ? '★' : '☆'}</span>${s.canvas ? '<span class="ss-del" data-del>✕</span>' : ''}</button>`).join('');
    grid.querySelectorAll('.ss-card').forEach((c) => this.io.observe(c));
    grid.onclick = (ev) => {
      const card = ev.target.closest('.ss-card'); if (!card) return; const id = card.dataset.id;
      if (ev.target.closest('[data-fav]')) { this.favs.has(id) ? this.favs.delete(id) : this.favs.add(id); store.set('favStamps', [...this.favs]); this.renderGrid(); return; }
      if (ev.target.closest('[data-del]')) { this.deleteCustom(id); return; }
      this.o.id = id; this.save(); grid.querySelectorAll('.ss-card').forEach((x) => x.classList.toggle('active', x === card)); this.syncCtrl(); this.updatePending(true);
      if (this.ed.tool !== 'stamp') this.ed.setTool('stamp');
    };
  }
  queueThumb(card) { this.thumbQ.push(card); if (!this.thumbT) this.thumbT = setTimeout(() => this.drainThumbs(), 0); }
  drainThumbs() {
    this.thumbT = 0; const t0 = performance.now();
    while (this.thumbQ.length && performance.now() - t0 < 14) { const card = this.thumbQ.shift(); if (!card.isConnected) continue; const c = card.querySelector('canvas'), src = stampCanvas(card.dataset.id, 112); if (src) { const x = c.getContext('2d'); x.clearRect(0, 0, 112, 112); x.drawImage(src, (112 - src.width) / 2, (112 - src.height) / 2); } }
    if (this.thumbQ.length) this.thumbT = setTimeout(() => this.drainThumbs(), 16);
  }
  syncCtrl() {
    if (this.el.hidden) return;
    const o = this.o;
    $('#ss-mode').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === o.mode));
    $('#ss-place').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === (o.scatter ? 'scatter' : 'tap')));
    $('#ss-fx').classList.toggle('on', o.flipX); $('#ss-fy').classList.toggle('on', o.flipY); $('#ss-pr').classList.toggle('on', o.pressure);
    const sl = $('#ss-sliders'); sl.innerHTML = '';
    const maxS = Math.max(64, Math.min(4096, Math.max(this.e.doc?.w || 2048, this.e.doc?.h || 2048)));
    const defs = [['size', 'Size', 16, maxS, 1, fmt.px], ['opacity', 'Opacity', 1, 100, 1, fmt.pct100], ['rot', 'Rotation', -180, 180, 1, (v) => `${Math.round(v)}°`], ['random', 'Randomness', 0, 1, .01, fmt.pct]];
    if (o.scatter) defs.push(['spacing', 'Spacing', .1, 3, .01, fmt.pct]);
    for (const [k, label, min, max, step, format] of defs) { const d = document.createElement('div'); sl.append(d); new Slider(d, { label, min, max, step, value: o[k], format, oninput: (v) => { o[k] = v; if (k !== 'random' && k !== 'spacing') this.updatePending(); }, onchange: () => this.save() }); }
    const pv = $('#ss-prev'), x = pv.getContext('2d'), src = stampVariant(o.id, o.mode, this.ed.palette?.rgb || [0, 0, 0], STAMP_SIZE);
    x.clearRect(0, 0, 160, 160);
    if (src) { x.save(); x.translate(80, 80); x.rotate(o.rot * Math.PI / 180); x.scale(o.flipX ? -1 : 1, o.flipY ? -1 : 1); const k = 140 / Math.max(src.width, src.height); x.globalAlpha = o.opacity / 100; x.drawImage(src, -src.width * k / 2, -src.height * k / 2, src.width * k, src.height * k); x.restore(); }
  }

  // ---------- GPU textures ----------
  texFor(id, mode) {
    const rgb = this.ed.palette?.rgb || [0, 0, 0], key = `${id}|${mode}|${mode === 'color' ? '' : rgb.join(',')}`;
    if (this._tex?.key === key) return this._tex;
    const c = stampVariant(id, mode, rgb, STAMP_SIZE); if (!c) return null;
    const g = this.e.g; if (this._tex) g.free(this._tex.t);
    const t = g.target(c.width, c.height); g.writeImage(t, c);
    this._tex = { key, t, w: c.width, h: c.height }; return this._tex;
  }
  // stamp px -> clip matrix for the document (see gl.js fitMat convention)
  mat(T, s) {
    const d = this.e.doc, k = s.size / Math.max(T.w, T.h), c = Math.cos(s.rot), n = Math.sin(s.rot), fx = s.flipX ? -1 : 1, fy = s.flipY ? -1 : 1;
    const a = c * k * fx, b = n * k * fx, cc = -n * k * fy, dd = c * k * fy, e = s.x - a * T.w / 2 - cc * T.h / 2, f = s.y - b * T.w / 2 - dd * T.h / 2;
    return { m: new Float32Array([2 * a / d.w, 2 * b / d.h, 0, 2 * cc / d.w, 2 * dd / d.h, 0, 2 * e / d.w - 1, 2 * f / d.h - 1, 1]), a, b, cc, dd, e, f };
  }
  corners(T, s) { const { a, b, cc, dd, e, f } = this.mat(T, s); return [[0, 0], [T.w, 0], [T.w, T.h], [0, T.h]].map(([u, v]) => [a * u + cc * v + e, b * u + dd * v + f]); }
  rectOf(pts) { const d = this.e.doc, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 2), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 2), x1 = Math.min(d.w, Math.ceil(Math.max(...xs)) + 2), y1 = Math.min(d.h, Math.ceil(Math.max(...ys)) + 2); return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null; }

  // ---------- tool input (doc coords) ----------
  down(d, pt) {
    const o = this.o, l = this.e.layer; if (!l || !getStamp(o.id)) { toast('Pick a stamp in Stamp Studio'); this.open(); return false; }
    this.e.wet?.dryNow();
    const p = pt?.p ?? .6, pf = o.pressure ? .35 + .65 * p : 1;
    if (this.pending) {
      const hit = this.hit(d);
      if (hit) { const s = this.pending; this.drag = { mode: hit, d0: d, s0: { ...s }, a0: Math.atan2(d.y - s.y, d.x - s.x), r0: Math.hypot(d.x - s.x, d.y - s.y) || 1 }; return true; }
      this.commit();
    }
    if (o.scatter) { this.beginScatter(d, pf); return true; }
    const T = this.texFor(o.id, o.mode); if (!T) return false;
    this.pending = { id: o.id, mode: o.mode, x: d.x, y: d.y, size: o.size * pf, rot: o.rot * Math.PI / 180, flipX: o.flipX, flipY: o.flipY, opacity: o.opacity / 100 * (o.pressure ? .5 + .5 * p : 1), layerId: l.id };
    this.drag = { mode: 'move', d0: d, s0: { ...this.pending } };
    this.updatePending(); this.bar.hidden = false; return true;
  }
  move(d, pt) {
    if (this.scat) { this.scatterTo(d, pt?.p ?? .6); return; }
    const g = this.drag, s = this.pending; if (!g || !s) return;
    if (g.mode === 'move') { s.x = g.s0.x + d.x - g.d0.x; s.y = g.s0.y + d.y - g.d0.y; }
    else { const r1 = Math.hypot(d.x - s.x, d.y - s.y); s.size = Math.max(8, g.s0.size * r1 / g.r0); let rot = g.s0.rot + Math.atan2(d.y - s.y, d.x - s.x) - g.a0; const snap = Math.round(rot / (Math.PI / 4)) * Math.PI / 4; if (Math.abs(rot - snap) < .04) rot = snap; s.rot = rot; }
    this.updatePending();
  }
  up() { if (this.scat) this.endScatter(); this.drag = null; }
  cancel() { if (this.scat) this.endScatter(); this.drag = null; }

  hit(d) {
    const s = this.pending, T = this._tex; if (!s || !T) return null;
    const cs = this.corners(T, s).map(([x, y]) => this.e.docToScreen(x, y)), [sx, sy] = this.e.docToScreen(d.x, d.y);
    if (cs.some(([x, y]) => Math.hypot(x - sx, y - sy) < 30)) return 'corner';
    const { a, b, cc, dd, e, f } = this.mat(T, s), det = a * dd - b * cc, X = d.x - e, Y = d.y - f, u = (dd * X - cc * Y) / det, v = (-b * X + a * Y) / det;
    return u >= 0 && v >= 0 && u <= T.w && v <= T.h ? 'move' : null;
  }

  // ---------- tap placement (editable until committed) ----------
  updatePending(reTex = false) {
    const s = this.pending; if (!s) { this.syncCtrl(); return; }
    if (reTex) { s.id = this.o.id; s.mode = this.o.mode; }
    else if (s.mode !== this.o.mode) s.mode = this.o.mode;
    const T = this.texFor(s.id, s.mode); if (!T) return;
    this.e.floating = { tex: T.t, mat: this.mat(T, s).m, opacity: s.opacity };
    this.e.dirty(); this.ed.drawGuides();
  }
  commit() {
    const s = this.pending; if (!s) return; this.pending = null; this.bar.hidden = true; this.e.floating = null;
    const e = this.e, g = e.g, l = e.layerById(s.layerId), T = this.texFor(s.id, s.mode);
    if (l && T) {
      const rect = this.rectOf(this.corners(T, s));
      if (rect) { const before = g.read(l.t, ...rect); g.draw(l.t, T.t, this.mat(T, s).m, { blend: true, opacity: s.opacity }); const after = g.read(l.t, ...rect); e._pushPixels(l.id, rect, before, after, 'stamp'); e.onChange([l.id]); }
    }
    e.dirty(); this.ed.drawGuides();
  }
  discard() { if (!this.pending) return; this.pending = null; this.bar.hidden = true; this.e.floating = null; this.e.dirty(); this.ed.drawGuides(); }

  drawOverlay(ctx) {
    const s = this.pending, T = this._tex; if (!s || !T) return;
    const cs = this.corners(T, s).map(([x, y]) => this.e.docToScreen(x, y));
    ctx.beginPath(); cs.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    ctx.setLineDash([6, 5]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#D4F25A'; ctx.stroke(); ctx.setLineDash([]);
    for (const [x, y] of cs) { ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#D4F25A'; ctx.stroke(); }
  }

  // ---------- scatter ----------
  beginScatter(d, pf) {
    const e = this.e, g = e.g, dd = e.doc, l = e.layer, o = this.o;
    const T = this.texFor(o.id, o.mode); if (!T) return;
    if (!e.backup || e.backup.w !== dd.w || e.backup.h !== dd.h) { g.free(e.backup); e.backup = g.target(dd.w, dd.h); }
    g.copy(e.backup, l.t);
    this.scat = { layerId: l.id, last: null, travel: 0, box: null, seed: (Math.random() * 1e9) | 0 };
    this.scatterTo(d, pf, true);
  }
  scatterTo(d, p, first = false) {
    const sc = this.scat, o = this.o, e = this.e, l = e.layerById(sc.layerId), T = this._tex; if (!l || !T) return;
    const pf = o.pressure ? .35 + .65 * p : 1, step = Math.max(4, o.size * pf * o.spacing);
    const place = (x, y) => {
      const R = o.random, rnd = () => { sc.seed = (sc.seed * 1664525 + 1013904223) >>> 0; return sc.seed / 4294967296; };
      const size = o.size * pf * (1 - R * .55 * rnd()), off = R * size * .6;
      const s = { x: x + (rnd() - .5) * off * 2, y: y + (rnd() - .5) * off * 2, size, rot: o.rot * Math.PI / 180 + (rnd() - .5) * R * TAU2, flipX: o.flipX !== (R > .5 && rnd() < .5), flipY: o.flipY };
      const op = o.opacity / 100 * (o.pressure ? .5 + .5 * p : 1) * (1 - R * .4 * rnd());
      e.g.draw(l.t, T.t, this.mat(T, s).m, { blend: true, opacity: op });
      const r = this.rectOf(this.corners(T, s)); if (r) sc.box = sc.box ? [Math.min(sc.box[0], r[0]), Math.min(sc.box[1], r[1]), Math.max(sc.box[2], r[0] + r[2]), Math.max(sc.box[3], r[1] + r[3])] : [r[0], r[1], r[0] + r[2], r[1] + r[3]];
    };
    if (first || !sc.last) { place(d.x, d.y); sc.last = { x: d.x, y: d.y }; e.dirty(); return; }
    let dx = d.x - sc.last.x, dy = d.y - sc.last.y, dist = Math.hypot(dx, dy);
    while (dist >= step) { const k = step / dist; sc.last = { x: sc.last.x + dx * k, y: sc.last.y + dy * k }; place(sc.last.x, sc.last.y); dx = d.x - sc.last.x; dy = d.y - sc.last.y; dist = Math.hypot(dx, dy); }
    e.dirty();
  }
  endScatter() {
    const sc = this.scat; this.scat = null; if (!sc?.box) return;
    const e = this.e, l = e.layerById(sc.layerId); if (!l) return;
    const r = [sc.box[0], sc.box[1], sc.box[2] - sc.box[0], sc.box[3] - sc.box[1]];
    e._pushPixels(l.id, r, e.g.read(e.backup, ...r), e.g.read(l.t, ...r), 'stamps'); e.onChange([l.id]);
  }

  // ---------- your own stamps ----------
  async loadCustom() {
    const list = await store.get('customStamps', []);
    for (const rec of list) { try { addCustom({ id: rec.id, name: rec.name, src: rec.src, canvas: await this.canvasFromBlob(rec.blob) }); } catch (err) { console.warn('stamp failed to load', err); } }
  }
  async canvasFromBlob(blob) { const b = await createImageBitmap(blob); const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); b.close?.(); return c; }
  async saveCustom(name, canvas, src) {
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png')), id = `my-${uid()}`;
    const list = await store.get('customStamps', []); list.unshift({ id, name: name.slice(0, 32), blob, src, created: Date.now() }); await store.set('customStamps', list);
    addCustom({ id, name: name.slice(0, 32), src, canvas }); return id;
  }
  async deleteCustom(id) {
    const s = getStamp(id); if (!s?.canvas) return;
    const ok = await modal(`<h2>Delete “${esc(s.name)}”?</h2><p>This removes the stamp from Stamp Studio. Artwork you already stamped is not affected.</p><div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary danger" data-close="yes">Delete</button></div>`);
    if (ok !== 'yes') return;
    await store.set('customStamps', (await store.get('customStamps', [])).filter((r) => r.id !== id)); removeCustom(id); this.favs.delete(id);
    if (this.o.id === id) this.o.id = STAMP_DEFAULT.id; this.renderGrid(); this.syncCtrl();
  }
  fitCanvas(img, w, h) { const k = Math.min(1, MAXSIDE / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); return c; }
  trim(c) { // crop transparent borders
    const x = c.getContext('2d'), { width: W, height: H } = c, d = x.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) if (d[(y * W + X) * 4 + 3] > 6) { if (X < x0) x0 = X; if (X > x1) x1 = X; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null; const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').drawImage(c, -x0, -y0); return o;
  }

  async createFromArtwork() {
    const e = this.e, l = e.layer; if (!l) return;
    const img = e.layerImageData(l), c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').putImageData(img, 0, 0);
    if (this.ed.sel?.active && e.sel) { // keep only the selected area
      const m = e.g.read(e.sel), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height); for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] * m[i] / 255; x.putImageData(d, 0, 0);
    }
    const t = this.trim(c); if (!t) return toast(this.ed.sel?.active ? 'Nothing is drawn inside the selection' : 'This layer is empty');
    const name = await modal(`<h2>New stamp</h2><p>Made from ${this.ed.sel?.active ? 'the selection' : `“${esc(l.name)}”`} (${t.width}×${t.height}).</p><label class="f">Name</label><input id="ss-nm" value="${esc(l.name)} stamp" maxlength="32"><div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" id="ss-ok">Save stamp</button></div>`,
      (box, close) => { box.querySelector('#ss-ok').onclick = () => close(box.querySelector('#ss-nm').value.trim() || 'My stamp'); });
    if (!name) return;
    const id = await this.saveCustom(name, this.fitCanvas(t, t.width, t.height), 'artwork');
    this.o.id = id; this.save(); this.cat = 'My Stamps'; this.query = ''; this.open(); toast('Stamp saved to My Stamps', 1400);
  }

  async importFiles(files) {
    let n = 0; const notes = [];
    for (const f of files) {
      const lower = f.name.toLowerCase(), base = f.name.replace(/\.\w+$/, '');
      try {
        if (lower.endsWith('.abr')) {
          const parsed = parseABR(await f.arrayBuffer()); let k = 0;
          for (const b of parsed.brushes) {
            if (!b.tip) { notes.push(`${b.name}: ${b.failed || 'no tip image (computed brush)'}`); continue; }
            const c = document.createElement('canvas'); c.width = b.tip.w; c.height = b.tip.h; const x = c.getContext('2d'), im = x.createImageData(b.tip.w, b.tip.h);
            for (let i = 0; i < b.tip.px.length; i++) { im.data[i * 4 + 3] = b.tip.px[i]; } x.putImageData(im, 0, 0); // black ink, alpha = tip
            const t = this.trim(c); if (!t) continue; await this.saveCustom(b.name || `${base} ${++k}`, this.fitCanvas(t, t.width, t.height), 'abr'); n++;
          }
        } else if (lower.endsWith('.svg') || f.type === 'image/svg+xml') {
          const url = URL.createObjectURL(f), img = new Image(); img.decoding = 'async';
          await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('SVG could not be read')); img.src = url; });
          const w = img.naturalWidth || 512, h = img.naturalHeight || 512, k = MAXSIDE / Math.max(w, h);
          const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
          const t = this.trim(c); if (t) { await this.saveCustom(base, t, 'svg'); n++; }
        } else {
          const b = await decodeImage(f, { maxSide: 4096 }), c = this.fitCanvas(b, b.width, b.height); b.close?.();
          const t = this.trim(c) || c; await this.saveCustom(base, t, 'png'); n++;
        }
      } catch (err) { console.error(err); notes.push(`${f.name}: ${err.message}`); }
    }
    if (n) { toast(`Imported ${n} stamp${n > 1 ? 's' : ''}`, 1400); this.cat = 'My Stamps'; this.query = ''; this.open(); }
    if (notes.length) modal(`<h2>Stamp import</h2><p>${n} imported.</p><div class="abr-report" data-scroll>${notes.map((t) => `<div class="abr-row bad"><small>${esc(t)}</small></div>`).join('')}</div><div class="actions"><button class="btn-primary" data-close>OK</button></div>`);
  }
}
const TAU2 = Math.PI * 2;
