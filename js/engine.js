// Document engine: layers (GPU textures), live stroke, compositing, view transform,
// undoable layer operations, fill, picking, import/export.
//
// Extension points:
//  - Layer.blend: index into BLEND_MODES (composite shader already supports them).
//  - Selection/transform: add a `selection` mask target; applyStroke can multiply by it.
//  - Kaleidoscope / symmetry: wrap StrokeBuilder output in a dab-mirroring function
//    before gl.dabs() (see `dabTransform`).
//  - Auto watermark: hook `exportComposite` before encoding.

import { GL, fitMat, BLEND_MODES, DAB_FLOATS } from './gl.js';
import { StrokeBuilder } from './brushes.js';
import { History } from './history.js';
import { WetMedia } from './watercolor.js';

let uid = 0;
const newId = () => `${Date.now().toString(36)}${(uid++).toString(36)}`;

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = new GL(canvas);
    const touchApple = /iPad|iPhone|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
    this.history = new History({ limit: 100, maxBytes: (touchApple ? 256 : 640) * 1024 * 1024 });
    // Split canvas: two independent views of the same artwork. View coordinates are canvas-wide css px;
    // each pane is just a scissor rectangle, so every docToScreen / gesture keeps working unchanged.
    this.views = [{ zoom: 1, rot: 0, x: 0, y: 0, flip: false }, null]; this.pane = 0; this.split = null;
    this.gray = false;
    this.doc = null;
    this.stroke = null;
    this.dabTransform = null; // (data, count, doc) => {data, count} — symmetry hook
    this.sel = null;          // selection mask target (white = selected) or null
    this.floating = null;     // { tex, mat } transform preview drawn over the active layer
    this.noHistory = false;   // timelapse renderer skips undo snapshots
    this.clearRGB = [.169, .169, .18];
    this.onChange = () => {};       // pixels changed (autosave)
    this.onLayers = () => {};       // layer list / props changed
    this.onView = () => {};
    this.onStrokeRecorded = () => {};
    this._raf = 0;
    this.wet = new WetMedia(this);
    // Anything that edits layers finishes drying wet watercolour first, so the simulation never overwrites it.
    for (const m of ['undo', 'redo', '_structural', 'mergeDown', 'addMask', 'deleteMask', 'invertMask', 'applyMask', 'mergeLayers', 'flatten', 'clearLayer', 'addImageLayer', 'reshape', 'floodFill', 'rotateCanvas', 'flipCanvas']) {
      const f = this[m]; if (f) this[m] = function (...a) { this.wet.dryNow(); return f.apply(this, a); };
    }
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  // ---------- document ----------
  open({ id, name, w, h, bg = [1, 1, 1, 1], layers = null, groups = [] }) {
    this.close();
    const g = this.g;
    this.doc = { id, name, w, h, bg, layers: [], active: 0, groups: groups.map((x) => ({ ...x })) };
    this.mask = g.target(w, h, true);
    this.work = g.target(w, h);
    this.compA = g.target(w, h);
    this.compB = g.target(w, h);
    this.gA = g.target(w, h); this.gB = g.target(w, h);
    if (layers?.length) for (const l of layers) this.doc.layers.push(this._makeLayer(l));
    else this.doc.layers.push(this._makeLayer({ name: 'Layer 1' }));
    this.doc.active = this.doc.layers.length - 1;
    this.history.clear();
    this.fitView();
    this.dirty();
    return this.doc;
  }

  close() {
    if (!this.doc) return;
    const g = this.g;
    this.wet.free(); this._bRef = null;
    for (const l of this.doc.layers) g.free(l.t);
    for (const c of this.history.stack) c.dispose?.();
    [this.mask, this.mask2, this.work, this.compA, this.compB, this.gA, this.gB, this.backup].forEach((t) => g.free(t)); this.backup = null; this.mask2 = null;
    this.history.clear();
    this.doc = null;
  }

  _makeLayer({ id = newId(), name = 'Layer', visible = true, opacity = 1, blend = 0, alphaLock = false, clip = false, locked = false, group = null, reference = false, pixels = null, image = null, maskImage = null } = {}) {
    const t = this.g.target(this.doc.w, this.doc.h);
    if (pixels) this.g.write(t, pixels);
    if (image) this.g.writeImage(t, image);
    let mask = null;
    if (maskImage) { mask = this.g.target(this.doc.w, this.doc.h); this.g.writeImage(mask, maskImage); }
    return { id, name, visible, opacity, blend, alphaLock, clip, locked, group, reference, mask, editMask: false, t };
  }

  get view() { return this.views[this.pane]; }
  set view(v) { this.views[this.pane] = v; }

  // css rect of pane i: whole canvas, or a half for 'v' (side by side) / 'h' (top & bottom).
  paneRect(i = this.pane) {
    const W = this.canvas.clientWidth || innerWidth, H = this.canvas.clientHeight || innerHeight;
    if (!this.split) return { x: 0, y: 0, w: W, h: H };
    return this.split === 'v' ? { x: i ? W / 2 : 0, y: 0, w: W / 2, h: H } : { x: 0, y: i ? H / 2 : 0, w: W, h: H / 2 };
  }
  paneAt(sx, sy) { if (!this.split) return 0; const r = this.paneRect(1); return sx >= r.x && sy >= r.y ? 1 : 0; }
  // Make the pane under (sx, sy) active; returns true if it changed.
  focusPane(sx, sy) { const p = this.paneAt(sx, sy); if (p === this.pane) return false; this.pane = p; this.onView(this.view); return true; }
  setSplit(mode) {
    mode = mode === 'v' || mode === 'h' ? mode : null;
    if (mode === this.split) return;
    const was = this.split; this.split = mode;
    if (mode && !was) { this.views[1] = { ...this.views[0] }; }
    if (!mode) { this.pane = 0; this.views[1] = null; }
    for (const i of mode ? [0, 1] : [0]) { const keep = this.pane; this.pane = i; this.fitView(); this.pane = keep; }
    this.render(); this.onView(this.view);
  }

  get layer() { return this.doc?.layers[this.doc.active]; }
  layerById(id) { return this.doc.layers.find((l) => l.id === id); }

  // ---------- view ----------
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const c = this.canvas;
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this.dpr = dpr; this.render(); if (this.doc) this.onView(this.view); }
    this.dpr = dpr;
  }

  fitZoom() {
    const d = this.doc; if (!d) return 1;
    const r = this.paneRect(), m = this.split ? 40 : 120;
    return Math.min((r.w - m) / d.w, (r.h - (this.split ? 60 : 160)) / d.h, 4);
  }

  fitView() {
    const d = this.doc; if (!d) return;
    const r = this.paneRect();
    Object.assign(this.view, { zoom: this.fitZoom(), rot: 0, x: r.x + r.w / 2, y: r.y + r.h / 2 + (this.split ? 0 : 20) });
    this.viewChanged();
  }

  setZoom(z, cx = this.paneRect().x + this.paneRect().w / 2, cy = this.paneRect().y + this.paneRect().h / 2) {
    z = Math.max(.05, Math.min(64, z));
    const v = this.view, k = z / v.zoom;
    v.x = cx + (v.x - cx) * k; v.y = cy + (v.y - cy) * k; v.zoom = z;
    this.viewChanged();
  }

  viewChanged() { this.onView(this.view); this.render(); }

  // doc px -> css px
  docToScreen(x, y) {
    const v = this.view, d = this.doc, c = Math.cos(v.rot), s = Math.sin(v.rot);
    let dx = (x - d.w / 2) * v.zoom * (v.flip ? -1 : 1), dy = (y - d.h / 2) * v.zoom;
    return [v.x + dx * c - dy * s, v.y + dx * s + dy * c];
  }

  screenToDoc(sx, sy) {
    const v = this.view, d = this.doc, c = Math.cos(-v.rot), s = Math.sin(-v.rot);
    const dx = sx - v.x, dy = sy - v.y;
    let x = (dx * c - dy * s) / v.zoom, y = (dx * s + dy * c) / v.zoom;
    if (v.flip) x = -x;
    return [x + d.w / 2, y + d.h / 2];
  }

  _screenMat(v = this.view) {
    const d = this.doc, c = Math.cos(v.rot), s = Math.sin(v.rot);
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    const fx = v.flip ? -1 : 1, z = v.zoom;
    // doc->css: [a c e; b d f]
    const a = c * z * fx, b = s * z * fx, cc = -s * z, dd = c * z;
    const e = v.x - a * d.w / 2 - cc * d.h / 2, f = v.y - b * d.w / 2 - dd * d.h / 2;
    // css->clip: X = x*2/cw - 1, Y = 1 - y*2/ch
    const sx = 2 / cw, sy = -2 / ch;
    return new Float32Array([a * sx, b * sy, 0, cc * sx, dd * sy, 0, e * sx - 1, f * sy + 1, 1]);
  }

  // ---------- rendering ----------
  dirty() { this._compDirty = true; this.render(); }

  render() {
    if (this._raf || !this.doc) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this._draw(); });
  }

  // Units = what a frame is in animation: a group, or a layer plus the clipping layers above it.
  units() {
    const L = this.doc.layers, u = [];
    for (let i = 0; i < L.length;) {
      const gid = L[i].group; let j = i + 1;
      if (gid) while (j < L.length && L[j].group === gid) j++;
      else while (j < L.length && L[j].clip && !L[j].group) j++;
      u.push([i, j]); i = j;
    }
    return u;
  }
  unitOf(i, units = this.units()) { return Math.max(0, units.findIndex(([a, b]) => i >= a && i < b)); }

  // Animation visibility of unit u: current frame, background frame, or a faded/tinted onion skin.
  _animFactor(u, cur, A, noOnion) {
    if (A.bg && u === 0) return { f: 1, tint: null };
    if (u === cur) return { f: 1, tint: null };
    if (noOnion || A.play != null || !A.onion) return { f: 0 };
    const dd = u - cur, n = Math.abs(dd);
    if ((A.bg && (u === 0 || cur === 0)) || n > A.onion) return { f: 0 };
    return { f: A.onionOp * (1 - (n - 1) / (A.onion + 1)), tint: A.tint ? (dd < 0 ? [.95, .22, .3, .55] : [.15, .75, .45, .55]) : null };
  }

  _composite(withStroke = true) {
    const g = this.g, d = this.doc, L = d.layers, A = this.anim?.on ? this.anim : null;
    const groups = new Map((d.groups || []).map((x) => [x.id, x]));
    g.clear(this.compA);
    let a = this.compA, b = this.compB;
    const units = this.units(), cur = A ? (A.play ?? this.unitOf(d.active, units)) : 0;
    units.forEach(([i, j], u) => {
      let f = 1, tint = null;
      if (A) { ({ f, tint = null } = this._animFactor(u, cur, A, !withStroke)); if (!f) return; }
      const G = L[i].group && groups.get(L[i].group);
      if (!G) { let cb = null; for (let k = i; k < j; k++) [a, b, cb] = this._compLayer(L[k], k, a, b, cb, withStroke, f, tint); return; }
      if (!G.visible) return;
      g.clear(this.gA); let ga = this.gA, gb = this.gB, cb = null;
      for (let k = i; k < j; k++) [ga, gb, cb] = this._compLayer(L[k], k, ga, gb, cb, withStroke);
      g.composite(b, ga, a, G.opacity * f, 0, null, null, tint); [a, b] = [b, a];
    });
    if (a !== this.compA) { this.compB = this.compA; this.compA = a; }
  }

  // Composite one layer over `a` into `b`; returns the new [a, b, clipBase].
  _compLayer(l, i, a, b, clipBase, withStroke, f = 1, tint = null) {
    const g = this.g, active = i === this.doc.active;
    let src = l.t, mask = l.mask;
    if (withStroke && this.stroke && active && !this.stroke.mix) {
      const s = this.stroke;
      if (s.target === 'mask' && l.mask) { g.copy(this.work, l.mask); g.applyStroke(this.work, this.mask, [1, 1, 1], s.opacity, s.mode, false, this.sel, s.dualTex); mask = this.work; }
      else if (s.brush.graphite > 0 && s.mode === 'paint' && !s.dualTex) { g.applyStroke(this.work, this.mask, s.rgb, s.opacity, s.mode, l.alphaLock, this.sel, null, { cap: s.brush.graphite, base: l.t }); src = this.work; }
      else { g.copy(this.work, l.t); g.applyStroke(this.work, this.mask, s.rgb, s.opacity, s.mode, l.alphaLock, this.sel, s.dualTex); src = this.work; }
    } else if (this.floating && active) {
      g.copy(this.work, l.t); g.draw(this.work, this.floating.tex, this.floating.mat, { blend: true, opacity: this.floating.opacity ?? 1 }); src = this.work;
    }
    if (!l.clip || i === 0) { clipBase = l.visible ? src : null; if (!l.visible) return [a, b, clipBase]; }
    else if (!l.visible || !clipBase) return [a, b, clipBase];
    g.composite(b, src, a, l.opacity * f, l.blend, l.clip ? clipBase : null, mask, tint);
    return [b, a, clipBase];
  }

  _draw() {
    if (this.lost || !this.doc) return;
    const g = this.g, gl = g.gl;
    if (this._compDirty || this.stroke) { this._composite(); this._compDirty = false; }
    g.bind(null);
    gl.clearColor(...this.clearRGB, 1);
    const wv = this.wet.visTexture(); // watercolour wetness overlay (never baked into the layer)
    if (!this.split) { gl.clear(gl.COLOR_BUFFER_BIT); g.draw(null, this.compA, this._screenMat(), { gray: this.gray ? 1 : 0, bg: this.doc.bg, screen: 1 }); if (wv) g.draw(null, wv, this._screenMat(), { blend: true }); return; }
    const k = this.canvas.width / (this.canvas.clientWidth || 1), H = this.canvas.height;
    gl.enable(gl.SCISSOR_TEST);
    for (const i of [0, 1]) { // same composite, two views
      const r = this.paneRect(i);
      gl.scissor(Math.round(r.x * k), Math.round(H - (r.y + r.h) * k), Math.round(r.w * k), Math.round(r.h * k));
      gl.clear(gl.COLOR_BUFFER_BIT);
      g.draw(null, this.compA, this._screenMat(this.views[i]), { gray: this.gray ? 1 : 0, bg: this.doc.bg, screen: 1 });
      if (wv) g.draw(null, wv, this._screenMat(this.views[i]), { blend: true });
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  // ---------- strokes ----------
  beginStroke({ tool, brush, size, opacity, flow, rgb, streamline = 0 }) {
    const l = this.layer; if (!l) return false;
    const seed = (Math.random() * 1e9) | 0;
    rgb = jitterColor(rgb, brush, seed);
    const onMask = !!(l.editMask && l.mask), lum = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
    const lift = tool === 'eraser' || (brush.lift && tool !== 'smudge');
    const mode = onMask ? (lift || lum < .5 ? 'erase' : 'paint') : lift ? 'erase' : (brush.blend === 'add' ? 'add' : 'paint');
    const wc = !!brush.wc && !onMask && tool !== 'eraser' && tool !== 'smudge';
    if (!wc || this.wet.layerId !== l.id) this.wet.dryNow();
    this.g.clear(this.mask);
    this.stroke = {
      tool, brush, size, opacity, flow, rgb, mode, seed, streamline, layerId: l.id, target: onMask ? 'mask' : 't',
      builder: new StrokeBuilder(brush, { size, flow, seed, streamline }),
      pts: [], t0: performance.now(), any: false,
    };
    if (wc) { this.stroke.mix = true; this.stroke.wc = true; this.wet.begin(this.stroke, l); }
    else if (brush.dualShape && !(brush.wetMix > 0) && tool !== 'smudge') this._beginDual(this.stroke);
    return true;
  }

  // Dual brush: a second tip stamped along the same path into its own mask, which then masks the primary.
  _beginDual(s) {
    const d = this.doc, g = this.g, b = s.brush;
    if (!this.mask2 || this.mask2.w !== d.w || this.mask2.h !== d.h) { g.free(this.mask2); this.mask2 = g.target(d.w, d.h, true); }
    g.clear(this.mask2);
    s.dualBrush = dualBrushOf(b);
    s.dual = new StrokeBuilder(s.dualBrush, { size: s.size * (b.dualSize || .5), flow: 1, seed: s.seed + 7, streamline: s.streamline });
    s.dualTex = { tex: this.mask2, mode: b.dualMode };
  }

  strokePoint(pt) {
    const s = this.stroke; if (!s) return;
    if (s.mix === undefined) this._initMix(s);
    s.pts.push(pt.x, pt.y, pt.p, pt.alt ?? 1.5708, pt.az ?? 0, (pt.t ?? performance.now()) - s.t0);
    let { data, count } = s.builder.add(pt);
    if (!count) return;
    if (s.wc) {
      if (this.dabTransform) ({ data, count } = this.dabTransform(data, count, this.doc));
      this.wet.dabs(data, count, s.brush); s.any = true; this.render(); return;
    }
    if (s.mix) { this._mixDabs(s, data, count); s.any = true; this.render(); return; }
    if (this.dabTransform) { ({ data, count } = this.dabTransform(data, count, this.doc)); s.full = true; }
    this.g.dabs(this.mask, data, count, s.brush, s.seed % 1000, s.builder.flow);
    if (s.dual) {
      let { data: d2, count: c2 } = s.dual.add(pt);
      if (c2 && this.dabTransform) ({ data: d2, count: c2 } = this.dabTransform(d2, c2, this.doc));
      if (c2) this.g.dabs(this.mask2, d2, c2, s.dualBrush, (s.seed + 7) % 1000, 1);
    }
    s.any = true;
    this.render();
  }

  // Replace the whole stroke path (shapes, QuickShape).
  restroke(points) {
    const s = this.stroke; if (!s) return;
    this.g.clear(this.mask);
    s.builder = new StrokeBuilder(s.brush, { size: s.size, flow: s.flow, seed: s.seed, streamline: 0 });
    s.builder.filters = [];
    if (s.dual) { this.g.clear(this.mask2); s.dual = new StrokeBuilder(s.dualBrush, { size: s.size * (s.brush.dualSize || .5), flow: 1, seed: s.seed + 7, streamline: 0 }); s.dual.filters = []; }
    s.pts = []; s.any = false;
    if (s.wc) this.wet.restart();
    else if (s.mix) { const l = this.layerById(s.layerId); if (l) this.g.copy(l.t, this.backup); s.prev = null; s.dabN = 0; s.travel = 0; }
    for (const p of points) this.strokePoint(p);
  }

  cancelStroke() {
    const s = this.stroke; if (s?.wc) { this.wet.cancel(); this.stroke = null; return; }
    if (s?.mix) { const l = this.layerById(s.layerId); if (l) this.g.copy(l.t, this.backup); }
    this.stroke = null; this.dirty();
  }

  // Smudge tool and wet brushes paint through the pickup pipeline straight onto the layer (backup kept for undo/cancel).
  _initMix(s) {
    const l = this.layerById(s.layerId), d = this.doc, g = this.g;
    s.mix = !!l && s.target !== 'mask' && (s.tool === 'smudge' || (s.tool !== 'eraser' && (s.brush.wetMix || 0) > 0));
    if (!s.mix) return;
    if (!this.backup || this.backup.w !== d.w || this.backup.h !== d.h) { g.free(this.backup); this.backup = g.target(d.w, d.h); }
    g.copy(this.backup, l.t);
    if (!this.pickTex) this.pickTex = g.target(96, 96);
    s.prev = null; s.dabN = 0; s.travel = 0;
  }

  _mixDabs(s, data, count) {
    const l = this.layerById(s.layerId); if (!l) return;
    const smudge = s.tool === 'smudge', wet = Math.min(1, s.brush.wetMix || 0), load = s.brush.paintLoad ?? 1;
    for (let i = 0; i < count; i++) {
      const o = i * DAB_FLOATS, x = data[o], y = data[o + 1], size = data[o + 2], a = data[o + 3];
      const first = !s.prev, px = first ? x : s.prev[0], py = first ? y : s.prev[1];
      // Distance-based mixing so results do not depend on dab spacing.
      const step = first ? 0 : Math.hypot(x - px, y - py); s.travel = (s.travel || 0) + step;
      const per = (rate) => 1 - Math.pow(1 - Math.min(.99, rate), step);
      let k, charge;
      if (smudge) { k = first ? 1 : per(.002 + .03 * (1 - s.opacity)); charge = 0; }
      else {
        const loadF = load >= 1 ? 1 : Math.exp(-s.travel / (s.size * 30 * Math.max(.05, load)));
        k = first ? 1 : per(wet * .012);
        charge = first ? (1 - wet) * .6 : per((1 - wet) * .02 * loadF);
      }
      const live = smudge || wet >= 1; // smudge & blenders drag live paint; wet brushes mix with the colour that was underneath
      this.g.mixDab(l.t, this.pickTex, { x, y, size, alpha: smudge ? a : a * s.opacity, px: live ? px : x, py: live ? py : y, src: live ? l.t : this.backup, k, charge, rgb: s.rgb, brush: s.brush });
      s.prev = [x, y]; s.dabN++;
    }
  }

  endStroke() {
    const s = this.stroke; if (!s) return;
    this.stroke = null;
    if (s.wc) {
      if (!s.any) { this.wet.cancel(); return; }
      this.onStrokeRecorded({ t: Date.now(), tool: s.tool, brush: s.brush.id, rgb: s.rgb, size: s.size, opacity: s.opacity, flow: s.flow, seed: s.seed, layerId: s.layerId, pts: new Float32Array(s.pts) });
      this.wet.end(s); this.dirty(); return;
    }
    if (!s.any) { this.dirty(); return; }
    const l = this.layerById(s.layerId), d = this.doc, bb = s.full ? [0, 0, d.w, d.h] : s.builder.bounds;
    const x0 = Math.max(0, Math.floor(bb[0])), y0 = Math.max(0, Math.floor(bb[1]));
    const x1 = Math.min(d.w, Math.ceil(bb[2])), y1 = Math.min(d.h, Math.ceil(bb[3]));
    if (x1 <= x0 || y1 <= y0) { this.dirty(); return; }
    const rect = [x0, y0, x1 - x0, y1 - y0];
    if (s.mix) {
      if (!this.noHistory) this._pushPixels(l.id, rect, this.g.read(this.backup, ...rect), this.g.read(l.t, ...rect), s.tool);
    } else {
    const key = s.target === 'mask' && l.mask ? 'mask' : 't', tex = l[key];
    const rgb = key === 'mask' ? [1, 1, 1] : s.rgb, lock = key === 'mask' ? false : l.alphaLock;
    // Graphite leads composite through their darkness ceiling, reading the layer's current pixels from a copy.
    const graphite = key === 't' && s.brush.graphite > 0 && s.mode === 'paint' && !s.dualTex ? { cap: s.brush.graphite, base: this.work } : null;
    if (graphite) this.g.copy(this.work, tex);
    if (this.noHistory) { this.g.applyStroke(tex, this.mask, rgb, s.opacity, s.mode, lock, this.sel, s.dualTex, graphite); this.dirty(); return; }
    const before = this.g.read(tex, ...rect);
    this.g.applyStroke(tex, this.mask, rgb, s.opacity, s.mode, lock, this.sel, s.dualTex, graphite);
    const after = this.g.read(tex, ...rect);
    this._pushPixels(l.id, rect, before, after, s.tool, key);
    }
    this.onStrokeRecorded({
      t: Date.now(), tool: s.tool, brush: s.brush.id, rgb: s.rgb, size: s.size, opacity: s.opacity,
      flow: s.flow, seed: s.seed, layerId: l.id, pts: new Float32Array(s.pts),
    });
    this.dirty(); this.onChange([l.id]);
  }

  _pushPixels(layerId, rect, before, after, label = 'paint', key = 't') {
    const self = this;
    this.history.push({
      label, bytes: before.byteLength + after.byteLength, layerId: key === 't' ? layerId : null,
      undo() { const l = self.layerById(layerId); if (l?.[key]) { self.g.write(l[key], before, ...rect); self.dirty(); self.onChange([layerId]); } },
      redo() { const l = self.layerById(layerId); if (l?.[key]) { self.g.write(l[key], after, ...rect); self.dirty(); self.onChange([layerId]); } },
    });
  }

  undo() { if (this.stroke || this.beforeHistory?.()) return; this.history.undo(); }
  redo() { if (this.stroke || this.beforeHistory?.()) return; this.history.redo(); }

  // ---------- layer ops (all undoable) ----------
  _structural(label, fn) {
    // Snapshot of list order/props; layer objects (and their textures) are kept alive by the command.
    const snap = () => ({ layers: this.doc.layers.slice(), props: this.doc.layers.map((l) => ({ ...l })), active: this.doc.active, groups: this.doc.groups.map((x) => ({ ...x })) });
    const restore = (s) => {
      this.doc.layers = s.layers.slice();
      s.props.forEach((p, i) => Object.assign(s.layers[i], { name: p.name, visible: p.visible, opacity: p.opacity, blend: p.blend, alphaLock: p.alphaLock, clip: p.clip, locked: p.locked, group: p.group, reference: p.reference, mask: p.mask, editMask: p.editMask }));
      this.doc.groups = s.groups.map((x) => ({ ...x }));
      this.doc.active = Math.min(s.active, this.doc.layers.length - 1);
      this.dirty(); this.onLayers(); this.onChange(this.doc.layers.map((l) => l.id));
    };
    const before = snap(); fn(); const after = snap();
    const refs = new Set([...before.layers, ...after.layers]);
    this.history.push({ label, bytes: 1024, refs, undo: () => restore(before), redo: () => restore(after), dispose: (why, stack) => this._releaseLayers(refs, stack) });
    this.dirty(); this.onLayers(); this.onChange(this.doc.layers.map((l) => l.id));
  }

  // Free GPU textures of layers that are neither in the document nor referenced by any remaining history step.
  _releaseLayers(cand, stack = []) {
    if (!this.doc) return;
    const live = new Set(this.doc.layers); for (const c of stack) c.refs?.forEach((l) => live.add(l));
    for (const l of cand) if (!live.has(l)) { this.g.free(l.t); if (l.mask) this.g.free(l.mask); l.t = null; l.mask = null; }
  }

  get maxLayers() { const d = this.doc; return d ? maxLayersFor(d.w, d.h) : 999; }

  addLayer(opts = {}) {
    if (this.doc.layers.length >= this.maxLayers) { this.onLimit?.(this.maxLayers); return this.layer; }
    this._structural('add layer', () => {
      const l = this._makeLayer({ name: opts.name || `Layer ${this.doc.layers.length + 1}`, ...opts });
      const at = this.doc.active + 1;
      this.doc.layers.splice(at, 0, l); this.doc.active = at;
    });
    return this.layer;
  }

  deleteLayer(i = this.doc.active) {
    if (this.doc.layers.length <= 1) { this.clearLayer(i); return; }
    this._structural('delete layer', () => {
      this.doc.layers.splice(i, 1);
      this.doc.active = Math.max(0, Math.min(i, this.doc.layers.length - 1) - (i > 0 && i >= this.doc.layers.length ? 0 : 0));
      if (this.doc.active >= this.doc.layers.length) this.doc.active = this.doc.layers.length - 1;
    });
  }

  duplicateLayer(i = this.doc.active) {
    this._structural('duplicate layer', () => {
      const src = this.doc.layers[i];
      const l = this._makeLayer({ name: `${src.name} copy`, visible: src.visible, opacity: src.opacity, blend: src.blend, alphaLock: src.alphaLock, clip: src.clip, group: src.group });
      this.g.copy(l.t, src.t);
      if (src.mask) { l.mask = this.g.target(this.doc.w, this.doc.h); this.g.copy(l.mask, src.mask); }
      this.doc.layers.splice(i + 1, 0, l); this.doc.active = i + 1;
    });
  }

  moveLayer(from, to) {
    if (from === to || to < 0 || to >= this.doc.layers.length) return;
    this._structural('reorder', () => {
      const activeId = this.layer.id;
      const [l] = this.doc.layers.splice(from, 1); this.doc.layers.splice(to, 0, l);
      const below = this.doc.layers[to - 1], above = this.doc.layers[to + 1];
      if (below?.group && below.group === above?.group) l.group = below.group;
      else if (l.group && below?.group !== l.group && above?.group !== l.group) l.group = null;
      this.doc.active = this.doc.layers.findIndex((x) => x.id === activeId);
    });
  }

  setLayer(i, props) { this._structural('layer props', () => Object.assign(this.doc.layers[i], props)); }
  // Live (non-undoable) update, e.g. while dragging an opacity slider; commit with setLayer.
  previewLayer(i, props) { Object.assign(this.doc.layers[i], props); this.dirty(); }
  selectLayer(i) { this.doc.active = i; this.onLayers(); }

  mergeDown(i = this.doc.active) {
    if (i <= 0) return;
    const g = this.g, up = this.doc.layers[i], low = this.doc.layers[i - 1];
    const before = g.read(low.t);
    // Merge result: upper over lower with upper's opacity/mode.
    g.composite(this.work, up.t, low.t, up.visible ? up.opacity : 0, up.blend);
    g.copy(low.t, this.work);
    const after = g.read(low.t);
    const self = this, layers0 = this.doc.layers.slice(), lowId = low.id;
    this.doc.layers.splice(i, 1); this.doc.active = i - 1;
    const layers1 = this.doc.layers.slice();
    this.history.push({
      label: 'merge', bytes: before.byteLength * 2, refs: new Set(layers0),
      undo() { self.g.write(low.t, before); self.doc.layers = layers0.slice(); self.doc.active = i; self.dirty(); self.onLayers(); self.onChange([lowId, up.id]); },
      redo() { self.g.write(low.t, after); self.doc.layers = layers1.slice(); self.doc.active = i - 1; self.dirty(); self.onLayers(); self.onChange([lowId]); },
    });
    this.dirty(); this.onLayers(); this.onChange([lowId]);
  }

  // ----- masks -----
  addMask(i = this.doc.active) {
    const l = this.doc.layers[i]; if (!l || l.mask) return;
    const m = this.g.target(this.doc.w, this.doc.h);
    if (this.sel) this.g.copy(m, this.sel); else this.g.clear(m, 1, 1, 1, 1);
    this._structural('add mask', () => { l.mask = m; l.editMask = true; });
  }
  deleteMask(i = this.doc.active) { const l = this.doc.layers[i]; if (l?.mask) this._structural('delete mask', () => { l.mask = null; l.editMask = false; }); }
  setMaskEditing(i, on) { const l = this.doc.layers[i]; if (!l?.mask) return; l.editMask = on; this.onLayers(); }
  invertMask(i = this.doc.active) {
    const l = this.doc.layers[i], d = this.doc; if (!l?.mask) return;
    const before = this.g.read(l.mask), after = new Uint8Array(before.length);
    for (let k = 0; k < before.length; k += 4) { const v = 255 - before[k + 3]; after[k] = after[k + 1] = after[k + 2] = after[k + 3] = v; }
    this.g.write(l.mask, after);
    this._pushPixels(l.id, [0, 0, d.w, d.h], before, after, 'invert mask', 'mask');
    this.dirty(); this.onChange([l.id]); this.onLayers();
  }
  applyMask(i = this.doc.active) {
    const l = this.doc.layers[i], d = this.doc, g = this.g; if (!l?.mask) return;
    const before = g.read(l.t);
    g.clear(this.gA); g.composite(this.gB, l.t, this.gA, 1, 0, null, l.mask); g.copy(l.t, this.gB);
    const after = g.read(l.t), m = l.mask, self = this;
    l.mask = null; l.editMask = false;
    this.history.push({
      label: 'apply mask', bytes: before.byteLength * 2, dispose: (why) => { if (why !== 'redo' && m && l.mask !== m) self.g.free(m); },
      undo() { g.write(l.t, before); l.mask = m; self.dirty(); self.onLayers(); self.onChange([l.id]); },
      redo() { g.write(l.t, after); l.mask = null; l.editMask = false; self.dirty(); self.onLayers(); self.onChange([l.id]); },
    });
    this.dirty(); this.onLayers(); this.onChange([l.id]);
  }

  // ----- multi-layer ops -----
  setLayers(indices, props) { this._structural('layers props', () => indices.forEach((i) => Object.assign(this.doc.layers[i], props))); }
  deleteLayers(indices) {
    const keep = this.doc.layers.filter((_, i) => !indices.includes(i));
    if (!keep.length) return;
    this._structural('delete layers', () => { const id = this.layer.id; this.doc.layers = keep; const k = keep.findIndex((x) => x.id === id); this.doc.active = k >= 0 ? k : keep.length - 1; });
  }
  groupLayers(indices, name) {
    indices = [...new Set(indices)].sort((x, y) => x - y); if (!indices.length) return null;
    const id = newId();
    this._structural('group', () => {
      const L = this.doc.layers, picked = indices.map((i) => L[i]), activeId = this.layer.id;
      const rest = L.filter((_, i) => !indices.includes(i));
      const at = indices[indices.length - 1] - (indices.length - 1); // stack where the top-most one was
      picked.forEach((l) => { l.group = id; });
      rest.splice(at, 0, ...picked); this.doc.layers = rest;
      this.doc.groups.push({ id, name: name || `Group ${this.doc.groups.length + 1}`, visible: true, opacity: 1, collapsed: false });
      this.doc.active = rest.findIndex((x) => x.id === activeId);
    });
    return id;
  }
  ungroup(gid) { this._structural('ungroup', () => { this.doc.layers.forEach((l) => { if (l.group === gid) l.group = null; }); this.doc.groups = this.doc.groups.filter((x) => x.id !== gid); }); }
  setGroup(gid, props, undoable = true) {
    const G = this.doc.groups.find((x) => x.id === gid); if (!G) return;
    if (undoable) this._structural('group props', () => Object.assign(G, props)); else { Object.assign(G, props); this.dirty(); this.onLayers(); }
  }
  // Merge the given layers (any order) into the lowest one, respecting opacity/blend/masks/visibility.
  mergeLayers(indices, label = 'merge') {
    indices = [...new Set(indices)].sort((x, y) => x - y); if (indices.length < 2) return;
    const g = this.g, L = this.doc.layers, low = L[indices[0]];
    const before = g.read(low.t), props0 = { opacity: low.opacity, blend: low.blend, mask: low.mask, clip: low.clip, alphaLock: low.alphaLock, editMask: low.editMask, visible: low.visible };
    g.clear(this.gA); let a = this.gA, b = this.gB;
    for (const i of indices) { const l = L[i]; if (!l.visible) continue; g.composite(b, l.t, a, l.opacity, l.blend, null, l.mask); [a, b] = [b, a]; }
    g.copy(low.t, a);
    const after = g.read(low.t), self = this, layers0 = L.slice(), active0 = this.doc.active;
    const props1 = { opacity: 1, blend: 0, mask: null, clip: false, alphaLock: false, editMask: false, visible: true };
    const layers1 = L.filter((x, i) => i === indices[0] || !indices.includes(i));
    const apply = () => { this.doc.layers = layers1.slice(); this.doc.active = layers1.indexOf(low); Object.assign(low, props1); };
    apply();
    this.history.push({
      label, bytes: before.byteLength * 2, refs: new Set(layers0),
      undo() { g.write(low.t, before); Object.assign(low, props0); self.doc.layers = layers0.slice(); self.doc.active = active0; self.dirty(); self.onLayers(); self.onChange([low.id]); },
      redo() { g.write(low.t, after); apply(); self.dirty(); self.onLayers(); self.onChange([low.id]); },
    });
    this.dirty(); this.onLayers(); this.onChange([low.id]);
  }
  flatten() {
    const groups0 = this.doc.groups.map((x) => ({ ...x })), meta0 = this.doc.layers.map((l) => [l, l.name, l.group]);
    this.mergeLayers(this.doc.layers.map((_, i) => i), 'flatten');
    const l = this.layer, cmd = this.history.stack[this.history.stack.length - 1]; if (!l || cmd?.label !== 'flatten') return;
    const set = () => { l.name = 'Flattened'; l.group = null; this.doc.groups = []; };
    set(); this.onLayers();
    const u = cmd.undo, r = cmd.redo;
    cmd.undo = () => { meta0.forEach(([x, n, g]) => { x.name = n; x.group = g; }); this.doc.groups = groups0.map((x) => ({ ...x })); u(); };
    cmd.redo = () => { r(); set(); this.onLayers(); };
  }

  clearLayer(i = this.doc.active) {
    const l = this.doc.layers[i], d = this.doc;
    const before = this.g.read(l.t); this.g.clear(l.t);
    this._pushPixels(l.id, [0, 0, d.w, d.h], before, new Uint8Array(before.length), 'clear');
    this.dirty(); this.onChange([l.id]);
  }

  // Draw a canvas/image (straight alpha, doc-sized) onto a new layer.
  addImageLayer(source, name = 'Image', { cx = null, cy = null } = {}) {
    const d = this.doc, c = document.createElement('canvas'); c.width = d.w; c.height = d.h;
    const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
    const sw = source.width || source.naturalWidth, sh = source.height || source.naturalHeight;
    if (source instanceof HTMLCanvasElement && sw === d.w && sh === d.h && cx === null) ctx.drawImage(source, 0, 0);
    else {
      const k = Math.min(d.w * .8 / sw, d.h * .8 / sh, 1), w = sw * k, h = sh * k;
      const x = Math.max(0, Math.min(d.w - w, (cx ?? d.w / 2) - w / 2)), y = Math.max(0, Math.min(d.h - h, (cy ?? d.h / 2) - h / 2));
      ctx.drawImage(source, x, y, w, h);
    }
    return this.addLayer({ name, image: c });
  }

  // ---------- canvas reshape (resize / crop / extend / rotate / flip) ----------
  // A = [a b c d e f] maps old doc px -> new doc px: x' = a x + c y + e, y' = b x + d y + f.
  reshape(W, H, A, label = 'canvas') {
    const g = this.g, d = this.doc;
    W = Math.max(1, Math.round(W)); H = Math.max(1, Math.round(H));
    const [a, b, c, dd, e, f] = A;
    const mat = new Float32Array([a * 2 / W, b * 2 / H, 0, c * 2 / W, dd * 2 / H, 0, e * 2 / W - 1, f * 2 / H - 1, 1]);
    const old = { w: d.w, h: d.h, tex: d.layers.map((l) => [l, l.t, l.mask]) };
    const neu = { w: W, h: H, tex: d.layers.map((l) => {
      const t = g.target(W, H); g.clear(t); g.draw(t, l.t, mat);
      let m = null; if (l.mask) { m = g.target(W, H); g.clear(m, 1, 1, 1, 1); g.draw(m, l.mask, mat); }
      return [l, t, m];
    }) };
    const apply = (st) => {
      d.w = st.w; d.h = st.h; st.tex.forEach(([l, t, m]) => { l.t = t; l.mask = m; });
      this._allocWork(); this.onReshape?.(); this.dirty(); this.onLayers(); this.onChange(d.layers.map((l) => l.id));
    };
    apply(neu);
    const bytes = W * H * 4 * d.layers.length + old.w * old.h * 4 * d.layers.length;
    const inUse = (t) => d.layers.some((l) => l.t === t || l.mask === t);
    const free = (st) => st.tex.forEach(([, t, m]) => { if (t && !inUse(t)) g.free(t); if (m && !inUse(m)) g.free(m); });
    this.history.push({ label, bytes, refs: new Set(d.layers), undo: () => apply(old), redo: () => apply(neu), dispose: (why) => free(why === 'redo' ? neu : old) });
  }

  // Lossless 90° rotations / flips: transform in place, free the old textures at once; undo = inverse op.
  _reshapeRaw(W, H, A) {
    const g = this.g, d = this.doc, [a, b, c, dd, e, f] = A;
    const mat = new Float32Array([a * 2 / W, b * 2 / H, 0, c * 2 / W, dd * 2 / H, 0, e * 2 / W - 1, f * 2 / H - 1, 1]);
    for (const l of d.layers) {
      const t = g.target(W, H); g.clear(t); g.draw(t, l.t, mat); g.free(l.t); l.t = t;
      if (l.mask) { const m = g.target(W, H); g.clear(m, 1, 1, 1, 1); g.draw(m, l.mask, mat); g.free(l.mask); l.mask = m; }
    }
    d.w = W; d.h = H; this._allocWork(); this.onReshape?.(); this.dirty(); this.onLayers(); this.onChange(d.layers.map((l) => l.id));
  }
  _rot(cw) { const { w, h } = this.doc; this._reshapeRaw(h, w, cw ? [0, 1, -1, 0, h, 0] : [0, -1, 1, 0, 0, w]); }
  _flip(hz) { const { w, h } = this.doc; this._reshapeRaw(w, h, hz ? [-1, 0, 0, 1, w, 0] : [1, 0, 0, -1, 0, h]); }

  _allocWork() {
    const g = this.g, { w, h } = this.doc;
    [this.mask, this.work, this.compA, this.compB, this.gA, this.gB, this._small, this._thumb, this.backup].forEach((t) => g.free(t)); this.backup = null;
    this._small = this._thumb = null;
    if (this.sel) { g.free(this.sel); this.sel = null; }
    this.mask = g.target(w, h, true); this.work = g.target(w, h);
    this.compA = g.target(w, h); this.compB = g.target(w, h);
    this.gA = g.target(w, h); this.gB = g.target(w, h);
  }

  resizeCanvas(W, H) { const d = this.doc; this.reshape(W, H, [W / d.w, 0, 0, H / d.h, 0, 0], 'resize'); }
  cropExtend(W, H, ax = .5, ay = .5) { const d = this.doc; this.reshape(W, H, [1, 0, 0, 1, Math.round((W - d.w) * ax), Math.round((H - d.h) * ay)], 'crop'); }
  cropTo(x0, y0, x1, y1) { x0 = Math.floor(x0); y0 = Math.floor(y0); this.reshape(Math.ceil(x1) - x0, Math.ceil(y1) - y0, [1, 0, 0, 1, -x0, -y0], 'crop'); }
  rotateCanvas(cw = true) { this._rot(cw); this.history.push({ label: 'rotate canvas', bytes: 1024, undo: () => this._rot(!cw), redo: () => this._rot(cw) }); }
  flipCanvas(horizontal = true) { this._flip(horizontal); this.history.push({ label: 'flip canvas', bytes: 1024, undo: () => this._flip(horizontal), redo: () => this._flip(horizontal) }); }

  // Watercolour boundary lock: the region (from line art on the other visible layers, or the reference layer)
  // that contains (x, y). Returns { w, h, px (RGBA bytes, R = inside), share } at full or half resolution,
  // or null when there is no line art to lock to. The reference is cached until another layer changes.
  boundaryRegion(x, y) {
    const d = this.doc, L = d.layers, act = this.layer; if (!act) return null;
    const refL = L.find((l) => l.reference && l.visible && l !== act);
    const others = L.filter((l) => l !== act && l.visible);
    if (!refL && !others.length) return null;
    const base = (refL ? 'r' + refL.id : others.map((l) => `${l.id}:${l.opacity}:${l.blend}`).join(',')) + `|${act.id}|${d.w}x${d.h}`;
    const applied = this.history.stack.slice(0, this.history.index);
    let ref = this._bRef?.base === base ? this._bRef : null;
    if (ref) { // still valid if every history change since only touched the active (watercolour) layer
      const A = new Set(applied), B = new Set(ref.applied);
      if (applied.some((c) => !B.has(c) && c.layerId !== act.id) || ref.applied.some((c) => !A.has(c) && c.layerId !== act.id)) ref = null;
    }
    if (!ref) {
      let px;
      if (refL) px = this.g.read(refL.t);
      else { const v = act.visible; act.visible = false; try { this._composite(false); px = this.g.read(this.compA); } finally { act.visible = v; this._compDirty = true; } }
      ref = this._bRef = { base, px, w: d.w, h: d.h };
    }
    ref.applied = applied;
    const W = ref.w, H = ref.h, s = W * H > 4.2e6 ? 2 : 1, w = Math.ceil(W / s), h = Math.ceil(H / s);
    const sx0 = Math.max(0, Math.min(w - 1, Math.floor(x / s))), sy0 = Math.max(0, Math.min(h - 1, Math.floor(y / s)));
    const P = ref.px, at = (xx, yy) => ((Math.min(H - 1, yy * s) * W) + Math.min(W - 1, xx * s)) * 4;
    const i0 = at(sx0, sy0), r0 = P[i0], g0 = P[i0 + 1], b0 = P[i0 + 2], a0 = P[i0 + 3];
    const tol = 150;
    const match = (xx, yy) => { const i = at(xx, yy); return Math.abs(P[i] - r0) + Math.abs(P[i + 1] - g0) + Math.abs(P[i + 2] - b0) + 1.5 * Math.abs(P[i + 3] - a0) <= tol; };
    const seen = new Uint8Array(w * h), stack = [sx0, sy0]; let n = 0;
    while (stack.length) {
      const sy = stack.pop(); let sx = stack.pop(), i = sy * w + sx;
      while (sx >= 0 && !seen[i] && match(sx, sy)) { sx--; i--; }
      sx++; i++;
      let up = false, dn = false;
      while (sx < w && !seen[i] && match(sx, sy)) {
        seen[i] = 1; n++;
        if (sy > 0) { if (!seen[i - w] && match(sx, sy - 1)) { if (!up) { stack.push(sx, sy - 1); up = true; } } else up = false; }
        if (sy < h - 1) { if (!seen[i + w] && match(sx, sy + 1)) { if (!dn) { stack.push(sx, sy + 1); dn = true; } } else dn = false; }
        sx++; i++;
      }
    }
    const out = new Uint8Array(w * h * 4);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const i = yy * w + xx;
      // grow 1px so paint reaches under the anti-aliased edge of the line
      const hit = seen[i] || (xx > 0 && seen[i - 1]) || (xx < w - 1 && seen[i + 1]) || (yy > 0 && seen[i - w]) || (yy < h - 1 && seen[i + w]);
      if (hit) { const o = i * 4; out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 255; }
    }
    return { w, h, px: out, share: n / (w * h) };
  }

  // ---------- fill & pick ----------
  // gap > 0 (px): Smart Fill — line gaps up to ~2·gap px are treated as closed, then the fill grows back up to the
  // real line (never across it), so open line art still fills cleanly. Edges: the fill reaches under anti-aliased
  // line edges (edge protection keeps it from spilling over the line).
  floodFill(x, y, rgb, tolerance = 32, gap = 0) {
    const d = this.doc, W = d.w, H = d.h;
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const refL = d.layers.find((x) => x.reference && x.visible);
    let ref;
    if (refL) ref = this.g.read(refL.t); else { this._composite(false); ref = this.g.read(this.compA); }
    const l = this.layer, px = this.g.read(l.t);
    const i0 = (y * W + x) * 4, r0 = ref[i0], g0 = ref[i0 + 1], b0 = ref[i0 + 2], a0 = ref[i0 + 3];
    const tol = tolerance * 4;
    let match = (i) => Math.abs(ref[i] - r0) + Math.abs(ref[i + 1] - g0) + Math.abs(ref[i + 2] - b0) + Math.abs(ref[i + 3] - a0) <= tol;
    let wall = null;
    if (gap > 0) {
      // barrier = pixels that don't match; dilate it by `gap` (separable square window via prefix sums)
      wall = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) wall[i] = match(i * 4) ? 0 : 1;
      const r = Math.round(gap), tmp = new Uint8Array(W * H), dil = new Uint8Array(W * H), row = new Int32Array(Math.max(W, H) + 1);
      for (let yy = 0; yy < H; yy++) { const o = yy * W; row[0] = 0; for (let xx = 0; xx < W; xx++) row[xx + 1] = row[xx] + wall[o + xx]; for (let xx = 0; xx < W; xx++) tmp[o + xx] = row[Math.min(W, xx + r + 1)] - row[Math.max(0, xx - r)] > 0 ? 1 : 0; }
      for (let xx = 0; xx < W; xx++) { row[0] = 0; for (let yy = 0; yy < H; yy++) row[yy + 1] = row[yy] + tmp[yy * W + xx]; for (let yy = 0; yy < H; yy++) dil[yy * W + xx] = row[Math.min(H, yy + r + 1)] - row[Math.max(0, yy - r)] > 0 ? 1 : 0; }
      if (dil[y * W + x]) { dil.fill(0); for (let i = 0; i < W * H; i++) dil[i] = wall[i]; } // tapped inside a thin spot: plain fill
      match = (i) => !dil[i >> 2];
    }
    const seen = new Uint8Array(W * H), stack = [x, y];
    let minX = x, minY = y, maxX = x, maxY = y;
    while (stack.length) {
      const sy = stack.pop(); let sx = stack.pop();
      let i = sy * W + sx;
      while (sx >= 0 && !seen[i] && match(i * 4)) { sx--; i--; }
      sx++; i++;
      let up = false, dn = false;
      while (sx < W && !seen[i] && match(i * 4)) {
        seen[i] = 1;
        if (sx < minX) minX = sx; if (sx > maxX) maxX = sx; if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
        if (sy > 0) { const u = i - W; if (!seen[u] && match(u * 4)) { if (!up) { stack.push(sx, sy - 1); up = true; } } else up = false; }
        if (sy < H - 1) { const dd = i + W; if (!seen[dd] && match(dd * 4)) { if (!dn) { stack.push(sx, sy + 1); dn = true; } } else dn = false; }
        sx++; i++;
      }
    }
    if (wall) {
      // grow back toward the real lines (up to gap + 1 px), through open pixels only
      const lim = Math.round(gap) + 1; let front = []; for (let i = 0; i < W * H; i++) if (seen[i]) { const xx = i % W, yy = (i / W) | 0; if ((xx > 0 && !seen[i - 1]) || (xx < W - 1 && !seen[i + 1]) || (yy > 0 && !seen[i - W]) || (yy < H - 1 && !seen[i + W])) front.push(i); }
      for (let step = 0; step < lim && front.length; step++) {
        const next = [];
        for (const i of front) { const xx = i % W; for (const j of [xx > 0 ? i - 1 : -1, xx < W - 1 ? i + 1 : -1, i - W, i + W]) { if (j < 0 || j >= W * H || seen[j] || wall[j]) continue; seen[j] = 1; next.push(j); const jx = j % W, jy = (j / W) | 0; if (jx < minX) minX = jx; if (jx > maxX) maxX = jx; if (jy < minY) minY = jy; if (jy > maxY) maxY = jy; } }
        front = next;
      }
    }
    // grow 1px to cover anti-aliased edges
    minX = Math.max(0, minX - 1); minY = Math.max(0, minY - 1); maxX = Math.min(W - 1, maxX + 1); maxY = Math.min(H - 1, maxY + 1);
    const rw = maxX - minX + 1, rh = maxY - minY + 1;
    const before = new Uint8Array(rw * rh * 4), after = new Uint8Array(rw * rh * 4);
    const R = rgb[0] * 255, G = rgb[1] * 255, B = rgb[2] * 255;
    for (let yy = 0; yy < rh; yy++) for (let xx = 0; xx < rw; xx++) {
      const gx = minX + xx, gy = minY + yy, gi = gy * W + gx, si = gi * 4, o = (yy * rw + xx) * 4;
      before[o] = px[si]; before[o + 1] = px[si + 1]; before[o + 2] = px[si + 2]; before[o + 3] = px[si + 3];
      let hit = seen[gi];
      if (!hit) hit = (gx > 0 && seen[gi - 1]) || (gx < W - 1 && seen[gi + 1]) || (gy > 0 && seen[gi - W]) || (gy < H - 1 && seen[gi + W]);
      if (hit) { after[o] = R; after[o + 1] = G; after[o + 2] = B; after[o + 3] = 255; }
      else { after[o] = px[si]; after[o + 1] = px[si + 1]; after[o + 2] = px[si + 2]; after[o + 3] = px[si + 3]; }
    }
    const rect = [minX, minY, rw, rh];
    this.g.write(l.t, after, ...rect);
    this._pushPixels(l.id, rect, before, after, 'fill');
    this.dirty(); this.onChange([l.id]);
  }

  pick(x, y) {
    const d = this.doc; x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= d.w || y >= d.h) return null;
    this._composite(false);
    const p = this.g.read(this.compA, x, y, 1, 1), a = p[3] / 255, bg = d.bg;
    return [0, 1, 2].map((k) => p[k] / 255 + bg[k] * (1 - a));
  }

  // ---------- readback / export ----------
  // Returns straight-alpha ImageData of the full composite (optionally with background).
  compositeImageData(withBg = true, maxSide = 0) {
    const d = this.doc, g = this.g;
    this._composite(false);
    let w = d.w, h = d.h;
    if (maxSide && Math.max(w, h) > maxSide) { const k = maxSide / Math.max(w, h); w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k)); }
    const out = (w === d.w && h === d.h) ? this.compB : (this._small?.w === w && this._small?.h === h ? this._small : (g.free(this._small), this._small = g.target(w, h)));
    g.clear(out);
    g.draw(out, this.compA, fitMat(d.w, d.h, w, h), { bg: withBg ? d.bg : [0, 0, 0, 0] });
    this._compDirty = true;
    return toImageData(g.read(out), w, h);
  }

  layerImageData(l, maxSide = 0, key = 't') {
    const d = this.doc, g = this.g, src = l[key];
    if (!maxSide) return toImageData(g.read(src), d.w, d.h);
    const k = Math.min(1, maxSide / Math.max(d.w, d.h)), w = Math.max(1, Math.round(d.w * k)), h = Math.max(1, Math.round(d.h * k));
    if (!(this._thumb?.w === w && this._thumb?.h === h)) { g.free(this._thumb); this._thumb = g.target(w, h); }
    g.clear(this._thumb); g.draw(this._thumb, src, fitMat(d.w, d.h, w, h));
    return toImageData(g.read(this._thumb), w, h);
  }

  async exportBlob(type = 'image/png', quality = .92) {
    const bg0 = this.doc.bg; if (type === 'image/jpeg' && bg0[3] < 1) this.doc.bg = [1, 1, 1, 1];
    const img = this.compositeImageData(true); this.doc.bg = bg0; // auto-watermark hook: draw onto `c` below
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    c.getContext('2d').putImageData(img, 0, 0);
    return new Promise((r) => c.toBlob(r, type, quality));
  }

  // Render a brush preview into a 2D canvas using the real engine.
  previewBrush(canvas, brush, size, rgb, { opacity = 1, flow = 1, dark = false } = {}) {
    const g = this.g, w = canvas.width, h = canvas.height;
    if (!(this._pv?.w === w && this._pv?.h === h)) { g.free(this._pv); g.free(this._pvm); this._pv = g.target(w, h); this._pvm = g.target(w, h, true); }
    g.clear(this._pvm); g.clear(this._pv);
    if (brush.wc) return this._previewWet(canvas, brush, size, rgb, opacity, flow);
    const b = new StrokeBuilder(brush, { size, flow, seed: 7 });
    b.filters = [];
    let b2 = null, db = null;
    if (brush.dualShape && !(brush.wetMix > 0)) {
      if (!(this._pvm2?.w === w && this._pvm2?.h === h)) { g.free(this._pvm2); this._pvm2 = g.target(w, h, true); }
      g.clear(this._pvm2); db = dualBrushOf(brush); b2 = new StrokeBuilder(db, { size: size * (brush.dualSize || .5), flow: 1, seed: 14 }); b2.filters = [];
    }
    const N = 80;
    for (let i = 0; i <= N; i++) {
      const t = i / N, x = 16 + t * (w - 32), y = h / 2 + Math.sin(t * Math.PI * 2) * h * .22;
      const p = Math.sin(t * Math.PI) * .95 + .05;
      const { data, count } = b.add({ x, y, p, alt: 1.2, az: .8 });
      if (count) g.dabs(this._pvm, data, count, brush, 7, b.flow);
      if (b2) { const r = b2.add({ x, y, p, alt: 1.2, az: .8 }); if (r.count) g.dabs(this._pvm2, r.data, r.count, db, 14, 1); }
    }
    g.applyStroke(this._pv, this._pvm, rgb, opacity, brush.blend === 'add' && dark ? 'add' : 'paint', false, null, b2 ? { tex: this._pvm2, mode: brush.dualMode } : null, brush.graphite > 0 && !b2 ? { cap: brush.graphite, base: null } : null);
    canvas.getContext('2d').putImageData(toImageData(g.read(this._pv), w, h), 0, 0);
    this.render(); // composite is untouched — just redraw the screen (no full recomposite)
  }
}

// Watercolour previews run the real wet simulation on a small private buffer.
Engine.prototype._previewWet = function (canvas, brush, size, rgb, opacity, flow) {
  const g = this.g, w = canvas.width, h = canvas.height, layer = this._pv;
  const shim = this._wcShim ||= { g, doc: null, noHistory: true, sel: null, dirty() {}, onChange() {}, layerById: () => shim.layer };
  shim.doc = { w, h }; shim.layer = { id: 'preview', t: layer, alphaLock: false }; shim.mask = this._pvm; shim.wet ||= new WetMedia(shim);
  // Transparent watercolour can't show a light colour on the dark preview background, so light colours are painted
  // as their complement and inverted afterwards (same strokes, same alpha, light-on-dark look).
  const inv = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2] > .6 && !(brush.wcOpaque > .5);
  const wm = shim.wet, s = { brush, opacity, rgb: inv ? rgb.map((c) => 1 - c) : rgb, tool: 'brush' };
  wm.begin(s, shim.layer); clearTimeout(wm.timer); wm.timer = 0;
  const b = new StrokeBuilder(brush, { size, flow, seed: 7 }); b.filters = [];
  for (let i = 0; i <= 80; i++) {
    const t = i / 80, x = 16 + t * (w - 32), y = h / 2 + Math.sin(t * Math.PI * 2) * h * .22, p = Math.sin(t * Math.PI) * .95 + .05;
    const { data, count } = b.add({ x, y, p, alt: 1.2, az: .8 });
    if (count) wm.dabs(data, count, brush);
  }
  wm.end(s); clearTimeout(wm.timer); wm.timer = 0;
  const px = g.read(layer);
  if (inv) for (let i = 0; i < px.length; i += 4) { const v = px[i + 3] - (px[i] + px[i + 1] + px[i + 2]) / 3; px[i] = px[i + 1] = px[i + 2] = Math.max(0, v); }
  canvas.getContext('2d').putImageData(toImageData(px, w, h), 0, 0);
  this.render();
};

// Secondary tip for the dual brush (its own shape, size, spacing, scatter, count, rotation; no pressure).
export function dualBrushOf(b) {
  return { ...b, shape: b.dualShape, shapeInvert: false, hardness: .7, grain: 0, grainTex: null, tooth: 0, spacing: b.dualSpacing ?? .35, scatter: b.dualScatter ?? .6,
    count: Math.max(1, Math.round(b.dualCount || 1)), sizeJitter: .35, opacityJitter: 0, angleJitter: b.dualRot ?? 1, angleMode: 'fixed', roundness: 1, tiltRound: 0,
    pressureSize: 0, pressureOpacity: 0, tiltSize: 0, tiltOpacity: 0, velocitySize: 0, velocityOpacity: 0, taper: 0, sizeScale: 1, flowMul: 1, buildup: 'max', smoothing: b.smoothing, pCurve: null };
}

// premultiplied RGBA bytes -> straight-alpha ImageData
export function toImageData(px, w, h) {
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a && a < 255) { const k = 255 / a; px[i] = Math.min(255, px[i] * k); px[i + 1] = Math.min(255, px[i + 1] * k); px[i + 2] = Math.min(255, px[i + 2] * k); }
  }
  return new ImageData(new Uint8ClampedArray(px.buffer), w, h);
}

export { BLEND_MODES, DAB_FLOATS };

// Rough GPU budget: ~1.4 GB of RGBA8 textures, minus 7 doc-sized work buffers. Keeps 4K usable and 8K safe.
export const GPU_BUDGET = 1.4 * 1024 ** 3;
export function maxLayersFor(w, h) { return Math.max(1, Math.min(999, Math.floor(GPU_BUDGET / (w * h * 4)) - 7)); }

// Colour dynamics: per-stroke hue / saturation / brightness jitter (seeded so replays match).
function jitterColor(rgb, b, seed) {
  if (!b.hueJitter && !b.satJitter && !b.briJitter) return rgb;
  let r = seed >>> 0 || 1; const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296) - .5;
  const [R, G, B] = rgb, mx = Math.max(R, G, B), mn = Math.min(R, G, B), dd = mx - mn;
  let h = 0; if (dd) h = mx === R ? ((G - B) / dd) % 6 : mx === G ? (B - R) / dd + 2 : (R - G) / dd + 4;
  h = ((h * 60 + 360) % 360 + rnd() * 360 * b.hueJitter + 360) % 360;
  const s = Math.min(1, Math.max(0, (mx ? dd / mx : 0) + rnd() * 2 * b.satJitter)), v = Math.min(1, Math.max(0, mx + rnd() * 2 * b.briJitter));
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}
