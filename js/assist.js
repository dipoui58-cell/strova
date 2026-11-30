// Drawing assistance: symmetry / kaleidoscope (dab mirroring) and QuickShape (hold to snap).
import { DAB_FLOATS } from './gl.js';

export const SYM_MODES = { off: 'Off', vertical: 'Vertical', horizontal: 'Horizontal', quadrant: 'Quadrant', radial: 'Radial (Kaleidoscope)' };

// Returns a dabTransform(data, count, doc) for the engine, or null when off.
export function symmetryTransform(mode, segments = 6, mirror = true) {
  if (!mode || mode === 'off') return null;
  let out = new Float32Array(0);
  return (data, count, doc) => {
    const cx = doc.w / 2, cy = doc.h / 2;
    const xf = [];
    if (mode === 'vertical') xf.push([1, 0, 0, 1], [-1, 0, 0, 1]);
    else if (mode === 'horizontal') xf.push([1, 0, 0, 1], [1, 0, 0, -1]);
    else if (mode === 'quadrant') xf.push([1, 0, 0, 1], [-1, 0, 0, 1], [1, 0, 0, -1], [-1, 0, 0, -1]);
    else {
      for (let k = 0; k < segments; k++) {
        const a = (k / segments) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        xf.push([c, -s, s, c]);
        if (mirror) xf.push([c, s, s, -c]); // rotation * reflection across x-axis
      }
    }
    const need = count * xf.length * DAB_FLOATS;
    if (out.length < need) out = new Float32Array(need);
    let n = 0;
    for (const [a, b, c, d] of xf) {
      const det = a * d - b * c, rot = Math.atan2(c, a);
      for (let i = 0; i < count; i++) {
        const o = i * DAB_FLOATS, w = n * DAB_FLOATS;
        out.set(data.subarray(o, o + DAB_FLOATS), w);
        const x = data[o] - cx, y = data[o + 1] - cy;
        out[w] = cx + a * x + b * y; out[w + 1] = cy + c * x + d * y;
        const ang = data[o + 4];
        out[w + 4] = det < 0 ? rot - ang : rot + ang;
        n++;
      }
    }
    return { data: out, count: n };
  };
}

// Guide lines in screen space (2D canvas).
export function drawGuides(ctx, engine, mode, segments) {
  const c = ctx.canvas, dpr = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
  const d = engine.doc; if (!d || !mode || mode === 'off') return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cx = d.w / 2, cy = d.h / 2, R = Math.hypot(d.w, d.h);
  const line = (x0, y0, x1, y1) => { const [a, b] = engine.docToScreen(x0, y0), [e, f] = engine.docToScreen(x1, y1); ctx.moveTo(a, b); ctx.lineTo(e, f); };
  ctx.beginPath();
  if (mode === 'vertical' || mode === 'quadrant') line(cx, 0, cx, d.h);
  if (mode === 'horizontal' || mode === 'quadrant') line(0, cy, d.w, cy);
  if (mode === 'radial') for (let k = 0; k < segments; k++) { const a = (k / segments) * Math.PI * 2; line(cx, cy, cx + Math.cos(a) * R, cy + Math.sin(a) * R); }
  ctx.save();
  const [x0, y0] = engine.docToScreen(0, 0), [x1, y1] = engine.docToScreen(d.w, 0), [x2, y2] = engine.docToScreen(d.w, d.h), [x3, y3] = engine.docToScreen(0, d.h);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath(); ctx.clip();
  ctx.beginPath();
  if (mode === 'vertical' || mode === 'quadrant') line(cx, 0, cx, d.h);
  if (mode === 'horizontal' || mode === 'quadrant') line(0, cy, d.w, cy);
  if (mode === 'radial') for (let k = 0; k < segments; k++) { const a = (k / segments) * Math.PI * 2; line(cx, cy, cx + Math.cos(a) * R, cy + Math.sin(a) * R); }
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(212,242,90,.85)'; ctx.setLineDash([6, 5]); ctx.stroke();
  ctx.restore();
}

// QuickShape: classify a freehand path as line / ellipse / polyline and return clean points.
export function quickShape(pts) {
  if (pts.length < 4) return null;
  const p0 = pts[0], pn = pts[pts.length - 1];
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  if (len < 12) return null;
  const pr = pts.reduce((s, p) => s + p.p, 0) / pts.length;
  const mk = (x, y) => ({ x, y, p: pr, alt: p0.alt, az: p0.az });
  const chord = Math.hypot(pn.x - p0.x, pn.y - p0.y);
  // Straight line: every point is close to the chord.
  if (chord > len * .85) {
    let dev = 0;
    for (const p of pts) dev = Math.max(dev, Math.abs((pn.x - p0.x) * (p0.y - p.y) - (p0.x - p.x) * (pn.y - p0.y)) / (chord || 1));
    if (dev < Math.max(6, chord * .08)) return { kind: 'Line', points: sample([mk(p0.x, p0.y), mk(pn.x, pn.y)]) };
  }
  // Closed shape → ellipse (PCA fit) or polygon.
  if (chord < len * .2) {
    const poly = simplify(pts, len * .04);
    const corners = poly.length - 1;
    if (corners >= 3 && corners <= 6 && sharp(poly)) return { kind: corners === 3 ? 'Triangle' : corners === 4 ? 'Rectangle' : 'Polygon', points: sample([...poly.slice(0, -1), poly[0]].map((p) => mk(p.x, p.y))) };
    let mx = 0, my = 0; for (const p of pts) { mx += p.x; my += p.y; } mx /= pts.length; my /= pts.length;
    let sxx = 0, syy = 0, sxy = 0; for (const p of pts) { const x = p.x - mx, y = p.y - my; sxx += x * x; syy += y * y; sxy += x * y; }
    const th = .5 * Math.atan2(2 * sxy, sxx - syy), c = Math.cos(th), s = Math.sin(th);
    let ra = 0, rb = 0; for (const p of pts) { const x = p.x - mx, y = p.y - my; ra += Math.abs(x * c + y * s); rb += Math.abs(-x * s + y * c); }
    ra = ra / pts.length * Math.PI / 2; rb = rb / pts.length * Math.PI / 2; // mean |cos| = 2/π
    if (Math.min(ra, rb) / Math.max(ra, rb) > .85) ra = rb = (ra + rb) / 2; // near-circle → circle
    const n = Math.max(48, Math.ceil(Math.PI * (ra + rb) / 3)), out = [];
    const a0 = Math.atan2(-(p0.x - mx) * s + (p0.y - my) * c, (p0.x - mx) * c + (p0.y - my) * s);
    for (let i = 0; i <= n; i++) { const t = a0 + (i / n) * Math.PI * 2, x = Math.cos(t) * ra, y = Math.sin(t) * rb; out.push(mk(mx + x * c - y * s, my + x * s + y * c)); }
    return { kind: ra === rb ? 'Circle' : 'Ellipse', points: out };
  }
  // Open path → polyline of its corners.
  const poly = simplify(pts, len * .03);
  if (poly.length >= 3 && poly.length <= 6) return { kind: 'Polyline', points: sample(poly.map((p) => mk(p.x, p.y))) };
  return null;
}

function sharp(poly) { // reject smooth blobs that simplify to few points
  for (let i = 1; i < poly.length - 1; i++) {
    const a = poly[i - 1], b = poly[i], c = poly[i + 1];
    const t = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x));
    if (Math.min(t, 2 * Math.PI - t) < .5) return false;
  }
  return true;
}

function simplify(pts, eps) { // Ramer–Douglas–Peucker
  if (pts.length < 3) return pts.slice();
  const a = pts[0], b = pts[pts.length - 1], L = Math.hypot(b.x - a.x, b.y - a.y);
  let idx = 0, dmax = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const dd = L ? Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L : Math.hypot(p.x - a.x, p.y - a.y);
    if (dd > dmax) { dmax = dd; idx = i; }
  }
  if (dmax <= eps) return [a, b];
  return [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)];
}

function sample(poly) { // densify straight segments so the brush gets even spacing input
  const out = [];
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i], b = poly[i + 1], n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3));
    for (let k = 0; k < n; k++) { const t = k / n; out.push({ ...a, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
  }
  out.push(poly[poly.length - 1]);
  return out;
}
