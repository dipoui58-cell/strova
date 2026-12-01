// Tracing Studio: reference images drawn above the artwork on their own 2D canvas (never part of the
// artwork or exports), with opacity, lock, move/scale/rotate/flip, grayscale, contrast, threshold,
// Lightbox (multiply), adjustable grid and automatic outline extraction into a new editable layer.
import { $, toast, esc } from './ui.js';
import { store } from './store.js';
import { decodeImage } from './imageio.js';
import { Slider } from './slider.js';

const MAX_SIDE = 2048;
let uid = 0;

export class Tracing {
  constructor(editor) {
    this.ed = editor; this.e = editor.engine; this.el = $('#trace-panel');
    this.cv = $('#ref'); this.ctx = this.cv.getContext('2d');
    this.refs = []; this.active = -1; this.moving = false; this.lightbox = false;
    this.grid = { on: false, size: 128, opacity: .35 };
    $('#tr-close').onclick = () => this.close();
    $('#file-ref').addEventListener('change', async (ev) => { const f = [...ev.target.files]; ev.target.value = ''; for (const x of f) await this.add(x); });
  }

  get ref() { return this.refs[this.active]; }
  open() { this.el.hidden = false; this.render(); }
  close() { this.el.hidden = true; this.setMoving(false); if (this.cropping) { this.cropping = false; this.persist(); this.draw(); } }
  toggle() { this.el.hidden ? this.open() : this.close(); }

  // ---------- data ----------
  async add(blob, params = {}) {
    let bmp; try { bmp = await decodeImage(blob, { maxSide: 4096 }); } catch (err) { toast('Could not open that image: ' + err.message, 3000); return; }
    const d = this.e.doc, k = Math.min(MAX_SIDE / Math.max(bmp.width, bmp.height), 1);
    const src = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
    src.getContext('2d').drawImage(bmp, 0, 0, src.width, src.height); bmp.close?.();
    const fit = Math.min(d.w * .9 / src.width, d.h * .9 / src.height);
    const r = { id: ++uid, name: (blob.name || 'Reference').replace(/\.\w+$/, '').slice(0, 24), blob, src, proc: null,
      x: d.w / 2, y: d.h / 2, s: fit, rot: 0, fx: 1, fy: 1, opacity: .5, visible: true, locked: false, gray: false, contrast: 0, threshold: 0,
      crop: { l: 0, t: 0, r: 1, b: 1 }, ...params }; // crop: non-destructive, fractions of the image
    this.process(r); this.refs.push(r); this.active = this.refs.length - 1;
    this.draw(); this.render(); this.persist();
  }

  remove(i) { this.refs.splice(i, 1); this.active = Math.min(this.active, this.refs.length - 1); this.draw(); this.render(); this.persist(); }

  // Grayscale / contrast / threshold baked into a cached canvas (works on every Safari, no ctx.filter).
  process(r) {
    if (!r.gray && !r.contrast && !r.threshold) { r.proc = r.src; return; }
    const c = new OffscreenCanvas(r.src.width, r.src.height), x = c.getContext('2d');
    x.drawImage(r.src, 0, 0);
    const im = x.getImageData(0, 0, c.width, c.height), d = im.data;
    const k = (259 * (r.contrast + 255)) / (255 * (259 - r.contrast));
    for (let i = 0; i < d.length; i += 4) {
      let R = d[i], G = d[i + 1], B = d[i + 2];
      if (r.gray || r.threshold) { const l = .2126 * R + .7152 * G + .0722 * B; R = G = B = l; }
      if (r.contrast) { R = k * (R - 128) + 128; G = k * (G - 128) + 128; B = k * (B - 128) + 128; }
      if (r.threshold) R = G = B = R >= r.threshold ? 255 : 0;
      d[i] = R; d[i + 1] = G; d[i + 2] = B;
    }
    x.putImageData(im, 0, 0); r.proc = c;
  }

  async persist() {
    const p = this.ed.project; if (!p) return;
    const save = this.refs.map(({ src, proc, id, ...rest }) => rest);
    await store.set(`refs:${p.id}`, { refs: save, active: this.active, grid: this.grid, lightbox: this.lightbox });
  }

  async load(projectId) {
    this.refs = []; this.active = -1; this.setMoving(false);
    const saved = await store.get(`refs:${projectId}`, null);
    if (saved) {
      this.grid = { ...this.grid, ...saved.grid }; this.lightbox = !!saved.lightbox;
      for (const r of saved.refs || []) { const { blob, ...params } = r; if (blob) await this.add(blob, params); }
      this.active = Math.min(saved.active ?? 0, this.refs.length - 1);
    }
    this.draw(); if (!this.el.hidden) this.render();
  }

  unload() { this.refs = []; this.active = -1; this.cropping = false; this.setMoving(false); this.draw(); }

  // ---------- drawing ----------
  refMatrix(r) { // ref px -> doc px
    const c = Math.cos(r.rot), s = Math.sin(r.rot), w = r.src.width, h = r.src.height;
    const a = c * r.s * r.fx, b = s * r.s * r.fx, cc = -s * r.s * r.fy, dd = c * r.s * r.fy;
    return [a, b, cc, dd, r.x - a * w / 2 - cc * h / 2, r.y - b * w / 2 - dd * h / 2];
  }

  draw() {
    const cv = this.cv, x = this.ctx, dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h);
    cv.style.mixBlendMode = this.lightbox ? 'multiply' : 'normal';
    const e = this.e; if (!e.doc) return;
    const [ox, oy] = e.docToScreen(0, 0), [ax, ay] = e.docToScreen(1, 0), [bx, by] = e.docToScreen(0, 1);
    const V = [ax - ox, ay - oy, bx - ox, by - oy, ox, oy]; // doc -> css
    const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
    x.imageSmoothingQuality = 'high';
    this.refs.forEach((r, i) => {
      if (!r.visible) return;
      const M = mul(V, this.refMatrix(r));
      x.setTransform(M[0] * dpr, M[1] * dpr, M[2] * dpr, M[3] * dpr, M[4] * dpr, M[5] * dpr);
      const [cx0, cy0, cw, ch] = this.cropPx(r), editing = this.cropping && i === this.active;
      if (editing) { x.globalAlpha = r.opacity * .25; x.drawImage(r.proc, 0, 0); } // whole image faint while cropping
      x.globalAlpha = r.opacity; if (cw > 0 && ch > 0) x.drawImage(r.proc, cx0, cy0, cw, ch, cx0, cy0, cw, ch);
      const px = 1 / Math.hypot(M[0], M[1]);
      if (this.moving && i === this.active) { x.globalAlpha = 1; x.lineWidth = 2 * px; x.strokeStyle = '#D4F25A'; x.strokeRect(cx0, cy0, cw, ch); }
      if (editing) {
        x.globalAlpha = 1; x.lineWidth = 2 * px; x.strokeStyle = '#D4F25A'; x.setLineDash([8 * px, 6 * px]); x.strokeRect(cx0, cy0, cw, ch); x.setLineDash([]);
        x.fillStyle = '#D4F25A'; const hs = 10 * px;
        for (const [hx, hy] of [[cx0 + cw / 2, cy0], [cx0 + cw / 2, cy0 + ch], [cx0, cy0 + ch / 2], [cx0 + cw, cy0 + ch / 2]]) x.fillRect(hx - hs, hy - hs, hs * 2, hs * 2);
      }
    });
    x.globalAlpha = 1;
    if (this.grid.on) {
      const d = e.doc, g = this.grid.size;
      x.setTransform(V[0] * dpr, V[1] * dpr, V[2] * dpr, V[3] * dpr, V[4] * dpr, V[5] * dpr);
      x.beginPath();
      for (let gx = 0; gx <= d.w; gx += g) { x.moveTo(gx, 0); x.lineTo(gx, d.h); }
      for (let gy = 0; gy <= d.h; gy += g) { x.moveTo(0, gy); x.lineTo(d.w, gy); }
      x.lineWidth = 1 / e.view.zoom; x.strokeStyle = `rgba(90,140,255,${this.grid.opacity})`; x.stroke();
    }
  }

  // ---------- crop ----------
  cropPx(r) { const c = r.crop || { l: 0, t: 0, r: 1, b: 1 }, W = r.src.width, H = r.src.height; return [c.l * W, c.t * H, (c.r - c.l) * W, (c.b - c.t) * H]; }
  toRef(r, d) { // doc point -> fraction of the reference image
    const [a, b, c, dd, e, f] = this.refMatrix(r), det = a * dd - b * c, x = d.x - e, y = d.y - f;
    return [(dd * x - c * y) / det / r.src.width, (-b * x + a * y) / det / r.src.height];
  }
  setCropping(on) { this.cropping = !!on && !!this.ref; if (this.cropping) this.setMoving(false); this.draw(); this.render(); }
  resetCrop() { const r = this.ref; if (!r) return; r.crop = { l: 0, t: 0, r: 1, b: 1 }; this.draw(); this.render(); this.persist(); }

  // ---------- moving with Pencil / finger ----------
  setMoving(on) { this.moving = !!on && !!this.ref && !this.ref.locked; const b = $('#tr-move'); if (b) b.classList.toggle('on', this.moving); this.draw(); }
  dragStart(d) {
    const r = this.ref; if (!r) return;
    if (this.cropping) { // grab the nearest crop edge
      const [u, v] = this.toRef(r, d), c = r.crop, dist = { l: Math.abs(u - c.l), r: Math.abs(u - c.r), t: Math.abs(v - c.t), b: Math.abs(v - c.b) };
      this._drag = { edge: Object.keys(dist).sort((p, q) => dist[p] - dist[q])[0] }; return;
    }
    this._drag = { x0: d.x, y0: d.y, rx: r.x, ry: r.y };
  }
  dragMove(d) {
    const g = this._drag; if (!g) return;
    if (g.edge) {
      const r = this.ref, c = r.crop, [u, v] = this.toRef(r, d), min = .02;
      if (g.edge === 'l') c.l = Math.max(0, Math.min(c.r - min, u)); else if (g.edge === 'r') c.r = Math.min(1, Math.max(c.l + min, u));
      else if (g.edge === 't') c.t = Math.max(0, Math.min(c.b - min, v)); else c.b = Math.min(1, Math.max(c.t + min, v));
      this.draw(); return;
    }
    this.ref.x = g.rx + d.x - g.x0; this.ref.y = g.ry + d.y - g.y0; this.draw();
  }
  dragEnd() { if (this._drag) { this._drag = null; this.persist(); } }

  // ---------- outline extraction ----------
  extractOutline(strength = .5) {
    const r = this.ref, e = this.e, d = e.doc; if (!r) return toast('Add a reference first');
    const k = Math.min(1, 4096 / Math.max(d.w, d.h)), W = Math.round(d.w * k), H = Math.round(d.h * k);
    const c = new OffscreenCanvas(W, H), x = c.getContext('2d');
    const M = this.refMatrix(r); x.setTransform(M[0] * k, M[1] * k, M[2] * k, M[3] * k, M[4] * k, M[5] * k);
    { const [cx0, cy0, cw, ch] = this.cropPx(r); x.drawImage(r.proc, cx0, cy0, cw, ch, cx0, cy0, cw, ch); } x.setTransform(1, 0, 0, 1, 0, 0);
    const src = x.getImageData(0, 0, W, H).data, L = new Float32Array(W * H);
    for (let i = 0, j = 0; j < L.length; i += 4, j++) L[j] = src[i + 3] ? (.2126 * src[i] + .7152 * src[i + 1] + .0722 * src[i + 2]) * src[i + 3] / 255 + 255 * (1 - src[i + 3] / 255) : 255;
    // light 3x3 blur to suppress noise, then Sobel magnitude
    const B = new Float32Array(L.length);
    for (let y = 1; y < H - 1; y++) for (let xx = 1; xx < W - 1; xx++) {
      const i = y * W + xx; B[i] = (L[i] * 4 + L[i - 1] * 2 + L[i + 1] * 2 + L[i - W] * 2 + L[i + W] * 2 + L[i - W - 1] + L[i - W + 1] + L[i + W - 1] + L[i + W + 1]) / 16;
    }
    const out = x.createImageData(W, H), o = out.data, thr = 30 + (1 - strength) * 170;
    for (let y = 1; y < H - 1; y++) for (let xx = 1; xx < W - 1; xx++) {
      const i = y * W + xx;
      const gx = -B[i - W - 1] - 2 * B[i - 1] - B[i + W - 1] + B[i - W + 1] + 2 * B[i + 1] + B[i + W + 1];
      const gy = -B[i - W - 1] - 2 * B[i - W] - B[i - W + 1] + B[i + W - 1] + 2 * B[i + W] + B[i + W + 1];
      const m = Math.hypot(gx, gy), a = Math.max(0, Math.min(1, (m - thr) / 60));
      if (a > 0) { const p = i * 4; o[p + 3] = Math.round(a * 255); } // black lines, transparent elsewhere
    }
    x.putImageData(out, 0, 0);
    const full = document.createElement('canvas'); full.width = d.w; full.height = d.h;
    full.getContext('2d').drawImage(c, 0, 0, d.w, d.h);
    e.addImageLayer(full, `${r.name} outline`);
    toast('Outline added as a new layer', 1200);
  }

  // ---------- panel ----------
  render() {
    const b = $('#tr-body'); if (!b || this.el.hidden) return;
    const r = this.ref;
    b.innerHTML = `
      <div class="cs-actions"><button id="tr-add">Add image</button><button id="tr-move" class="${this.moving ? 'on' : ''}" ${r ? '' : 'disabled'}>Move</button><button id="tr-fit" ${r ? '' : 'disabled'}>Fit</button></div>
      <div id="tr-list">${this.refs.map((x, i) => `<div class="tr-item ${i === this.active ? 'active' : ''}" data-i="${i}">
        <button class="tr-eye">${x.visible ? '👁' : '—'}</button><span>${esc(x.name)}</span><button class="tr-del" aria-label="Delete">✕</button></div>`).join('') || '<p class="cs-empty">Add a photo or sketch to trace over. References are never exported.</p>'}</div>
      ${r ? `
      <div id="tr-op"></div><div id="tr-sc"></div><div id="tr-rot"></div>
      <div class="cs-actions"><button data-t="fx">Flip H</button><button data-t="fy">Flip V</button><button data-t="locked" class="${r.locked ? 'on' : ''}">Lock</button></div>
      <div class="cs-actions"><button id="tr-crop" class="${this.cropping ? 'on' : ''}">${this.cropping ? 'Done cropping' : 'Crop'}</button><button id="tr-uncrop" ${r.crop && (r.crop.l || r.crop.t || r.crop.r < 1 || r.crop.b < 1) ? '' : 'disabled'}>Reset crop</button></div>
      ${this.cropping ? '<p class="cs-empty">Drag on the canvas near an edge of the reference to crop it. The image itself is kept, so you can undo the crop any time.</p>' : ''}
      <h3>Adjust</h3>
      <div class="cs-actions"><button data-t="gray" class="${r.gray ? 'on' : ''}">Grayscale</button><button id="tr-light" class="${this.lightbox ? 'on' : ''}">Lightbox</button><button id="tr-ab">Hold: before/after</button></div>
      <div id="tr-con"></div><div id="tr-thr"></div>
      <h3>Outline</h3><div id="tr-str"></div>
      <div class="cs-actions"><button id="tr-outline" class="primary">Extract outline → new layer</button></div>` : ''}
      <h3>Grid</h3>
      <div class="cs-actions"><button id="tr-grid" class="${this.grid.on ? 'on' : ''}">Show grid</button></div>
      <div id="tr-gs"></div>`;
    $('#tr-add').onclick = () => $('#file-ref').click();
    b.querySelectorAll('.tr-item').forEach((row) => {
      const i = +row.dataset.i;
      row.onclick = () => { this.active = i; this.render(); this.draw(); };
      row.querySelector('.tr-eye').onclick = (ev) => { ev.stopPropagation(); this.refs[i].visible = !this.refs[i].visible; this.render(); this.draw(); this.persist(); };
      row.querySelector('.tr-del').onclick = (ev) => { ev.stopPropagation(); this.remove(i); };
    });
    $('#tr-grid').onclick = () => { this.grid.on = !this.grid.on; this.render(); this.draw(); this.persist(); };
    new Slider($('#tr-gs'), { label: 'Grid size', min: 16, max: 512, step: 8, value: this.grid.size, format: (v) => `${v} px`, oninput: (v) => { this.grid.size = v; this.draw(); }, onchange: () => this.persist() });
    if (!r) return;
    const upd = (redo) => { if (redo) this.process(r); this.draw(); };
    $('#tr-move').onclick = () => { this.setCropping(false); this.setMoving(!this.moving); };
    $('#tr-crop').onclick = () => { if (this.cropping) { this.setCropping(false); this.persist(); } else this.setCropping(true); };
    $('#tr-uncrop').onclick = () => this.resetCrop();
    $('#tr-fit').onclick = () => { const d = this.e.doc; Object.assign(r, { x: d.w / 2, y: d.h / 2, rot: 0, s: Math.min(d.w * .9 / r.src.width, d.h * .9 / r.src.height) }); this.render(); this.draw(); this.persist(); };
    new Slider($('#tr-op'), { label: 'Opacity', min: 0, max: 100, step: 1, value: Math.round(r.opacity * 100), format: (v) => `${v}%`, oninput: (v) => { r.opacity = v / 100; upd(); }, onchange: () => this.persist() });
    new Slider($('#tr-sc'), { label: 'Scale', min: 2, max: 400, step: 1, value: Math.round(r.s * 100), format: (v) => `${v}%`, oninput: (v) => { r.s = v / 100; upd(); }, onchange: () => this.persist() });
    new Slider($('#tr-rot'), { label: 'Rotation', min: -180, max: 180, step: 1, value: Math.round(r.rot * 180 / Math.PI), format: (v) => `${v}°`, oninput: (v) => { r.rot = v * Math.PI / 180; upd(); }, onchange: () => this.persist() });
    new Slider($('#tr-con'), { label: 'Contrast', min: -100, max: 100, step: 1, value: r.contrast, format: String, onchange: (v) => { r.contrast = v; upd(true); this.persist(); } });
    new Slider($('#tr-thr'), { label: 'Threshold', min: 0, max: 255, step: 1, value: r.threshold, format: (v) => (v ? String(v) : 'Off'), onchange: (v) => { r.threshold = v; upd(true); this.persist(); } });
    let strength = .5;
    new Slider($('#tr-str'), { label: 'Line detail', min: 0, max: 100, step: 1, value: 50, format: (v) => `${v}%`, oninput: (v) => { strength = v / 100; } });
    b.querySelectorAll('[data-t]').forEach((btn) => btn.onclick = () => {
      const t = btn.dataset.t;
      if (t === 'fx' || t === 'fy') r[t] *= -1; else r[t] = !r[t];
      if (t === 'gray') this.process(r);
      if (t === 'locked' && r.locked) this.setMoving(false);
      this.render(); this.draw(); this.persist();
    });
    $('#tr-light').onclick = () => { this.lightbox = !this.lightbox; this.render(); this.draw(); this.persist(); };
    const ab = $('#tr-ab'), hide = (on) => { this.cv.style.visibility = on ? 'hidden' : ''; };
    ab.onpointerdown = (ev) => { ev.preventDefault(); hide(true); }; ab.onpointerup = ab.onpointerleave = ab.onpointercancel = () => hide(false);
    $('#tr-outline').onclick = () => this.extractOutline(strength);
  }
}
