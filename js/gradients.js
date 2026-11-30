// Color Studio gradients: build multi-stop gradients (with transparent stops), save them, then
// • Gradient fill — drag on the canvas for a linear or radial fill (respects selection and alpha lock)
// • Gradient map — recolour the current layer by brightness (respects selection). Both are undoable.
import { $, toast, esc } from './ui.js';
import { store } from './store.js';
import { rgbToHex } from './color.js';

const P = (p, hex, a = 1) => ({ p, c: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), a });
export const GRADIENT_PRESETS = [
  { name: 'Sunset', stops: [P(0, '#2B1055'), P(.45, '#D53369'), P(1, '#FFC371')] },
  { name: 'Ocean', stops: [P(0, '#03122B'), P(.5, '#0E6BA8'), P(1, '#A6E1FA')] },
  { name: 'Lime', stops: [P(0, '#0B0B0C'), P(.6, '#5C7A1E'), P(1, '#D4F25A')] },
  { name: 'Ember', stops: [P(0, '#140000'), P(.4, '#9E1B1B'), P(.75, '#F28C28'), P(1, '#FFF1B8')] },
  { name: 'Mono', stops: [P(0, '#000000'), P(1, '#FFFFFF')] },
  { name: 'Fade', stops: [P(0, '#000000', 1), P(1, '#000000', 0)] },
];
const clone = (g) => ({ name: g.name, stops: g.stops.map((s) => ({ p: s.p, c: [...s.c], a: s.a })) });
const css = (s) => `rgba(${s.c.join(',')},${s.a})`;

export function lut(stops) { // 256 x [r,g,b,a 0..255]
  const st = [...stops].sort((a, b) => a.p - b.p), out = new Uint8Array(1024);
  for (let i = 0; i < 256; i++) {
    const t = i / 255; let k = 0; while (k < st.length - 2 && t > st[k + 1].p) k++;
    const A = st[k], B = st[Math.min(k + 1, st.length - 1)], u = B.p > A.p ? Math.max(0, Math.min(1, (t - A.p) / (B.p - A.p))) : (t >= B.p ? 1 : 0);
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(A.c[c] + (B.c[c] - A.c[c]) * u);
    out[i * 4 + 3] = Math.round((A.a + (B.a - A.a) * u) * 255);
  }
  return out;
}

export class Gradients {
  constructor(ed) {
    this.ed = ed; this.cur = clone(GRADIENT_PRESETS[0]); this.sel = 0; this.type = 'linear'; this.saved = [];
    store.get('gradients', []).then((g) => { this.saved = g; });
  }
  get e() { return this.ed.engine; }

  // ---------- Color Studio section ----------
  mount(box) {
    if (!box) return;
    this.box = box;
    box.innerHTML = `
      <div class="gr-bar"><canvas id="gr-cv"></canvas><div class="gr-stops" id="gr-stops"></div></div>
      <div class="cs-actions"><button id="gr-use">Use current color</button><button id="gr-clear">Transparent</button><button id="gr-del">Delete stop</button><button id="gr-rev">Reverse</button></div>
      <div class="seg cs-seg" id="gr-type"><button data-t="linear">Linear</button><button data-t="radial">Radial</button></div>
      <div class="cs-actions"><button id="gr-fill" class="primary">Gradient fill</button><button id="gr-map" class="primary">Gradient map</button><button id="gr-save">Save</button></div>
      <div class="gr-list" id="gr-list"></div>`;
    const cv = box.querySelector('#gr-cv'), stopsEl = box.querySelector('#gr-stops');
    // Tap the bar to add a stop with the current color
    cv.onclick = (ev) => { const r = cv.getBoundingClientRect(), p = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); this.cur.stops.push({ p, c: [...this.ed.palette.rgb], a: 1 }); this.sel = this.cur.stops.length - 1; this.draw(); };
    stopsEl.addEventListener('pointerdown', (ev) => {
      const h = ev.target.closest('[data-s]'); if (!h) return;
      ev.preventDefault(); this.sel = +h.dataset.s; this.draw();
      const r = stopsEl.getBoundingClientRect(), id = ev.pointerId;
      try { stopsEl.setPointerCapture(id); } catch { /* synthetic */ }
      const mv = (e2) => { if (e2.pointerId !== id) return; this.cur.stops[this.sel].p = Math.max(0, Math.min(1, (e2.clientX - r.left) / r.width)); this.draw(); };
      const up = (e2) => { if (e2.pointerId !== id) return; stopsEl.removeEventListener('pointermove', mv); stopsEl.removeEventListener('pointerup', up); stopsEl.removeEventListener('pointercancel', up); };
      stopsEl.addEventListener('pointermove', mv); stopsEl.addEventListener('pointerup', up); stopsEl.addEventListener('pointercancel', up);
    });
    const s = () => this.cur.stops[this.sel];
    box.querySelector('#gr-use').onclick = () => { if (s()) { s().c = [...this.ed.palette.rgb]; s().a = 1; this.draw(); } };
    box.querySelector('#gr-clear').onclick = () => { if (s()) { s().a = s().a > 0 ? 0 : 1; this.draw(); } };
    box.querySelector('#gr-del').onclick = () => { if (this.cur.stops.length <= 2) return toast('A gradient needs 2 stops'); this.cur.stops.splice(this.sel, 1); this.sel = 0; this.draw(); };
    box.querySelector('#gr-rev').onclick = () => { this.cur.stops.forEach((x) => { x.p = 1 - x.p; }); this.draw(); };
    box.querySelector('#gr-type').onclick = (ev) => { const b = ev.target.closest('[data-t]'); if (b) { this.type = b.dataset.t; this.draw(); } };
    box.querySelector('#gr-fill').onclick = () => this.startFill();
    box.querySelector('#gr-map').onclick = () => this.applyMap();
    box.querySelector('#gr-save').onclick = async () => {
      const { promptText } = await import('./editor.js');
      const n = await promptText('Gradient name', `Gradient ${this.saved.length + 1}`); if (!n) return;
      this.saved.push({ ...clone(this.cur), name: n }); await store.set('gradients', this.saved); toast(`Saved “${n}”`); this.draw();
    };
    box.querySelector('#gr-list').onclick = async (ev) => {
      const del = ev.target.closest('[data-del]');
      if (del) { this.saved.splice(+del.dataset.del, 1); await store.set('gradients', this.saved); this.draw(); return; }
      const b = ev.target.closest('[data-g]'); if (!b) return;
      const [kind, i] = b.dataset.g.split(':'); this.cur = clone((kind === 'p' ? GRADIENT_PRESETS : this.saved)[+i]); this.sel = 0; this.draw();
    };
    this.draw();
  }

  draw() {
    const box = this.box; if (!box?.isConnected) return;
    const cv = box.querySelector('#gr-cv'), w = cv.clientWidth || 280, dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = w * dpr; cv.height = 28 * dpr;
    const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, cv.width, 0);
    for (const s of [...this.cur.stops].sort((a, b) => a.p - b.p)) g.addColorStop(s.p, css(s));
    x.fillStyle = g; x.fillRect(0, 0, cv.width, cv.height);
    box.querySelector('#gr-stops').innerHTML = this.cur.stops.map((s, i) => `<i data-s="${i}" class="${i === this.sel ? 'on' : ''}${s.a === 0 ? ' clear' : ''}" style="left:${s.p * 100}%;--c:${rgbToHex(s.c)}"></i>`).join('');
    box.querySelectorAll('#gr-type [data-t]').forEach((b) => b.classList.toggle('active', b.dataset.t === this.type));
    const sw = (gr, key, delIdx) => `<button class="gr-sw" data-g="${key}" title="${esc(gr.name)}" style="background:linear-gradient(90deg,${[...gr.stops].sort((a, b) => a.p - b.p).map((s) => `${css(s)} ${Math.round(s.p * 100)}%`).join(',')})"><span>${esc(gr.name)}</span>${delIdx !== undefined ? `<b data-del="${delIdx}">×</b>` : ''}</button>`;
    box.querySelector('#gr-list').innerHTML = GRADIENT_PRESETS.map((g2, i) => sw(g2, `p:${i}`)).join('') + this.saved.map((g2, i) => sw(g2, `s:${i}`, i)).join('');
  }

  // ---------- Gradient fill (drag on canvas) ----------
  startFill() {
    if (!this.e.layer || this.e.layer.locked) return toast('Layer is locked');
    this.ed.studio?.close(); this.ed.gradFill = true;
    toast(`Drag on the canvas to place the ${this.type} gradient`, 2200);
  }
  begin(d) {
    const e = this.e, g = e.g, l = e.layer, { w, h } = e.doc;
    e.wet?.dryNow();
    const orig = g.target(w, h); g.copy(orig, l.t);
    this.fill = { l, a: d, b: d, before: g.read(l.t), orig, tex: g.target(w, h), cv: new OffscreenCanvas(w, h), t: 0 };
  }
  move(d) {
    const f = this.fill; if (!f) return;
    f.b = d;
    if (!f.t) f.t = setTimeout(() => { f.t = 0; if (this.fill === f) this.render(); }, 16);
  }
  render() {
    const f = this.fill, e = this.e, g = e.g, x = f.cv.getContext('2d'), { a, b } = f;
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const gr = this.type === 'radial' ? x.createRadialGradient(a.x, a.y, 0, a.x, a.y, L) : x.createLinearGradient(a.x, a.y, b.x, b.y);
    for (const s of [...this.cur.stops].sort((p, q) => p.p - q.p)) gr.addColorStop(s.p, css(s));
    x.clearRect(0, 0, f.cv.width, f.cv.height); x.fillStyle = gr; x.fillRect(0, 0, f.cv.width, f.cv.height);
    g.writeImage(f.tex, f.cv);
    g.composite(e.work, f.tex, f.orig, 1, 0, f.l.alphaLock ? f.orig : null, e.sel || null);
    g.copy(f.l.t, e.work); e.dirty();
  }
  end() {
    const f = this.fill; if (!f) return;
    clearTimeout(f.t); this.fill = null; this.ed.gradFill = false;
    const e = this.e, g = e.g, { w, h } = e.doc;
    if (Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y) * e.view.zoom < 4) { g.write(f.l.t, f.before); toast('Drag further to place a gradient'); }
    else {
      this.fill = f; this.render(); this.fill = null;
      e._pushPixels(f.l.id, [0, 0, w, h], f.before, g.read(f.l.t), 'gradient');
      e.onChange([f.l.id]);
    }
    g.free(f.orig); g.free(f.tex); e.dirty();
  }
  cancel() { const f = this.fill; if (!f) return; clearTimeout(f.t); this.e.g.write(f.l.t, f.before); this.e.g.free(f.orig); this.e.g.free(f.tex); this.fill = null; this.ed.gradFill = false; this.e.dirty(); }

  // ---------- Gradient map (recolour current layer by brightness) ----------
  applyMap() {
    const e = this.e, g = e.g, l = e.layer, { w, h } = e.doc;
    if (!l || l.locked) return toast('Layer is locked');
    e.wet?.dryNow();
    const before = g.read(l.t), out = new Uint8Array(before), T = lut(this.cur.stops), sel = e.sel ? g.read(e.sel) : null;
    let n = 0;
    for (let i = 0; i < out.length; i += 4) {
      const A = out[i + 3]; if (!A) continue;
      const k = sel ? sel[i + 3] / 255 : 1; if (!k) continue;
      const r = out[i] * 255 / A, gg = out[i + 1] * 255 / A, b = out[i + 2] * 255 / A;
      const j = Math.min(255, Math.round(.2126 * r + .7152 * gg + .0722 * b)) * 4;
      for (let c = 0; c < 3; c++) { const o = [r, gg, b][c], v = o + (T[j + c] - o) * k; out[i + c] = Math.round(v * A / 255); }
      n++;
    }
    if (!n) return toast('This layer is empty');
    g.write(l.t, out);
    e._pushPixels(l.id, [0, 0, w, h], before, out, 'gradient map');
    e.dirty(); e.onChange([l.id]); toast(`Gradient map: ${this.cur.name || 'custom'}`, 1200);
  }
}
