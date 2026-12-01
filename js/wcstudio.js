// Watercolor Studio: one panel for the wet-media engine.
//  Paint   — watercolour brushes; water / pigment / bleeding / granulation / edge pooling / blooms / blending /
//            drying sliders; Beginner Assist (water balance, smooth blending, boundary lock).
//  Paper   — cold-press, hot-press, rough and cotton papers; wetness overlay; keep wet; drying speed; dry now.
//  Palette — a tube-pigment set with real properties (granulating, staining, opaque). It also has material
//            palettes mixed with the engine's own subtractive model, and palettes from reference images that
//            show the nearest two-pigment mix.
//  Guide   — guided shadow washes: base wash, dry, auto graded shadow wash on the side away from the light,
//            soften, lift highlights, value check.
// Everything runs locally.
import { $, toast, esc } from './ui.js';
import { rgbToHex, hexToRgb } from './color.js';
import { getBrush, setParam, overridesOf, isBundled, resetBrush, BRUSHES } from './brushes.js';
import { PAPERS, setPaperKind, paperKind } from './watercolor.js';
import { rgbToOklch, oklchToRgb } from './colorcoach.js';
import { extractPalette } from './colorstudio.js';
import { decodeImage } from './imageio.js';
import { Slider, fmt } from './slider.js';
import { store } from './store.js';

// ---------- pigments (generic pigment names; colours and behaviour are our own approximations) ----------
// gran = granulation, stain = staining (lifts less), opaque = body
export const PIGMENTS = [
  { id: 'hansa', name: 'Hansa Yellow Light', hex: '#f6dc2a', gran: 0, stain: .4, opaque: 0 },
  { id: 'gamboge', name: 'New Gamboge', hex: '#f1a51f', gran: 0, stain: .4, opaque: 0 },
  { id: 'ochre', name: 'Yellow Ochre', hex: '#c99a3e', gran: .35, stain: .1, opaque: .22 },
  { id: 'qgold', name: 'Quinacridone Gold', hex: '#c8861d', gran: 0, stain: .6, opaque: 0 },
  { id: 'scarlet', name: 'Pyrrole Scarlet', hex: '#e2432c', gran: 0, stain: .6, opaque: .05 },
  { id: 'rose', name: 'Permanent Rose', hex: '#e2497f', gran: 0, stain: .6, opaque: 0 },
  { id: 'magenta', name: 'Quinacridone Magenta', hex: '#a82c62', gran: 0, stain: .7, opaque: 0 },
  { id: 'sienna', name: 'Burnt Sienna', hex: '#a9532b', gran: .35, stain: .2, opaque: 0 },
  { id: 'umber', name: 'Burnt Umber', hex: '#6d4528', gran: .45, stain: .2, opaque: .05 },
  { id: 'ultra', name: 'French Ultramarine', hex: '#2f46b9', gran: .85, stain: .05, opaque: 0 },
  { id: 'cobalt', name: 'Cobalt Blue', hex: '#2f66c6', gran: .55, stain: .05, opaque: .05 },
  { id: 'cerulean', name: 'Cerulean Blue', hex: '#3c92ca', gran: .6, stain: .05, opaque: .2 },
  { id: 'phthaloB', name: 'Phthalo Blue', hex: '#114ca0', gran: 0, stain: .9, opaque: 0 },
  { id: 'phthaloG', name: 'Phthalo Green', hex: '#0f705c', gran: 0, stain: .9, opaque: 0 },
  { id: 'sap', name: 'Sap Green', hex: '#5d8c30', gran: .05, stain: .5, opaque: 0 },
  { id: 'payne', name: "Payne's Gray", hex: '#3c4756', gran: .2, stain: .4, opaque: 0 },
  { id: 'neutral', name: 'Neutral Tint', hex: '#3b3642', gran: .1, stain: .5, opaque: 0 },
  { id: 'white', name: 'Chinese White (body)', hex: '#f8f6f0', gran: 0, stain: 0, opaque: .9 },
];
const PIG = Object.fromEntries(PIGMENTS.map((p) => [p.id, p]));

// Subtractive mix with the engine's Beer–Lambert model: ratio of A (rest B), strength = paint load (1 = tube colour).
const lin = (c) => Math.pow(c, 2.2), unlin = (c) => Math.pow(Math.max(0, Math.min(1, c)), 1 / 2.2);
export function mixPigments(a, b, ratio = .5, strength = 1) {
  const A = hexToRgb(PIG[a].hex), B = b ? hexToRgb(PIG[b].hex) : A;
  return A.map((c, i) => unlin(Math.exp(-(ratio * -Math.log(Math.max(lin(c), .012)) + (1 - ratio) * -Math.log(Math.max(lin(B[i]), .012))) * strength)));
}

// Material palettes: [label, pigment A, pigment B, ratio of A, strength]
const MATERIALS = {
  sky: { name: 'Sky', mixes: [['Clear sky', 'cerulean', 'ultra', .6, .55], ['Zenith', 'ultra', 'cerulean', .7, .8], ['Horizon glow', 'rose', 'gamboge', .4, .28], ['Sunset', 'scarlet', 'gamboge', .5, .7], ['Storm cloud', 'payne', 'ultra', .6, .75], ['Cloud shadow', 'ultra', 'sienna', .55, .4]],
    brushes: ['wc-clear', 'wc-wow', 'wc-mop', 'wc-sponge'], tips: ['Wet the whole sky with Clear Water first, then drop colour in from the top (wet-into-wet).', 'Leave white paper or lift out clouds with the Sponge Lift while the wash is damp.', 'Skies lighten and warm toward the horizon: graded wash, darkest at the top.'] },
  foliage: { name: 'Foliage', mixes: [['Sunlit leaf', 'hansa', 'sap', .45, .8], ['Mid green', 'sap', null, 1, .9], ['Cool green', 'sap', 'ultra', .7, .9], ['Shadow green', 'phthaloG', 'sienna', .55, .9], ['Deep foliage', 'phthaloG', 'umber', .5, 1.2], ['Autumn', 'gamboge', 'sienna', .55, .9]],
    brushes: ['wc-real', 'wc-wow', 'wc-texture', 'wc-splatter'], tips: ['Mix greens from yellow + blue instead of using one tube green: they look alive.', 'Paint light greens first, then darker clumps wet-into-wet so they melt together.', 'A few dry-brush touches on Rough paper make sparkling leaves.'] },
  skin: { name: 'Skin', mixes: [['Light', 'ochre', 'rose', .6, .35], ['Warm mid', 'sienna', 'rose', .6, .5], ['Blush', 'rose', 'gamboge', .7, .35], ['Shadow', 'sienna', 'ultra', .6, .55], ['Cool shadow', 'rose', 'cobalt', .5, .35], ['Deep', 'umber', 'rose', .7, .9]],
    brushes: ['wc-soft', 'wc-round', 'wc-blend', 'wc-lift'], tips: ['Keep skin washes pale and build up with glazes: it is easy to darken, hard to lighten.', 'Drop a little rose into cheeks, nose and ears while the first wash is still wet.', 'Shadows: a thin, cool glaze over the dry base, then soften one edge with the blender.'] },
  water: { name: 'Water', mixes: [['Shallow', 'phthaloG', 'cerulean', .45, .55], ['Deep sea', 'phthaloB', 'payne', .6, 1], ['Lake', 'cobalt', 'sap', .7, .6], ['Reflection', 'cobalt', null, 1, .35], ['Foam shadow', 'cobalt', 'rose', .7, .2], ['Murky', 'sap', 'umber', .5, .7]],
    brushes: ['wc-flat', 'wc-wash', 'wc-lift', 'wc-gouache'], tips: ['Use horizontal strokes and leave thin gaps of white paper for sparkle.', 'Reflections are darker and more saturated than the objects above them.', 'Add highlights at the end with White Gouache or lift them out.'] },
  wood: { name: 'Wood', mixes: [['Light oak', 'ochre', 'sienna', .6, .6], ['Pine', 'gamboge', 'sienna', .5, .45], ['Walnut', 'umber', 'sienna', .6, 1], ['Grain', 'umber', null, 1, 1.1], ['Shadow', 'umber', 'ultra', .6, 1], ['Weathered', 'payne', 'ochre', .45, .5]],
    brushes: ['wc-flat', 'wc-dry', 'wc-detail', 'wc-gran'], tips: ['Lay a light warm wash, then dry-brush the grain when it is dry.', 'Granulating sienna and umber give natural texture on Rough paper.', 'Knots and end grain: darker, wet-on-dry with hard edges.'] },
  stone: { name: 'Stone', mixes: [['Warm stone', 'ochre', 'umber', .6, .55], ['Cool stone', 'ultra', 'sienna', .45, .55], ['Granite', 'payne', 'sienna', .5, .7], ['Sandstone', 'sienna', 'ochre', .5, .6], ['Moss', 'sap', 'ochre', .6, .7], ['Crevice', 'ultra', 'umber', .5, 1.2]],
    brushes: ['wc-gran', 'wc-rough', 'wc-splatter', 'wc-texture'], tips: ['Ultramarine + burnt sienna granulates into a convincing stone texture.', 'Splatter a little darker mix while the wash is damp for pitted rock.', 'Keep the cast shadows cool, the lit faces warm.'] },
  flowers: { name: 'Flowers', mixes: [['Rose petal', 'rose', null, 1, .6], ['Magenta', 'magenta', null, 1, .8], ['Violet', 'magenta', 'ultra', .5, .8], ['Petal shadow', 'rose', 'ultra', .6, .55], ['Centre', 'gamboge', 'sienna', .7, .9], ['Stem', 'sap', 'magenta', .8, .9]],
    brushes: ['wc-wow', 'wc-round', 'wc-bloom', 'wc-blend'], tips: ['Paint each petal wet-into-wet: clear water first, then touch colour to one edge.', 'Let neighbouring petals dry between washes so they keep crisp edges.', 'Blooms (backruns) can look like natural petal veining. Let them happen.'] },
  shadows: { name: 'Shadows', mixes: [['Neutral', 'ultra', 'sienna', .5, .6], ['Cool shadow', 'ultra', 'rose', .7, .45], ['Violet shadow', 'ultra', 'magenta', .6, .5], ['Warm shadow', 'sienna', 'ultra', .6, .5], ['Deep dark', 'phthaloB', 'umber', .5, 1.3], ['Glow edge', 'rose', 'gamboge', .5, .3]],
    brushes: ['wc-glaze', 'wc-soft', 'wc-blend', 'wc-graded'], tips: ['Shadows are transparent glazes over a DRY wash: let the first wash dry completely.', 'Mix shadows from complements (blue + orange-brown): they stay luminous, never grey mud.', 'Soften the shadow edge that faces the light; keep the cast-shadow edge crisp.'] },
};

const SLIDERS = [
  ['wcWater', 'Water'], ['wcPigment', 'Pigment'], ['wcBleed', 'Bleeding'], ['wcGran', 'Granulation'],
  ['wcEdge', 'Edge pooling'], ['wcBloom', 'Blooms'], ['wcBlend', 'Wet-on-wet blending'], ['wcWet', 'Drying time'],
];
const LIGHTS = [['↖', -1, -1], ['↑', 0, -1], ['↗', 1, -1], ['←', -1, 0], ['·', 0, 0], ['→', 1, 0], ['↙', -1, 1], ['↓', 0, 1], ['↘', 1, 1]];

export class WatercolorStudio {
  constructor(ed) {
    this.ed = ed; this.e = ed.engine; this.tab = 'paint'; this.mat = 'sky'; this.ref = null; this.light = [-1, -1];
    this.build();
    this.e.wet.onState = () => this.tick();
    this.e.wet.onHint = (k) => { if (k === 'white' && !this._hinted) { this._hinted = true; toast('Watercolour is transparent: white paint won\'t show. Use White Gouache, or lift paint to get lights back', 3200); } };
  }
  get w() { return this.e.wet; }
  get prefs() { return (this.ed.prefs.wc ||= { paper: 'cold', assist: { on: false, balance: true, smooth: true, boundary: false }, drySpeed: 1, showWet: false }); }

  // Apply saved settings to the engine (called when a project opens).
  applyPrefs() {
    const p = this.prefs, w = this.w;
    setPaperKind(p.paper || 'cold'); w.assist = { on: false, balance: true, smooth: true, boundary: false, ...p.assist };
    w.drySpeed = p.drySpeed || 1; w.showWet = !!p.showWet;
    this.render();
  }
  save() { this.ed.savePrefs(); }

  build() {
    const el = this.el = document.createElement('section'); el.id = 'wc-studio'; el.className = 'panel ui'; el.hidden = true;
    el.innerHTML = `<div class="panel-head"><span>Watercolor Studio</span><div><button class="icon-btn sm" id="wcs-close" aria-label="Close">✕</button></div></div>
      <div class="cc-tabs">${['paint', 'paper', 'palette', 'guide'].map((t) => `<button data-t="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
      <div id="wcs-body" data-scroll></div>
      <input type="file" id="wcs-file" accept="image/*,.heic,.heif" hidden>`;
    $('#screen-editor').append(el);
    el.querySelector('.cc-tabs').onclick = (ev) => { const t = ev.target.closest('[data-t]')?.dataset.t; if (t) { this.tab = t; this.render(); } };
    $('#wcs-close').onclick = () => this.close();
    $('#wcs-file').addEventListener('change', async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) await this.fromImage(f); });
  }
  open() { this.el.hidden = false; this.render(); this.ed.panels?.apply?.(); clearInterval(this._iv); this._iv = setInterval(() => this.tick(), 250); }
  close() { this.el.hidden = true; clearInterval(this._iv); }
  toggle() { this.el.hidden ? this.open() : this.close(); }

  render() {
    if (this.el.hidden) return;
    this.el.querySelectorAll('.cc-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.t === this.tab));
    const body = $('#wcs-body');
    body.innerHTML = this[`render_${this.tab}`]();
    this[`wire_${this.tab}`]?.(body);
    this.tick();
  }
  // live wetness read-out
  tick() {
    const m = this.el.querySelector('#wcs-wet'); if (!m || this.el.hidden) return;
    const s = this.w.wetLeft();
    m.textContent = !this.w.active ? 'Paper is dry' : s === Infinity ? 'Wet: kept wet (paused)' : `Wet: about ${s.toFixed(1)} s to dry`;
    m.classList.toggle('on', this.w.active);
  }

  // ----- helpers -----
  brush() { const b = this.ed.currentBrush('brush'); return b?.wc ? b : null; }
  useBrush(id) { this.ed.setTool('brush'); if (getBrush(id).id === id) this.ed.selectBrush(id); }
  setParam(key, v) {
    const b = this.brush(); if (!b) return;
    setParam(b.id, key, v); this.ed.drawPreview?.();
    clearTimeout(this._sv); this._sv = setTimeout(() => this.persist(b.id), 400);
  }
  async persist(id) {
    if (!isBundled(id)) return;
    const all = await store.get('brushOverrides', {}); const diff = overridesOf(id);
    if (diff && Object.keys(diff).length) all[id] = diff; else delete all[id];
    await store.set('brushOverrides', all);
  }
  slider(sel, label, value, oninput, format = fmt.pct) {
    const host = this.el.querySelector(sel); if (!host) return;
    new Slider(host, { label, min: 0, max: 1, step: .01, value, format, oninput });
  }
  toggle_(id, on) { return `<button class="wcs-tg ${on ? 'on' : ''}" id="${id}" role="switch" aria-checked="${on}"><i></i></button>`; }

  // ----- Paint tab -----
  render_paint() {
    const b = this.brush(), A = this.w.assist, list = BRUSHES.filter((x) => x.wc);
    return `<div class="wcs-brushes">${list.map((x) => `<button data-b="${x.id}" class="${b?.id === x.id ? 'on' : ''}">${esc(x.name.replace(/^Watercolor /, ''))}</button>`).join('')}</div>
      ${b ? `<h4>${esc(b.name)}</h4><div class="wcs-sliders">${SLIDERS.map(([k]) => `<div id="wcs-s-${k}"></div>`).join('')}</div>
        <div class="cc-actions"><button id="wcs-reset">Reset brush</button></div>` : '<p class="cc-note">Pick a watercolour brush above to adjust water, pigment, bleeding and granulation.</p>'}
      <div class="wcs-assist">
        <div class="wcs-row"><div><b>Beginner Assist</b><p>Helps strokes behave: balanced water, smooth blends, paint that stays inside your line art.</p></div>${this.toggle_('wcs-as', A.on)}</div>
        <div class="wcs-sub ${A.on ? '' : 'off'}">
          <div class="wcs-row"><div><b>Automatic water balance</b><p>Keeps water and pigment in a range that flows without flooding (no surprise blooms).</p></div>${this.toggle_('wcs-as-bal', A.balance)}</div>
          <div class="wcs-row"><div><b>Smooth blending</b><p>Wet paint melts together; softer edges, less streaking.</p></div>${this.toggle_('wcs-as-sm', A.smooth)}</div>
          <div class="wcs-row"><div><b>Boundary lock</b><p>Water stays inside the line-art shape where you start the stroke (line art on another layer, or the reference layer).</p></div>${this.toggle_('wcs-as-bd', A.boundary)}</div>
        </div>
      </div>`;
  }
  wire_paint(body) {
    body.querySelectorAll('[data-b]').forEach((x) => x.onclick = () => { this.useBrush(x.dataset.b); this.render(); });
    const b = this.brush();
    if (b) {
      for (const [k, label] of SLIDERS) this.slider(`#wcs-s-${k}`, label, b[k] ?? 0, (v) => this.setParam(k, v));
      $('#wcs-reset').onclick = () => { resetBrush(b.id); this.persist(b.id); this.ed.drawPreview?.(); this.render(); toast('Brush reset', 900); };
    }
    const A = this.w.assist, sync = () => { this.prefs.assist = { ...A }; this.save(); this.render(); };
    $('#wcs-as').onclick = () => { A.on = !A.on; sync(); toast(A.on ? 'Beginner Assist on' : 'Beginner Assist off', 900); };
    $('#wcs-as-bal').onclick = () => { A.balance = !A.balance; sync(); };
    $('#wcs-as-sm').onclick = () => { A.smooth = !A.smooth; sync(); };
    $('#wcs-as-bd').onclick = () => {
      A.boundary = !A.boundary; if (A.boundary) A.on = true; sync();
      if (A.boundary) {
        const others = this.e.doc.layers.filter((l) => l !== this.e.layer && l.visible);
        toast(others.length ? 'Boundary lock: start a stroke inside a shape of your line art' : 'Boundary lock needs line art on another layer: paint watercolour on a new layer under or over it', 2600);
      }
    };
  }

  // ----- Paper tab -----
  render_paper() {
    const k = paperKind(), w = this.w;
    return `<div class="wcs-papers">${Object.entries(PAPERS).map(([id, p]) => `<button data-p="${id}" class="${k === id ? 'on' : ''}"><canvas width="96" height="56" data-pc="${id}"></canvas><b>${esc(p.name)}</b><small>${esc(p.desc)}</small></button>`).join('')}</div>
      <h4>Wetness &amp; drying</h4>
      <div id="wcs-wet" class="wcs-wet">Paper is dry</div>
      <div class="wcs-row"><div><b>Show wet areas</b><p>A blue tint over paper that is still wet.</p></div>${this.toggle_('wcs-show', w.showWet)}</div>
      <div class="wcs-row"><div><b>Keep wet</b><p>Pauses drying so you can keep working wet-into-wet.</p></div>${this.toggle_('wcs-keep', w.keepWet)}</div>
      <label class="f">Drying speed</label>
      <div class="seg wide" id="wcs-speed">${[['Fast', .5], ['Normal', 1], ['Slow', 1.8]].map(([n, v]) => `<button data-v="${v}" class="${Math.abs(w.drySpeed - v) < .01 ? 'active' : ''}">${n}</button>`).join('')}</div>
      <div class="cc-actions"><button id="wcs-drynow">Dry now (hair dryer)</button></div>
      <p class="cc-note">Wet-on-wet: paint into paper that is still wet and colours feather and mingle. Wet-on-dry: wait until it is dry for crisp edges and transparent glazes.</p>`;
  }
  wire_paper(body) {
    body.querySelectorAll('[data-p]').forEach((x) => x.onclick = () => { setPaperKind(x.dataset.p); this.prefs.paper = x.dataset.p; this.save(); this.ed.drawPreview?.(); this.render(); toast(`${PAPERS[x.dataset.p].name} paper`, 900); });
    body.querySelectorAll('[data-pc]').forEach((c) => this.paperSwatch(c, c.dataset.pc));
    $('#wcs-show').onclick = () => { this.w.showWet = !this.w.showWet; this.prefs.showWet = this.w.showWet; this.save(); this.e.render(); this.render(); };
    $('#wcs-keep').onclick = () => { this.w.setKeepWet(!this.w.keepWet); this.render(); };
    $('#wcs-speed').onclick = (ev) => { const v = +ev.target.closest('[data-v]')?.dataset.v; if (!v) return; this.w.drySpeed = v; this.prefs.drySpeed = v; this.save(); this.render(); };
    $('#wcs-drynow').onclick = () => { this.w.setKeepWet(false); this.w.dryNow(); this.render(); toast('Dry', 700); };
  }
  // small paper preview: a granulating stroke rendered with the real engine on that paper
  paperSwatch(c, kind) {
    const prev = paperKind(); setPaperKind(kind);
    try { this.e.previewBrush(c, getBrush('wc-gran'), 30, [.2, .3, .7]); } catch { /* preview unavailable */ }
    setPaperKind(prev);
  }

  // ----- Palette tab -----
  render_palette() {
    const M = MATERIALS[this.mat];
    const sw = (rgb, title, data) => `<button class="wcs-sw" ${data} title="${esc(title)}" style="background:${rgbToHex(rgb)}"></button>`;
    const props = (p) => [p.gran >= .3 ? 'granulating' : '', p.stain >= .6 ? 'staining' : '', p.opaque >= .15 ? 'opaque' : 'transparent'].filter(Boolean).join(' · ');
    return `<h4>Tube colours</h4>
      <div class="wcs-tubes">${PIGMENTS.map((p) => `<button data-pg="${p.id}" title="${esc(p.name)} — ${props(p)}"><i style="background:${p.hex}"></i><span>${esc(p.name)}<small>${props(p)}</small></span></button>`).join('')}</div>
      <h4>Material palettes</h4>
      <div class="cc-chips sm">${Object.entries(MATERIALS).map(([k, m]) => `<button data-m="${k}" class="${k === this.mat ? 'on' : ''}">${esc(m.name)}</button>`).join('')}</div>
      <div class="wcs-mixes">${M.mixes.map(([n, a, b, r, s], i) => `<button data-mx="${i}"><i style="background:${rgbToHex(mixPigments(a, b, r, s))}"></i><span>${esc(n)}<small>${esc(PIG[a].name)}${b ? ' + ' + esc(PIG[b].name) : ''}</small></span></button>`).join('')}</div>
      <h4>Brushes for ${esc(M.name.toLowerCase())}</h4>
      <div class="wcs-brushes">${M.brushes.map((id) => `<button data-b="${id}">${esc(getBrush(id).name.replace(/^Watercolor /, ''))}</button>`).join('')}</div>
      <ul class="cc-tips">${M.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <h4>From a reference</h4>
      <div class="cc-actions"><button id="wcs-photo">Palette from photo…</button><button id="wcs-trace">From reference image</button></div>
      ${this.ref ? `<div class="wcs-mixes">${this.ref.map((r, i) => `<button data-rf="${i}"><i style="background:${rgbToHex(r.rgb)}"></i><span>${rgbToHex(r.rgb)}<small>≈ ${esc(r.label)}</small></span></button>`).join('')}</div>` : ''}`;
  }
  wire_palette(body) {
    body.querySelectorAll('[data-pg]').forEach((x) => x.onclick = () => { const p = PIG[x.dataset.pg]; this.paint(hexToRgb(p.hex), p, p.name); });
    body.querySelectorAll('[data-m]').forEach((x) => x.onclick = () => { this.mat = x.dataset.m; this.render(); });
    body.querySelectorAll('[data-mx]').forEach((x) => x.onclick = () => {
      const [n, a, b, r, s] = MATERIALS[this.mat].mixes[+x.dataset.mx], A = PIG[a], B = b ? PIG[b] : A;
      this.paint(mixPigments(a, b, r, s), { gran: Math.max(A.gran, B.gran) * (b ? .85 : 1), opaque: Math.max(A.opaque, B.opaque) * .7, stain: Math.max(A.stain, B.stain) }, n);
    });
    body.querySelectorAll('[data-b]').forEach((x) => x.onclick = () => { this.useBrush(x.dataset.b); toast(getBrush(x.dataset.b).name, 800); });
    body.querySelectorAll('[data-rf]').forEach((x) => x.onclick = () => { const r = this.ref[+x.dataset.rf]; this.paint(r.rgb, r.props, r.label); });
    $('#wcs-photo').onclick = () => $('#wcs-file').click();
    $('#wcs-trace').onclick = async () => {
      const r = this.ed.tracing?.ref, src = r && (r.proc || r.src);
      if (src) await this.fromImage(src); else toast('Open a reference in Tracing Studio first, or use “Palette from photo”', 2200);
    };
  }
  // set the colour and remember its pigment behaviour (granulation / body) for the engine
  paint(rgb, props, name) {
    this.ed.palette.set(rgb);
    this.w.pigment = { rgb: this.ed.palette.rgb.slice(), gran: props?.gran || 0, opaque: props?.opaque || 0, stain: props?.stain || 0, name };
    if (!this.brush()) this.useBrush('wc-real');
    toast(name, 900);
  }
  async fromImage(f) {
    try {
      const img = f instanceof Blob ? await decodeImage(f, { maxSide: 1024 }) : f;
      const colors = extractPalette(img, 8).map((h) => (typeof h === 'string' ? hexToRgb(h) : h));
      this.ref = colors.map((rgb) => ({ rgb, ...nearestMix(rgb) }));
      this.tab = 'palette'; this.render(); toast('Watercolour palette made from the reference', 1300);
    } catch (err) { console.warn(err); toast('Could not read that image'); }
  }

  // ----- Guide tab (guided shadow washes) -----
  render_guide() {
    const L = this.light, base = this.baseLayer();
    return `<p class="cc-note">A classic watercolour sequence: one base wash, let it dry, then a transparent shadow wash on the side away from the light.</p>
      <h4>Light comes from</h4>
      <div class="wcs-light">${LIGHTS.map(([s, x, y]) => `<button data-l="${x},${y}" class="${L[0] === x && L[1] === y ? 'on' : ''}" ${!x && !y ? 'disabled' : ''}>${s}</button>`).join('')}</div>
      <ol class="cc-steps">
        <li><div><b>1 · Base wash</b><p>New layer, Wet Wash brush and Beginner Assist. Paint the whole shape in one loose, light wash.</p></div><button data-g="base">Do it</button></li>
        <li><div><b>2 · Let it dry</b><p>Shadows go on DRY paint so they stay crisp and transparent.</p></div><button data-g="dry">Dry now</button></li>
        <li><div><b>3 · Shadow wash</b><p>A clipped Multiply layer with a cool, darker mix of your base colour${base ? ` (“${esc(base.name)}”)` : ''}. Paint it, or let Strova lay a graded wash on the shadow side.</p></div><div class="wcs-col"><button data-g="shadow">Set up</button><button data-g="auto">Auto wash</button></div></li>
        <li><div><b>4 · Soften the edge</b><p>Water-only blender along the edge that faces the light.</p></div><button data-g="soften">Do it</button></li>
        <li><div><b>5 · Lift highlights</b><p>Lift brush on the base wash where the light hits hardest.</p></div><button data-g="lift">Do it</button></li>
        <li><div><b>6 · Check values</b><p>Grayscale view: is the shadow side clearly darker?</p></div><button data-g="value">${this.e.gray ? 'Colour' : 'Gray'}</button></li>
      </ol>`;
  }
  wire_guide(body) {
    body.querySelectorAll('[data-l]').forEach((x) => x.onclick = () => { this.light = x.dataset.l.split(',').map(Number); this.render(); });
    body.querySelectorAll('[data-g]').forEach((x) => x.onclick = () => this.step(x.dataset.g));
  }
  baseLayer() { const L = this.e.doc?.layers || []; return L.find((l) => l.id === this.baseId) || null; }
  shadowRgb() {
    const base = this.baseRgb || this.ed.palette.rgb, [L, C, h] = rgbToOklch(base);
    const toward = (a, b, t) => { const d = ((b - a + 540) % 360) - 180; return (a + d * t + 360) % 360; };
    return oklchToRgb([Math.max(.18, L - .2), Math.min(.16, C * .85 + .02), toward(h, 270, .35)]);
  }
  step(a) {
    const e = this.e, A = this.w.assist;
    if (a === 'base') {
      e.addLayer({ name: 'Base wash' }); this.baseId = e.layer.id; this.baseRgb = this.ed.palette.rgb.slice();
      A.on = true; A.balance = true; A.smooth = true; this.prefs.assist = { ...A }; this.save();
      this.useBrush('wc-wash'); this.ed.renderLayers?.(); toast('Paint the shape with one light wash', 1600);
    } else if (a === 'dry') { this.w.setKeepWet(false); this.w.dryNow(); toast('Dry', 700); }
    else if (a === 'shadow' || a === 'auto') {
      this.w.dryNow();
      const base = this.baseLayer() || e.layer; if (!base) return;
      if (!this.baseId) { this.baseId = base.id; this.baseRgb = this.ed.palette.rgb.slice(); }
      const i = e.doc.layers.indexOf(base); e.doc.active = i;
      e.addLayer({ name: 'Shadow wash', clip: true, blend: 1 }); this.shadowId = e.layer.id;
      const sh = this.shadowRgb(); this.ed.palette.set(sh); this.w.pigment = { rgb: this.ed.palette.rgb.slice(), gran: .45, opaque: 0, stain: 0, name: 'Shadow mix' };
      this.useBrush('wc-soft'); this.ed.renderLayers?.();
      if (a === 'auto') this.autoShadow(base); else toast('Shadow layer ready (clipped, Multiply): paint the side away from the light', 2200);
    } else if (a === 'soften') { if (this.shadowId) this.select(this.shadowId); this.useBrush('wc-blend'); toast('Blend along the edge facing the light', 1400); }
    else if (a === 'lift') { if (this.baseId) this.select(this.baseId); this.useBrush('wc-lift'); toast('Lift where the light hits hardest', 1400); }
    else if (a === 'value') { e.gray = !e.gray; e.render(); }
    this.render();
  }
  select(id) { const i = this.e.doc.layers.findIndex((l) => l.id === id); if (i >= 0) { this.e.doc.active = i; this.ed.renderLayers?.(); } }

  // Graded shadow wash: strokes perpendicular to the light, darkest at the far edge, fading toward the middle.
  async autoShadow(base) {
    const e = this.e, d = e.doc, px = e.g.read(base.t);
    let x0 = d.w, y0 = d.h, x1 = -1, y1 = -1;
    for (let y = 0; y < d.h; y += 4) for (let x = 0; x < d.w; x += 4) if (px[(y * d.w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) { toast('Paint the base wash first'); return; }
    let [lx, ly] = this.light; const n = Math.hypot(lx, ly) || 1; lx /= n; ly /= n;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, ext = Math.abs((x1 - x0) * lx) / 2 + Math.abs((y1 - y0) * ly) / 2 || 100;
    const len = Math.abs((x1 - x0) * ly) / 2 + Math.abs((y1 - y0) * lx) / 2 + 40, size = Math.max(30, Math.min(420, ext * .55));
    const brush = getBrush('wc-wow'), rgb = this.ed.palette.rgb, tx = -ly, ty = lx;
    const passes = 6;
    for (let k = 0; k < passes; k++) {
      const off = ext * (1 - k * .12), op = .9 - k * .13; // from the far (shadow) edge toward the centre
      const ox = cx - lx * off, oy = cy - ly * off;
      e.beginStroke({ tool: 'brush', brush, size, opacity: op, flow: 1, rgb });
      let t = performance.now();
      for (let i = 0; i <= 40; i++) { const s = (i / 40 - .5) * 2 * len; t += 8; e.strokePoint({ x: ox + tx * s, y: oy + ty * s, p: .75, alt: 1.2, az: .8, t }); }
      e.endStroke();
      await new Promise((r) => setTimeout(r, 60));
    }
    // soften the leading edge with clear water
    const ox = cx - lx * ext * .35, oy = cy - ly * ext * .35;
    e.beginStroke({ tool: 'brush', brush: getBrush('wc-clear'), size: size * .9, opacity: 1, flow: 1, rgb });
    let t = performance.now();
    for (let i = 0; i <= 40; i++) { const s = (i / 40 - .5) * 2 * len; t += 8; e.strokePoint({ x: ox + tx * s, y: oy + ty * s, p: .7, alt: 1.2, az: .8, t }); }
    e.endStroke();
    toast('Graded shadow wash laid; it blends while wet', 1800);
  }
}

// nearest two-pigment mix (OKLab distance) for a reference colour
function nearestMix(rgb) {
  if (rgbToOklch(rgb)[0] > .965 && rgbToOklch(rgb)[1] < .03) return { label: 'Paper white: leave it unpainted, or lift', props: { gran: 0, opaque: 0, stain: 0 } };
  const [L0, C0, h0] = rgbToOklch(rgb), a0 = C0 * Math.cos(h0 * Math.PI / 180), b0 = C0 * Math.sin(h0 * Math.PI / 180);
  const ids = PIGMENTS.filter((p) => p.id !== 'white').map((p) => p.id);
  let best = null;
  for (let i = 0; i < ids.length; i++) for (let j = i; j < ids.length; j++) for (const r of j === i ? [1] : [.25, .5, .75]) for (const s of [.2, .35, .5, .7, .9, 1.2]) {
    const c = mixPigments(ids[i], j === i ? null : ids[j], r, s), [L, C, h] = rgbToOklch(c);
    const dd = (L - L0) ** 2 + (C * Math.cos(h * Math.PI / 180) - a0) ** 2 + (C * Math.sin(h * Math.PI / 180) - b0) ** 2;
    if (!best || dd < best.dd) best = { dd, i, j, r, s };
  }
  const A = PIG[ids[best.i]], B = PIG[ids[best.j]], dil = best.s < .4 ? 'thin ' : best.s > .95 ? 'strong ' : '';
  return { label: best.i === best.j ? `${dil}${A.name}` : `${dil}${A.name} + ${B.name}`, props: { gran: Math.max(A.gran, B.gran) * .85, opaque: 0, stain: Math.max(A.stain, B.stain) } };
}
