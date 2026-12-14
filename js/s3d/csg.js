// Strova 3D Studio — real Boolean geometry (constructive solid geometry) with a BSP tree. Original implementation.
// Cuts produce new triangles (no visual masking): subtract() makes holes with real reveal faces, intersect() keeps
// the overlap, clipOut() removes the part of an open surface (a single SketchUp face) inside a cutter.
// Polygons carry [x, y, z, u, v] vertices and a back-side flag, so textures and two-sided SketchUp faces survive.
import * as THREE from '../../vendor/three/three.module.js';

const EPS = 1e-5, COP = 0, FR = 1, BK = 2, SP = 3;
const poly = (v, bk = false) => {
  const [a, b, c] = v, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-12) return null;
  nx /= l; ny /= l; nz /= l; return { v, n: [nx, ny, nz], w: nx * a[0] + ny * a[1] + nz * a[2], bk };
};
const flip = (p) => { p.v.reverse(); p.n = [-p.n[0], -p.n[1], -p.n[2]]; p.w = -p.w; };
function split(p, pl, cf, cb, f, b) {
  let all = 0; const ts = p.v.map((v) => { const t = pl.n[0] * v[0] + pl.n[1] * v[1] + pl.n[2] * v[2] - pl.w, ty = t < -EPS ? BK : t > EPS ? FR : COP; all |= ty; return ty; });
  if (all === COP) return (pl.n[0] * p.n[0] + pl.n[1] * p.n[1] + pl.n[2] * p.n[2] > 0 ? cf : cb).push(p);
  if (all === FR) return f.push(p);
  if (all === BK) return b.push(p);
  const fv = [], bv = [], n = p.v.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ti = ts[i], tj = ts[j], vi = p.v[i], vj = p.v[j];
    if (ti !== BK) fv.push(vi); if (ti !== FR) bv.push(vi);
    if ((ti | tj) === SP) {
      const d = pl.n[0] * (vj[0] - vi[0]) + pl.n[1] * (vj[1] - vi[1]) + pl.n[2] * (vj[2] - vi[2]), t = (pl.w - (pl.n[0] * vi[0] + pl.n[1] * vi[1] + pl.n[2] * vi[2])) / d;
      const v = vi.map((x, k) => x + (vj[k] - x) * t); fv.push(v); bv.push(v);
    }
  }
  if (fv.length >= 3) f.push({ v: fv, n: p.n, w: p.w, bk: p.bk });
  if (bv.length >= 3) b.push({ v: bv, n: p.n, w: p.w, bk: p.bk });
}
class Node {
  constructor(ps) { this.pl = null; this.f = null; this.b = null; this.p = []; if (ps) this.build(ps); }
  invert() { const st = [this]; while (st.length) { const n = st.pop(); n.p.forEach(flip); if (n.pl) n.pl = { n: n.pl.n.map((x) => -x), w: -n.pl.w }; [n.f, n.b] = [n.b, n.f]; if (n.f) st.push(n.f); if (n.b) st.push(n.b); } }
  clip(ps) {
    if (!this.pl) return ps.slice();
    let f = [], b = []; for (const p of ps) split(p, this.pl, f, b, f, b);
    if (this.f) f = this.f.clip(f); b = this.b ? this.b.clip(b) : [];
    return f.concat(b);
  }
  clipTo(t) { const st = [this]; while (st.length) { const n = st.pop(); n.p = t.clip(n.p); if (n.f) st.push(n.f); if (n.b) st.push(n.b); } }
  all() { const out = [], st = [this]; while (st.length) { const n = st.pop(); out.push(...n.p); if (n.f) st.push(n.f); if (n.b) st.push(n.b); } return out; }
  build(ps) {
    const st = [[this, ps]];
    while (st.length) {
      const [n, list] = st.pop(); if (!list.length) continue;
      if (!n.pl) n.pl = { n: list[0].n, w: list[0].w };
      const f = [], b = []; for (const p of list) split(p, n.pl, n.p, n.p, f, b);
      if (f.length) st.push([n.f ||= new Node(), f]); if (b.length) st.push([n.b ||= new Node(), b]);
    }
  }
}
export function subtract(a, b) { const A = new Node(a), B = new Node(b); A.invert(); A.clipTo(B); B.clipTo(A); B.invert(); B.clipTo(A); B.invert(); A.build(B.all()); A.invert(); return A.all(); }
export function intersect(a, b) { const A = new Node(a), B = new Node(b); A.invert(); B.clipTo(A); B.invert(); A.clipTo(B); B.clipTo(A); A.build(B.all()); A.invert(); return A.all(); }
export function clipOut(a, b) { const A = new Node(a), B = new Node(b); A.clipTo(B); return A.all(); } // open surfaces: drop what is inside b

// ---------------------------------------------------------------- BufferGeometry <-> polygons
export function toPolys(g, m = null) {
  const P = g.attributes.position, U = g.attributes.uv, ix = g.index, n = ix ? ix.count : P.count, back = g.userData.back ? new Set(g.userData.back) : null, out = [];
  const vtx = (i) => { const v = [P.getX(i), P.getY(i), P.getZ(i), U ? U.getX(i) : 0, U ? U.getY(i) : 0]; if (m) { const p = new THREE.Vector3(v[0], v[1], v[2]).applyMatrix4(m); v[0] = p.x; v[1] = p.y; v[2] = p.z; } return v; };
  for (let t = 0; t < n / 3; t++) { const i = (k) => (ix ? ix.getX(t * 3 + k) : t * 3 + k); const p = poly([vtx(i(0)), vtx(i(1)), vtx(i(2))], !!back?.has(t)); if (p) out.push(p); }
  return out;
}
export function fromPolys(ps) {
  const pos = [], uv = [], back = []; let t = 0;
  for (const p of ps) for (let i = 1; i < p.v.length - 1; i++) { for (const v of [p.v[0], p.v[i], p.v[i + 1]]) { pos.push(v[0], v[1], v[2]); uv.push(v[3], v[4]); } if (p.bk) back.push(t); t++; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); if (back.length) g.userData.back = new Uint32Array(back); return g;
}
// a solid prism cutter: rectangle (w × h) or circle (diameter w) in the plane spanned by u (across) and v (up), centred
// at c, extruded along n from -depth/2 to +depth/2; uv in metres so the opening's reveals get a sensible texture
export function cutter({ kind, w, h }, c, u, v, n, depth) {
  const ring = kind === 'circle' ? Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return [Math.cos(a) * w / 2, Math.sin(a) * w / 2]; }) : [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const at = (x, y, z) => { const p = c.clone().addScaledVector(u, x).addScaledVector(v, y).addScaledVector(n, z); return [p.x, p.y, p.z, x + y, z]; };
  const d = depth / 2, out = [], N = ring.length;
  out.push(poly(ring.map(([x, y]) => at(x, y, d)))); out.push(poly(ring.slice().reverse().map(([x, y]) => at(x, y, -d))));
  for (let i = 0; i < N; i++) { const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % N]; out.push(poly([at(x0, y0, -d), at(x1, y1, -d), at(x1, y1, d), at(x0, y0, d)])); }
  return out.filter(Boolean);
}
// subtract a cutter from geometry `g` (cutter given in g's own space). Only triangles near the cutter are processed,
// so big imported models stay fast. `solid` = false for open surfaces (thin faces): the hole is cut without reveals.
export function cutGeometry(g, cut, solid = true) {
  const all = toPolys(g), box = new THREE.Box3(); cut.forEach((p) => p.v.forEach((v) => box.expandByPoint(new THREE.Vector3(v[0], v[1], v[2])))); box.expandByScalar(1e-3);
  const near = [], far = [], tb = new THREE.Box3();
  for (const p of all) { tb.makeEmpty(); p.v.forEach((v) => tb.expandByPoint(new THREE.Vector3(v[0], v[1], v[2]))); (tb.intersectsBox(box) ? near : far).push(p); }
  if (!near.length) return null;
  if (near.length > 20000) throw new Error('too-big');
  const res = solid ? subtract(near, cut) : clipOut(near, cut);
  return fromPolys(far.concat(res));
}
export const xform = (ps, m) => ps.map((p) => poly(p.v.map((x) => { const q = new THREE.Vector3(x[0], x[1], x[2]).applyMatrix4(m); return [q.x, q.y, q.z, x[3], x[4]]; }), p.bk)).filter(Boolean);
const copy = (ps) => ps.map((p) => ({ v: p.v.slice(), n: p.n.slice(), w: p.w, bk: p.bk }));
// split geometry by the plane n·x = w into [behind, in front]. Solid pieces get real end caps (from the box `keep`, the
// half-space behind the plane); open surfaces are simply cut along the plane. Only triangles crossing it are processed.
export function splitByPlane(g, n, w, keep, solid) {
  const a = [], b = [], near = [], pl = { n, w };
  for (const p of toPolys(g)) { let lo = false, hi = false; for (const v of p.v) { const t = n[0] * v[0] + n[1] * v[1] + n[2] * v[2] - w; if (t < -EPS) lo = true; else if (t > EPS) hi = true; } if (lo && hi) near.push(p); else (hi ? b : a).push(p); }
  if (near.length) { if (solid) { a.push(...intersect(copy(near), copy(keep))); b.push(...subtract(copy(near), copy(keep))); } else for (const p of near) split(p, pl, a, a, b, a); }
  return [a.length ? fromPolys(a) : null, b.length ? fromPolys(b) : null];
}
