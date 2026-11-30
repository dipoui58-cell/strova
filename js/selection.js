// Selection (lasso / rectangle / ellipse, invert, select all) and Transform (move, scale, rotate, flip).
// Selections are stored as a doc-space polygon and rasterised into a GPU mask the brush engine reads,
// so painting, erasing and transforms all respect the selection.

export const SEL_MODES = { lasso: 'Freehand', rect: 'Rectangle', ellipse: 'Ellipse', wand: 'Magic Wand' };

// Magic Wand: scanline flood fill from (sx, sy) over RGBA pixels (row 0 = doc y 0) within a colour tolerance.
// Returns { mask: Uint8Array (255 = selected), box: [x0, y0, x1, y1] } or null.
export function wandMask(px, w, h, sx, sy, tol) {
  sx = Math.floor(sx); sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null;
  const o = (sy * w + sx) * 4, r0 = px[o], g0 = px[o + 1], b0 = px[o + 2], a0 = px[o + 3];
  const t2 = tol * tol * 4, mask = new Uint8Array(w * h);
  const ok = (i) => { const q = i * 4, dr = px[q] - r0, dg = px[q + 1] - g0, db = px[q + 2] - b0, da = px[q + 3] - a0; return dr * dr + dg * dg + db * db + da * da * 1.5 <= t2; };
  let x0 = sx, x1 = sx, y0 = sy, y1 = sy;
  const stack = [sx, sy];
  while (stack.length) {
    const y = stack.pop(), x = stack.pop(), row = y * w;
    if (mask[row + x] || !ok(row + x)) continue;
    let l = x, r = x;
    while (l > 0 && !mask[row + l - 1] && ok(row + l - 1)) l--;
    while (r < w - 1 && !mask[row + r + 1] && ok(row + r + 1)) r++;
    mask.fill(255, row + l, row + r + 1);
    if (l < x0) x0 = l; if (r > x1) x1 = r; if (y < y0) y0 = y; if (y > y1) y1 = y;
    for (const ny of [y - 1, y + 1]) {
      if (ny < 0 || ny >= h) continue;
      const nr = ny * w; let inRun = false;
      for (let i = l; i <= r; i++) {
        const free = !mask[nr + i] && ok(nr + i);
        if (free && !inRun) { stack.push(i, ny); inRun = true; } else if (!free) inRun = false;
      }
    }
  }
  return { mask, box: [x0, y0, x1 + 1, y1 + 1] };
}

// Grow a mask by 1 px so the wand's edge has no hairline gap against anti-aliased pixels.
function dilate(m, w, h) {
  const out = new Uint8Array(m);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (m[i]) continue;
    if ((x > 0 && m[i - 1]) || (x < w - 1 && m[i + 1]) || (y > 0 && m[i - w]) || (y < h - 1 && m[i + w])) out[i] = 255;
  }
  return out;
}

// Square -> quad homography (Heckbert). q = 4 corners for (0,0),(1,0),(1,1),(0,1). Row-major 3x3.
function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) { const den = dx1 * dy2 - dx2 * dy1; g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den; }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}
export function convexQuad(q) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = q[i], [bx, by] = q[(i + 1) % 4], [cx, cy] = q[(i + 2) % 4];
    const z = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(z) < 1e-6) return false;
    if (!sign) sign = Math.sign(z); else if (Math.sign(z) !== sign) return false;
  }
  return true;
}

export function ellipsePath(a, b, n = 72) {
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2, out = [];
  for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; out.push({ x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry }); }
  return out;
}
export function rectPath(a, b) { return [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }]; }

export class Selection {
  constructor(engine) { this.e = engine; this.path = null; this.mask = null; this.inverted = false; }
  get active() { return !!this.path || !!this.mask || this.inverted; }

  // Raster selection (Magic Wand). mask: Uint8Array doc-sized, box: bounds.
  setMask(mask, box, inverted = false) {
    const d = this.e.doc; this.path = null;
    if (!mask) { this.mask = null; this.inverted = false; this.rebuild(); return; }
    const m = dilate(mask, d.w, d.h), c = new OffscreenCanvas(d.w, d.h), x = c.getContext('2d'), img = x.createImageData(d.w, d.h);
    for (let i = 0; i < m.length; i++) if (m[i]) { const o = i * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = 255; }
    x.putImageData(img, 0, 0);
    this.mask = { canvas: c, box: [Math.max(0, box[0] - 1), Math.max(0, box[1] - 1), Math.min(d.w, box[2] + 1), Math.min(d.h, box[3] + 1)] };
    this.inverted = inverted; this._tint = null; this.rebuild();
  }

  // Blue tinted overlay of a raster selection, cached at <= 1024 px.
  tint() {
    if (!this.mask) return null;
    if (this._tint) return this._tint;
    const d = this.e.doc, k = Math.min(1, 1024 / Math.max(d.w, d.h)), c = new OffscreenCanvas(Math.max(1, Math.round(d.w * k)), Math.max(1, Math.round(d.h * k))), x = c.getContext('2d');
    x.fillStyle = 'rgba(64,150,255,.38)';
    if (this.inverted) { x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-out'; x.drawImage(this.mask.canvas, 0, 0, c.width, c.height); }
    else { x.drawImage(this.mask.canvas, 0, 0, c.width, c.height); x.globalCompositeOperation = 'source-in'; x.fillRect(0, 0, c.width, c.height); }
    return (this._tint = { canvas: c, k });
  }

  set(path, inverted = false) {
    this.path = path && path.length >= 3 ? path : null; this.mask = null; this.inverted = inverted && !!this.path;
    this.rebuild();
  }
  all() { this.path = null; this.mask = null; this.inverted = true; this.rebuild(); } // inverted empty = everything
  invert() { if (!this.active) return this.all(); if (!this.path && !this.mask) return this.clear(); this.inverted = !this.inverted; this._tint = null; this.rebuild(); }
  clear() { this.path = null; this.mask = null; this.inverted = false; this.rebuild(); }

  rebuild() {
    const e = this.e, g = e.g, d = e.doc;
    if (!this.active || !d) { if (e.sel) { g.free(e.sel); e.sel = null; } e.dirty(); return; }
    const c = new OffscreenCanvas(d.w, d.h), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.beginPath();
    if (this.inverted) x.rect(0, 0, d.w, d.h);
    if (this.path) { x.moveTo(this.path[0].x, this.path[0].y); for (const p of this.path) x.lineTo(p.x, p.y); x.closePath(); }
    x.fill('evenodd');
    if (this.mask) { x.globalCompositeOperation = this.inverted ? 'destination-out' : 'source-over'; x.drawImage(this.mask.canvas, 0, 0); x.globalCompositeOperation = 'source-over'; }
    if (!e.sel || e.sel.w !== d.w || e.sel.h !== d.h) { g.free(e.sel); e.sel = g.target(d.w, d.h); }
    g.writeImage(e.sel, c);
    e.dirty();
  }

  bounds() {
    const d = this.e.doc;
    if (this.inverted) return [0, 0, d.w, d.h];
    if (this.mask) return this.mask.box;
    if (!this.path) return [0, 0, d.w, d.h];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of this.path) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    return [Math.max(0, x0), Math.max(0, y0), Math.min(d.w, x1), Math.min(d.h, y1)];
  }

  transformPath(f, affine = null) {
    if (this.path) { this.path = this.path.map((p) => { const [x, y] = f(p.x, p.y); return { x, y }; }); this.rebuild(); }
    else if (this.mask) {
      if (!affine) { this.clear(); return; } // distorted raster selections are dropped
      const d = this.e.doc, c = new OffscreenCanvas(d.w, d.h), x = c.getContext('2d');
      x.setTransform(...affine); x.drawImage(this.mask.canvas, 0, 0);
      const cs = [[this.mask.box[0], this.mask.box[1]], [this.mask.box[2], this.mask.box[1]], [this.mask.box[2], this.mask.box[3]], [this.mask.box[0], this.mask.box[3]]].map(([a, b]) => f(a, b));
      const xs = cs.map((p) => p[0]), ys = cs.map((p) => p[1]);
      this.mask = { canvas: c, box: [Math.max(0, Math.floor(Math.min(...xs))), Math.max(0, Math.floor(Math.min(...ys))), Math.min(d.w, Math.ceil(Math.max(...xs))), Math.min(d.h, Math.ceil(Math.max(...ys)))] };
      this._tint = null; this.rebuild();
    }
  }
}

// Content bounds of a layer (alpha > 0), or null if empty.
function contentBounds(px, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) if (px[row + x * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}

export class Transformer {
  constructor(engine, selection) { this.e = engine; this.sel = selection; this.on = false; }

  // Lift the active layer's pixels (inside the selection, if any) into a floating texture.
  begin() {
    const e = this.e, g = e.g, d = e.doc, l = e.layer;
    if (!l || this.on) return !!this.on;
    if (l.locked) return 'locked';
    e.wet?.dryNow();
    const before = g.read(l.t);
    let box = this.sel.active ? this.sel.bounds() : contentBounds(before, d.w, d.h);
    if (!box || box[2] - box[0] < 1 || box[3] - box[1] < 1) return 'empty';
    const tex = g.target(d.w, d.h);
    if (e.sel) {
      const blank = g.target(d.w, d.h); g.clear(blank);
      g.composite(tex, l.t, blank, 1, 0, e.sel); g.free(blank);
      g.applyStroke(l.t, e.sel, [0, 0, 0], 1, 'erase');
    } else { g.copy(tex, l.t); g.clear(l.t); }
    const [x0, y0, x1, y1] = box;
    this.st = { before, tex, layerId: l.id, box, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, tx: 0, ty: 0, s: 1, fx: 1, fy: 1, rot: 0 };
    this.on = true; this.update();
    return true;
  }

  // doc point of the original -> doc point after transform
  map(x, y) {
    const t = this.st;
    if (t.q) { const H = this.homography(), w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; }
    const c = Math.cos(t.rot), s = Math.sin(t.rot);
    const dx = (x - t.cx) * t.s * t.fx, dy = (y - t.cy) * t.s * t.fy;
    return [t.cx + t.tx + dx * c - dy * s, t.cy + t.ty + dx * s + dy * c];
  }

  affine() { // [a b c d e f]: x' = a x + c y + e, y' = b x + d y + f
    const t = this.st, co = Math.cos(t.rot), si = Math.sin(t.rot);
    const a = co * t.s * t.fx, b = si * t.s * t.fx, c = -si * t.s * t.fy, d = co * t.s * t.fy;
    return [a, b, c, d, t.cx + t.tx - a * t.cx - c * t.cy, t.cy + t.ty - b * t.cx - d * t.cy];
  }

  // Distort: corners move freely. H maps original doc px -> new doc px (row-major).
  get distort() { return !!this.st?.q; }
  setDistort(on) { const t = this.st; if (!t) return; if (on && !t.q) t.q = this.corners(); else if (!on && t.q) { t.q = null; this.reset(); return; } this.update(); }
  homography() {
    const t = this.st, [x0, y0, x1, y1] = t.box, S = squareToQuad(t.q), bw = x1 - x0 || 1, bh = y1 - y0 || 1;
    // S * B where B: x -> (x - x0)/bw, y -> (y - y0)/bh
    const B = [1 / bw, 0, -x0 / bw, 0, 1 / bh, -y0 / bh, 0, 0, 1], o = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(S[r * 3] * B[c] + S[r * 3 + 1] * B[3 + c] + S[r * 3 + 2] * B[6 + c]);
    return o;
  }
  moveCorner(k, x, y) { const q = this.st.q.map((p) => [...p]); q[k] = [x, y]; if (!convexQuad(q)) return false; this.st.q = q; this.update(); return true; }
  update() { this.e.floating = { tex: this.st.tex, mat: this._mat() }; this.e.dirty(); }

  corners() { if (this.st.q) return this.st.q.map((p) => [...p]); const [x0, y0, x1, y1] = this.st.box; return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => this.map(x, y)); }

  _qAround(f) { const q = this.st.q, cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4; this.st.q = q.map(([x, y]) => f(x - cx, y - cy).map((v, i) => v + (i ? cy : cx))); this.update(); }
  flip(axis) { if (this.st.q) { this._qAround((x, y) => (axis === 'h' ? [-x, y] : [x, -y])); return; } this.st[axis === 'h' ? 'fx' : 'fy'] *= -1; this.update(); }
  rotate(r) { if (this.st.q) { const c = Math.cos(r), s = Math.sin(r); this._qAround((x, y) => [x * c - y * s, x * s + y * c]); return; } this.st.rot += r; this.update(); }
  reset() { Object.assign(this.st, { tx: 0, ty: 0, s: 1, fx: 1, fy: 1, rot: 0, q: null }); this.update(); }
  fit() { const t = this.st, d = this.e.doc, [x0, y0, x1, y1] = t.box; Object.assign(t, { q: null, rot: 0, s: Math.min(d.w / (x1 - x0), d.h / (y1 - y0)), tx: d.w / 2 - t.cx, ty: d.h / 2 - t.cy }); this.update(); }

  commit() {
    if (!this.on) return;
    const e = this.e, g = e.g, d = e.doc, t = this.st, l = e.layerById(t.layerId);
    e.floating = null; this.on = false;
    if (!l) { g.free(t.tex); return; }
    g.draw(l.t, t.tex, this._mat(), { blend: true });
    // History over the union of the original and transformed boxes only.
    const cs = this.corners(), [bx0, by0, bx1, by1] = t.box;
    const xs = [bx0, bx1, ...cs.map((p) => p[0])], ys = [by0, by1, ...cs.map((p) => p[1])];
    const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 2), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 2);
    const x1 = Math.min(d.w, Math.ceil(Math.max(...xs)) + 2), y1 = Math.min(d.h, Math.ceil(Math.max(...ys)) + 2);
    const rw = x1 - x0, rh = y1 - y0, before = new Uint8Array(rw * rh * 4);
    for (let y = 0; y < rh; y++) before.set(t.before.subarray(((y0 + y) * d.w + x0) * 4, ((y0 + y) * d.w + x1) * 4), y * rw * 4);
    const after = g.read(l.t, x0, y0, rw, rh);
    e._pushPixels(l.id, [x0, y0, rw, rh], before, after, 'transform');
    const af = t.q ? null : this.affine();
    this.sel.transformPath((x, y) => this.map(x, y), af);
    g.free(t.tex); this.st = null;
    e.dirty(); e.onChange([l.id]);
  }

  _mat() { // doc px -> clip of a doc-sized target (texel row 0 = doc y 0)
    const { w, h } = this.e.doc, sx = 2 / w, sy = 2 / h;
    if (this.st.q) { // projective: clip = (S*H) v with the divide done by the GPU (gl_Position.w)
      const H = this.homography(), R0 = H.slice(0, 3), R1 = H.slice(3, 6), R2 = H.slice(6, 9);
      const m0 = R0.map((v, i) => v * sx - R2[i]), m1 = R1.map((v, i) => v * sy - R2[i]);
      return new Float32Array([m0[0], m1[0], R2[0], m0[1], m1[1], R2[1], m0[2], m1[2], R2[2]]);
    }
    const [a, b, c, d, ee, f] = this.affine();
    return new Float32Array([a * sx, b * sy, 0, c * sx, d * sy, 0, ee * sx - 1, f * sy - 1, 1]);
  }

  cancel() {
    if (!this.on) return;
    const e = this.e, t = this.st, l = e.layerById(t.layerId);
    if (l) e.g.write(l.t, t.before);
    e.g.free(t.tex); e.floating = null; this.on = false; this.st = null; e.dirty();
  }
}

// Overlay: marching ants + transform box (screen space, 2D canvas already scaled by dpr).
export function drawSelectionOverlay(ctx, engine, sel, xf, draft) {
  const toS = (x, y) => engine.docToScreen(x, y);
  const poly = (pts, close = true) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (close) ctx.closePath(); };
  const ants = (pts, close) => {
    poly(pts, close); ctx.setLineDash([]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.stroke();
    ctx.setLineDash([6, 5]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.setLineDash([]);
  };
  if (draft?.length > 1) ants(draft.map((p) => toS(p.x, p.y)), false);
  if (!xf.on && sel.path) ants(sel.path.map((p) => toS(p.x, p.y)), true);
  if (!xf.on && sel.mask) {
    const t = sel.tint(), [ox, oy] = toS(0, 0), [ax, ay] = toS(1, 0), [bx, by] = toS(0, 1), m = ctx.getTransform();
    ctx.save(); ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f); ctx.transform((ax - ox) / t.k, (ay - oy) / t.k, (bx - ox) / t.k, (by - oy) / t.k, ox, oy);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(t.canvas, 0, 0); ctx.restore();
  }
  if (xf.on) {
    const cs = xf.corners().map(([x, y]) => toS(x, y));
    poly(cs); ctx.lineWidth = 1.5; ctx.strokeStyle = '#D4F25A'; ctx.setLineDash([]); ctx.stroke();
    const [tl, tr] = cs, mx = (tl[0] + tr[0]) / 2, my = (tl[1] + tr[1]) / 2, rh = rotHandle(cs);
    if (!xf.distort) { ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(rh[0], rh[1]); ctx.stroke(); }
    for (const [x, y] of xf.distort ? cs : [...cs, rh]) { ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#D4F25A'; ctx.stroke(); }
  }
}

export function rotHandle(cs) { // 40 css px outward from the top edge midpoint
  const [tl, tr, br, bl] = cs, mx = (tl[0] + tr[0]) / 2, my = (tl[1] + tr[1]) / 2;
  const bx = (bl[0] + br[0]) / 2, by = (bl[1] + br[1]) / 2, L = Math.hypot(mx - bx, my - by) || 1;
  return [mx + (mx - bx) / L * 40, my + (my - by) / L * 40];
}
