// Stamp drawing toolkit. Every stamp is drawn procedurally with Canvas 2D in a unit square (0..1),
// deterministic per stamp (seeded RNG), so there are no image assets at all. Safari-safe: no ctx.filter.

export function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;

// value noise (tileable not needed)
export function noise(seed) {
  const r = rng(seed), P = 64, g = Float32Array.from({ length: P * P }, () => r());
  const at = (i, j) => g[((j % P) + P) % P * P + ((i % P) + P) % P];
  const n = (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; };
  return (x, y, oct = 4) => { let s = 0, a = .5, t = 0, f = 1; for (let o = 0; o < oct; o++) { s += n(x * f, y * f) * a; t += a; a *= .5; f *= 2.03; } return s / t; };
}

export function hex(c) { c = c.replace('#', ''); if (c.length === 3) c = [...c].map((x) => x + x).join(''); const v = parseInt(c, 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
export function rgba(c, a = 1) { const [r, g, b] = Array.isArray(c) ? c : hex(c); return `rgba(${r | 0},${g | 0},${b | 0},${a})`; }
export function mixc(a, b, t) { const A = Array.isArray(a) ? a : hex(a), B = Array.isArray(b) ? b : hex(b); return A.map((v, i) => lerp(v, B[i], t)); }
export function hsl(h, s, l, a = 1) { return `hsla(${h},${s}%,${l}%,${a})`; }

export function circle(ctx, cx, cy, r) { ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, TAU); }
export function dot(ctx, x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, Math.max(1e-4, r), 0, TAU); ctx.fillStyle = fill; ctx.fill(); }

// soft glow: radial gradient from color to transparent
export function glow(ctx, x, y, r, c, a = 1, core = 0) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(c, a)); if (core) g.addColorStop(core, rgba(c, a * .85)); g.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}
export function linGrad(ctx, x0, y0, x1, y1, stops) { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([t, c, a = 1]) => g.addColorStop(t, rgba(c, a))); return g; }
export function radGrad(ctx, x, y, r0, r1, stops, fx = x, fy = y) { const g = ctx.createRadialGradient(fx, fy, r0, x, y, r1); stops.forEach(([t, c, a = 1]) => g.addColorStop(t, rgba(c, a))); return g; }

// smooth closed path through points (quadratic through midpoints)
export function smoothPath(ctx, pts, closed = true) {
  const n = pts.length; if (n < 2) return;
  if (!closed) { ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); ctx.lineTo(pts[n - 1][0], pts[n - 1][1]); return; }
  const m = (i) => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
  const s = m(n - 1); ctx.moveTo(s[0], s[1]);
  for (let i = 0; i < n; i++) { const e = m(i); ctx.quadraticCurveTo(pts[i][0], pts[i][1], e[0], e[1]); }
  ctx.closePath();
}
// wobbly blob
export function blobPts(cx, cy, rx, ry, r, wob = .25, n = 22, rot = 0) {
  const ph = r() * TAU, ph2 = r() * TAU, k1 = 2 + Math.floor(r() * 3), k2 = 5 + Math.floor(r() * 4);
  return Array.from({ length: n }, (_, i) => { const a = rot + i / n * TAU, w = 1 + wob * (.6 * Math.sin(a * k1 + ph) + .4 * Math.sin(a * k2 + ph2)) * (.6 + .4 * r());
    return [cx + Math.cos(a) * rx * w, cy + Math.sin(a) * ry * w]; });
}
export function blob(ctx, cx, cy, rx, ry, r, wob, n, rot) { ctx.beginPath(); smoothPath(ctx, blobPts(cx, cy, rx, ry, r, wob, n, rot)); }

export function star(ctx, cx, cy, n, r1, r2, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, rr = i % 2 ? r2 : r1; i ? ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
  ctx.closePath();
}
// 4-point sparkle with glow
export function sparkle(ctx, x, y, r, c, a = 1, thin = .16) {
  glow(ctx, x, y, r * 1.1, c, a * .45);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const ang = i * Math.PI / 4, rr = i % 2 ? r * thin : r * (i % 4 === 0 ? 1 : .55); i ? ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr) : ctx.moveTo(x + rr, y); }
  ctx.closePath(); ctx.fillStyle = rgba(c, a); ctx.fill();
  dot(ctx, x, y, r * .12, rgba('#ffffff', a));
}
export function poly(ctx, pts, close = true) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (close) ctx.closePath(); }
export function stroke(ctx, c, w, a = 1, cap = 'round') { ctx.strokeStyle = rgba(c, a); ctx.lineWidth = w; ctx.lineCap = cap; ctx.lineJoin = 'round'; ctx.stroke(); }
export function fill(ctx, c, a = 1) { ctx.fillStyle = typeof c === 'string' && (c.startsWith('rgba') || c.startsWith('hsla')) ? c : (typeof c === 'object' && !Array.isArray(c) ? c : rgba(c, a)); ctx.fill(); }

// tapered stroke along points (variable width), filled polygon
export function taper(ctx, pts, w0, w1, c, a = 1) {
  if (pts.length < 2) return;
  const L = [], R = [];
  pts.forEach((p, i) => {
    const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)], dx = q[0] - o[0], dy = q[1] - o[1], d = Math.hypot(dx, dy) || 1;
    const w = lerp(w0, w1, i / (pts.length - 1)) / 2, nx = -dy / d * w, ny = dx / d * w;
    L.push([p[0] + nx, p[1] + ny]); R.push([p[0] - nx, p[1] - ny]);
  });
  poly(ctx, [...L, ...R.reverse()]); fill(ctx, c, a);
}
// quadratic curve sampled to points
export function curvePts(x0, y0, cx, cy, x1, y1, n = 20) { return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1]; }); }

// recursive branching (trees, lightning, coral)
export function branch(ctx, x, y, ang, len, depth, r, o) {
  if (depth <= 0 || len < (o.min || .004)) return;
  const bend = (r() - .5) * (o.bend ?? .3), x2 = x + Math.cos(ang + bend) * len, y2 = y + Math.sin(ang + bend) * len;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(ang) * len * .5, y + Math.sin(ang) * len * .5, x2, y2);
  stroke(ctx, o.color, Math.max(.0015, len * (o.thick ?? .12)), o.alpha ?? 1);
  o.leaf?.(x2, y2, depth, ang);
  const kids = o.kids ?? 2;
  for (let k = 0; k < kids; k++) {
    const spread = (o.spread ?? .5) * (kids === 1 ? 0 : (k / (kids - 1) - .5) * 2) + (r() - .5) * (o.jitter ?? .25);
    branch(ctx, x2, y2, ang + spread, len * (o.decay ?? .72) * (.85 + r() * .3), depth - 1, r, o);
  }
}

// per-pixel patch for materials: fn(u,v) -> [r,g,b,a]; soft rounded mask
export function pixelPatch(ctx, S, fn, { shape = 'round', soft = .06 } = {}) {
  const N = Math.min(S, 384), img = ctx.createImageData(N, N), d = img.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N; let m;
    if (shape === 'round') m = 1 - smooth(.5 - soft, .5, Math.hypot(u - .5, v - .5));
    else m = (1 - smooth(.5 - soft, .5, Math.abs(u - .5))) * (1 - smooth(.5 - soft, .5, Math.abs(v - .5)));
    if (m <= 0) continue;
    const [r, g, b, a = 1] = fn(u, v), i = (y * N + x) * 4;
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = Math.max(0, Math.min(255, a * m * 255));
  }
  const c = document.createElement('canvas'); c.width = c.height = N; c.getContext('2d').putImageData(img, 0, 0);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(c, 0, 0, S, S); ctx.restore();
}
export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp = (v, a = 0, b = 255) => Math.max(a, Math.min(b, v));
