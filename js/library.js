// Brush Library (two columns: categories | brushes with live stroke previews)
// and Brush Settings sheet (every parameter, live preview, reset).

import { allCategories, brushesIn, getBrush, setParam, overridesOf, resetBrush, isBundled, BRUSH_REV, IMPORTED, CATEGORIES, BRUSHES, bezierY } from './brushes.js';
import { importBrushFile, deleteCustomBrush, saveCustomBrushDef, duplicateBrush, exportBrush } from './brushset.js';
import { PACK_ICONS } from './brushpacks.js';
import { Slider, fmt } from './slider.js';
import { store } from './store.js';
import { $, toast, modal, esc } from './ui.js';

export const CAT_ICON = {
  Sketch: 'c-sketch', Inking: 'c-ink', Painting: 'c-paint', Textures: 'c-texture', Effects: 'c-effect',
  Calligraphy: 'c-callig', Airbrush: 'c-air', Charcoal: 'c-charcoal', Nature: 'c-nature', Imported: 'c-import',
};

Object.assign(CAT_ICON, PACK_ICONS);

const SPEC = [
  ['Stroke', [
    ['spacing', 'Spacing', .01, 1.5, .01, fmt.pct], ['smoothing', 'StreamLine', 0, 1, .01, fmt.pct],
    ['taper', 'Taper', 0, 1, .01, fmt.pct], ['scatter', 'Scatter', 0, 3, .01, fmt.pct], ['count', 'Dab count', 1, 12, 1, fmt.int],
  ]],
  ['Shape', [
    ['roundness', 'Roundness', .05, 1, .01, fmt.pct], ['angle', 'Angle', 0, Math.PI, .01, fmt.deg],
    ['angleJitter', 'Rotation jitter', 0, 2, .01, fmt.pct], ['sizeJitter', 'Size jitter', 0, 1, .01, fmt.pct],
    ['opacityJitter', 'Opacity jitter', 0, 1, .01, fmt.pct], ['hardness', 'Hardness', 0, 1, .01, fmt.pct],
  ]],
  ['Grain', [['grain', 'Grain depth', 0, 1, .01, fmt.pct], ['grainScale', 'Grain scale', .5, 20, .1, fmt.x], ['tooth', 'Paper tooth (pressure fills grain)', 0, 1, .01, fmt.pct], ['graphite', 'Graphite darkness (lead grade, 0 = off)', 0, 1, .01, fmt.pct], ['speckle', 'Graphite flakes', 0, 1, .01, fmt.pct]]],
  ['Apple Pencil', [
    ['pressureSize', 'Pressure → size', 0, 1, .01, fmt.pct], ['pressureOpacity', 'Pressure → opacity', 0, 1, .01, fmt.pct],
    ['tiltSize', 'Tilt → size', 0, 3, .01, fmt.pct], ['tiltOpacity', 'Tilt → opacity', 0, 1, .01, fmt.pct],
    ['tiltRound', 'Tilt → side shading', 0, 1, .01, fmt.pct],
  ]],
  ['Dynamics', [
    ['velocitySize', 'Speed → thinner', -1, 1, .01, fmt.pct], ['velocityOpacity', 'Speed → lighter', 0, 1, .01, fmt.pct],
    ['hueJitter', 'Hue jitter (per stroke)', 0, 1, .01, fmt.pct], ['satJitter', 'Saturation jitter', 0, 1, .01, fmt.pct], ['briJitter', 'Brightness jitter', 0, 1, .01, fmt.pct],
  ]],
  ['Watercolor', [
    ['wcWater', 'Water amount', 0, 1, .01, fmt.pct], ['wcPigment', 'Pigment concentration', 0, 1, .01, fmt.pct],
    ['wcWet', 'Wetness (drying time)', 0, 1, .01, fmt.pct], ['wcBlend', 'Blending (wet-on-wet)', 0, 1, .01, fmt.pct],
    ['wcDiffuse', 'Colour diffusion', 0, 1, .01, fmt.pct], ['wcGran', 'Granulation', 0, 1, .01, fmt.pct],
    ['wcEdge', 'Edge darkening', 0, 1, .01, fmt.pct], ['wcRough', 'Edge roughness', 0, 1, .01, fmt.pct],
    ['wcAbsorb', 'Paper absorption', 0, 1, .01, fmt.pct], ['wcDry', 'Dry brush', 0, 1, .01, fmt.pct],
    ['wcBloom', 'Blooms & backruns', 0, 1, .01, fmt.pct], ['wcGlaze', 'Glaze (subtractive mix)', 0, 1, .01, fmt.pct],
    ['wcLift', 'Lift dry paint', 0, 1, .01, fmt.pct], ['wcBleed', 'Bleeding (into dry paper)', 0, 1, .01, fmt.pct], ['wcLoad', 'Brush runs dry (load)', 0, 1, .01, fmt.pct], ['wcOpaque', 'Body (opaque pigment)', 0, 1, .01, fmt.pct],
  ]],
  ['Wet paint', [['wetMix', 'Wet mix (picks up colour)', 0, 1, .01, fmt.pct], ['paintLoad', 'Paint load', .05, 1, .01, fmt.pct]]],
  ['Properties', [['minSize', 'Min size', .5, 50, .5, fmt.px], ['maxSize', 'Max size', 2, 600, 1, fmt.px], ['flowMul', 'Flow limit', .05, 1, .01, fmt.pct]]],
];
const DUAL_TIPS = [[null, 'Off'], ['chalk', 'Chalk'], ['sponge', 'Sponge'], ['splatter', 'Splatter'], ['dry', 'Dry'], ['bristle', 'Bristle'], ['speck', 'Speck'], ['hatch', 'Hatch'], ['cloud', 'Cloud']];
const CHOICES = [
  ['angleMode', 'Dab angle', [['fixed', 'Fixed'], ['azimuth', 'Pencil'], ['direction', 'Stroke']]],
  ['buildup', 'Build-up', [['over', 'Wet'], ['max', 'Flat']]],
  ['blend', 'Paint', [['normal', 'Normal'], ['add', 'Glow']]],
];

export class BrushLibrary {
  constructor(editor) {
    this.ed = editor; this.engine = editor.engine;
    this.el = $('#brush-library'); this.sheet = $('#brush-settings');
    this.cache = new Map(); this.cat = null; this.query = ''; this.favs = new Set();
    store.get('favBrushes', []).then((f) => { this.favs = new Set(f); });
    $('#lib-search').addEventListener('input', (e) => { this.query = e.target.value.trim().toLowerCase(); this.render(); });
    $('#lib-close').onclick = () => this.close();
    $('#lib-import').onclick = () => $('#file-brush').click();
    $('#file-brush').addEventListener('change', (e) => this.import([...e.target.files]).finally(() => { e.target.value = ''; }));
    $('#bs-close').onclick = () => this.closeSettings();
    document.addEventListener('pointerdown', (e) => {
      if (!this.el.hidden && !this.el.contains(e.target) && !e.target.closest('#open-library, #brush-settings, #modal')) this.close();
    }, true);
  }

  // Cached stroke preview canvas for a brush (white on dark).
  thumb(brush, w = 300, h = 64) {
    const key = `${brush.id}|${BRUSH_REV.n}|${w}x${h}`;
    let c = this.cache.get(key);
    if (!c) {
      c = document.createElement('canvas'); c.width = w; c.height = h;
      const size = Math.min(h * .42, Math.max(2, brush.maxSize * .6)); // true relative size
      this.engine.previewBrush(c, brush, size, [.95, .95, .95], { dark: true });
      this.cache.set(key, c);
      if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value);
    }
    return c;
  }

  paint(target, brush) {
    const src = this.thumb(brush, target.width, target.height);
    const x = target.getContext('2d'); x.clearRect(0, 0, target.width, target.height); x.drawImage(src, 0, 0);
  }

  open(cat) {
    this.cat = cat || this.ed.currentBrush().cat;
    this.el.hidden = false; this.render();
  }
  close() { this.el.hidden = true; }

  render() {
    const cats = $('#lib-cats'), list = $('#lib-brushes');
    cats.innerHTML = '';
    for (const c of ['Favorites', ...allCategories()]) {
      const b = document.createElement('button'); b.classList.toggle('active', c === this.cat && !this.query);
      b.innerHTML = c === 'Favorites' ? '<span class="lib-star">★</span><span>Favorites</span>' : `<svg><use href="#${CAT_ICON[c] || 'c-import'}"/></svg><span>${c}</span>`;
      b.onclick = () => { this.cat = c; this.query = ''; $('#lib-search').value = ''; this.render(); };
      cats.append(b);
    }
    list.innerHTML = '';
    const cur = this.ed.currentBrush();
    const items = this.query ? BRUSHES.filter((x) => x.name.toLowerCase().includes(this.query) || x.cat.toLowerCase().includes(this.query))
      : this.cat === 'Favorites' ? BRUSHES.filter((x) => this.favs.has(x.id)) : brushesIn(this.cat);
    if (!items.length && (this.query || this.cat === 'Favorites')) list.innerHTML = `<p class="lib-empty">${this.query ? 'No brushes match.' : 'Tap ☆ on any brush to add it here.'}</p>`;
    if (!items.length) list.innerHTML = `<p class="lib-empty">Tap <b>+</b> to import .brushset, .brush or an image.</p>`;
    for (const br of items) {
      const card = document.createElement('button'); card.className = 'lib-card' + (br.id === cur.id ? ' active' : '');
      const c = document.createElement('canvas'); c.width = 300; c.height = 64;
      card.innerHTML = `<span class="lib-name">${esc(br.name)}${this.query ? ` <small>${esc(br.cat)}</small>` : ''}</span><span class="lib-fav ${this.favs.has(br.id) ? 'on' : ''}" role="button" aria-label="Favorite">${this.favs.has(br.id) ? '★' : '☆'}</span>`; card.prepend(c);
      card.querySelector('.lib-fav').onclick = (ev) => { ev.stopPropagation(); this.favs.has(br.id) ? this.favs.delete(br.id) : this.favs.add(br.id); store.set('favBrushes', [...this.favs]); this.render(); };
      card.onclick = () => {
        if (br.id === this.ed.currentBrush().id) { this.openSettings(br.id); return; }
        this.ed.selectBrush(br.id); this.render();
      };
      list.append(card);
      this.paint(c, br);
    }
  }

  async import(files) {
    if (!files.length) return;
    let n = 0; const reports = [];
    for (const f of files) {
      try { const got = await importBrushFile(f); n += got.length; if (got.report) reports.push(got.report); } catch (e) { console.error(e); toast(`${f.name}: ${e.message}`, 3000); }
    }
    if (reports.length) this.importReport(reports);
    if (n) { toast(`Imported ${n} brush${n > 1 ? 'es' : ''}`); this.cat = IMPORTED; this.ed.renderBrushPanel(); if (!this.el.hidden) this.render(); }
  }

  // Dual brush: pick a secondary tip; its stroke masks the primary stroke.
  dualSection(id, body) {
    const b = getBrush(id);
    if (b.wc || b.wetMix > 0) return; // wet media have their own engines
    const h = document.createElement('h3'); h.textContent = 'Dual brush'; body.append(h);
    const row = document.createElement('div'); row.className = 'bs-choice bs-dual';
    row.innerHTML = '<span>Secondary tip</span><div class="seg"></div>';
    for (const [v, l] of DUAL_TIPS) {
      const btn = document.createElement('button'); btn.textContent = l; btn.classList.toggle('active', (b.dualShape || null) === v);
      btn.onclick = () => { this.change('dualShape', v); this.openSettings(id); };
      row.querySelector('.seg').append(btn);
    }
    body.append(row);
    if (!b.dualShape) return;
    const mode = document.createElement('div'); mode.className = 'bs-choice';
    mode.innerHTML = '<span>Mode</span><div class="seg"></div>';
    for (const [v, l] of [['multiply', 'Multiply'], ['darken', 'Darken'], ['contrast', 'Contrast']]) {
      const btn = document.createElement('button'); btn.textContent = l; btn.classList.toggle('active', b.dualMode === v);
      btn.onclick = () => { this.change('dualMode', v); mode.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === btn)); };
      mode.querySelector('.seg').append(btn);
    }
    body.append(mode);
    for (const [key, label, min, max, step, format] of [['dualSize', 'Size (× main tip)', .1, 2, .01, fmt.x], ['dualSpacing', 'Spacing', .05, 2, .01, fmt.pct], ['dualScatter', 'Scatter', 0, 3, .01, fmt.pct], ['dualCount', 'Count', 1, 8, 1, fmt.int], ['dualRot', 'Rotation jitter', 0, 2, .01, fmt.pct]]) {
      const d = document.createElement('div'); body.append(d);
      new Slider(d, { label, min, max, step, value: b[key] ?? min, format, oninput: (v) => this.change(key, v) });
    }
  }

  // What an .abr import converted, what it skipped and why.
  importReport(reports) {
    const rows = reports.map((r) => `<h3>${esc(r.file)} <small>ABR v${esc(r.version)}</small></h3>` + (r.items.length ? r.items.map((it) =>
      `<div class="abr-row ${it.ok ? '' : 'bad'}"><b>${it.ok ? '✓' : '✕'} ${esc(it.name)}</b>${it.notes.length ? `<small>${it.ok ? 'Not converted: ' : ''}${it.notes.map(esc).join(' · ')}</small>` : '<small>Fully converted</small>'}</div>`).join('') : '<p>No brushes found in this file.</p>')).join('');
    modal(`<h2>Photoshop brush import</h2><div class="abr-report" data-scroll>${rows}</div><div class="actions"><button class="btn-primary" data-close>Done</button></div>`);
  }

  // ---------- settings sheet ----------
  openSettings(id) {
    const b = getBrush(id), body = $('#bs-body');
    this.editing = id;
    $('#bs-title').textContent = b.name;
    body.innerHTML = '';
    for (const [key, label, opts] of CHOICES) {
      const row = document.createElement('div'); row.className = 'bs-choice';
      row.innerHTML = `<span>${label}</span><div class="seg"></div>`;
      const seg = row.querySelector('.seg');
      for (const [v, l] of opts) {
        const btn = document.createElement('button'); btn.textContent = l; btn.classList.toggle('active', b[key] === v);
        btn.onclick = () => { this.change(key, v); seg.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === btn)); };
        seg.append(btn);
      }
      body.append(row);
    }
    for (const [title, params] of SPEC) {
      if (title === 'Grain' && !b.grainTex && !(b.grain > 0)) continue;
      if ((title === 'Watercolor') !== !!b.wc && (title === 'Watercolor' || title === 'Wet paint')) continue;
      const h = document.createElement('h3'); h.textContent = title; body.append(h);
      for (const [key, label, min, max, step, format] of params) {
        const d = document.createElement('div'); body.append(d);
        new Slider(d, { label, min, max, step, value: b[key] ?? min, format, oninput: (v) => this.change(key, v) });
      }
    }
    this.dualSection(id, body);
    const toggles = [['lift', 'Lift mode (erases, e.g. kneaded eraser)']];
    if (b.shape) toggles.push(['shapeInvert', 'Invert shape']);
    if (b.grainTex) toggles.push(['grainInvert', 'Invert grain']);
    for (const [key, label] of toggles) {
      const t = document.createElement('button'); t.className = 'bs-toggle check' + (b[key] ? ' on' : ''); t.textContent = label;
      t.onclick = () => { this.change(key, !getBrush(id)[key]); t.classList.toggle('on', !!getBrush(id)[key]); };
      body.append(t);
    }
    // Pressure curve editor (drag the two handles).
    { const h = document.createElement('h3'); h.textContent = 'Pressure curve'; body.append(h);
      const cv = document.createElement('canvas'); cv.className = 'pcurve'; cv.width = 480; cv.height = 300; body.append(cv);
      const reset = document.createElement('button'); reset.className = 'btn-secondary pc-reset'; reset.textContent = 'Linear'; body.append(reset);
      const draw = () => {
        const x = cv.getContext('2d'), W = cv.width, H = cv.height, c = getBrush(id).pCurve || [.33, .33, .67, .67];
        x.clearRect(0, 0, W, H); x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = 1;
        for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(W * i / 4, 0); x.lineTo(W * i / 4, H); x.moveTo(0, H * i / 4); x.lineTo(W, H * i / 4); x.stroke(); }
        x.beginPath(); for (let i = 0; i <= 60; i++) { const t = i / 60, y = bezierY(c, t); i ? x.lineTo(t * W, H - y * H) : x.moveTo(0, H - y * H); }
        x.strokeStyle = '#D4F25A'; x.lineWidth = 4; x.stroke();
        [[c[0], c[1]], [c[2], c[3]]].forEach(([px, py]) => { x.beginPath(); x.arc(px * W, H - py * H, 14, 0, 7); x.fillStyle = '#fff'; x.fill(); });
      };
      let drag = -1;
      const pos = (e) => { const r = cv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))]; };
      cv.onpointerdown = (e) => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch { /* */ } const c = getBrush(id).pCurve || [.33, .33, .67, .67], [x, y] = pos(e); drag = Math.hypot(x - c[0], y - c[1]) < Math.hypot(x - c[2], y - c[3]) ? 0 : 2; cv.onpointermove(e); };
      cv.onpointermove = (e) => { if (drag < 0) return; const c = [...(getBrush(id).pCurve || [.33, .33, .67, .67])], [x, y] = pos(e); c[drag] = x; c[drag + 1] = y; this.change('pCurve', c); draw(); };
      cv.onpointerup = cv.onpointercancel = () => { drag = -1; };
      reset.onclick = () => { this.change('pCurve', null); draw(); };
      draw(); }
    const foot = document.createElement('div'); foot.className = 'bs-foot';
    foot.innerHTML = (isBundled(id) ? '<button class="btn-secondary" id="bs-reset">Reset</button>' : '<button class="btn-secondary danger" id="bs-delete">Delete</button>')
      + '<button class="btn-secondary" id="bs-dup">Duplicate</button><button class="btn-secondary" id="bs-export">Export</button>';
    foot.querySelector('#bs-dup').onclick = async () => { const nb = await duplicateBrush(getBrush(id)); toast(`Created “${nb.name}”`); this.ed.selectBrush(nb.id); this.cat = nb.cat; this.render(); this.openSettings(nb.id); };
    foot.querySelector('#bs-export').onclick = () => exportBrush(getBrush(id)).catch((e) => toast(e.message));
    body.append(foot);
    foot.querySelector('#bs-reset')?.addEventListener('click', () => { resetBrush(id); this.persist(); this.openSettings(id); this.refresh(); });
    foot.querySelector('#bs-delete')?.addEventListener('click', async () => {
      const ok = await modal(`<h2>Delete “${esc(b.name)}”?</h2><p>Removes this imported brush from this iPad.</p><div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" data-close="yes">Delete</button></div>`);
      if (ok !== 'yes') return;
      await deleteCustomBrush(id); this.closeSettings();
      if (this.ed.currentBrush().id === id) this.ed.selectBrush('hb'); else this.ed.renderBrushPanel();
      this.render();
    });
    this.sheet.hidden = false;
    this.drawSheetPreview();
  }

  closeSettings() { this.sheet.hidden = true; this.editing = null; }

  change(key, v) {
    setParam(this.editing, key, v);
    cancelAnimationFrame(this._raf);
    this._raf = requestAnimationFrame(() => { this.drawSheetPreview(); this.refresh(); });
    clearTimeout(this._save); this._save = setTimeout(() => this.persist(), 400);
  }

  drawSheetPreview() {
    const b = getBrush(this.editing), c = $('#bs-preview');
    this.engine.previewBrush(c, b, Math.min(c.height * .4, Math.max(6, b.maxSize * .4)), [.95, .95, .95], { dark: true });
  }

  refresh() { this.ed.drawPreview(); this.ed.renderChips(); if (!this.el.hidden) this.render(); }

  async persist() {
    const id = this.editing; if (!id) return;
    if (isBundled(id)) {
      const all = await store.get('brushOverrides', {});
      const diff = overridesOf(id);
      if (diff && Object.keys(diff).length) all[id] = diff; else delete all[id];
      await store.set('brushOverrides', all);
    } else await saveCustomBrushDef(getBrush(id));
  }
}

export { CATEGORIES };
