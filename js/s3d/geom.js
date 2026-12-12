// Strova 3D Studio: geometry. Basic shapes, SketchUp-style push/pull, planar-face extraction (for .skp export) and
// metre-based box UVs. Shapes are non-indexed triangle soups, so faces own their vertices: push/pull can detach a face.
import * as THREE from '../../vendor/three/three.module.js';
import { mergeGeometries } from '../../vendor/three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from '../../vendor/three/addons/geometries/RoundedBoxGeometry.js';

const V = THREE.Vector3;
let gidSeq = 0;
export const newGid = () => `g${Date.now().toString(36)}${(gidSeq++).toString(36)}`;

export function soup(g) {
  let s = g.index ? g.toNonIndexed() : g;
  if (s !== g) g.dispose();
  for (const k of Object.keys(s.attributes)) if (!['position', 'normal', 'uv'].includes(k)) s.deleteAttribute(k);
  if (!s.attributes.normal) s.computeVertexNormals();
  return s;
}

// A non-indexed copy of g without the triangles in `drop` (e.g. the back sides of imported SketchUp faces); `tri`, a
// triangle index in g, is returned remapped (-1 when it was dropped).
export function withoutTris(g, drop, tri = -1) {
  const s = soup(g.index ? g.clone() : g.clone()), n = s.attributes.position.count / 3, keep = [];
  let nt = -1; for (let t = 0; t < n; t++) if (!drop.has(t)) { if (t === tri) nt = keep.length; keep.push(t); }
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(s.attributes)) {
    const w = a.itemSize * 3, arr = new a.array.constructor(keep.length * w);
    keep.forEach((t, i) => arr.set(a.array.subarray(t * w, t * w + w), i * w));
    out.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize));
  }
  s.dispose(); return { g: out, tri: nt };
}

// Planar box projection in metres: each triangle is mapped on the plane its normal faces most.
export function boxUV(g, scale = [1, 1, 1]) {
  const p = g.attributes.position.array, n = p.length / 3, uv = new Float32Array(n * 2), a = new V(), b = new V(), c = new V(), f = new V();
  for (let t = 0; t < n; t += 3) {
    a.fromArray(p, t * 3).multiply(new V(...scale)); b.fromArray(p, t * 3 + 3).multiply(new V(...scale)); c.fromArray(p, t * 3 + 6).multiply(new V(...scale));
    f.subVectors(c, b).cross(new V().subVectors(a, b)); const ax = Math.abs(f.x), ay = Math.abs(f.y), az = Math.abs(f.z);
    [a, b, c].forEach((v, k) => {
      const o = (t + k) * 2;
      if (ay >= ax && ay >= az) { uv[o] = v.x; uv[o + 1] = f.y > 0 ? -v.z : v.z; }
      else if (ax >= az) { uv[o] = f.x > 0 ? -v.z : v.z; uv[o + 1] = v.y; }
      else { uv[o] = f.z > 0 ? v.x : -v.x; uv[o + 1] = v.y; }
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
const fin = (g) => boxUV(soup(g));

// ---------- shapes (metres; sitting on y = 0, centred on x/z) ----------
export const SHAPES = {
  box: { name: 'Box', p: { w: 1, h: 1, d: 1 }, make: ({ w, h, d }) => fin(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0)) },
  rbox: { name: 'Rounded box', p: { w: 1, h: .6, d: 1, r: .08 }, make: ({ w, h, d, r }) => fin(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)).translate(0, h / 2, 0)) },
  cylinder: { name: 'Cylinder', p: { r: .5, h: 1 }, make: ({ r, h }) => fin(new THREE.CylinderGeometry(r, r, h, 40).translate(0, h / 2, 0)) },
  cone: { name: 'Cone', p: { r: .5, h: 1 }, make: ({ r, h }) => fin(new THREE.ConeGeometry(r, h, 40).translate(0, h / 2, 0)) },
  sphere: { name: 'Sphere', p: { r: .5 }, make: ({ r }) => fin(new THREE.SphereGeometry(r, 40, 24).translate(0, r, 0)) },
  pyramid: { name: 'Pyramid', p: { w: 1, h: 1 }, make: ({ w, h }) => fin(new THREE.ConeGeometry(w / Math.SQRT2, h, 4, 1).rotateY(Math.PI / 4).translate(0, h / 2, 0)) },
  wedge: { name: 'Wedge', p: { w: 1, h: 1, d: 1 }, make: ({ w, h, d }) => fin(prism([[-d / 2, 0], [d / 2, 0], [-d / 2, h]], w)) },
  torus: { name: 'Torus', p: { r: .5, t: .15 }, make: ({ r, t }) => fin(new THREE.TorusGeometry(r, t, 20, 48).rotateX(Math.PI / 2).translate(0, t, 0)) },
  tube: { name: 'Tube', p: { r: .5, t: .08, h: 1 }, make: ({ r, t, h }) => fin(lathe([[r - t, 0], [r, 0], [r, h], [r - t, h], [r - t, 0]], 40)) },
  arch: { name: 'Arch', p: { w: 1.2, h: 1.4, d: .3 }, make: ({ w, h, d }) => fin(archGeo(w, h, d)) },
  stairs: { name: 'Stairs', p: { w: 1, h: 1.6, d: 2.4, n: 9 }, make: ({ w, h, d, n }) => fin(stairs(w, h, d, Math.max(2, Math.round(n)))) },
  wall: { name: 'Wall', p: { w: 4, h: 2.7, d: .15 }, make: ({ w, h, d }) => fin(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0)) },
  floor: { name: 'Floor slab', p: { w: 5, h: .1, d: 4 }, make: ({ w, h, d }) => fin(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0)) },
  rect: { name: 'Rectangle', p: { w: 1, d: 1 }, make: ({ w, d }) => fin(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2)) },
  circle: { name: 'Circle', p: { r: .5 }, make: ({ r }) => fin(new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2)) },
};
export const PARAM_LABELS = { w: 'Width', h: 'Height', d: 'Depth', r: 'Radius', t: 'Thickness', n: 'Steps' };

function prism(pts /* [[z,y]] in the YZ plane */, w) {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-w / 2, 0, 0);
}
function lathe(pts, seg) { return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg); }
function archGeo(w, h, d) {
  const s = new THREE.Shape(), r = w * .32, t = (w - 2 * r) / 2, sp = h - r - t * .6;
  s.moveTo(-w / 2, 0); s.lineTo(-r, 0); s.lineTo(-r, sp); s.absarc(0, sp, r, Math.PI, 0, true); s.lineTo(r, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.lineTo(-w / 2, 0);
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -d / 2);
}
function stairs(w, h, d, n) {
  const pts = [[-d / 2, 0]]; for (let i = 0; i < n; i++) { const z = -d / 2 + (i / n) * d, y = ((i + 1) / n) * h; pts.push([z, y], [z + d / n, y]); }
  pts.push([d / 2, 0]); return prism(pts, w);
}

// ---------- furniture & decoration (original, procedural) ----------
const P = (geo, mat, name) => ({ geo: fin(geo), mat, name });
const bx = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const rb = (w, h, d, r, x = 0, y = 0, z = 0) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)).translate(x, y + h / 2, z);
const cy = (r1, r2, h, x = 0, y = 0, z = 0, seg = 28) => new THREE.CylinderGeometry(r1, r2, h, seg).translate(x, y + h / 2, z);
const sp = (r, x = 0, y = 0, z = 0) => new THREE.SphereGeometry(r, 24, 16).translate(x, y, z);
const merge = (...g) => { const s = g.map((x) => x.index ? x.toNonIndexed() : x); s.forEach((x) => { for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(k)) x.deleteAttribute(k); }); return mergeGeometries(s); };
const legs4 = (w, d, h, r, inset = .05, shape = 'cyl') => merge(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => shape === 'cyl' ? cy(r, r * .8, h, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), 12) : bx(r * 2, h, r * 2, sx * (w / 2 - inset), 0, sz * (d / 2 - inset))));

export const FURNITURE = [
  { id: 'sofa', name: 'Sofa', cat: 'Living', make: () => [P(merge(rb(2.1, .22, .9, .05, 0, .16, 0), rb(2.1, .55, .2, .07, 0, .3, -.35), rb(.2, .38, .9, .06, -.95, .3, 0), rb(.2, .38, .9, .06, .95, .3, 0)), 't-fabric-b', 'Frame'), P(merge(rb(.85, .16, .66, .06, -.43, .38, .08), rb(.85, .16, .66, .06, .43, .38, .08)), 't-fabric-b', 'Cushions'), P(legs4(1.95, .75, .16, .025), 't-walnut', 'Legs')] },
  { id: 'armchair', name: 'Armchair', cat: 'Living', make: () => [P(merge(rb(.85, .2, .85, .05, 0, .18, 0), rb(.85, .5, .18, .07, 0, .32, -.33), rb(.16, .34, .85, .06, -.35, .32, 0), rb(.16, .34, .85, .06, .35, .32, 0), rb(.56, .15, .62, .05, 0, .38, .06)), 't-velvet', 'Body'), P(legs4(.75, .75, .18, .022), 't-oak', 'Legs')] },
  { id: 'chair', name: 'Dining chair', cat: 'Dining', make: () => [P(merge(bx(.45, .04, .45, 0, .45, 0), bx(.45, .42, .03, 0, .49, -.21)), 't-oak', 'Seat & back'), P(legs4(.45, .45, .45, .018, .03, 'box'), 't-oak', 'Legs')] },
  { id: 'table', name: 'Dining table', cat: 'Dining', make: () => [P(bx(1.8, .04, .9, 0, .72, 0), 't-oak', 'Top'), P(legs4(1.8, .9, .72, .03, .08, 'box'), 't-oak', 'Legs')] },
  { id: 'roundtable', name: 'Round table', cat: 'Dining', make: () => [P(cy(.55, .55, .035, 0, .72, 0, 48), 't-marble', 'Top'), P(merge(cy(.04, .04, .7, 0, .02, 0), cy(.28, .3, .025, 0, 0, 0, 40)), 'c-black', 'Base')] },
  { id: 'coffee', name: 'Coffee table', cat: 'Living', make: () => [P(rb(1.1, .05, .6, .02, 0, .38, 0), 't-walnut', 'Top'), P(bx(1, .02, .5, 0, .12, 0), 't-walnut', 'Shelf'), P(legs4(1.1, .6, .38, .02, .05, 'box'), 'c-black', 'Legs')] },
  { id: 'bed', name: 'Double bed', cat: 'Bedroom', make: () => [P(merge(bx(1.7, .3, 2.1, 0, .1, 0), bx(1.7, .7, .08, 0, .25, -1.04)), 't-oak', 'Frame'), P(rb(1.6, .22, 2, .06, 0, .4, .02), 'c-white', 'Mattress'), P(merge(rb(.62, .14, .4, .06, -.4, .62, -.72), rb(.62, .14, .4, .06, .4, .62, -.72)), 'c-warm', 'Pillows'), P(rb(1.66, .05, 1.3, .02, 0, .615, .38), 't-fabric', 'Duvet')] },
  { id: 'nightstand', name: 'Nightstand', cat: 'Bedroom', make: () => [P(bx(.48, .5, .4, 0, .05, 0), 'c-warm', 'Body'), P(merge(bx(.44, .01, .02, 0, .3, .2), legs4(.48, .4, .05, .02)), 't-walnut', 'Handle & legs')] },
  { id: 'wardrobe', name: 'Wardrobe', cat: 'Bedroom', make: () => [P(bx(1.2, 2.1, .6, 0, 0, 0), 'c-white', 'Body'), P(merge(bx(.02, 2, .01, 0, .05, .3), bx(.02, .3, .02, -.05, 1, .31), bx(.02, .3, .02, .05, 1, .31)), 'm-chrome', 'Handles')] },
  { id: 'shelf', name: 'Bookshelf', cat: 'Living', make: () => { const books = []; const r = mulberry(7); for (let s = 0; s < 4; s++) { let x = -.38; while (x < .34) { const bw = .025 + r() * .03, bh = .2 + r() * .1; books.push(bx(bw, bh, .2, x + bw / 2, .02 + s * .45 + .02, 0)); x += bw + .004; } }
    return [P(merge(bx(.03, 1.8, .3, -.4, 0, 0), bx(.03, 1.8, .3, .4, 0, 0), ...[0, 1, 2, 3, 4].map((i) => bx(.8, .02, .3, 0, i * .45, 0)), bx(.8, 1.8, .01, 0, 0, -.145)), 't-pine', 'Shelf'), P(merge(...books), 'c-terracotta', 'Books')]; } },
  { id: 'desk', name: 'Desk', cat: 'Office', make: () => [P(bx(1.4, .03, .7, 0, .74, 0), 't-oak', 'Top'), P(merge(bx(.4, .55, .6, .48, .18, 0)), 'c-white', 'Drawers'), P(legs4(1.4, .7, .74, .02, .04, 'box'), 'c-black', 'Legs')] },
  { id: 'officechair', name: 'Office chair', cat: 'Office', make: () => [P(merge(rb(.5, .08, .48, .03, 0, .46, 0), rb(.46, .55, .06, .03, 0, .58, -.24)), 'c-charcoal', 'Seat'), P(merge(cy(.025, .025, .42, 0, .05, 0), ...[0, 1, 2, 3, 4].map((i) => bx(.03, .03, .3, Math.sin(i * 1.2566) * .15, .03, Math.cos(i * 1.2566) * .15).rotateY(0)), ...[0, 1, 2, 3, 4].map((i) => sp(.03, Math.sin(i * 1.2566) * .3, .03, Math.cos(i * 1.2566) * .3))), 'm-chrome', 'Base')] },
  { id: 'tv', name: 'TV & stand', cat: 'Living', make: () => [P(bx(1.6, .45, .42, 0, 0, 0), 't-walnut', 'Stand'), P(bx(1.25, .72, .04, 0, .75, -.05), 'c-black', 'Screen'), P(merge(bx(.3, .02, .2, 0, .45, -.05), bx(.04, .3, .03, 0, .45, -.06)), 'c-charcoal', 'Mount')] },
  { id: 'floorlamp', name: 'Floor lamp', cat: 'Lighting', make: () => [P(merge(cy(.16, .18, .03, 0, 0, 0), cy(.012, .012, 1.45, 0, .03, 0)), 'm-gold', 'Stand'), P(cy(.16, .22, .3, 0, 1.42, 0, 32), 'c-warm', 'Shade')] },
  { id: 'pendant', name: 'Pendant lamp', cat: 'Lighting', make: () => [P(cy(.005, .005, .9, 0, 1.6, 0, 6), 'c-black', 'Cord'), P(new THREE.SphereGeometry(.22, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI).translate(0, 1.6 + .22, 0), 'c-mustard', 'Shade')] },
  { id: 'plant', name: 'Potted plant', cat: 'Decor', make: () => { const r = mulberry(3), lv = []; for (let i = 0; i < 18; i++) { const a = r() * 6.28, h = .45 + r() * .5, t = .2 + r() * .25; lv.push(new THREE.SphereGeometry(.09, 10, 6).scale(.7, 1.6, .35).rotateZ(Math.cos(a) * t * 1.6).rotateX(Math.sin(a) * t * 1.6).translate(Math.cos(a) * t * .45, h, Math.sin(a) * t * .45)); }
    return [P(cy(.17, .13, .32, 0, 0, 0, 28), 'c-terracotta', 'Pot'), P(cy(.15, .15, .02, 0, .29, 0, 28), 'c-charcoal', 'Soil'), P(merge(...lv), 'c-olive', 'Leaves')]; } },
  { id: 'rug', name: 'Rug', cat: 'Decor', make: () => [P(rb(2, .012, 1.4, .005), 't-carpet', 'Rug')] },
  { id: 'counter', name: 'Kitchen counter', cat: 'Kitchen', make: () => [P(bx(2.4, .86, .6, 0, .02, 0), 'c-white', 'Cabinets'), P(bx(2.44, .04, .64, 0, .88, 0), 't-marble', 'Worktop'), P(merge(...[-.9, -.3, .3, .9].map((x) => bx(.2, .015, .015, x, .7, .305))), 'm-chrome', 'Handles'), P(bx(.5, .02, .4, .6, .905, 0), 't-steel', 'Sink')] },
  { id: 'fridge', name: 'Fridge', cat: 'Kitchen', make: () => [P(rb(.7, 1.85, .68, .02, 0, 0, 0), 'c-white', 'Body'), P(merge(bx(.02, .5, .03, .28, 1.2, .35), bx(.02, .4, .03, .28, .55, .35)), 't-steel', 'Handles')] },
  { id: 'door', name: 'Door', cat: 'Building', make: () => [P(merge(bx(.06, 2.1, .12, -.47, 0, 0), bx(.06, 2.1, .12, .47, 0, 0), bx(1, .06, .12, 0, 2.1, 0)), 'c-white', 'Frame'), P(bx(.88, 2.08, .04, 0, .01, 0), 't-oak', 'Leaf'), P(sp(.03, .36, 1, .04), 'm-chrome', 'Knob')] },
  { id: 'window', name: 'Window', cat: 'Building', make: () => [P(merge(bx(1.2, .06, .1, 0, 0, 0), bx(1.2, .06, .1, 0, 1.14, 0), bx(.06, 1.2, .1, -.57, 0, 0), bx(.06, 1.2, .1, .57, 0, 0), bx(.04, 1.1, .06, 0, .05, 0)), 'c-white', 'Frame'), P(bx(1.1, 1.1, .01, 0, .05, 0), 'm-glass', 'Glass')] },
  { id: 'frame', name: 'Picture frame', cat: 'Decor', make: () => [P(merge(bx(.6, .04, .03), bx(.6, .04, .03, 0, .76), bx(.04, .8, .03, -.28), bx(.04, .8, .03, .28)), 'm-gold', 'Frame'), P(bx(.52, .72, .01, 0, .04, -.005), 't-marble-g', 'Art')] },
  { id: 'vase', name: 'Vase', cat: 'Decor', make: () => [P(lathe([[0, 0], [.08, 0], [.11, .08], [.09, .2], [.05, .28], [.06, .32], [0, .32]], 32), 'c-teal', 'Vase')] },
  { id: 'bathtub', name: 'Bathtub', cat: 'Bathroom', make: () => [P(rb(1.7, .58, .78, .12), 'c-white', 'Tub'), P(rb(1.5, .02, .6, .1, 0, .56, 0), 'm-water', 'Water')] },
  { id: 'toilet', name: 'Toilet', cat: 'Bathroom', make: () => [P(merge(cy(.17, .2, .4, 0, 0, .05, 32).scale(1, 1, 1.3), bx(.4, .38, .17, 0, .4, -.22)), 'c-white', 'Bowl & tank'), P(cy(.19, .19, .03, 0, .4, .06, 32).scale(1, 1, 1.3), 'c-warm', 'Seat')] },
  { id: 'basin', name: 'Wash basin', cat: 'Bathroom', make: () => [P(bx(.7, .5, .45, 0, .35, 0), 't-walnut', 'Vanity'), P(rb(.55, .12, .38, .05, 0, .85, .02), 'c-white', 'Basin'), P(merge(cy(.015, .015, .18, 0, .9, -.14, 12), bx(.02, .02, .12, 0, 1.06, -.09)), 'm-chrome', 'Tap')] },
  { id: 'tree', name: 'Tree', cat: 'Outdoor', make: () => [P(cy(.09, .14, 2, 0, 0, 0, 14), 't-walnut', 'Trunk'), P(merge(new THREE.IcosahedronGeometry(.9, 1).translate(0, 2.5, 0), new THREE.IcosahedronGeometry(.65, 1).translate(.5, 2.1, .2), new THREE.IcosahedronGeometry(.6, 1).translate(-.45, 2.2, -.2)), 'c-olive', 'Canopy')] },
  { id: 'bench', name: 'Garden bench', cat: 'Outdoor', make: () => [P(merge(...[0, 1, 2, 3].map((i) => bx(1.5, .03, .09, 0, .42, -.18 + i * .11)), ...[0, 1, 2].map((i) => bx(1.5, .08, .025, 0, .55 + i * .11, -.24))), 't-pine', 'Slats'), P(merge(bx(.05, .42, .45, -.65, 0, 0), bx(.05, .42, .45, .65, 0, 0), bx(.05, .4, .03, -.65, .42, -.24), bx(.05, .4, .03, .65, .42, -.24)), 'c-black', 'Frame')] },
  { id: 'person', name: 'Person (scale)', cat: 'Outdoor', make: () => [P(merge(cy(.16, .12, .8, 0, .85, 0, 20), sp(.11, 0, 1.75, 0)), 'c-sky', 'Body'), P(merge(cy(.07, .06, .85, -.08, 0, 0, 12), cy(.07, .06, .85, .08, 0, 0, 12)), 'c-navy', 'Legs')] },
];
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- planar regions & push/pull ----------
const Q = 1e4; // 0.1 mm position keys
const key = (p, i) => `${Math.round(p[i] * Q)},${Math.round(p[i + 1] * Q)},${Math.round(p[i + 2] * Q)}`;
function triNormal(p, t, out = new V()) {
  const ax = p[t * 9], ay = p[t * 9 + 1], az = p[t * 9 + 2];
  const ux = p[t * 9 + 3] - ax, uy = p[t * 9 + 4] - ay, uz = p[t * 9 + 5] - az, vx = p[t * 9 + 6] - ax, vy = p[t * 9 + 7] - ay, vz = p[t * 9 + 8] - az;
  return out.set(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}
// adjacency index of a soup: edge key -> triangles
function edgeMap(p) {
  const n = p.length / 9, keys = new Array(n * 3), edges = new Map();
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) keys[t * 3 + k] = key(p, t * 9 + k * 3);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const a = keys[t * 3 + k], b = keys[t * 3 + (k + 1) % 3], e = a < b ? a + '|' + b : b + '|' + a;
    let l = edges.get(e); if (!l) edges.set(e, l = []); l.push(t);
  }
  return { keys, edges };
}
const ekey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

// The flat face a triangle belongs to: coplanar, edge-connected triangles.
export function planarRegion(g, tri, adj, tol = 2e-4) {
  const p = g.attributes.position.array, n0 = triNormal(p, tri).normalize(), d0 = n0.dot(new V().fromArray(p, tri * 9));
  if (!(n0.lengthSq() > .5)) return null;
  adj ||= edgeMap(p); const { keys, edges } = adj;
  const inR = new Set([tri]), stack = [tri], nn = new V(), q = new V();
  while (stack.length) {
    const t = stack.pop();
    for (let k = 0; k < 3; k++) for (const u of edges.get(ekey(keys[t * 3 + k], keys[t * 3 + (k + 1) % 3]))) {
      if (inR.has(u)) continue; triNormal(p, u, nn); const l = nn.length(); if (!(l > 0)) continue; nn.divideScalar(l);
      if (nn.dot(n0) > .9995 && Math.abs(n0.dot(q.fromArray(p, u * 9)) - d0) < tol && Math.abs(n0.dot(q.fromArray(p, u * 9 + 3)) - d0) < tol && Math.abs(n0.dot(q.fromArray(p, u * 9 + 6)) - d0) < tol) { inR.add(u); stack.push(u); }
    }
  }
  const boundary = []; // directed edges [aKey,bKey,aIdx,bIdx] in region winding
  for (const t of inR) for (let k = 0; k < 3; k++) {
    const a = keys[t * 3 + k], b = keys[t * 3 + (k + 1) % 3];
    if (!edges.get(ekey(a, b)).some((u) => u !== t && inR.has(u))) boundary.push([a, b, t * 3 + k, t * 3 + (k + 1) % 3]);
  }
  return { tris: [...inR], normal: n0, d: d0, boundary, adj };
}

// SketchUp-style push/pull of the flat face containing `tri` by `dist` metres along its normal. Neighbouring faces that
// are perpendicular to it stretch; open edges get new side walls; a lone face becomes a solid. Returns a new geometry.
export function pushPull(g, tri, dist) {
  const p0 = g.attributes.position.array, R = planarRegion(g, tri); if (!R || Math.abs(dist) < 1e-6) return null;
  const { keys, edges } = R.adj, n = R.normal, off = n.clone().multiplyScalar(dist), inR = new Set(R.tris);
  const p = Float32Array.from(p0), nrm = g.attributes.normal ? Float32Array.from(g.attributes.normal.array) : null;
  const regionKeys = new Set(); R.tris.forEach((t) => { for (let k = 0; k < 3; k++) regionKeys.add(keys[t * 3 + k]); });
  const nn = new V(), stretch = new Set(); let anyNeighbour = false;
  const perpTris = new Set();
  for (const [a, b, ia] of R.boundary) {
    const t = Math.floor(ia / 3), nb = edges.get(ekey(a, b)).filter((u) => u !== t && !inR.has(u));
    if (nb.length) anyNeighbour = true;
    const perp = nb.filter((u) => { triNormal(p0, u, nn); const l = nn.length(); return l > 0 && Math.abs(nn.dot(n) / l) < 1e-3; });
    if (perp.length) { stretch.add(ekey(a, b)); perp.forEach((u) => perpTris.add(u)); }
  }
  // grow the stretched set: perpendicular faces connected through boundary vertices (e.g. all four sides of a box)
  const mv = new Set(); R.tris.forEach((t) => { for (let k = 0; k < 3; k++) mv.add(t * 3 + k); });
  // whole perpendicular faces (not just the triangle on the edge) stretch with the pulled face
  const perpAll = new Set();
  for (const t of perpTris) if (!perpAll.has(t)) planarRegion(g, t, R.adj)?.tris.forEach((u) => perpAll.add(u));
  for (const t of perpAll) for (let k = 0; k < 3; k++) if (regionKeys.has(keys[t * 3 + k])) mv.add(t * 3 + k);
  for (const vi of mv) { p[vi * 3] += off.x; p[vi * 3 + 1] += off.y; p[vi * 3 + 2] += off.z; }
  // walls for boundary edges with no perpendicular neighbour
  const extra = [], extraN = [];
  const push = (pa, pb, pc) => { extra.push(...pa, ...pb, ...pc); const f = new V(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]).cross(new V(pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2])).normalize(); for (let i = 0; i < 3; i++) extraN.push(f.x, f.y, f.z); };
  for (const [a, b, ia, ib] of R.boundary) {
    if (stretch.has(ekey(a, b))) continue;
    const A = [p0[ia * 3], p0[ia * 3 + 1], p0[ia * 3 + 2]], B = [p0[ib * 3], p0[ib * 3 + 1], p0[ib * 3 + 2]];
    const A2 = [A[0] + off.x, A[1] + off.y, A[2] + off.z], B2 = [B[0] + off.x, B[1] + off.y, B[2] + off.z];
    // region winding is counter-clockwise around n, so (A,B,B') faces outward when pulling and inward when pushing
    if (dist > 0) { push(A, B, B2); push(A, B2, A2); } else { push(A, B2, B); push(A, A2, B2); }
  }
  // a lone face (nothing attached) keeps its original as the base of the new solid, facing away from the pull
  if (!anyNeighbour) {
    for (const t of R.tris) { const v = (dist > 0 ? [0, 2, 1] : [0, 1, 2]).map((k) => [p0[t * 9 + k * 3], p0[t * 9 + k * 3 + 1], p0[t * 9 + k * 3 + 2]]); push(...v); }
    if (dist < 0) for (const t of R.tris) { // the moved face now points into the solid: flip it
      for (let c = 0; c < 3; c++) { const i = t * 9 + 3 + c, j = t * 9 + 6 + c; [p[i], p[j]] = [p[j], p[i]]; }
    }
  }
  const out = new THREE.BufferGeometry(), all = new Float32Array(p.length + extra.length); all.set(p); all.set(extra, p.length);
  out.setAttribute('position', new THREE.BufferAttribute(all, 3));
  const N = new Float32Array(all.length); if (nrm) N.set(nrm); N.set(extraN, p.length);
  // moved region & flipped faces: flat normals
  for (const t of R.tris) { triNormal(p, t, nn).normalize(); for (let k = 0; k < 3; k++) N.set([nn.x, nn.y, nn.z], t * 9 + k * 3); }
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return boxUV(out);
}

// ---------- faces for SketchUp export ----------
// Merges coplanar connected triangles into polygons (outer loop + holes). Works on indexed or soup geometry.
// skip: Set of triangle indices to leave out (back sides of imported SketchUp faces; their material goes on the front face)
export function extractFaces(g, skip = null) {
  // Small parts (sub-millimetre buttons, studs, text…) are extracted at unit size, so the fixed 0.1 mm vertex welding
  // and the degenerate-triangle test don't erase them, then scaled back.
  if (!g.boundingBox) g.computeBoundingBox();
  const span0 = g.boundingBox.getSize(new V()).length();
  if (span0 > 1e-12 && span0 < 1) {
    const K = 1 / span0, c = g.clone().scale(K, K, K), faces = extractFacesAt(c, skip); c.dispose();
    const un = (q) => [q[0] / K, q[1] / K, q[2] / K];
    return faces.map((f) => ({ ...f, outer: f.outer.map(un), holes: f.holes.map((h) => h.map(un)), tri0: f.tri0.map(un), uvTri: f.uvTri && f.uvTri.map(([q, uv]) => [un(q), uv]),
      triangles: () => f.triangles().map((t) => ({ pts: t.pts.map(un), uv: t.uv && t.uv.map(([q, uv]) => [un(q), uv]) })) }));
  }
  return extractFacesAt(g, skip);
}
function extractFacesAt(g, skip) {
  const s = g.index ? g.toNonIndexed() : g, p = s.attributes.position.array, nA = s.attributes.normal?.array, uvA = s.attributes.uv?.array;
  const n = p.length / 9, adj = edgeMap(p), done = new Uint8Array(n), faces = [], fn = new V();
  if (skip) for (const t of skip) if (t < n) done[t] = 1;
  // SketchUp only accepts faces flat to ~1e-6 of their size: merge triangles with a tolerance scaled to this mesh
  s.computeBoundingBox(); const span = s.boundingBox.getSize(new V()).length(), tol = Math.min(2e-4, Math.max(1e-9, span * 2e-7));
  for (let t = 0; t < n; t++) {
    if (done[t]) continue;
    if (!(triNormal(p, t, fn).lengthSq() > 1e-14)) { done[t] = 1; continue; }
    const R = planarRegion(s, t, adj, tol); R.tris.forEach((u) => { done[u] = 1; });
    const pt = (vi) => [p[vi * 3], p[vi * 3 + 1], p[vi * 3 + 2]];
    let smooth = false;
    if (nA) for (const u of R.tris) { for (let k = 0; k < 3; k++) { const o = (u * 3 + k) * 3; if (nA[o] * R.normal.x + nA[o + 1] * R.normal.y + nA[o + 2] * R.normal.z < .9999) { smooth = true; break; } } if (smooth) break; }
    const uvTri = uvA ? [0, 1, 2].map((k) => { const vi = R.tris[0] * 3 + k; return [pt(vi), [uvA[vi * 2], uvA[vi * 2 + 1]]]; }) : null;
    // fallback when the writer still rejects the merged polygon: its triangles (always planar), with their UVs
    const triangles = () => R.tris.map((u) => ({ pts: [pt(u * 3), pt(u * 3 + 1), pt(u * 3 + 2)], uv: uvA ? [0, 1, 2].map((k) => [pt(u * 3 + k), [uvA[(u * 3 + k) * 2], uvA[(u * 3 + k) * 2 + 1]]]) : null }));
    const loops = chain(R.boundary, pt);
    if (!loops) { for (const u of R.tris) faces.push({ outer: [pt(u * 3), pt(u * 3 + 1), pt(u * 3 + 2)], holes: [], normal: R.normal, smooth, uvTri, tri0: [pt(u * 3), pt(u * 3 + 1), pt(u * 3 + 2)], triangles: () => [] }); continue; }
    loops.sort((a, b) => Math.abs(area(b, R.normal)) - Math.abs(area(a, R.normal)));
    const outer = loops[0]; if (area(outer, R.normal) < 0) outer.reverse();
    faces.push({ outer, holes: loops.slice(1).map((l) => (area(l, R.normal) > 0 ? l.reverse() : l)), normal: R.normal, smooth, uvTri, tri0: [pt(R.tris[0] * 3), pt(R.tris[0] * 3 + 1), pt(R.tris[0] * 3 + 2)], triangles: R.tris.length > 1 ? triangles : () => [] });
  }
  if (s !== g) s.dispose();
  return faces;
}
function chain(boundary, pt) {
  const next = new Map(); for (const [a, b, ia] of boundary) { let l = next.get(a); if (!l) next.set(a, l = []); l.push([b, ia]); }
  const used = new Set(), loops = [];
  for (const [a0, , ia0] of boundary) {
    if (used.has(ia0)) continue;
    const loop = []; let a = a0, guard = 0;
    while (guard++ < 200000) {
      const l = next.get(a); const e = l?.find(([, ia]) => !used.has(ia)); if (!e) break;
      used.add(e[1]); loop.push(pt(e[1])); a = e[0]; if (a === a0) break;
    }
    if (a !== a0 || loop.length < 3) return null;
    const clean = dropCollinear(loop); if (clean.length >= 3) loops.push(clean);
  }
  return loops.length ? loops : null;
}
function dropCollinear(l) {
  let cur = l;
  for (let pass = 0; pass < 2; pass++) {
    const out = [], n = cur.length;
    for (let i = 0; i < n; i++) {
      const a = cur[(i + n - 1) % n], b = cur[i], c = cur[(i + 1) % n];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]], lu = Math.hypot(...u), lv = Math.hypot(...v);
      if (lu < 1e-7) continue; // duplicate point
      const cr = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
      if (lv > 1e-7 && cr / (lu * lv) < 1e-6 && u[0] * v[0] + u[1] * v[1] + u[2] * v[2] > 0) continue; // straight-through point
      out.push(b);
    }
    cur = out;
  }
  return cur;
}
function area(l, n) { // signed area projected on normal
  let x = 0, y = 0, z = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; x += a[1] * b[2] - a[2] * b[1]; y += a[2] * b[0] - a[0] * b[2]; z += a[0] * b[1] - a[1] * b[0]; }
  return (x * n.x + y * n.y + z * n.z) / 2;
}

// building blocks shared with the preset library (presets.js)
export const H = { P, bx, rb, cy, sp, merge, legs4, lathe, prism, archGeo, stairs, mulberry, fin };
