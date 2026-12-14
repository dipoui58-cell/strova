// Strova 3D Studio: the preset library — original procedural models (no downloaded assets), built in code from boxes,
// cylinders, lathes and extrusions. Every preset is parametric: `p` holds its real dimensions in metres (plus a few
// extras such as opening sizes or mounting height) and `make(p)` rebuilds it, so editing Width/Height/Depth resizes the
// model properly (legs stay legs, frames keep their thickness) instead of stretching it.
// Conventions: centred on x/z, standing on y = 0 (wall and ceiling items carry their own mounting height), front = +z.
import * as THREE from '../../vendor/three/three.module.js';
import { H, FURNITURE, SHAPES } from './geom.js';

const { P, bx, rb, cy, sp, merge, legs4, lathe, prism, archGeo, stairs, mulberry } = H;
const PI = Math.PI;
const tor = (R, r, x = 0, y = 0, z = 0, flat = true, arc = PI * 2) => { const g = new THREE.TorusGeometry(R, r, 10, 40, arc); if (flat) g.rotateX(PI / 2); return g.translate(x, y, z); };
const cone = (r, h, x = 0, y = 0, z = 0, seg = 24) => new THREE.ConeGeometry(r, h, seg).translate(x, y + h / 2, z);
const ico = (r, x = 0, y = 0, z = 0, det = 1) => new THREE.IcosahedronGeometry(r, det).translate(x, y, z);
const ell = (rx, ry, rz, x = 0, y = 0, z = 0) => new THREE.SphereGeometry(1, 20, 12).scale(rx, ry, rz).translate(x, y, z);
const disc = (r, t, x = 0, y = 0, z = 0, seg = 40) => new THREE.CylinderGeometry(r, r, t, seg).rotateX(PI / 2).translate(x, y, z); // faces +z
const rodX = (len, r, x = 0, y = 0, z = 0) => new THREE.CylinderGeometry(r, r, len, 12).rotateZ(PI / 2).translate(x, y, z);
const rodZ = (len, r, x = 0, y = 0, z = 0) => new THREE.CylinderGeometry(r, r, len, 12).rotateX(PI / 2).translate(x, y, z);
const tilt = (g, ax, a, x = 0, y = 0, z = 0) => { g[ax === 'x' ? 'rotateX' : ax === 'y' ? 'rotateY' : 'rotateZ'](a); return g.translate(x, y, z); };
const pot = (r, h, mat = 'c-terracotta') => P(lathe([[0, 0], [r * .78, 0], [r, h], [r * .92, h], [r * .74, .02], [0, .02]], 28), mat, 'Pot');
const soil = (r, h) => P(cy(r * .9, r * .9, .01, 0, h - .03, 0), 'c-soil', 'Soil');
const range = (n) => Array.from({ length: n }, (_, i) => i);

// a wall of width w, height h, thickness t with a rectangular opening (width ow, height oh, sill s) centred at x = ox
function holeWall(w, h, t, ow, oh, s = 0, ox = 0) {
  ow = Math.min(ow, w - .02); oh = Math.min(oh, h - s - .01);
  const L = ox - ow / 2 + w / 2, R = w / 2 - (ox + ow / 2), g = [];
  if (L > 1e-3) g.push(bx(L, h, t, -w / 2 + L / 2, 0, 0));
  if (R > 1e-3) g.push(bx(R, h, t, w / 2 - R / 2, 0, 0));
  if (h - s - oh > 1e-3) g.push(bx(ow, h - s - oh, t, ox, s + oh, 0));
  if (s > 1e-3) g.push(bx(ow, s, t, ox, 0, 0));
  return merge(...g);
}
const clampX = (ox, w, ow) => Math.max(-(w - ow) / 2 + .01, Math.min((w - ow) / 2 - .01, ox || 0));
// window frame + glass filling an opening of w × h (bottom at y), frame depth t, with optional mullions
function glazing(w, h, t, y = 0, cols = 1, rows = 1, f = .05) {
  const fr = [bx(w, f, t, 0, y, 0), bx(w, f, t, 0, y + h - f, 0), bx(f, h, t, -w / 2 + f / 2, y, 0), bx(f, h, t, w / 2 - f / 2, y, 0)];
  for (let i = 1; i < cols; i++) fr.push(bx(f * .7, h, t * .8, -w / 2 + (w * i) / cols, y, 0));
  for (let j = 1; j < rows; j++) fr.push(bx(w, f * .7, t * .8, 0, y + (h * j) / rows - f * .35, 0));
  return [P(merge(...fr), 'c-white', 'Frame'), P(bx(w - f, h - f, .01, 0, y + f / 2, 0), 'm-glass', 'Glass')];
}
function sofa(w, h, d, seats, mat, legMat = 't-walnut') {
  const arm = .18, back = .2, cw = (w - 2 * arm) / seats;
  return [P(merge(rb(w, .2, d, .05, 0, .12, 0), rb(w, h - .12, back, .07, 0, .12, -d / 2 + back / 2), rb(arm, .5, d, .06, -w / 2 + arm / 2, .12, 0), rb(arm, .5, d, .06, w / 2 - arm / 2, .12, 0)), mat, 'Frame'),
    P(merge(...range(seats).map((i) => rb(cw - .02, .16, d - back - .04, .06, -w / 2 + arm + cw * (i + .5), .32, back / 2))), mat, 'Cushions'),
    P(legs4(w - .1, d - .1, .12, .022), legMat, 'Legs')];
}
function chair(w, h, d, seatH, mat, legMat, backH = h - seatH) {
  return [P(merge(bx(w, .04, d, 0, seatH - .04, 0), bx(w, backH, .03, 0, seatH, -d / 2 + .015)), mat, 'Seat & back'), P(legs4(w, d, seatH - .04, .018, .03), legMat, 'Legs')];
}
function drawers(w, h, d, n, y0, body, front, handle = 'm-chrome') {
  const dh = (h - y0) / n;
  return [P(bx(w, h - y0, d, 0, y0, 0), body, 'Body'), P(merge(...range(n).map((i) => bx(w - .04, dh - .02, .015, 0, y0 + i * dh + .01, d / 2 + .007))), front, 'Drawer fronts'),
    P(merge(...range(n).map((i) => bx(Math.min(.2, w * .3), .015, .02, 0, y0 + i * dh + dh / 2, d / 2 + .02)), ...(y0 > 0 ? [legs4(w, d, y0, .015, .04)] : [])), handle, 'Handles')];
}
function leaves(seed, n, cx, cy0, cz, spread, rMin, rMax, flat = 1, det = 0) {
  const r = mulberry(seed);
  return merge(...range(n).map(() => ico(rMin + r() * (rMax - rMin), cx + (r() - .5) * spread, cy0 + (r() - .5) * spread * .7, cz + (r() - .5) * spread, det).scale(1, flat, 1)));
}
function blades(seed, n, h, spread, wBlade = .05) {
  const r = mulberry(seed);
  return merge(...range(n).map(() => { const a = r() * PI * 2, k = .6 + r() * .4, g = bx(wBlade, h * k, .008, 0, 0, 0); g.rotateZ((r() - .5) * .35); g.rotateY(a); return g.translate(Math.cos(a) * spread * r(), .02, Math.sin(a) * spread * r()); }));
}
const art = ['c-teal', 'c-terracotta', 'c-mustard', 'c-sage', 'c-navy', 'c-pink', 'c-lilac'];

// p: dimensions (+ extras); labels for extras live in PARAM_LABELS (geom.js) or EXTRA_LABELS below
export const EXTRA_LABELS = { t: 'Glass thickness', al: 'Left arm °', ar: 'Right arm °', sa: 'Arm spread °', el: 'Elbow bend °', ll: 'Left leg °', lr: 'Right leg °', kl: 'Left knee °', kr: 'Right knee °', ln: 'Lean °', tw: 'Shoulder turn °', e: 'Elevation', c: 'Ceiling height', ow: 'Opening width', oh: 'Opening height', s: 'Sill height', ox: 'Opening offset', n: 'Steps' };

export const PRESETS = [
  // ---------------------------------------------------------------- Furniture: seating
  { id: 'bar-stool', name: 'Bar stool', cat: 'Furniture', sub: 'Seating', p: { w: .42, h: .75, d: .42 }, make: ({ w, h }) => [P(cy(w / 2, w / 2 - .01, .05, 0, h - .05, 0, 32), 't-walnut', 'Seat'), P(merge(cy(.025, .025, h - .05), tor(w * .3, .012, 0, h * .33, 0), cy(w * .42, w * .44, .02, 0, 0, 0, 32)), 'm-blacksteel', 'Frame')] },
  { id: 'stool', name: 'Stool', cat: 'Furniture', sub: 'Seating', p: { w: .36, h: .46, d: .36 }, make: ({ w, h, d }) => [P(cy(w / 2, w / 2, .04, 0, h - .04, 0, 32), 't-oak', 'Seat'), P(legs4(w * .75, d * .75, h - .04, .016, .02), 't-oak', 'Legs')] },
  { id: 'cafe-chair', name: 'Café chair', cat: 'Furniture', sub: 'Seating', p: { w: .44, h: .82, d: .48 }, make: ({ w, h, d }) => [P(cy(w / 2, w / 2, .035, 0, .43, .02, 32), 't-walnut', 'Seat'), P(merge(tor(w * .42, .012, 0, h - w * .42 - .012, -d / 2 + .05, false, PI), rb(w * .85, .16, .03, .015, 0, h - .2, -d / 2 + .05)), 't-walnut', 'Back'), P(merge(legs4(w * .85, d * .85, .43, .012, .03), bx(.02, h - .43, .02, -w * .38, .43, -d / 2 + .05), bx(.02, h - .43, .02, w * .38, .43, -d / 2 + .05)), 'm-blacksteel', 'Frame')] },
  { id: 'lounge-chair', name: 'Lounge chair', cat: 'Furniture', sub: 'Seating', p: { w: .8, h: .78, d: .85 }, make: ({ w, h, d }) => [P(merge(rb(w, .16, d * .8, .06, 0, .22, d * .08), tilt(rb(w, h - .22, .14, .06), 'x', -.22, 0, .26, -d / 2 + .12)), 't-fabric', 'Upholstery'), P(merge(legs4(w * .9, d * .75, .24, .02, .02)), 't-oak', 'Legs')] },
  { id: 'folding-chair', name: 'Folding chair', cat: 'Furniture', sub: 'Seating', p: { w: .45, h: .8, d: .5 }, make: ({ w, h, d }) => [P(merge(bx(w * .9, .02, d * .8, 0, .44, 0), bx(w * .9, .2, .02, 0, h - .25, -d * .35)), 'c-black', 'Seat & back'), P(merge(tilt(bx(.02, .9, .02), 'x', .25, -w * .45, 0, -d * .1), tilt(bx(.02, .9, .02), 'x', .25, w * .45, 0, -d * .1), tilt(bx(.02, .5, .02), 'x', -.4, -w * .45, 0, d * .3), tilt(bx(.02, .5, .02), 'x', -.4, w * .45, 0, d * .3)), 'm-alu', 'Frame')] },
  { id: 'entry-bench', name: 'Entry bench', cat: 'Furniture', sub: 'Seating', p: { w: 1.2, h: .45, d: .38 }, make: ({ w, h, d }) => [P(bx(w, .04, d, 0, h - .04, 0), 't-oak', 'Top'), P(merge(bx(.04, h - .04, d, -w / 2 + .06, 0, 0), bx(.04, h - .04, d, w / 2 - .06, 0, 0), bx(w - .12, .02, d * .8, 0, .12, 0)), 't-oak', 'Legs & shelf')] },
  { id: 'pouf', name: 'Pouf', cat: 'Furniture', sub: 'Seating', p: { w: .55, h: .4, d: .55 }, make: ({ w, h }) => [P(lathe([[0, 0], [w * .45, 0], [w / 2, h * .2], [w / 2, h * .8], [w * .45, h], [0, h]], 32), 't-fabric-b', 'Pouf')] },
  { id: 'bean-bag', name: 'Bean bag', cat: 'Furniture', sub: 'Seating', p: { w: .85, h: .7, d: .85 }, make: ({ w, h, d }) => [P(merge(ell(w / 2, h * .42, d / 2, 0, h * .42, 0), ell(w * .4, h * .3, d * .2, 0, h * .65, -d * .28)), 'c-mustard', 'Bean bag')] },
  { id: 'loveseat', name: 'Loveseat', cat: 'Furniture', sub: 'Sofas', p: { w: 1.5, h: .82, d: .88 }, make: ({ w, h, d }) => sofa(w, h, d, 2, 't-fabric') },
  { id: 'sofa3', name: 'Three-seat sofa', cat: 'Furniture', sub: 'Sofas', p: { w: 2.2, h: .82, d: .92 }, make: ({ w, h, d }) => sofa(w, h, d, 3, 't-velvet', 'm-gold') },
  { id: 'sectional', name: 'Corner sofa', cat: 'Furniture', sub: 'Sofas', p: { w: 2.6, h: .82, d: 1.8 }, make: ({ w, h, d }) => { const a = sofa(w, h, .92, 3, 't-fabric-b'), sd = d - .92; a.forEach((x) => x.geo.translate(0, 0, -d / 2 + .46)); return [...a, P(merge(rb(.9, .2, sd, .05, w / 2 - .45, .12, d / 2 - sd / 2), rb(.88, .16, sd - .02, .06, w / 2 - .45, .32, d / 2 - sd / 2), rb(.18, .5, sd, .06, w / 2 - .09, .12, d / 2 - sd / 2)), 't-fabric-b', 'Chaise')]; } },
  { id: 'daybed', name: 'Daybed', cat: 'Furniture', sub: 'Sofas', p: { w: 1.95, h: .7, d: .85 }, make: ({ w, h, d }) => [P(merge(bx(w, .25, d, 0, .12, 0), bx(.06, h - .12, d, -w / 2 + .03, .12, 0), bx(.06, h - .12, d, w / 2 - .03, .12, 0)), 't-oak', 'Frame'), P(merge(rb(w - .14, .15, d - .04, .05, 0, .37, 0), rb(.5, .2, .14, .06, -w / 2 + .4, .52, -d / 2 + .1)), 't-fabric', 'Mattress & cushion'), P(legs4(w - .05, d - .05, .12, .02), 't-oak', 'Legs')] },
  // ---------------------------------------------------------------- Furniture: tables
  { id: 'side-table', name: 'Side table', cat: 'Furniture', sub: 'Tables', p: { w: .45, h: .55, d: .45 }, make: ({ w, h }) => [P(cy(w / 2, w / 2, .025, 0, h - .025, 0, 40), 't-marble', 'Top'), P(merge(cy(.02, .02, h - .025), cy(w * .32, w * .34, .015, 0, 0, 0, 32)), 'm-brass', 'Base')] },
  { id: 'console', name: 'Console table', cat: 'Furniture', sub: 'Tables', p: { w: 1.2, h: .8, d: .35 }, make: ({ w, h, d }) => [P(merge(bx(w, .03, d, 0, h - .03, 0), bx(w - .1, .02, d - .06, 0, .18, 0)), 't-walnut', 'Top & shelf'), P(legs4(w, d, h - .03, .012, .03, 'box'), 'm-blacksteel', 'Legs')] },
  { id: 'cafe-table', name: 'Café table', cat: 'Furniture', sub: 'Tables', p: { w: .6, h: .75, d: .6 }, make: ({ w, h }) => [P(cy(w / 2, w / 2, .025, 0, h - .025, 0, 40), 't-marble', 'Top'), P(merge(cy(.025, .025, h - .025), ...range(4).map((i) => tilt(bx(w * .7, .02, .03, 0, 0, 0), 'y', i * PI / 2 + PI / 4, 0, 0, 0))), 'm-blacksteel', 'Base')] },
  { id: 'bar-table', name: 'Bar table', cat: 'Furniture', sub: 'Tables', p: { w: .7, h: 1.05, d: .7 }, make: ({ w, h }) => [P(cy(w / 2, w / 2, .03, 0, h - .03, 0, 40), 't-walnut', 'Top'), P(merge(cy(.035, .035, h - .03), cy(w * .32, w * .34, .03, 0, 0, 0, 32), tor(w * .22, .012, 0, .3, 0)), 'm-chrome', 'Base')] },
  { id: 'island', name: 'Kitchen island', cat: 'Furniture', sub: 'Kitchen', p: { w: 1.8, h: .92, d: .9 }, make: ({ w, h, d }) => [P(bx(w - .04, h - .04, d - .1, 0, 0, -.03), 'c-navy', 'Cabinets'), P(bx(w, .04, d, 0, h - .04, 0), 't-marble', 'Worktop'), P(merge(...range(3).map((i) => bx(.25, .015, .02, -w / 3 + (i * w) / 3, h - .2, (d - .1) / 2 - .01))), 'm-brass', 'Handles')] },
  { id: 'upper-cab', name: 'Wall cabinets', cat: 'Furniture', sub: 'Kitchen', p: { w: 1.8, h: .7, d: .35, e: 1.5 }, make: ({ w, h, d, e }) => { const n = Math.max(1, Math.round(w / .6)); return [P(bx(w, h, d, 0, e, 0), 'c-white', 'Cabinets'), P(merge(...range(n).map((i) => bx(w / n - .01, h - .01, .01, -w / 2 + (w / n) * (i + .5), e + .005, d / 2 + .005))), 'c-sage', 'Doors'), P(merge(...range(n).map((i) => bx(.015, .12, .02, -w / 2 + (w / n) * (i + .5) + (i % 2 ? -1 : 1) * (w / n / 2 - .05), e + .05, d / 2 + .02))), 'm-brass', 'Handles')]; } },
  { id: 'nest-tables', name: 'Nesting tables', cat: 'Furniture', sub: 'Tables', p: { w: .9, h: .5, d: .45 }, make: ({ w, h, d }) => [P(merge(bx(w * .55, .02, d, -w * .22, h - .02, 0), bx(w * .45, .02, d * .8, w * .27, h * .82 - .02, .05)), 't-oak', 'Tops'), P(merge(legs4(w * .55, d, h - .02, .01, .02).translate(-w * .22, 0, 0), legs4(w * .45, d * .8, h * .82 - .02, .01, .02).translate(w * .27, 0, .05)), 'm-blacksteel', 'Legs')] },
  { id: 'standing-desk', name: 'Standing desk', cat: 'Furniture', sub: 'Office', p: { w: 1.4, h: 1.05, d: .7 }, make: ({ w, h, d }) => [P(bx(w, .03, d, 0, h - .03, 0), 't-pine', 'Top'), P(merge(bx(.07, h - .03, .07, -w / 2 + .12, 0, 0), bx(.07, h - .03, .07, w / 2 - .12, 0, 0), bx(.08, .03, d * .9, -w / 2 + .12, 0, 0), bx(.08, .03, d * .9, w / 2 - .12, 0, 0), bx(w - .3, .05, .05, 0, h - .12, 0)), 'c-charcoal', 'Frame')] },
  { id: 'meeting-table', name: 'Meeting table', cat: 'Furniture', sub: 'Office', p: { w: 2.4, h: .74, d: 1.1 }, make: ({ w, h, d }) => [P(rb(w, .04, d, .02, 0, h - .04, 0), 't-walnut', 'Top'), P(merge(bx(.06, h - .04, d * .7, -w * .35, 0, 0), bx(.06, h - .04, d * .7, w * .35, 0, 0)), 'm-alu', 'Legs')] },
  // ---------------------------------------------------------------- Furniture: beds
  { id: 'single-bed', name: 'Single bed', cat: 'Furniture', sub: 'Beds', p: { w: 1, h: .9, d: 2.05 }, make: ({ w, h, d }) => [P(merge(bx(w, .25, d, 0, .1, 0), bx(w, h - .1, .06, 0, .1, -d / 2 + .03)), 't-pine', 'Frame'), P(rb(w - .06, .2, d - .1, .06, 0, .35, .02), 'c-white', 'Mattress'), P(rb(.6, .12, .35, .05, 0, .55, -d / 2 + .3), 'c-warm', 'Pillow'), P(rb(w - .02, .04, d * .6, .02, 0, .54, d * .18), 't-fabric-b', 'Blanket')] },
  { id: 'king-bed', name: 'King bed', cat: 'Furniture', sub: 'Beds', p: { w: 2, h: 1.15, d: 2.2 }, make: ({ w, h, d }) => [P(merge(rb(w, .3, d - .1, .04, 0, .08, .05), rb(w + .1, h - .08, .12, .05, 0, .08, -d / 2 + .06)), 't-velvet', 'Upholstered frame'), P(rb(w - .1, .24, d - .25, .07, 0, .38, .1), 'c-white', 'Mattress'), P(merge(...[-1, 1].map((s) => rb(w * .4, .15, .45, .07, s * w * .23, .62, -d / 2 + .45))), 'c-warm', 'Pillows'), P(rb(w - .06, .05, d * .55, .02, 0, .62, d * .17), 't-fabric', 'Duvet'), P(legs4(w - .1, d - .2, .08, .02), 'm-gold', 'Legs')] },
  { id: 'bunk-bed', name: 'Bunk bed', cat: 'Furniture', sub: 'Beds', p: { w: 1, h: 1.7, d: 2.05 }, make: ({ w, h, d }) => [P(merge(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => bx(.06, h, .06, a * (w / 2 - .03), 0, b * (d / 2 - .03))), bx(w, .06, d, 0, .2, 0), bx(w, .06, d, 0, h * .6, 0), bx(w, .2, .03, 0, h - .2, d / 2 - .03), bx(w, .2, .03, 0, h - .2, -d / 2 + .03), bx(.03, .2, d * .6, w / 2 - .02, h - .2, -d * .2), ...range(5).map((i) => bx(.04, .03, .4, -w / 2 - .02, .35 + i * (h * .6 - .2) / 5, d / 2 - .3))), 't-pine', 'Frame'), P(merge(rb(w - .1, .15, d - .1, .05, 0, .26, 0), rb(w - .1, .15, d - .1, .05, 0, h * .6 + .06, 0)), 'c-sky', 'Mattresses')] },
  { id: 'crib', name: 'Baby cot', cat: 'Furniture', sub: 'Beds', p: { w: .7, h: .95, d: 1.25 }, make: ({ w, h, d }) => { const n = Math.max(4, Math.round(d / .07)); return [P(merge(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => bx(.04, h, .04, a * (w / 2 - .02), 0, b * (d / 2 - .02))), bx(w, .03, d, 0, h - .03, 0).translate(0, 0, 0), ...[-1, 1].flatMap((s) => range(n).map((i) => bx(.015, h - .3, .015, s * (w / 2 - .02), .25, -d / 2 + (d * (i + .5)) / n))), bx(w, .05, d, 0, .25, 0)), 'c-white', 'Frame'), P(rb(w - .06, .1, d - .06, .03, 0, .3, 0), 'c-pink', 'Mattress')]; } },
  // ---------------------------------------------------------------- Furniture: storage
  { id: 'wall-shelf', name: 'Floating shelves', cat: 'Furniture', sub: 'Storage', p: { w: .9, h: .7, d: .22, e: 1.1 }, make: ({ w, h, d, e }) => [P(merge(bx(w, .03, d, 0, e, 0), bx(w, .03, d, 0, e + h / 2 - .015, 0), bx(w, .03, d, 0, e + h - .03, 0)), 't-oak', 'Shelves'), P(merge(bx(.05, .18, .12, -w * .3, e + .03, 0), bx(.04, .2, .14, -w * .22, e + .03, 0), cy(.05, .05, .15, w * .25, e + h / 2 + .015, 0)), 'c-terracotta', 'Decor')] },
  { id: 'cube-shelf', name: 'Cube shelf', cat: 'Furniture', sub: 'Storage', p: { w: 1.1, h: 1.1, d: .35 }, make: ({ w, h, d }) => { const t = .02; return [P(merge(...range(4).map((i) => bx(w, t, d, 0, (i * (h - t)) / 3, 0)), ...range(4).map((i) => bx(t, h, d, -w / 2 + t / 2 + (i * (w - t)) / 3, 0, 0))), 'c-white', 'Frame'), P(merge(bx(w / 3 - .06, h / 3 - .06, d - .05, -w / 3, .03 + t, 0), bx(w / 3 - .06, h / 3 - .06, d - .05, w / 3, h / 3 + .03, 0)), 't-fabric', 'Baskets')]; } },
  { id: 'ladder-shelf', name: 'Ladder shelf', cat: 'Furniture', sub: 'Storage', p: { w: .6, h: 1.8, d: .4 }, make: ({ w, h, d }) => [P(merge(tilt(bx(.035, h / Math.cos(.2), .035), 'x', -.2, -w / 2 + .02, 0, d / 2 - .03), tilt(bx(.035, h / Math.cos(.2), .035), 'x', -.2, w / 2 - .02, 0, d / 2 - .03), ...range(4).map((i) => { const y = .2 + i * (h - .35) / 3, dd = d * (1 - (i / 3) * .6); return bx(w - .04, .02, dd, 0, y, d / 2 - dd / 2 - .02 - y * Math.tan(.2)); })), 't-walnut', 'Ladder')] },
  { id: 'sideboard', name: 'Sideboard', cat: 'Furniture', sub: 'Storage', p: { w: 1.6, h: .8, d: .45 }, make: ({ w, h, d }) => [P(bx(w, h - .15, d, 0, .15, 0), 't-walnut', 'Body'), P(merge(...range(3).map((i) => bx(w / 3 - .02, h - .19, .012, -w / 3 + (i * w) / 3, .17, d / 2 + .006))), 't-oak', 'Doors'), P(legs4(w - .05, d - .05, .15, .012, .03, 'box'), 'm-blacksteel', 'Legs')] },
  { id: 'dresser', name: 'Chest of drawers', cat: 'Furniture', sub: 'Storage', p: { w: 1.2, h: .9, d: .5 }, make: ({ w, h, d }) => drawers(w, h, d, 4, .1, 'c-white', 'c-white', 'm-brass') },
  { id: 'cabinet', name: 'Display cabinet', cat: 'Furniture', sub: 'Storage', p: { w: .8, h: 1.9, d: .42 }, make: ({ w, h, d }) => [P(merge(bx(w, h - .08, .02, 0, .08, -d / 2 + .01), bx(.02, h - .08, d, -w / 2 + .01, .08, 0), bx(.02, h - .08, d, w / 2 - .01, .08, 0), ...range(5).map((i) => bx(w, .02, d, 0, .08 + (i * (h - .1)) / 4, 0))), 't-oak', 'Carcass'), P(merge(bx(w / 2 - .01, h - .1, .01, -w / 4, .09, d / 2), bx(w / 2 - .01, h - .1, .01, w / 4, .09, d / 2)), 'm-glass', 'Glass doors'), P(legs4(w - .04, d - .04, .08, .015), 'm-brass', 'Legs')] },
  { id: 'tv-unit', name: 'Low TV unit', cat: 'Furniture', sub: 'Storage', p: { w: 1.8, h: .45, d: .4 }, make: ({ w, h, d }) => [P(bx(w, h - .1, d, 0, .1, 0), 'c-charcoal', 'Body'), P(merge(bx(w / 2 - .03, h - .14, .012, -w / 4, .12, d / 2 + .006), bx(w / 2 - .03, h - .14, .012, w / 4, .12, d / 2 + .006)), 't-oak', 'Doors'), P(legs4(w - .1, d - .05, .1, .015), 't-oak', 'Legs')] },
  { id: 'coat-stand', name: 'Coat stand', cat: 'Furniture', sub: 'Storage', p: { w: .5, h: 1.75, d: .5 }, make: ({ w, h }) => [P(merge(cy(.02, .025, h), cy(w * .4, w * .42, .03, 0, 0, 0, 32), ...range(4).map((i) => tilt(cy(.01, .01, .18), 'z', .9, 0, 0, 0).rotateY((i * PI) / 2).translate(0, h - .2, 0))), 't-walnut', 'Stand')] },
  { id: 'shoe-rack', name: 'Shoe rack', cat: 'Furniture', sub: 'Storage', p: { w: .8, h: .5, d: .3 }, make: ({ w, h, d }) => [P(merge(bx(.02, h, d, -w / 2 + .01, 0, 0), bx(.02, h, d, w / 2 - .01, 0, 0), ...range(3).map((i) => bx(w, .02, d, 0, .05 + (i * (h - .07)) / 2, 0))), 't-pine', 'Rack')] },
  // ---------------------------------------------------------------- Architecture
  { id: 'wall-door', name: 'Wall with doorway', cat: 'Architecture', sub: 'Walls', p: { w: 3, h: 2.7, d: .15, ow: .9, oh: 2.1, ox: 0 }, make: ({ w, h, d, ow, oh, ox }) => [P(holeWall(w, h, d, ow, oh, 0, clampX(ox, w, ow)), 't-plaster', 'Wall')] },
  { id: 'wall-window', name: 'Wall with window', cat: 'Architecture', sub: 'Walls', p: { w: 3, h: 2.7, d: .15, ow: 1.4, oh: 1.3, s: .9, ox: 0 }, make: ({ w, h, d, ow, oh, s, ox }) => { ox = clampX(ox, w, ow); return [P(holeWall(w, h, d, ow, oh, s, ox), 't-plaster', 'Wall'), ...glazing(Math.min(ow, w - .02), Math.min(oh, h - s - .01), d * .6, s, 2).map((x) => ({ ...x, geo: x.geo.translate(ox, 0, 0) }))]; } },
  { id: 'wall-brick', name: 'Brick wall', cat: 'Architecture', sub: 'Walls', p: { w: 4, h: 2.7, d: .2 }, make: ({ w, h, d }) => [P(bx(w, h, d), 't-brick', 'Wall')] },
  { id: 'half-wall', name: 'Half wall', cat: 'Architecture', sub: 'Walls', p: { w: 2, h: 1.1, d: .15 }, make: ({ w, h, d }) => [P(bx(w, h - .04, d), 't-plaster', 'Wall'), P(bx(w + .02, .04, d + .04, 0, h - .04, 0), 't-oak', 'Cap')] },
  { id: 'glass-wall', name: 'Glass partition', cat: 'Architecture', sub: 'Walls', p: { w: 2.4, h: 2.7, d: .06 }, make: ({ w, h, d }) => glazing(w, h, d, 0, Math.max(1, Math.round(w / .9)), 2, .04).map((x, i) => (i === 0 ? { ...x, mat: 'm-blacksteel' } : x)) },
  { id: 'column', name: 'Round column', cat: 'Architecture', sub: 'Structure', p: { w: .4, h: 2.7, d: .4 }, make: ({ w, h }) => [P(merge(cy(w * .42, w * .42, h - .16, 0, .08, 0, 32), bx(w, .08, w), bx(w, .08, w, 0, h - .08, 0)), 'c-white', 'Column')] },
  { id: 'pillar', name: 'Square pillar', cat: 'Architecture', sub: 'Structure', p: { w: .35, h: 2.7, d: .35 }, make: ({ w, h, d }) => [P(bx(w, h, d), 't-concrete', 'Pillar')] },
  { id: 'beam', name: 'Ceiling beam', cat: 'Architecture', sub: 'Structure', p: { w: 4, h: .25, d: .2, e: 2.45 }, make: ({ w, h, d, e }) => [P(bx(w, h, d, 0, e, 0), 't-walnut', 'Beam')] },
  { id: 'door-double', name: 'Double door', cat: 'Architecture', sub: 'Doors', p: { w: 1.6, h: 2.1, d: .12 }, make: ({ w, h, d }) => [P(merge(bx(.06, h, d, -w / 2 + .03, 0, 0), bx(.06, h, d, w / 2 - .03, 0, 0), bx(w, .06, d, 0, h - .06, 0)), 'c-white', 'Frame'), P(merge(bx(w / 2 - .07, h - .07, .04, -w / 4 + .005, .005, 0), bx(w / 2 - .07, h - .07, .04, w / 4 - .005, .005, 0)), 't-walnut', 'Leaves'), P(merge(bx(.02, .3, .03, -.05, h * .45, .04), bx(.02, .3, .03, .05, h * .45, .04)), 'm-brass', 'Handles')] },
  { id: 'door-sliding', name: 'Sliding glass door', cat: 'Architecture', sub: 'Doors', p: { w: 2.4, h: 2.2, d: .1 }, make: ({ w, h, d }) => [P(merge(bx(w, .05, d, 0, 0, 0), bx(w, .05, d, 0, h - .05, 0), bx(.05, h, d, -w / 2 + .025, 0, 0), bx(.05, h, d, w / 2 - .025, 0, 0), bx(.05, h - .1, d * .4, 0, .05, -d * .2), bx(.05, h - .1, d * .4, w * .08, .05, d * .2)), 'm-blacksteel', 'Frame'), P(merge(bx(w / 2 - .06, h - .12, .01, -w / 4, .06, -d * .2), bx(w / 2 - .06, h - .12, .01, w / 4, .06, d * .2)), 'm-glass', 'Glass')] },
  { id: 'door-barn', name: 'Barn door', cat: 'Architecture', sub: 'Doors', p: { w: 1, h: 2.2, d: .05 }, make: ({ w, h, d }) => [P(merge(...range(5).map((i) => bx(w / 5 - .005, h - .1, d, -w / 2 + (w * (i + .5)) / 5, 0, 0)), tilt(bx(.08, Math.hypot(w, h) * .85, d * .4), 'z', Math.atan2(w, h - .1), 0, h * .07, d * .6)), 't-pine', 'Door'), P(merge(bx(w * 2, .04, .02, w / 2, h - .06, d), ...[-1, 1].map((s) => disc(.05, .02, s * w * .35, h - .1, d + .01))), 'm-blacksteel', 'Rail')] },
  { id: 'doorway-arch', name: 'Arched doorway', cat: 'Architecture', sub: 'Doors', p: { w: 1.6, h: 2.6, d: .2 }, make: ({ w, h, d }) => [P(archGeo(w, h, d), 't-plaster', 'Arch')] },
  { id: 'win-casement', name: 'Casement window', cat: 'Architecture', sub: 'Windows', p: { w: .9, h: 1.2, d: .1, e: .9 }, make: ({ w, h, d, e }) => [...glazing(w, h, d, e, 2, 1), P(bx(w + .08, .03, d + .06, 0, e - .03, .03), 'c-white', 'Sill')] },
  { id: 'win-picture', name: 'Picture window', cat: 'Architecture', sub: 'Windows', p: { w: 1.8, h: 1.4, d: .1, e: .6 }, make: ({ w, h, d, e }) => glazing(w, h, d, e, 1, 1, .06).map((x, i) => (i === 0 ? { ...x, mat: 'm-blacksteel' } : x)) },
  { id: 'win-grid', name: 'Grid window', cat: 'Architecture', sub: 'Windows', p: { w: 1.2, h: 1.5, d: .1, e: .8 }, make: ({ w, h, d, e }) => glazing(w, h, d, e, 3, 4, .04) },
  { id: 'win-round', name: 'Round window', cat: 'Architecture', sub: 'Windows', p: { w: .8, h: .8, d: .1, e: 1.5 }, make: ({ w, d, e }) => [P(merge(tor(w / 2 - .03, .035, 0, e + w / 2, 0, false), bx(w - .06, .03, d * .6, 0, e + w / 2 - .015, 0), bx(.03, w - .06, d * .6, 0, e + .03, 0)), 'c-white', 'Frame'), P(disc(w / 2 - .04, .01, 0, e + w / 2, 0), 'm-glass', 'Glass')] },
  { id: 'win-arched', name: 'Arched window', cat: 'Architecture', sub: 'Windows', p: { w: .9, h: 1.6, d: .1, e: .9 }, make: ({ w, h, d, e }) => { const r = w / 2, sh = h - r; return [P(merge(bx(w, .05, d, 0, e, 0), bx(.05, sh, d, -r + .025, e, 0), bx(.05, sh, d, r - .025, e, 0), tor(r - .025, .03, 0, e + sh, 0, false, PI), bx(.03, h - .05, d * .6, 0, e + .05, 0)), 'c-white', 'Frame'), P(merge(bx(w - .05, sh - .05, .01, 0, e + .05, 0), new THREE.CircleGeometry(r - .04, 24, 0, PI).translate(0, e + sh, 0)), 'm-glass', 'Glass')]; } },
  { id: 'stairs-rail', name: 'Stairs with railing', cat: 'Architecture', sub: 'Stairs', p: { w: 1, h: 2.7, d: 3.6, n: 15 }, make: ({ w, h, d, n }) => { n = Math.max(3, Math.round(n)); const ang = Math.atan2(h, d), len = Math.hypot(h, d); return [P(stairs(w, h, d, n), 't-oak', 'Steps'), P(merge(...range(Math.ceil(n / 2)).map((i) => { const t = (i * 2 + 1) / n; return cy(.012, .012, .9, w / 2 - .04, t * h, d / 2 - t * d); }), tilt(new THREE.CylinderGeometry(.025, .025, len, 12), 'x', -(PI / 2 - ang), w / 2 - .04, h / 2 + .9, 0)), 'm-blacksteel', 'Railing')]; } },
  { id: 'stairs-spiral', name: 'Spiral stairs', cat: 'Architecture', sub: 'Stairs', p: { w: 1.6, h: 2.7, d: 1.6, n: 14 }, make: ({ w, h, n }) => { n = Math.max(4, Math.round(n)); const r = w / 2, step = h / n; return [P(merge(...range(n).map((i) => { const g = new THREE.CylinderGeometry(r, r, .04, 16, 1, false, 0, (PI * 2) / 10); g.rotateY(i * (PI * 2) / 12); return g.translate(0, (i + 1) * step - .02, 0); })), 't-oak', 'Steps'), P(merge(cy(.05, .05, h + .9), ...range(n).map((i) => { const a = i * (PI * 2) / 12 + PI / 10; return cy(.01, .01, .9, Math.sin(a) * (r - .04), (i + 1) * step, Math.cos(a) * (r - .04)); })), 'm-blacksteel', 'Pole & balusters')]; } },
  { id: 'stairs-l', name: 'L-shaped stairs', cat: 'Architecture', sub: 'Stairs', p: { w: 2.2, h: 2.7, d: 2.4, n: 16 }, make: ({ w, h, d, n }) => { n = Math.max(4, Math.round(n)); const half = Math.floor(n / 2), sw = 1, h1 = (h * half) / n; const a = stairs(sw, h1, d - sw, half); a.translate(-w / 2 + sw / 2, 0, sw / 2); const b = stairs(sw, h - h1, w - sw, n - half); b.rotateY(-PI / 2); b.translate(sw / 2, h1, -d / 2 + sw / 2); return [P(merge(a, bx(sw, h1, sw, -w / 2 + sw / 2, 0, -d / 2 + sw / 2), b), 't-concrete', 'Stairs')]; } },
  { id: 'roof-gable', name: 'Gable roof', cat: 'Architecture', sub: 'Roofs', p: { w: 6, h: 1.8, d: 5, e: 2.7 }, make: ({ w, h, d, e }) => [P(prism([[-d / 2 - .3, -.05], [d / 2 + .3, -.05], [0, h]], w + .4).translate(0, e, 0), 't-brick', 'Roof')] },
  { id: 'roof-hip', name: 'Hip roof', cat: 'Architecture', sub: 'Roofs', p: { w: 6, h: 1.8, d: 5, e: 2.7 }, make: ({ w, h, d, e }) => [P(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(PI / 4).scale(w + .6, h, d + .6).translate(0, e + h / 2, 0), 't-stone', 'Roof')] },
  { id: 'roof-shed', name: 'Shed roof', cat: 'Architecture', sub: 'Roofs', p: { w: 5, h: 1, d: 4, e: 2.7 }, make: ({ w, h, d, e }) => [P(prism([[-d / 2 - .3, 0], [d / 2 + .3, h - .15], [d / 2 + .3, h], [-d / 2 - .3, .15]], w + .4).translate(0, e, 0), 't-concrete', 'Roof')] },
  { id: 'roof-flat', name: 'Flat roof & parapet', cat: 'Architecture', sub: 'Roofs', p: { w: 6, h: .5, d: 5, e: 2.7 }, make: ({ w, h, d, e }) => [P(merge(bx(w, .2, d, 0, e, 0), bx(w, h, .15, 0, e, d / 2 - .075), bx(w, h, .15, 0, e, -d / 2 + .075), bx(.15, h, d, w / 2 - .075, e, 0), bx(.15, h, d, -w / 2 + .075, e, 0)), 't-concrete', 'Roof')] },
  { id: 'dome', name: 'Dome', cat: 'Architecture', sub: 'Roofs', p: { w: 4, h: 2, d: 4 }, make: ({ w, h, d }) => [P(new THREE.SphereGeometry(1, 40, 16, 0, PI * 2, 0, PI / 2).scale(w / 2, h, d / 2), 'c-white', 'Dome')] },
  { id: 'railing', name: 'Glass balustrade', cat: 'Architecture', sub: 'Structure', p: { w: 2, h: 1, d: .05 }, make: ({ w, h, d }) => [P(bx(w, h - .06, .012, 0, .04, 0), 'm-glass', 'Glass'), P(merge(bx(w, .05, d + .02, 0, h - .05, 0), bx(w, .04, d, 0, 0, 0)), 'm-chrome', 'Rails')] },
  { id: 'fence', name: 'Picket fence', cat: 'Architecture', sub: 'Outdoor', p: { w: 2.4, h: 1, d: .05 }, make: ({ w, h, d }) => { const n = Math.max(2, Math.round(w / .14)); return [P(merge(...range(n).map((i) => merge(bx(.08, h - .05, d, -w / 2 + (w * (i + .5)) / n, 0, 0), cone(.057, .06, -w / 2 + (w * (i + .5)) / n, h - .05, 0, 4).rotateY(PI / 4).scale(1, 1, d / .08))), bx(w, .06, d * .6, 0, h * .25, -d), bx(w, .06, d * .6, 0, h * .7, -d)), 'c-white', 'Fence')]; } },
  { id: 'fireplace', name: 'Fireplace', cat: 'Architecture', sub: 'Structure', p: { w: 1.4, h: 1.1, d: .4 }, make: ({ w, h, d }) => [P(merge(holeWall(w, h - .06, d, w * .5, h * .55, .12), bx(w * .5, .12, d)), 't-marble', 'Surround'), P(bx(w + .1, .06, d + .08, 0, h - .06, .04), 't-oak', 'Mantel'), P(bx(w * .5, h * .55, .02, 0, .12, -d / 2 + .02), 'c-black', 'Firebox'), P(merge(rodX(w * .35, .05, 0, .2, 0), tilt(rodX(w * .3, .045), 'y', .4, .02, .28, -.02)), 't-walnut', 'Logs')] },
  { id: 'radiator', name: 'Radiator', cat: 'Architecture', sub: 'Structure', p: { w: 1, h: .6, d: .1, e: .15 }, make: ({ w, h, d, e }) => { const n = Math.max(3, Math.round(w / .06)); return [P(merge(...range(n).map((i) => rb(.045, h, d, .02, -w / 2 + (w * (i + .5)) / n, e, 0))), 'c-white', 'Radiator')]; } },
  // ---------------------------------------------------------------- Decoration
  { id: 'mirror-round', name: 'Round mirror', cat: 'Decoration', sub: 'Mirrors', p: { w: .7, h: .7, d: .03, e: 1.2 }, make: ({ w, d, e }) => [P(tor(w / 2 - .015, .018, 0, e + w / 2, 0, false), 'm-brass', 'Frame'), P(disc(w / 2 - .02, d * .5, 0, e + w / 2, -.005), 'm-mirror', 'Mirror')] },
  { id: 'mirror-wall', name: 'Wall mirror', cat: 'Decoration', sub: 'Mirrors', p: { w: .6, h: 1, d: .03, e: 1 }, make: ({ w, h, d, e }) => [P(merge(bx(w, .03, d, 0, e, 0), bx(w, .03, d, 0, e + h - .03, 0), bx(.03, h, d, -w / 2 + .015, e, 0), bx(.03, h, d, w / 2 - .015, e, 0)), 't-oak', 'Frame'), P(bx(w - .05, h - .05, .008, 0, e + .025, -.004), 'm-mirror', 'Mirror')] },
  { id: 'mirror-floor', name: 'Floor mirror', cat: 'Decoration', sub: 'Mirrors', p: { w: .6, h: 1.7, d: .3 }, make: ({ w, h, d }) => { const a = Math.atan2(d * .8, h); const f = merge(bx(w, .04, .03), bx(w, .04, .03, 0, h - .04, 0), bx(.04, h, .03, -w / 2 + .02, 0, 0), bx(.04, h, .03, w / 2 - .02, 0, 0)), m = bx(w - .07, h - .07, .008, 0, .035, -.012); [f, m].forEach((g) => { g.rotateX(-a); g.translate(0, 0, d * .4); }); return [P(f, 'c-black', 'Frame'), P(m, 'm-mirror', 'Mirror')]; } },
  { id: 'frame-land', name: 'Landscape artwork', cat: 'Decoration', sub: 'Wall art', p: { w: .9, h: .6, d: .03, e: 1.3 }, make: ({ w, h, d, e }) => [P(merge(bx(w, .03, d, 0, e, 0), bx(w, .03, d, 0, e + h - .03, 0), bx(.03, h, d, -w / 2 + .015, e, 0), bx(.03, h, d, w / 2 - .015, e, 0)), 'c-black', 'Frame'), P(bx(w - .05, h - .05, .005, 0, e + .025, -.006), 't-marble-g', 'Art')] },
  { id: 'gallery', name: 'Gallery wall', cat: 'Decoration', sub: 'Wall art', p: { w: 1.6, h: 1, d: .03, e: 1.1 }, make: ({ w, h, d, e }) => { const fr = [[-.3, .55, .36, .45], [.12, .62, .3, .38], [.38, .58, .2, .26], [-.28, .05, .3, .38], [.1, .1, .42, .3], [.4, .06, .16, .22]]; return [P(merge(...fr.map(([x, y, fw, fh]) => bx(fw * w / 1.6, fh * h, d, x * w, e + y * h, 0))), 'm-gold', 'Frames'), ...fr.map(([x, y, fw, fh], i) => P(bx(fw * w / 1.6 - .04, fh * h - .04, .005, x * w, e + y * h + .02, d / 2 + .002), art[i % art.length], `Art ${i + 1}`))]; } },
  { id: 'clock-wall', name: 'Wall clock', cat: 'Decoration', sub: 'Clocks', p: { w: .4, h: .4, d: .05, e: 1.8 }, make: ({ w, d, e }) => { const c = e + w / 2; return [P(tor(w / 2 - .01, .015, 0, c, 0, false), 'c-black', 'Rim'), P(disc(w / 2 - .015, d * .6, 0, c, -.005), 'c-white', 'Face'), P(merge(...range(12).map((i) => bx(.008, .03, .004, Math.sin((i * PI) / 6) * w * .4, c + Math.cos((i * PI) / 6) * w * .4 - .015, d * .3)), tilt(bx(.008, w * .3, .004), 'z', -1, 0, c, d * .32), tilt(bx(.006, w * .4, .004), 'z', 2.2, 0, c, d * .34)), 'c-black', 'Hands & marks')]; } },
  { id: 'clock-desk', name: 'Desk clock', cat: 'Decoration', sub: 'Clocks', p: { w: .16, h: .16, d: .06 }, make: ({ w, d }) => [P(merge(disc(w / 2, d, 0, w / 2, 0), bx(w * .7, .01, d, 0, 0, 0)), 'm-brass', 'Case'), P(disc(w / 2 - .01, .005, 0, w / 2, d / 2), 'c-warm', 'Face')] },
  { id: 'rug-rect', name: 'Rectangular rug', cat: 'Decoration', sub: 'Rugs', p: { w: 2.4, h: .012, d: 1.7 }, make: ({ w, h, d }) => [P(bx(w, h, d), 't-carpet', 'Rug'), P(merge(bx(w - .2, h + .002, .06, 0, 0, d / 2 - .15), bx(w - .2, h + .002, .06, 0, 0, -d / 2 + .15), bx(.06, h + .002, d - .3, w / 2 - .13, 0, 0), bx(.06, h + .002, d - .3, -w / 2 + .13, 0, 0)), 'c-terracotta', 'Border')] },
  { id: 'rug-round', name: 'Round rug', cat: 'Decoration', sub: 'Rugs', p: { w: 1.6, h: .012, d: 1.6 }, make: ({ w, h }) => [P(cy(w / 2, w / 2, h, 0, 0, 0, 48), 't-fabric', 'Rug'), P(tor(w * .38, .02, 0, h, 0).scale(1, .2, 1), 'c-navy', 'Ring')] },
  { id: 'rug-runner', name: 'Runner rug', cat: 'Decoration', sub: 'Rugs', p: { w: .8, h: .012, d: 2.6 }, make: ({ w, h, d }) => [P(bx(w, h, d), 'c-red', 'Runner'), P(merge(...range(6).map((i) => bx(w - .1, h + .002, .04, 0, 0, -d / 2 + .2 + (i * (d - .4)) / 5))), 'c-sand', 'Stripes')] },
  { id: 'vase-tall', name: 'Tall vase', cat: 'Decoration', sub: 'Accessories', p: { w: .18, h: .5, d: .18 }, make: ({ w, h }) => [P(lathe([[0, 0], [w * .35, 0], [w / 2, h * .35], [w * .25, h * .85], [w * .3, h], [w * .22, h], [0, h * .1]], 32), 'c-sand', 'Vase'), P(merge(...range(3).map((i) => tilt(cy(.004, .004, h * .7), 'z', (i - 1) * .3, 0, h * .8, 0))), 'c-olive', 'Stems')] },
  { id: 'books', name: 'Stack of books', cat: 'Decoration', sub: 'Accessories', p: { w: .3, h: .2, d: .22 }, make: ({ w, h, d }) => { const r = mulberry(5), n = Math.max(2, Math.round(h / .04)); return range(n).map((i) => P(tilt(bx(w * (.8 + r() * .2), h / n - .002, d * (.85 + r() * .15)), 'y', (r() - .5) * .2, 0, (i * h) / n, 0), art[i % art.length], `Book ${i + 1}`)); } },
  { id: 'cushions', name: 'Cushions', cat: 'Decoration', sub: 'Accessories', p: { w: .9, h: .42, d: .2 }, make: ({ w, h, d }) => [P(merge(rb(h, h, d, .08, -w / 2 + h / 2, 0, 0), tilt(rb(h * .9, h * .9, d, .08), 'z', .15, w / 2 - h / 2, 0, 0)), 't-velvet', 'Cushions')] },
  { id: 'candles', name: 'Candles', cat: 'Decoration', sub: 'Accessories', p: { w: .3, h: .25, d: .12 }, make: ({ w, h }) => [P(merge(cy(.03, .03, h, -w * .3, 0, 0), cy(.03, .03, h * .7, 0, 0, .02), cy(.03, .03, h * .5, w * .3, 0, -.01)), 'c-warm', 'Candles'), P(merge(sp(.008, -w * .3, h + .015, 0), sp(.008, 0, h * .7 + .015, .02), sp(.008, w * .3, h * .5 + .015, -.01)), 'e-flame', 'Flames')] },
  { id: 'sculpture', name: 'Sculpture', cat: 'Decoration', sub: 'Accessories', p: { w: .3, h: .5, d: .3 }, make: ({ w, h }) => [P(new THREE.TorusKnotGeometry(w * .25, w * .07, 96, 12).scale(1, h / (w * .7), 1).translate(0, h * .55, 0), 'm-brass', 'Sculpture'), P(bx(w * .6, h * .1, w * .6), 't-marble', 'Plinth')] },
  { id: 'curtains', name: 'Curtains', cat: 'Decoration', sub: 'Textiles', p: { w: 2, h: 2.5, d: .12 }, make: ({ w, h, d }) => { const n = Math.max(4, Math.round(w / .12)); return [P(merge(...[-1, 1].flatMap((s) => range(Math.floor(n / 3)).map((i) => cy(d / 2, d / 2, h - .08, s * (w / 2 - .06 - i * .1), 0, 0, 10).scale(1, 1, .7)))), 't-fabric', 'Curtains'), P(rodX(w + .2, .015, 0, h - .03, 0), 'm-blacksteel', 'Rod')]; } },
  { id: 'fruit-bowl', name: 'Fruit bowl', cat: 'Decoration', sub: 'Accessories', p: { w: .3, h: .14, d: .3 }, make: ({ w, h }) => [P(lathe([[0, 0], [w * .2, 0], [w / 2, h * .7], [w / 2 - .01, h * .72], [w * .18, .015], [0, .015]], 32), 'c-white', 'Bowl'), P(merge(sp(.04, -.04, h * .6, 0), sp(.04, .04, h * .6, .02), sp(.035, 0, h * .6, -.05), sp(.035, .01, h * .9, 0)), 'c-red', 'Fruit')] },
  { id: 'tv-wall', name: 'Wall TV', cat: 'Decoration', sub: 'Electronics', p: { w: 1.25, h: .72, d: .05, e: 1.1 }, make: ({ w, h, d, e }) => [P(bx(w, h, d, 0, e, 0), 'c-black', 'Screen')] },
  { id: 'laptop', name: 'Laptop', cat: 'Decoration', sub: 'Electronics', p: { w: .33, h: .22, d: .24 }, make: ({ w, h, d }) => [P(merge(bx(w, .015, d), tilt(bx(w, h, .008), 'x', -.25, 0, .012, -d / 2 + .01)), 'm-alu', 'Laptop')] },
  { id: 'speaker', name: 'Speaker', cat: 'Decoration', sub: 'Electronics', p: { w: .2, h: .32, d: .2 }, make: ({ w, h }) => [P(cy(w / 2, w / 2, h, 0, 0, 0, 32), 't-fabric', 'Speaker'), P(cy(w / 2 + .002, w / 2 + .002, .015, 0, h - .015, 0, 32), 'c-charcoal', 'Top')] },
  // ---------------------------------------------------------------- Plants
  { id: 'snake-plant', name: 'Snake plant', cat: 'Plants', sub: 'Indoor', p: { w: .3, h: .85, d: .3 }, make: ({ w, h }) => [pot(w / 2, .25, 'c-white'), soil(w / 2, .25), P(blades(3, 12, h - .23, w * .25).translate(0, .22, 0), 'c-leaf-d', 'Leaves')] },
  { id: 'fiddle-fig', name: 'Fiddle-leaf fig', cat: 'Plants', sub: 'Indoor', p: { w: .7, h: 1.7, d: .7 }, make: ({ w, h }) => [pot(.2, .35, 't-concrete'), P(cy(.02, .025, h * .6, 0, .3, 0), 't-walnut', 'Trunk'), P(leaves(11, 26, 0, h * .7, 0, w * .9, .08, .14, .4), 'c-leaf', 'Leaves')] },
  { id: 'monstera', name: 'Monstera', cat: 'Plants', sub: 'Indoor', p: { w: .9, h: 1, d: .9 }, make: ({ w, h }) => { const r = mulberry(17); return [pot(.22, .32, 'c-white'), P(merge(...range(9).map((i) => { const a = (i / 9) * PI * 2 + r() * .4, l = .25 + r() * .2; return merge(cy(.008, .008, h * (.4 + r() * .3), Math.cos(a) * .05, .3, Math.sin(a) * .05).rotateZ(0), new THREE.CircleGeometry(l * w * .5, 16).rotateX(-PI / 2 + .5).rotateY(-a + PI / 2).translate(Math.cos(a) * w * .3, h * (.55 + r() * .4), Math.sin(a) * w * .3)); })), 'c-leaf-d', 'Leaves')]; } },
  { id: 'cactus', name: 'Cactus', cat: 'Plants', sub: 'Indoor', p: { w: .25, h: .6, d: .25 }, make: ({ w, h }) => [pot(w / 2, .15), P(merge(new THREE.CapsuleGeometry(w * .22, h * .55, 6, 14).translate(0, .14 + h * .38, 0), new THREE.CapsuleGeometry(w * .12, h * .2, 6, 12).translate(w * .3, .14 + h * .5, 0), new THREE.CapsuleGeometry(w * .1, h * .15, 6, 12).translate(-w * .28, .14 + h * .4, 0)), 'c-olive', 'Cactus')] },
  { id: 'succulents', name: 'Succulent bowl', cat: 'Plants', sub: 'Indoor', p: { w: .3, h: .15, d: .3 }, make: ({ w, h }) => [P(lathe([[0, 0], [w * .3, 0], [w / 2, h * .6], [w / 2 - .01, h * .6], [0, .02]], 32), 't-concrete', 'Bowl'), P(leaves(23, 9, 0, h * .7, 0, w * .5, .03, .05, .6), 'c-sage', 'Succulents')] },
  { id: 'hanging-plant', name: 'Hanging plant', cat: 'Plants', sub: 'Indoor', p: { w: .4, h: .7, d: .4, c: 2.7 }, make: ({ w, h, c }) => { const y0 = c - h; return [P(lathe([[0, 0], [w * .3, 0], [w * .4, w * .35], [w * .37, w * .35], [0, .02]], 24).translate(0, y0, 0), 'c-white', 'Pot'), P(merge(...range(3).map((i) => tilt(cy(.002, .002, h - w * .35), 'z', 0, Math.cos((i * 2 * PI) / 3) * w * .3, y0 + w * .35, Math.sin((i * 2 * PI) / 3) * w * .3))), 'c-black', 'Cords'), P(leaves(29, 18, 0, y0 + w * .2, 0, w * .9, .04, .07, 1.6), 'c-leaf', 'Trailing leaves')]; } },
  { id: 'bonsai', name: 'Bonsai', cat: 'Plants', sub: 'Indoor', p: { w: .35, h: .35, d: .25 }, make: ({ w, h, d }) => [P(bx(w, .06, d), 'c-charcoal', 'Tray'), P(merge(tilt(cy(.015, .025, h * .5), 'z', .3, 0, .06, 0), tilt(cy(.008, .012, w * .4), 'z', -1.2, -w * .05, h * .45, 0)), 't-walnut', 'Trunk'), P(leaves(31, 7, w * .05, h * .8, 0, w * .6, .04, .07, .5), 'c-leaf-d', 'Canopy')] },
  { id: 'flower-vase', name: 'Flowers in vase', cat: 'Plants', sub: 'Indoor', p: { w: .25, h: .5, d: .25 }, make: ({ h }) => { const r = mulberry(41); return [P(cy(.06, .05, .2, 0, 0, 0, 24), 'm-glass', 'Vase'), P(merge(...range(7).map(() => tilt(cy(.003, .003, h * .7), 'z', (r() - .5) * .5, (r() - .5) * .03, .05, (r() - .5) * .03))), 'c-olive', 'Stems'), P(merge(...range(7).map(() => ico(.025 + r() * .015, (r() - .5) * .14, h * (.7 + r() * .25), (r() - .5) * .14))), 'c-pink', 'Blooms')]; } },
  { id: 'planter-box', name: 'Planter box', cat: 'Plants', sub: 'Planters', p: { w: 1, h: .5, d: .35 }, make: ({ w, h, d }) => [P(bx(w, h * .7, d), 't-pine', 'Box'), P(leaves(43, Math.round(w * 14), 0, h * .8, 0, w * .9, .05, .08, .8).scale(1, 1, d / w * 1.4), 'c-leaf', 'Greenery'), P(merge(...range(Math.round(w * 6)).map((i) => ico(.03, -w / 2 + .08 + (i * (w - .16)) / Math.max(1, Math.round(w * 6) - 1), h * .95, (i % 2 ? .05 : -.05)))), 'c-mustard', 'Flowers')] },
  { id: 'planter-round', name: 'Concrete planter', cat: 'Plants', sub: 'Planters', p: { w: .6, h: .55, d: .6 }, make: ({ w, h }) => [P(lathe([[0, 0], [w * .4, 0], [w / 2, h * .6], [w * .47, h * .6], [w * .38, .03], [0, .03]], 32), 't-concrete', 'Planter'), P(blades(47, 40, h * .6, w * .25, .02).translate(0, h * .5, 0), 'c-olive', 'Grass')] },
  { id: 'palm', name: 'Palm tree', cat: 'Plants', sub: 'Trees', p: { w: 2.8, h: 4.2, d: 2.8 }, make: ({ w, h }) => [P(merge(...range(10).map((i) => cy(.13 - i * .004, .14 - i * .004, h * .085, Math.sin(i * .25) * .15, i * h * .085, 0, 10))), 't-walnut', 'Trunk'), P(merge(...range(9).map((i) => { const a = (i / 9) * PI * 2; return tilt(new THREE.PlaneGeometry(.35, w * .5, 1, 4).rotateX(-PI / 2), 'y', -a, 0, 0, 0).translate(Math.cos(a) * w * .22, h * .85 - .2, Math.sin(a) * w * .22); })), 'c-leaf-d', 'Fronds')] },
  { id: 'pine', name: 'Pine tree', cat: 'Plants', sub: 'Trees', p: { w: 1.8, h: 4, d: 1.8 }, make: ({ w, h }) => [P(cy(.09, .12, h * .3), 't-walnut', 'Trunk'), P(merge(cone(w / 2, h * .4, 0, h * .2, 0, 14), cone(w * .4, h * .35, 0, h * .42, 0, 14), cone(w * .28, h * .3, 0, h * .65, 0, 14)), 'c-leaf-d', 'Needles')] },
  { id: 'birch', name: 'Birch tree', cat: 'Plants', sub: 'Trees', p: { w: 2.2, h: 5, d: 2.2 }, make: ({ w, h }) => [P(merge(cy(.07, .11, h * .65), tilt(cy(.03, .05, h * .25), 'z', .5, 0, h * .4, 0)), 'c-white', 'Trunk'), P(leaves(53, 16, 0, h * .72, 0, w * .75, .35, .55, .9, 1), 'c-lime', 'Canopy')] },
  { id: 'shrub', name: 'Shrub', cat: 'Plants', sub: 'Garden', p: { w: 1, h: .8, d: 1 }, make: ({ w, h }) => [P(leaves(59, 10, 0, h * .45, 0, w * .6, w * .22, w * .32, .8, 1), 'c-leaf', 'Shrub')] },
  { id: 'hedge', name: 'Hedge', cat: 'Plants', sub: 'Garden', p: { w: 2, h: 1, d: .6 }, make: ({ w, h, d }) => [P(rb(w, h, d, .12), 'c-leaf-d', 'Hedge')] },
  { id: 'flower-bed', name: 'Flower bed', cat: 'Plants', sub: 'Garden', p: { w: 1.5, h: .3, d: .8 }, make: ({ w, h, d }) => { const r = mulberry(61); return [P(bx(w, .12, d), 'c-soil', 'Soil'), P(merge(...range(Math.round(w * d * 30)).map(() => ico(.03 + r() * .02, (r() - .5) * (w - .1), .12 + r() * (h - .12), (r() - .5) * (d - .1)))), 'c-pink', 'Flowers'), P(merge(...range(Math.round(w * d * 20)).map(() => ico(.04, (r() - .5) * (w - .1), .14, (r() - .5) * (d - .1)))), 'c-leaf', 'Leaves')]; } },
  // ---------------------------------------------------------------- Lighting
  { id: 'pendant-dome', name: 'Dome pendant', cat: 'Lighting', sub: 'Pendants', p: { w: .4, h: .7, d: .4, c: 2.7 }, make: ({ w, h, c }) => [P(lathe([[w / 2, 0], [w * .45, w * .15], [w * .3, w * .3], [.03, w * .34], [.03, w * .36]], 32).translate(0, c - h, 0), 'c-charcoal', 'Shade'), P(merge(cy(.003, .003, h - w * .34, 0, c - h + w * .34, 0), cy(.05, .05, .02, 0, c - .02, 0)), 'c-black', 'Cord & canopy'), P(sp(.04, 0, c - h + .05, 0), 'e-bulb', 'Bulb')] },
  { id: 'pendant-globe', name: 'Globe pendant', cat: 'Lighting', sub: 'Pendants', p: { w: .3, h: .8, d: .3, c: 2.7 }, make: ({ w, h, c }) => [P(sp(w / 2, 0, c - h + w / 2, 0), 'e-glass-glow', 'Globe'), P(merge(cy(.003, .003, h - w, 0, c - h + w, 0), cy(.04, .04, .02, 0, c - .02, 0), cy(.025, .025, .04, 0, c - h + w - .01, 0)), 'm-brass', 'Cord & fittings')] },
  { id: 'pendant-trio', name: 'Pendant cluster', cat: 'Lighting', sub: 'Pendants', p: { w: .7, h: 1, d: .5, c: 2.7 }, make: ({ w, h, c }) => { const L = [[-w * .33, h, 0], [0, h * .75, w * .1], [w * .33, h * .9, -w * .05]]; return [P(merge(...L.map(([x, l, z]) => lathe([[.1, 0], [.07, .12], [.02, .16], [.02, .17]], 24).translate(x, c - l, z))), 'm-copper', 'Shades'), P(merge(bx(w + .1, .03, .12, 0, c - .03, 0), ...L.map(([x, l, z]) => cy(.003, .003, l - .17, x, c - l + .17, z))), 'c-black', 'Canopy & cords'), P(merge(...L.map(([x, l, z]) => sp(.03, x, c - l + .03, z))), 'e-bulb', 'Bulbs')]; } },
  { id: 'pendant-linear', name: 'Linear pendant', cat: 'Lighting', sub: 'Pendants', p: { w: 1.2, h: .6, d: .08, c: 2.7 }, make: ({ w, h, d, c }) => [P(bx(w, .05, d, 0, c - h, 0), 'm-blacksteel', 'Bar'), P(bx(w - .04, .005, d - .02, 0, c - h - .004, 0), 'e-bulb', 'Diffuser'), P(merge(cy(.002, .002, h - .05, -w * .4, c - h + .05, 0), cy(.002, .002, h - .05, w * .4, c - h + .05, 0)), 'c-black', 'Cables')] },
  { id: 'chandelier', name: 'Chandelier', cat: 'Lighting', sub: 'Pendants', p: { w: .8, h: .8, d: .8, c: 2.7 }, make: ({ w, h, c }) => { const n = 8, y = c - h; return [P(merge(tor(w * .4, .012, 0, y + .15, 0), cy(.012, .012, h - .15, 0, y + .15, 0), ...range(n).map((i) => { const a = (i / n) * PI * 2; return cy(.01, .015, .08, Math.cos(a) * w * .4, y + .15, Math.sin(a) * w * .4); }), cy(.06, .06, .02, 0, c - .02, 0)), 'm-gold', 'Frame'), P(merge(...range(n).map((i) => { const a = (i / n) * PI * 2; return merge(cy(.012, .012, .1, Math.cos(a) * w * .4, y + .23, Math.sin(a) * w * .4), cone(.012, .03, Math.cos(a) * w * .4, y + .33, Math.sin(a) * w * .4, 8)); })), 'e-bulb', 'Candle bulbs')]; } },
  { id: 'lamp-table', name: 'Table lamp', cat: 'Lighting', sub: 'Lamps', p: { w: .32, h: .52, d: .32 }, make: ({ w, h }) => [P(lathe([[0, 0], [w * .3, 0], [w * .35, h * .15], [w * .2, h * .5], [.02, h * .6], [0, h * .6]], 28), 'c-teal', 'Base'), P(lathe([[w / 2, h * .55], [w * .33, h], [w * .32, h], [w / 2 - .005, h * .55]], 32), 'c-warm', 'Shade'), P(sp(.035, 0, h * .7, 0), 'e-bulb', 'Bulb')] },
  { id: 'lamp-desk', name: 'Desk lamp', cat: 'Lighting', sub: 'Lamps', p: { w: .2, h: .45, d: .35 }, make: ({ w, h, d }) => [P(merge(cy(w / 2, w / 2, .02, 0, 0, 0, 28), tilt(cy(.008, .008, h * .6), 'x', -.35, 0, .02, 0), tilt(cy(.008, .008, d * .7), 'x', 1.2, 0, h * .58, -h * .2)), 'c-black', 'Arm'), P(tilt(cone(.06, .12, 0, 0, 0, 24), 'x', 2.5, 0, h * .78, d * .25), 'c-black', 'Head'), P(sp(.02, 0, h * .7, d * .3), 'e-bulb', 'Bulb')] },
  { id: 'lamp-arc', name: 'Arc floor lamp', cat: 'Lighting', sub: 'Lamps', p: { w: 1.3, h: 2, d: .4 }, make: ({ w, h }) => { const R = w * .5; return [P(merge(bx(.3, .05, .3, -w / 2 + .15, 0, 0), cy(.012, .012, h - R, -w / 2 + .15, .05, 0), tor(R - .15, .012, -w / 2 + R, h - R + .05, 0, false, PI / 2).rotateY(0)), 'm-chrome', 'Arc'), P(new THREE.SphereGeometry(.2, 32, 12, 0, PI * 2, 0, PI / 2).translate(w / 2 - .15, h - R - .25, 0), 'm-chrome', 'Shade'), P(sp(.04, w / 2 - .15, h - R - .2, 0), 'e-bulb', 'Bulb')]; } },
  { id: 'lamp-tripod', name: 'Tripod floor lamp', cat: 'Lighting', sub: 'Lamps', p: { w: .6, h: 1.6, d: .6 }, make: ({ w, h }) => [P(merge(...range(3).map((i) => { const a = (i / 3) * PI * 2, g = cy(.012, .015, h * .85); g.rotateZ(.2); g.rotateY(a); return g.translate(Math.cos(a) * w * .25, 0, -Math.sin(a) * w * .25); })), 't-oak', 'Legs'), P(lathe([[w * .35, h * .8], [w * .3, h], [w * .29, h], [w * .345, h * .8]], 32), 't-fabric', 'Shade'), P(sp(.04, 0, h * .85, 0), 'e-bulb', 'Bulb')] },
  { id: 'ceiling-flush', name: 'Ceiling light', cat: 'Lighting', sub: 'Ceiling', p: { w: .45, h: .1, d: .45, c: 2.7 }, make: ({ w, h, c }) => [P(lathe([[0, -h], [w / 2, -h * .4], [w / 2, 0], [0, 0]], 40).translate(0, c, 0), 'e-glass-glow', 'Diffuser'), P(cy(w / 2 + .005, w / 2 + .005, .02, 0, c - .02, 0, 40), 'c-white', 'Base')] },
  { id: 'downlight', name: 'Recessed downlight', cat: 'Lighting', sub: 'Ceiling', p: { w: .12, h: .02, d: .12, c: 2.7 }, make: ({ w, h, c }) => [P(tor(w / 2 - .01, .008, 0, c - .005, 0), 'c-white', 'Trim'), P(cy(w / 2 - .012, w / 2 - .012, h * .5, 0, c - h * .5, 0, 24), 'e-bulb', 'Lens')] },
  { id: 'track-light', name: 'Track lights', cat: 'Lighting', sub: 'Ceiling', p: { w: 1.5, h: .22, d: .1, c: 2.7 }, make: ({ w, h, c }) => { const n = Math.max(2, Math.round(w / .45)); return [P(merge(bx(w, .035, .035, 0, c - .035, 0), ...range(n).map((i) => { const x = -w / 2 + (w * (i + .5)) / n; return merge(cy(.008, .008, .06, x, c - .095, 0), tilt(cy(.035, .035, h - .08, 0, 0, 0, 20), 'x', .6, x, c - h, .04)); })), 'c-black', 'Track & spots'), P(merge(...range(n).map((i) => disc(.03, .005, -w / 2 + (w * (i + .5)) / n, c - h + .02, .09).rotateX(0))), 'e-bulb', 'Lenses')]; } },
  { id: 'sconce', name: 'Wall sconce', cat: 'Lighting', sub: 'Wall', p: { w: .15, h: .25, d: .15, e: 1.7 }, make: ({ w, h, d, e }) => [P(merge(bx(w * .5, h * .5, .02, 0, e, -d / 2 + .01), bx(.02, .02, d * .5, 0, e + h * .2, -d / 4)), 'm-brass', 'Mount'), P(lathe([[w / 2, 0], [w * .35, h * .7], [w * .33, h * .7], [w / 2 - .005, 0]], 24).translate(0, e, 0), 'c-white', 'Shade'), P(sp(.025, 0, e + h * .3, 0), 'e-bulb', 'Bulb')] },
  { id: 'lantern', name: 'Floor lantern', cat: 'Lighting', sub: 'Lamps', p: { w: .3, h: .6, d: .3 }, make: ({ w, h, d }) => [P(merge(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => bx(.02, h - .05, .02, a * (w / 2 - .01), 0, b * (d / 2 - .01))), bx(w, .03, d), bx(w, .03, d, 0, h - .08, 0), cone(w * .55, .08, 0, h - .08, 0, 4).rotateY(PI / 4), tor(.04, .006, 0, h + .02, 0, false)), 'c-black', 'Frame'), P(bx(w - .03, h - .13, d - .03, 0, .03, 0), 'm-glass', 'Glass'), P(cy(.035, .035, .12, 0, .03, 0, 16), 'e-flame', 'Candle')] },
];


// ---------------------------------------------------------------- clothing shop kit (low-poly, editable)
const CLOTH = ['c-navy', 'c-terracotta', 'c-sand', 'c-sage', 'c-charcoal', 'c-pink'];
// garments hanging from a rod along x (x0..x1), rod at height y, depth z; returns parts grouped in three colours
function garments(x0, x1, y, z, len = .75, dep = .42, seed = 1) {
  const n = Math.max(1, Math.floor((x1 - x0) / .07)), r = mulberry(seed), g = [[], [], []];
  for (let i = 0; i < n; i++) { const l = len * (.75 + r() * .3); g[i % 3].push(bx(.035, l, dep, x0 + ((x1 - x0) * (i + .5)) / n, y - l - .04, z)); }
  return g.map((gs, i) => gs.length && P(merge(...gs), CLOTH[(i + seed) % CLOTH.length], `Clothes ${i + 1}`)).filter(Boolean);
}
// folded-clothes stacks on a shelf: count across x (x0..x1) at height y
function stacks(x0, x1, y, z, h = .16, d = .3, seed = 2) {
  const n = Math.max(1, Math.floor((x1 - x0) / .36)), g = [[], [], []], w = Math.min(.32, (x1 - x0) / n - .04);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) g[(i + k) % 3].push(bx(w, h / 3 - .004, d, x0 + ((x1 - x0) * (i + .5)) / n, y + (k * h) / 3, z));
  return g.map((gs, i) => gs.length && P(merge(...gs), CLOTH[(i + seed) % CLOTH.length], `Folded clothes ${i + 1}`)).filter(Boolean);
}
const shelfBox = (w, h, d, n, mat = 't-oak', back = true) => P(merge(bx(.03, h, d, -w / 2 + .015, 0, 0), bx(.03, h, d, w / 2 - .015, 0, 0), ...(back ? [bx(w, h, .015, 0, 0, -d / 2 + .008)] : []), ...range(n).map((i) => bx(w, .025, d, 0, .05 + (i * (h - .08)) / (n - 1), 0))), mat, 'Shelves');
const SHOP = [
  { id: 'shop-wall-rack', name: 'Wall clothes rack', p: { w: 1.5, h: 2, d: .45 }, make: ({ w, h, d }) => [P(bx(w, h, .03, 0, 0, -d / 2 + .015), 't-oak', 'Back panel'), P(merge(bx(.04, h, .04, -w / 2 + .02, 0, -d / 2 + .05), bx(.04, h, .04, w / 2 - .02, 0, -d / 2 + .05), rodX(w - .04, .014, 0, h - .3, 0), bx(w - .04, .03, .2, 0, h - .2, -d / 2 + .13)), 'm-blacksteel', 'Rail & shelf'), ...garments(-w / 2 + .08, w / 2 - .08, h - .3, 0, .8, d * .9, 1)] },
  { id: 'shop-double-rack', name: 'Double-sided rack', p: { w: 1.5, h: 1.6, d: .7 }, make: ({ w, h, d }) => [P(merge(bx(.04, h, .04, -w / 2 + .02, 0, 0), bx(.04, h, .04, w / 2 - .02, 0, 0), bx(.05, .03, d, -w / 2 + .02, 0, 0), bx(.05, .03, d, w / 2 - .02, 0, 0), rodX(w, .014, 0, h, -d * .22), rodX(w, .014, 0, h, d * .22), bx(.04, .03, d * .5, -w / 2 + .02, h - .03, 0), bx(.04, .03, d * .5, w / 2 - .02, h - .03, 0)), 'm-chrome', 'Frame'), ...garments(-w / 2 + .08, w / 2 - .08, h, -d * .22, .8, .36, 2), ...garments(-w / 2 + .08, w / 2 - .08, h, d * .22, .8, .36, 4)] },
  { id: 'shop-rail', name: 'Hanging rail', p: { w: 1.2, h: 1.55, d: .5 }, make: ({ w, h, d }) => [P(merge(cy(.015, .015, h, -w / 2 + .03, 0, 0, 10), cy(.015, .015, h, w / 2 - .03, 0, 0, 10), rodX(w, .015, 0, h, 0), rodX(w, .012, 0, .1, 0), bx(.04, .03, d, -w / 2 + .03, .03, 0), bx(.04, .03, d, w / 2 - .03, .03, 0)), 'm-brass', 'Rail'), ...garments(-w / 2 + .1, w * .2, h, 0, .9, .4, 3)] },
  { id: 'shop-fold-shelf', name: 'Folded clothes shelf', p: { w: 1.2, h: 2, d: .45 }, make: ({ w, h, d }) => [shelfBox(w, h, d, 5, 't-ash'), ...range(4).flatMap((i) => stacks(-w / 2 + .05, w / 2 - .05, .075 + (i * (h - .08)) / 4, .02, .16, d * .7, i))] },
  { id: 'shop-display-table', name: 'Display table', p: { w: 1.4, h: .8, d: .8 }, make: ({ w, h, d }) => [P(merge(bx(w, .05, d, 0, h - .05, 0), bx(w - .1, .03, d - .1, 0, .15, 0)), 't-walnut', 'Table'), P(legs4(w, d, h - .05, .025, .05, 'box'), 'm-blacksteel', 'Legs'), ...stacks(-w / 2 + .1, w / 2 - .1, h, -d * .2, .2, .28, 1), ...stacks(-w / 2 + .1, w / 2 - .1, h, d * .2, .14, .28, 4)] },
  { id: 'shop-cash-counter', name: 'Cash counter', p: { w: 1.6, h: 1.05, d: .6 }, make: ({ w, h, d }) => [P(bx(w, h - .05, d - .05, 0, 0, .025), 'c-white', 'Body'), P(merge(bx(w + .04, .05, d + .04, 0, h - .05, 0), bx(w, .08, .02, 0, h * .55, d / 2 + .01)), 't-oak', 'Top & strip'), P(merge(tilt(bx(.32, .22, .02), 'x', -.35, -w * .25, h, -d * .1), bx(.08, .1, .08, -w * .25, h, -d * .05), bx(.3, .1, .25, w * .2, h, 0)), 'c-charcoal', 'Till & card reader')] },
  { id: 'shop-checkout', name: 'Checkout desk', p: { w: 2, h: 1.05, d: 1.2 }, make: ({ w, h, d }) => [P(merge(bx(w, h - .05, .55, 0, 0, d / 2 - .275), bx(.55, h - .05, d - .55, -w / 2 + .275, 0, -.275)), 'c-charcoal', 'Body'), P(merge(bx(w + .04, .05, .6, 0, h - .05, d / 2 - .3), bx(.6, .05, d - .6, -w / 2 + .3, h - .05, -.3)), 't-marble', 'Worktop'), P(merge(tilt(bx(.32, .22, .02), 'x', -.35, w * .1, h, d / 2 - .35), bx(.45, .02, .35, -w / 2 + .3, h, -d * .2)), 'c-black', 'Till & bag shelf')] },
  { id: 'shop-mannequin', name: 'Mannequin', p: { w: .45, h: 1.8, d: .3 }, make: ({ w, h }) => { const k = h / 1.8; return [P(merge(cy(w * .45, w * .45, .025, 0, 0, 0, 24), cy(.012, .012, .8 * k, 0, .02, 0, 8)), 'm-chrome', 'Stand'), P(merge(lathe([[0, 0], [.13, 0], [.15, .25], [.12, .45], [.17, .62], [.05, .72], [0, .72]], 16).scale(w / .45, k, .65).translate(0, .8 * k, 0), sp(.09 * k, 0, 1.68 * k, 0), cy(.035, .04, .12 * k, 0, 1.5 * k, 0, 10)), 'c-white', 'Body'), P(lathe([[.24, 0], [.15, .45], [.13, .55], [0, .56]], 16).scale(w / .45, k, .7).translate(0, .62 * k, 0), CLOTH[0], 'Dress')]; } },
  { id: 'shop-mirror', name: 'Full-length mirror', p: { w: .6, h: 1.9, d: .4 }, make: ({ w, h, d }) => [P(merge(bx(w, .04, .04, 0, .1, 0), bx(w, .04, .04, 0, h - .04, 0), bx(.04, h - .1, .04, -w / 2 + .02, .1, 0), bx(.04, h - .1, .04, w / 2 - .02, .1, 0), bx(.05, .04, d, -w / 2 + .02, 0, 0), bx(.05, .04, d, w / 2 - .02, 0, 0), bx(.03, .1, .03, -w / 2 + .02, .04, 0), bx(.03, .1, .03, w / 2 - .02, .04, 0)), 'm-brass', 'Frame'), P(bx(w - .08, h - .18, .01, 0, .14, 0), 'm-mirror', 'Mirror')] },
  { id: 'shop-trial-room', name: 'Trial room', p: { w: 1.2, h: 2.2, d: 1.2 }, make: ({ w, h, d }) => { const n = Math.max(6, Math.round(w / .1)); return [P(merge(bx(w, h, .05, 0, 0, -d / 2 + .025), bx(.05, h, d, -w / 2 + .025, 0, 0), bx(.05, h, d, w / 2 - .025, 0, 0)), 'c-cream', 'Walls'), P(rodX(w, .015, 0, h - .08, d / 2 - .04), 'm-blacksteel', 'Rod'), P(merge(...range(n).map((i) => cy(.045, .045, h - .15, -w / 2 + .06 + (i * (w - .12)) / (n - 1), .03, d / 2 - .04, 8).scale(1, 1, .6))), 't-velvet', 'Curtain'), P(merge(bx(.4, .02, .3, 0, .45, -d / 2 + .2), legs4(.36, .26, .45, .012, .02)), 't-oak', 'Stool'), P(bx(.45, 1.2, .01, 0, .5, -d / 2 + .055), 'm-mirror', 'Mirror'), P(merge(tilt(cy(.006, .006, .1), 'x', 1.2, w / 2 - .06, 1.6, -d * .2), tilt(cy(.006, .006, .1), 'x', 1.2, -w / 2 + .06, 1.6, -d * .2)).rotateY(0), 'm-brass', 'Hooks')]; } },
  { id: 'shop-shoe-shelf', name: 'Shoe display shelf', p: { w: 1.2, h: 1.8, d: .35 }, make: ({ w, h, d }) => { const lv = 5, sh = []; for (let i = 0; i < lv; i++) { const y = .05 + (i * (h - .08)) / (lv - 1) + .025; if (i === lv - 1) break; const n = Math.max(1, Math.floor(w / .3)); for (let j = 0; j < n; j++) { const x = -w / 2 + .06 + ((w - .12) * (j + .5)) / n; sh.push(tilt(rb(.09, .08, .26, .03), 'y', .15, x - .05, y, 0), tilt(rb(.09, .08, .26, .03), 'y', .15, x + .05, y, 0)); } } return [shelfBox(w, h, d, lv, 'c-white'), P(merge(...sh.filter((_, i) => i % 4 < 2)), 'c-charcoal', 'Shoes'), P(merge(...sh.filter((_, i) => i % 4 >= 2)), 'c-terracotta', 'Shoes 2')]; } },
  { id: 'shop-bag-shelf', name: 'Bag display shelf', p: { w: 1.2, h: 1.8, d: .4 }, make: ({ w, h, d }) => { const lv = 4, bags = [[], []]; const n = Math.max(1, Math.floor(w / .4)); for (let i = 0; i < lv - 1; i++) { const y = .05 + (i * (h - .08)) / (lv - 1) + .025; for (let j = 0; j < n; j++) { const x = -w / 2 + .06 + ((w - .12) * (j + .5)) / n; bags[(i + j) % 2].push(rb(.28, .22, .12, .03, x, y, 0), tor(.07, .008, x, y + .22, 0, false, PI)); } } return [shelfBox(w, h, d, lv, 't-walnut'), P(merge(...bags[0]), 'c-leather', 'Bags'), P(merge(...bags[1]), 'c-black', 'Bags 2')]; } },
  { id: 'shop-platform', name: 'Display platform', p: { w: 2, h: .3, d: 1.2 }, make: ({ w, h, d }) => [P(rb(w, h, d, .03), 'c-white', 'Platform'), P(bx(w - .1, .01, d - .1, 0, h, 0), 't-oak', 'Top')] },
  { id: 'shop-storage', name: 'Storage cabinet', p: { w: 1, h: 2, d: .6 }, make: ({ w, h, d }) => [P(bx(w, h, d), 'c-grey', 'Body'), P(merge(bx(w / 2 - .015, h - .03, .015, -w / 4, .015, d / 2 + .007), bx(w / 2 - .015, h - .03, .015, w / 4, .015, d / 2 + .007)), 'c-white', 'Doors'), P(merge(bx(.015, .3, .025, -.04, h * .45, d / 2 + .02), bx(.015, .3, .025, .04, h * .45, d / 2 + .02)), 'm-chrome', 'Handles')] },
  { id: 'shop-sign', name: 'Sign board', p: { w: 1.6, h: .5, d: .06, e: 2.3 }, make: ({ w, h, d, e }) => [P(rb(w, h, d, .02, 0, e, 0), 'c-black', 'Board'), P(merge(bx(w * .7, h * .16, .01, 0, e + h * .55, d / 2), bx(w * .45, h * .1, .01, 0, e + h * .25, d / 2)), 'c-lime', 'Lettering'), P(merge(cy(.004, .004, 3, -w * .4, e + h, 0, 6), cy(.004, .004, 3, w * .4, e + h, 0, 6)), 'm-chrome', 'Cables')] },
  { id: 'shop-panel-light', name: 'Ceiling panel light', p: { w: .6, h: .04, d: .6, c: 3 }, make: ({ w, h, d, c }) => [P(bx(w, h, d, 0, c - h, 0), 'c-white', 'Frame'), P(bx(w - .04, .004, d - .04, 0, c - h - .003, 0), 'e-glass-glow', 'Panel')] },
  { id: 'shop-spot', name: 'Spot light', p: { w: .12, h: .25, d: .12, c: 3 }, make: ({ w, h, c }) => [P(merge(cy(.04, .04, .02, 0, c - .02, 0, 16), cy(.008, .008, h * .4, 0, c - h * .4, 0, 6), tilt(cy(w / 2, w / 2 * .8, h * .55, 0, 0, 0, 16), 'x', .5, 0, c - h, .03)), 'c-black', 'Spot'), P(tilt(cy(w / 2 - .01, w / 2 - .01, .005, 0, -.005, 0, 16), 'x', .5, 0, c - h, .03), 'e-bulb', 'Lens')] },
  { id: 'shop-bench', name: 'Shop bench', p: { w: 1.2, h: .45, d: .4 }, make: ({ w, h, d }) => [P(rb(w, .12, d, .04, 0, h - .12, 0), 't-velvet', 'Cushion'), P(merge(bx(.04, h - .12, d - .04, -w / 2 + .08, 0, 0), bx(.04, h - .12, d - .04, w / 2 - .08, 0, 0), bx(w - .16, .03, .04, 0, .15, 0)), 'm-brass', 'Frame')] },
  { id: 'shop-reception', name: 'Reception counter', p: { w: 2.2, h: 1.1, d: .7 }, make: ({ w, h, d }) => [P(merge(bx(w, h - .05, .08, 0, 0, d / 2 - .04), bx(w, .75, d - .1, 0, 0, -.05)), 't-oak', 'Body'), P(merge(bx(w + .04, .04, .35, 0, h - .04, d / 2 - .15), bx(w, .04, d, 0, .75, 0)), 'c-white', 'Tops'), P(bx(w - .1, .04, .01, 0, h * .3, d / 2 + .005), 'e-bulb', 'Light strip')] },
  { id: 'shop-plant', name: 'Decorative plant', p: { w: .55, h: 1.5, d: .55 }, make: ({ w, h }) => [P(cy(w * .38, w * .3, .5, 0, 0, 0, 20), 'c-white', 'Planter'), P(cy(.02, .025, h * .45, 0, .45, 0, 8), 't-walnut', 'Stem'), P(leaves(71, 22, 0, h * .72, 0, w * 1.2, .07, .13, .6), 'c-leaf', 'Leaves')] },
].map((x) => ({ ...x, cat: 'Shop', sub: x.id.match(/rack|rail|fold|shoe|bag|storage/) ? 'Racks & shelves' : x.id.match(/counter|checkout|reception/) ? 'Counters' : x.id.match(/light|spot|sign/) ? 'Lights & signs' : 'Display & fitting' }));
PRESETS.unshift(...SHOP);
// ---------------------------------------------------------------- pose references: a jointed wooden art mannequin
const V3 = THREE.Vector3, R = PI / 180;
const limb = (a, b, r) => { const d = new V3().subVectors(b, a), L = d.length() || 1e-3; const g = new THREE.CylinderGeometry(r, r * .82, L, 10); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };
function figure({ h, al, ar, sa, el, ll, lr, kl, kr, ln, tw }) {
  const k = h / 1.75, H0 = new V3(0, .95 * k, 0), t = new V3(0, Math.cos(ln * R), Math.sin(ln * R)), N = H0.clone().addScaledVector(t, .5 * k);
  const body = [], joints = [], head = [];
  body.push(limb(H0.clone().addScaledVector(t, .08 * k), N.clone().addScaledVector(t, -.06 * k), .13 * k).scale(1, 1, 1));
  body.push(ell(.15 * k, .11 * k, .11 * k, H0.x, H0.y, H0.z));
  const hc = N.clone().addScaledVector(t, .15 * k); head.push(ell(.1 * k, .12 * k, .105 * k, hc.x, hc.y, hc.z), limb(N.clone().addScaledVector(t, -.04 * k), hc, .045 * k));
  const feet = [];
  for (const s of [-1, 1]) {
    // arms: raise forward (a), spread sideways (sa), elbow bend (el); twist turns the shoulders
    const a = (s < 0 ? al : ar) * R, sp2 = sa * R, S = N.clone().addScaledVector(t, -.07 * k).add(new V3(s * .2 * k * Math.cos(tw * R), 0, s * .2 * k * Math.sin(tw * R)));
    const d1 = new V3(s * Math.sin(sp2), -Math.cos(a) * Math.cos(sp2), Math.sin(a) * Math.cos(sp2)), Eb = S.clone().addScaledVector(d1, .3 * k);
    const d2 = new V3(s * Math.sin(sp2), -Math.cos(a + el * R) * Math.cos(sp2), Math.sin(a + el * R) * Math.cos(sp2)), Hd = Eb.clone().addScaledVector(d2, .27 * k);
    body.push(limb(S, Eb, .045 * k), limb(Eb, Hd, .038 * k)); joints.push(sp(.05 * k, S.x, S.y, S.z), sp(.042 * k, Eb.x, Eb.y, Eb.z)); head.push(ell(.035 * k, .06 * k, .025 * k, Hd.x, Hd.y, Hd.z));
    // legs: swing forward (+) / back (−), knee bend
    const sw = (s < 0 ? ll : lr) * R, kn = (s < 0 ? kl : kr) * R, Hp = H0.clone().add(new V3(s * .1 * k, -.04 * k, 0));
    const K = Hp.clone().addScaledVector(new V3(0, -Math.cos(sw), Math.sin(sw)), .45 * k), F = K.clone().addScaledVector(new V3(0, -Math.cos(sw - kn), Math.sin(sw - kn)), .44 * k);
    body.push(limb(Hp, K, .065 * k), limb(K, F, .05 * k)); joints.push(sp(.06 * k, Hp.x, Hp.y, Hp.z), sp(.055 * k, K.x, K.y, K.z)); feet.push(F);
    body.push(bx(.09 * k, .06 * k, .24 * k, F.x, F.y - .04 * k, F.z + .06 * k));
  }
  // stand on the floor: the lowest foot touches y = 0
  const lift = -Math.min(...feet.map((f) => f.y - .04 * k));
  const parts = [P(merge(...body), 't-ash', 'Body'), P(merge(...joints), 'c-charcoal', 'Joints'), P(merge(...head), 't-ash', 'Head & hands')];
  parts.forEach((pt) => pt.geo.translate(0, lift, 0)); return parts;
}
// ---------------------------------------------------------------- Wall & Glass update: doors, glass and display cabinets
const glassBox = (w, h, d, y, t, top = true, back = true) => merge(bx(t, h, d, -w / 2 + t / 2, y, 0), bx(t, h, d, w / 2 - t / 2, y, 0), bx(w - t * 2, h, t, 0, y, d / 2 - t / 2), ...(back ? [bx(w - t * 2, h, t, 0, y, -d / 2 + t / 2)] : []), ...(top ? [bx(w, t, d, 0, y + h - t, 0)] : []));
const pull = (x, y, t, len = .8) => merge(bx(.022, len, .022, x, y, t / 2 + .04), bx(.022, len, .022, x, y, -t / 2 - .04), bx(.016, .016, t + .08, x, y + .06, 0), bx(.016, .016, t + .08, x, y + len - .08, 0));
const patch = (x, y, t) => bx(.17, .07, t + .02, x, y, 0);
function framelessDoor(w, h, t, x = 0, hinge = -1) { // one leaf: glass + patch fittings on the hinge side + a pull bar
  return { glass: bx(w - .006, h - .02, t, x, .01, 0), fit: merge(patch(x + hinge * (w / 2 - .1), .01, t), patch(x + hinge * (w / 2 - .1), h - .08, t), pull(x - hinge * (w / 2 - .1), h * .32, t)) };
}
PRESETS.push(
  { id: 'door-single', name: 'Door', cat: 'Architecture', sub: 'Doors', p: { w: .9, h: 2.1, d: .12 }, make: ({ w, h, d }) => [P(merge(bx(.05, h, d, -w / 2 + .025, 0, 0), bx(.05, h, d, w / 2 - .025, 0, 0), bx(w, .05, d, 0, h - .05, 0)), 'c-white', 'Frame'), P(bx(w - .11, h - .06, .04, 0, .005, 0), 't-oak', 'Door leaf'), P(merge(bx(.12, .02, .02, w / 2 - .14, 1, .04), bx(.12, .02, .02, w / 2 - .14, 1, -.04)), 'm-chrome', 'Handle')] },
  { id: 'glass-pane', name: 'Glass pane', cat: 'Architecture', sub: 'Glass', p: { w: 1.2, h: 1.5, t: .01, e: 0 }, make: ({ w, h, t, e }) => [P(bx(w, h, Math.max(.002, t), 0, e, 0), 'm-glass-clear', 'Glass')] },
  { id: 'glass-door-frameless', name: 'Frameless glass door', cat: 'Architecture', sub: 'Glass', p: { w: .9, h: 2.2, t: .012 }, make: ({ w, h, t }) => { const L = framelessDoor(w, h, t); return [P(L.glass, 'm-glass-clear', 'Glass'), P(L.fit, 't-steel', 'Fittings')]; } },
  { id: 'glass-door-double', name: 'Frameless double glass door', cat: 'Architecture', sub: 'Glass', p: { w: 1.8, h: 2.2, t: .012 }, make: ({ w, h, t }) => { const a = framelessDoor(w / 2, h, t, -w / 4, -1), b = framelessDoor(w / 2, h, t, w / 4, 1); return [P(merge(a.glass, b.glass), 'm-glass-clear', 'Glass'), P(merge(a.fit, b.fit), 't-steel', 'Fittings')]; } },
  { id: 'glass-sliding', name: 'Frameless sliding glass door', cat: 'Architecture', sub: 'Glass', p: { w: 2.4, h: 2.3, t: .01 }, make: ({ w, h, t }) => { const pw = w / 2 + .04; return [P(merge(bx(pw, h - .1, t, -w / 4 + .02, .01, -.02), bx(pw, h - .1, t, w / 4 - .02, .01, .02)), 'm-glass-clear', 'Glass'), P(merge(bx(w, .07, .07, 0, h - .08, 0), bx(w, .015, .07, 0, 0, 0)), 'm-alu', 'Track'), P(merge(bx(.03, .45, .03, -.1, .9, -.02 - t / 2 - .02), bx(.03, .45, .03, .1, .9, .02 + t / 2 + .02)), 'm-chrome', 'Handles')]; } },
  { id: 'glass-partition', name: 'Frameless glass partition', cat: 'Architecture', sub: 'Glass', p: { w: 3, h: 2.7, t: .012 }, make: ({ w, h, t }) => { const n = Math.max(1, Math.ceil(w / 1.2)), pw = w / n; return [P(merge(...range(n).map((i) => bx(pw - .004, h - .06, t, -w / 2 + pw * (i + .5), .03, 0))), 'm-glass-clear', 'Glass'), P(merge(bx(w, .04, t + .03, 0, 0, 0), bx(w, .04, t + .03, 0, h - .04, 0)), 'm-alu', 'Channels')]; } },
  { id: 'glass-office', name: 'Glass office partition with door', cat: 'Architecture', sub: 'Glass', p: { w: 4, h: 2.7, d: .06 }, make: ({ w, h, d }) => { const dw = .95, side = (w - dw) / 2, fr = [bx(w, .05, d, 0, h - .05, 0), bx(w, .04, d, 0, 0, 0)]; for (const x of [-w / 2 + .025, w / 2 - .025, -dw / 2 - .025, dw / 2 + .025]) fr.push(bx(.05, h, d, x, 0, 0)); fr.push(bx(dw, .05, d, 0, 2.15, 0)); const g = [bx(side - .1, h - .1, .008, -w / 2 + side / 2, .04, 0), bx(side - .1, h - .1, .008, w / 2 - side / 2, .04, 0), bx(dw - .02, h - 2.2 - .05, .008, 0, 2.2, 0)]; const L = framelessDoor(dw - .02, 2.13, .01); return [P(merge(...fr), 'm-blacksteel', 'Frame'), P(merge(...g, L.glass), 'm-glass-clear', 'Glass'), P(L.fit, 'm-blacksteel', 'Fittings')]; } },
  { id: 'glass-storefront', name: 'Glass storefront', cat: 'Architecture', sub: 'Glass', p: { w: 5, h: 3.2, d: .12 }, make: ({ w, h, d }) => {
    const dw = Math.min(1.8, w * .4), tr = Math.min(h - .3, 2.4), n = Math.max(1, Math.round((w - dw) / 2 / 1.3)), seg = (w - dw) / 2 / n, fr = [bx(w, .08, d, 0, 0, 0), bx(w, .08, d, 0, h - .08, 0), bx(w, .06, d, 0, tr, 0)], gl = [];
    const posts = [-w / 2 + .03, w / 2 - .03, -dw / 2 - .03, dw / 2 + .03]; for (let i = 1; i < n; i++) posts.push(-w / 2 + seg * i, w / 2 - seg * i); posts.forEach((x) => fr.push(bx(.06, h, d, x, 0, 0)));
    for (let i = 0; i < n; i++) for (const sgn of [-1, 1]) { const cx = sgn * (w / 2 - seg * (i + .5)); gl.push(bx(seg - .06, tr - .08, .012, cx, .08, 0), bx(seg - .06, h - tr - .14, .012, cx, tr + .06, 0)); }
    gl.push(bx(dw, h - tr - .14, .012, 0, tr + .06, 0)); const a = framelessDoor(dw / 2, tr - .02, .012, -dw / 4, -1), b = framelessDoor(dw / 2, tr - .02, .012, dw / 4, 1);
    return [P(merge(...fr), 'm-blacksteel', 'Frame'), P(merge(...gl), 'm-glass-clear', 'Glass'), P(merge(a.glass, b.glass), 'm-glass-clear', 'Glass doors'), P(merge(a.fit, b.fit), 't-steel', 'Fittings')]; } },
  { id: 'glass-vitrine', name: 'Glass display cabinet', cat: 'Shop', sub: 'Displays', p: { w: .9, h: 1.9, d: .45, t: .008 }, make: ({ w, h, d, t }) => [P(bx(w, .12, d, 0, 0, 0), 'c-white', 'Base'), P(merge(glassBox(w, h - .16, d, .12, t), ...[1, 2, 3].map((i) => bx(w - t * 2 - .01, t, d - t * 2 - .01, 0, .12 + ((h - .16) * i) / 4, 0))), 'm-glass-clear', 'Glass'), P(merge(bx(w + .004, .04, d + .004, 0, h - .04, 0), bx(w + .004, .02, d + .004, 0, .12, 0)), 'm-alu', 'Trim')] },
  { id: 'glass-counter', name: 'Glass display counter', cat: 'Shop', sub: 'Displays', p: { w: 1.5, h: .95, d: .55, t: .01 }, make: ({ w, h, d, t }) => [P(bx(w, .35, d, 0, 0, 0), 'c-white', 'Base'), P(merge(glassBox(w, h - .35, d, .35, t, true, false), bx(w - t * 2 - .01, t, d - t * 2, 0, .35 + (h - .35) / 2, 0)), 'm-glass-clear', 'Glass'), P(bx(w - .02, h - .37, .02, 0, .35, -d / 2 + .01), 'c-white', 'Back')] },
  { id: 'glass-showcase', name: 'Glass showcase on plinth', cat: 'Shop', sub: 'Displays', p: { w: .5, h: 1.45, d: .5, t: .008 }, make: ({ w, h, d, t }) => [P(bx(w, h - .42, d, 0, 0, 0), 'c-white', 'Plinth'), P(glassBox(w, .42, d, h - .42, t), 'm-glass-clear', 'Glass')] },
  { id: 'glass-wall-cabinet', name: 'Wall glass cabinet', cat: 'Shop', sub: 'Displays', p: { w: 1.2, h: .8, d: .35, e: 1.3 }, make: ({ w, h, d, e }) => [P(merge(bx(w, h, .02, 0, e, -d / 2 + .01), bx(w, .02, d, 0, e, 0), bx(w, .02, d, 0, e + h - .02, 0)), 'c-white', 'Cabinet'), P(merge(bx(.008, h - .04, d - .02, -w / 2 + .004, e + .02, .01), bx(.008, h - .04, d - .02, w / 2 - .004, e + .02, .01), bx(w / 2 - .006, h - .04, .008, -w / 4, e + .02, d / 2 - .004), bx(w / 2 - .006, h - .04, .008, w / 4, e + .02, d / 2 - .004), bx(w - .02, .008, d - .04, 0, e + h / 2, 0)), 'm-glass-clear', 'Glass')] },
);
const POSE = { h: 1.75, al: 0, ar: 0, sa: 8, el: 10, ll: 0, lr: 0, kl: 0, kr: 0, ln: 0, tw: 0 };
PRESETS.push(...[
  ['pose-stand', 'Standing pose', {}], ['pose-walk', 'Walking pose', { al: 25, ar: -25, ll: -20, lr: 22, kl: 25, kr: 6, el: 25 }],
  ['pose-run', 'Running pose', { al: 55, ar: -45, el: 85, ll: -35, lr: 45, kl: 95, kr: 30, ln: 14 }], ['pose-sit', 'Sitting pose', { ll: 90, lr: 90, kl: 90, kr: 90, al: 35, ar: 35, el: 30 }],
  ['pose-reach', 'Reaching pose', { ar: 160, al: 15, sa: 12, ln: -4, lr: 6, kr: 8 }], ['pose-cheer', 'Arms up pose', { al: 165, ar: 165, sa: 25, el: 0 }],
  ['pose-point', 'Pointing pose', { ar: 90, el: 0, sa: 5, tw: 15 }], ['pose-thinker', 'Thinking pose', { ar: 40, el: 140, al: 50, ll: 90, lr: 90, kl: 90, kr: 90, ln: 18 }],
].map(([id, name, o]) => ({ id, name, cat: 'Figures', sub: 'Pose references', p: { ...POSE, ...o }, make: figure })));


// Legacy furniture (from 2.6) keeps working: shown in the matching categories, resized by scaling.
const LEGACY_CAT = { Living: ['Furniture', 'Living'], Dining: ['Furniture', 'Tables'], Bedroom: ['Furniture', 'Beds'], Office: ['Furniture', 'Office'], Kitchen: ['Furniture', 'Kitchen'], Bathroom: ['Furniture', 'Bathroom'], Lighting: ['Lighting', 'Lamps'], Decor: ['Decoration', 'Accessories'], Building: ['Architecture', 'Doors'], Outdoor: ['Plants', 'Garden'] };
const LEGACY_FIX = { plant: ['Plants', 'Indoor'], tree: ['Plants', 'Trees'], bench: ['Furniture', 'Seating'], person: ['Architecture', 'Scale'], rug: ['Decoration', 'Rugs'], frame: ['Decoration', 'Wall art'], window: ['Architecture', 'Windows'], pendant: ['Lighting', 'Pendants'] };

export const CATEGORIES = ['Shop', 'Furniture', 'Architecture', 'Decoration', 'Figures', 'Plants', 'Lighting', 'Materials', 'Shapes'];
const SHAPE_SUB = { box: 'Solids', rbox: 'Solids', cylinder: 'Solids', cone: 'Solids', sphere: 'Solids', pyramid: 'Solids', wedge: 'Solids', torus: 'Solids', tube: 'Solids', arch: 'Building', stairs: 'Building', wall: 'Building', floor: 'Building', rect: 'Flat', circle: 'Flat' };

// One flat list of everything you can place: { spec, name, cat, sub, search }
export const CATALOG = [
  ...PRESETS.map((p) => ({ spec: `pre:${p.id}`, name: p.name, cat: p.cat, sub: p.sub })),
  ...FURNITURE.map((f) => { const [cat, sub] = LEGACY_FIX[f.id] || LEGACY_CAT[f.cat] || ['Furniture', f.cat]; return { spec: `furn:${f.id}`, name: f.name, cat, sub }; }),
  ...Object.entries(SHAPES).map(([k, s]) => ({ spec: `shape:${k}`, name: s.name, cat: 'Shapes', sub: SHAPE_SUB[k] || 'Solids' })),
].map((x) => ({ ...x, search: `${x.name} ${x.cat} ${x.sub}`.toLowerCase() }));

export const PRESET = new Map(PRESETS.map((p) => [p.id, p]));
// parts of a preset at the given parameters (defaults to its own)
export function presetParts(id, p) { const d = PRESET.get(id); return d.make({ ...d.p, ...(p || {}) }).filter(Boolean); }

// ---------------------------------------------------------------- room templates
// place(spec, x, z, ry, params) puts a catalogue item; specs: 'pre:id', 'furn:id', 'shape:id'
function shell(place, W, D, H = 2.7, { floor = 't-parquet', wall = 't-plaster', door = true, window = true, winX = 0, doorZ = 0 } = {}) {
  place('shape:floor', 0, 0, 0, { w: W + .3, h: .1, d: D + .3 }, floor, 'Floor', -.1);
  place(window ? 'pre:wall-window' : 'shape:wall', 0, -D / 2 - .075, 0, window ? { w: W + .3, h: H, d: .15, ow: Math.min(2.4, W * .45), oh: 1.4, s: .8, ox: winX } : { w: W + .3, h: H, d: .15 }, wall, 'Back wall');
  place('shape:wall', -W / 2 - .075, 0, PI / 2, { w: D, h: H, d: .15 }, wall, 'Left wall');
  // the right wall is turned -90°, so its local +x runs along +z
  place(door ? 'pre:wall-door' : 'shape:wall', W / 2 + .075, 0, -PI / 2, door ? { w: D, h: H, d: .15, ow: .9, oh: 2.1, ox: doorZ } : { w: D, h: H, d: .15 }, wall, 'Right wall');
}
// put an item flat against a wall of a shell (inner faces at x = ±W/2, z = -D/2); t runs along the wall
function onWall(place, spec, W, D, side, t, depth, params = null) {
  if (side === 'back') place(spec, t, -D / 2 + depth / 2 + .01, 0, params);
  else if (side === 'left') place(spec, -W / 2 + depth / 2 + .01, t, PI / 2, params);
  else place(spec, W / 2 - depth / 2 - .01, t, -PI / 2, params);
}
function lights(place, W, D, H) { for (let x = -W / 2 + 1.5; x < W / 2 - .5; x += 2.5) for (let z = -D / 2 + 1.2; z < D / 2 - .4; z += 2.2) place('pre:shop-panel-light', x, z, 0, { w: .6, h: .04, d: .6, c: H }); }
export const ROOMS = [
  { id: 'living', name: 'Living room', desc: 'Sofa, TV wall, rug, plants', build(place) {
    shell(place, 6, 5, 2.7, { doorZ: 1.5 });
    place('pre:tv-unit', -2.78, 0, PI / 2); place('pre:tv-wall', -2.95, 0, PI / 2, { w: 1.25, h: .72, d: .05, e: 1.05 });
    place('pre:sofa3', 1.4, 0, -PI / 2); place('pre:rug-rect', -.4, 0, PI / 2); place('furn:coffee', -.5, 0, PI / 2); place('pre:side-table', 1.4, -1.45, 0);
    place('pre:lounge-chair', -1.6, -1.6, PI / 5); place('pre:fiddle-fig', 2.5, -2.05, 0); place('pre:lamp-arc', 2.45, -.6, PI);
    place('pre:pendant-dome', -.5, 0, 0); place('pre:gallery', -2.05, -2.48, 0); place('pre:wall-shelf', 2.15, -2.39, 0); place('pre:cushions', 1.4, -.55, -PI / 2, null, null, null, .48);
  } },
  { id: 'bedroom', name: 'Bedroom', desc: 'King bed, nightstands, wardrobe, dresser', build(place) {
    shell(place, 4.6, 4.2, 2.7, { window: false, doorZ: -1.2 });
    place('pre:king-bed', 0, -1, 0); place('furn:nightstand', -1.35, -1.85, 0); place('furn:nightstand', 1.35, -1.85, 0); place('pre:lamp-table', -1.35, -1.85, 0, null, null, null, .55); place('pre:lamp-table', 1.35, -1.85, 0, null, null, null, .55);
    place('furn:wardrobe', -1.98, 1.2, PI / 2); place('pre:dresser', 2.04, 1.1, -PI / 2); place('pre:mirror-round', 2.27, 1.1, -PI / 2, { w: .7, h: .7, d: .03, e: 1.15 });
    place('pre:rug-rect', 0, -.2, 0, { w: 2.6, h: .012, d: 1.8 }); place('pre:ceiling-flush', 0, 0, 0); place('pre:snake-plant', -1.95, -.4, 0); place('pre:frame-land', 0, -2.08, 0, { w: 1.2, h: .5, d: .03, e: 1.45 }); place('pre:curtains', 0, 2.05, 0, { w: 2.2, h: 2.5, d: .12 });
  } },
  { id: 'office', name: 'Home office', desc: 'Desk, shelves, meeting corner', build(place) {
    shell(place, 4.5, 4, 2.7, { floor: 't-oak', doorZ: 1.2 });
    place('furn:desk', 0, -1.6, 0); place('furn:officechair', 0, -.9, PI); place('pre:laptop', 0, -1.6, 0, null, null, null, .77); place('pre:lamp-desk', .5, -1.75, 0, null, null, null, .77);
    place('furn:shelf', -1.75, -1.82, 0); place('pre:cube-shelf', 1.6, -1.82, 0); place('pre:cafe-table', -1.2, 1.1, 0); place('pre:cafe-chair', -1.7, 1.1, PI / 2); place('pre:cafe-chair', -.7, 1.1, -PI / 2);
    place('pre:monstera', 1.7, .2, 0); place('pre:track-light', 0, -1, 0); place('pre:rug-round', 0, -.9, 0, { w: 1.8, h: .012, d: 1.8 }); place('pre:wall-shelf', -2.14, -.2, PI / 2);
  } },
  { id: 'cafe', name: 'Café', desc: 'Counter, tables, pendants', build(place) {
    shell(place, 8, 6, 3, { floor: 't-checker', wall: 't-brick-w', winX: 2.2 });
    place('pre:island', -1.8, -2.2, 0, { w: 3.2, h: 1.05, d: .8 }); place('pre:upper-cab', -1.8, -2.82, 0, { w: 3.2, h: .6, d: .35, e: 1.7 });
    for (let i = 0; i < 4; i++) place('pre:bar-stool', -3 + i * .8, -1.45, 0);
    for (const [x, z] of [[1.4, -1.3], [2.9, -1.3], [1.4, .6], [2.9, .6], [-2.6, 1.2], [-.9, 1.2]]) { place('pre:cafe-table', x, z, 0); place('pre:cafe-chair', x - .45, z, PI / 2); place('pre:cafe-chair', x + .45, z, -PI / 2); }
    for (let i = 0; i < 3; i++) place('pre:pendant-globe', -2.9 + i * 1.1, -2.2, 0, { w: .3, h: .9, d: .3, c: 3 });
    place('pre:planter-box', -3.75, -.4, PI / 2, { w: 1.2, h: .5, d: .35 }); place('pre:palm', 3.4, 2.3, 0, { w: 1.6, h: 2.6, d: 1.6 }); place('pre:frame-land', -3.98, 1.2, PI / 2, { w: 1.2, h: .8, d: .03, e: 1.4 });
  } },
  { id: 'shop-small', shop: true, name: 'Small clothing shop', desc: 'Wall racks, counter, trial room, mirror', build(place) {
    const W = 6, D = 5; shell(place, W, D, 3, { floor: 't-concrete-p', wall: 'c-white', window: false, door: false });
    for (const x of [-2, -.4]) onWall(place, 'pre:shop-wall-rack', W, D, 'back', x, .45);
    onWall(place, 'pre:shop-fold-shelf', W, D, 'left', -1.3, .45); onWall(place, 'pre:shop-wall-rack', W, D, 'left', .3, .45);
    place('pre:shop-trial-room', 2.35, -1.85, 0); place('pre:shop-mirror', 1.4, -2.2, 0);
    place('pre:shop-display-table', -.5, .3, 0); place('pre:shop-cash-counter', 2, .2, -PI / 2); place('pre:shop-mannequin', -1.6, 1.9, 0); place('pre:shop-mannequin', -.9, 2, 0);
    place('pre:shop-plant', -2.6, 2.1, 0); lights(place, W, D, 3);
  } },
  { id: 'shop-boutique', shop: true, name: 'Medium fashion boutique', desc: 'Racks on three sides, shoes & bags, two trial rooms', build(place) {
    const W = 9, D = 7; shell(place, W, D, 3, { floor: 't-herring', wall: 'c-cream', window: false, door: false });
    for (const x of [-3.3, -1.7, -.1, 1.5]) onWall(place, 'pre:shop-wall-rack', W, D, 'back', x, .45);
    onWall(place, 'pre:shop-sign', W, D, 'back', 0, .06, { w: 1.6, h: .5, d: .06, e: 2.2 });
    onWall(place, 'pre:shop-shoe-shelf', W, D, 'left', -2.2, .35); onWall(place, 'pre:shop-bag-shelf', W, D, 'left', -.8, .4); onWall(place, 'pre:shop-fold-shelf', W, D, 'left', .6, .45);
    place('pre:shop-trial-room', 3.85, -2.85, -PI / 2); place('pre:shop-trial-room', 3.85, -1.6, -PI / 2); place('pre:shop-mirror', 2.9, -.4, -PI / 2);
    place('pre:shop-double-rack', -1.2, -.8, 0); place('pre:shop-double-rack', 1.2, -.8, 0); place('pre:shop-display-table', 0, 1, 0); place('pre:shop-bench', 2.6, .8, -PI / 2);
    place('pre:shop-platform', -2.8, 2.6, 0); place('pre:shop-mannequin', -3.3, 2.6, 0, null, null, null, .3); place('pre:shop-mannequin', -2.3, 2.6, 0, null, null, null, .3);
    place('pre:shop-checkout', 3, 2.5, PI); place('pre:shop-plant', -4.1, 3.1, 0); lights(place, W, D, 3);
  } },
  { id: 'shop-showroom', shop: true, name: 'Large garment showroom', desc: 'Rows of racks, platforms, checkout, four trial rooms', build(place) {
    const W = 14, D = 10; shell(place, W, D, 3.4, { floor: 't-concrete-p', wall: 'c-white', window: false, door: false });
    for (let x = -6; x <= 4.41; x += 1.6) onWall(place, 'pre:shop-wall-rack', W, D, 'back', x, .45);
    for (let z = -4.1; z <= 3.66; z += 1.55) onWall(place, z > 1 ? 'pre:shop-fold-shelf' : 'pre:shop-wall-rack', W, D, 'left', z, .45);
    for (const x of [-4, -1.5, 1]) for (const z of [-2.4, -.4]) place('pre:shop-double-rack', x, z, 0);
    for (const x of [-4, -1.5, 1]) place('pre:shop-display-table', x, 1.6, 0);
    for (let i = 0; i < 4; i++) place('pre:shop-trial-room', 6.35, -4.35 + i * 1.25, -PI / 2);
    place('pre:shop-mirror', 5.3, .8, -PI / 2); place('pre:shop-bench', 4.2, -.6, 0);
    place('pre:shop-platform', -4.5, 4, 0, { w: 3, h: .3, d: 1.4 }); for (const x of [-5.5, -4.5, -3.5]) place('pre:shop-mannequin', x, 4, 0, null, null, null, .3);
    place('pre:shop-reception', 3.6, 3.6, PI); place('pre:shop-storage', 6.69, 1.4, -PI / 2); place('pre:shop-storage', 6.69, 2.4, -PI / 2);
    for (const x of [-6.4, 6.4]) place('pre:shop-plant', x, 4.4, 0); lights(place, W, D, 3.4);
  } },
  { id: 'shop-minimal', shop: true, name: 'Minimal boutique', desc: 'A few curated rails, a plinth and a bench', build(place) {
    const W = 7, D = 5; shell(place, W, D, 3, { floor: 't-terrazzo', wall: 'c-white', window: false, door: false });
    place('pre:shop-rail', -2, -1.9, 0); place('pre:shop-rail', 0, -1.9, 0); place('pre:shop-rail', 2, -1.9, 0);
    place('pre:shop-platform', -1.8, .6, 0, { w: 1.6, h: .25, d: 1 }); place('pre:shop-mannequin', -1.8, .6, 0, null, null, null, .25);
    place('pre:shop-bench', 1, .6, 0); place('pre:shop-mirror', 3.1, -.6, -PI / 2); place('pre:shop-cash-counter', 2.3, 1.9, PI, { w: 1.2, h: 1.05, d: .55 }); place('pre:shop-plant', -3.1, 2, 0);
    for (const x of [-2, 0, 2]) place('pre:shop-spot', x, -1, 0);
  } },
  { id: 'shop-empty', shop: true, name: 'Empty retail room', desc: 'Floor, walls, door and ceiling lights', build(place) { shell(place, 8, 6, 3, { floor: 't-concrete-p', wall: 'c-white', window: false, door: false }); lights(place, 8, 6, 3); } },
  { id: 'shop-shoes', shop: true, name: 'Shoe store', desc: 'Shoe walls, try-on benches, mirror', build(place) {
    const W = 7, D = 6; shell(place, W, D, 3, { floor: 't-oak', wall: 'c-cream', window: false, door: false });
    for (const x of [-2.6, -1.3, 0, 1.3, 2.6]) onWall(place, 'pre:shop-shoe-shelf', W, D, 'back', x, .35);
    for (const z of [-1.6, -.3, 1]) onWall(place, 'pre:shop-shoe-shelf', W, D, 'left', z, .35);
    place('pre:shop-bench', -.6, .2, 0); place('pre:shop-bench', .9, .2, 0); place('pre:rug-rect', .15, .2, 0, { w: 2.6, h: .01, d: 1.4 });
    place('pre:mirror-floor', 3.1, -1.2, -PI / 2); place('pre:shop-platform', -1.8, 2.1, 0, { w: 1.6, h: .3, d: .9 });
    place('pre:shop-cash-counter', 2.4, 2, PI, { w: 1.4, h: 1.05, d: .6 }); place('pre:shop-plant', 3.1, -2.5, 0); lights(place, W, D, 3);
  } },
  { id: 'shop-accessories', shop: true, name: 'Bags & accessories', desc: 'Bag walls, display tables, checkout', build(place) {
    const W = 7, D = 5.5; shell(place, W, D, 3, { floor: 't-marble', wall: 'c-white', window: false, door: false });
    for (const x of [-2.6, -1.3, 0, 1.3, 2.6]) onWall(place, 'pre:shop-bag-shelf', W, D, 'back', x, .4);
    onWall(place, 'pre:shop-bag-shelf', W, D, 'left', -1, .4); onWall(place, 'pre:shop-bag-shelf', W, D, 'left', .3, .4);
    place('pre:shop-display-table', -.8, .1, 0); place('pre:shop-display-table', 1.2, .1, 0);
    place('pre:shop-mirror', 3.15, -.6, -PI / 2); place('pre:shop-checkout', 2.4, 1.8, PI); place('pre:shop-mannequin', -2.4, 1.9, 0); place('pre:shop-plant', -3.1, 2.2, 0);
    for (const x of [-2, 0, 2]) place('pre:shop-spot', x, -1.6, 0);
  } },
  { id: 'shop-mens', shop: true, name: 'Menswear store', desc: 'Suits on rails, folded shirts, two fitting rooms', build(place) {
    const W = 9, D = 6.5; shell(place, W, D, 3, { floor: 't-ebony', wall: 'c-sand', window: false, door: false });
    for (const x of [-3.4, -1.8, -.2]) onWall(place, 'pre:shop-wall-rack', W, D, 'back', x, .45);
    for (const x of [1.4, 2.6]) onWall(place, 'pre:shop-fold-shelf', W, D, 'back', x, .45);
    for (const z of [-1.4, 0, 1.4]) onWall(place, 'pre:shop-fold-shelf', W, D, 'left', z, .45);
    place('pre:shop-trial-room', 3.85, -2.6, -PI / 2); place('pre:shop-trial-room', 3.85, -1.35, -PI / 2); place('pre:shop-mirror', 4.15, .2, -PI / 2);
    place('pre:shop-double-rack', -1.5, -.4, 0); place('pre:shop-double-rack', .6, -.4, 0); place('pre:shop-display-table', -.5, 1.3, 0);
    place('pre:lounge-chair', 2.6, .6, -PI / 2); place('pre:shop-platform', -3.2, 2.4, 0, { w: 1.6, h: .3, d: 1 }); place('pre:shop-mannequin', -3.6, 2.4, 0, null, null, null, .3); place('pre:shop-mannequin', -2.8, 2.4, 0, null, null, null, .3);
    place('pre:shop-cash-counter', 2.8, 2.6, PI); lights(place, W, D, 3);
  } },
  { id: 'lobby', name: 'Reception & lobby', desc: 'Front desk, waiting lounge, plants', build(place) {
    const W = 8, D = 6; shell(place, W, D, 3, { floor: 't-terrazzo', wall: 'c-white', winX: 1.6, doorZ: 1.8 });
    place('pre:shop-reception', -.8, -2.1, 0); onWall(place, 'pre:shop-sign', W, D, 'back', -.8, .06, { w: 1.8, h: .45, d: .06, e: 2.1 });
    place('pre:sofa3', -2.6, .9, PI / 2); place('pre:loveseat', -.9, 2.4, PI); place('furn:coffee', -1.4, .9, 0); place('pre:rug-rect', -1.5, 1.1, 0);
    place('pre:lounge-chair', -.3, .4, -PI / 2); place('pre:monstera', -3.5, -2.5, 0); place('pre:fiddle-fig', 3.4, -2.5, 0); place('pre:palm', 3.4, 2.5, 0);
    place('pre:pendant-trio', -.8, -1.6, 0); place('pre:pendant-globe', -1.5, 1, 0); place('pre:gallery', 2.2, -2.95, 0);
  } },
  { id: 'studio-apt', name: 'Studio apartment', desc: 'Bed, lounge, kitchen and dining in one room', build(place) {
    const W = 7, D = 6; shell(place, W, D, 2.7, { winX: -1.2, doorZ: 2 });
    place('pre:king-bed', 2.2, -1.6, 0); place('pre:side-table', 1.05, -2.6, 0); place('pre:lamp-table', 1.05, -2.6, 0, null, null, null, .55);
    place('pre:sofa3', -1.8, 1.2, PI / 2); place('pre:rug-rect', -1, 1.2, PI / 2); place('furn:coffee', -.9, 1.2, PI / 2); place('pre:tv-unit', .3, 1.2, -PI / 2);
    onWall(place, 'pre:island', W, D, 'back', -2.2, .62); place('pre:cafe-table', -1.4, -.8, 0); place('pre:cafe-chair', -1.95, -.8, PI / 2); place('pre:cafe-chair', -.85, -.8, -PI / 2);
    place('furn:wardrobe', 3.2, 1.2, -PI / 2); place('pre:snake-plant', -3.2, 2.6, 0); place('pre:pendant-dome', -1.4, -.8, 0);
  } },
  { id: 'kitchen', name: 'Kitchen & dining', desc: 'Island with stools, dining table, pendants', build(place) {
    const W = 6, D = 5; shell(place, W, D, 2.7, { floor: 't-tiles-g', wall: 'c-white', winX: .8, doorZ: 1.4 });
    for (const x of [-1.8, -.6, .6]) onWall(place, 'pre:sideboard', W, D, 'back', x, .5); for (const x of [-1.8, -.6, .6]) place('pre:upper-cab', x, -2.32, 0);
    place('pre:island', -.6, -.6, 0); for (const x of [-1.2, -.6, 0]) place('pre:bar-stool', x, .05, 0);
    place('pre:meeting-table', .3, 1.4, 0, { w: 1.8, h: .75, d: .9 }); for (const x of [-.3, .9]) { place('pre:cafe-chair', x, .75, 0); place('pre:cafe-chair', x, 2.05, PI); }
    place('pre:pendant-linear', .3, 1.4, 0); place('pre:pendant-trio', -.6, -.6, 0); onWall(place, 'furn:fridge', W, D, 'back', 1.9, .7); place('pre:monstera', 2.6, 2.1, 0);
  } },
  { id: 'space', name: 'Empty space', desc: 'Walls, door & window, ready to furnish', build(place) { shell(place, 6, 5, 2.7, { floor: 't-concrete', wall: 'c-white' }); } },
];
