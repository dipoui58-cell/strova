// Strova 3D Studio: material library. Every texture is procedural: drawn in code on a canvas, with no image assets.
// Library textures are sized in real-world metres; their UVs are in metres and texture.repeat = 1 / size.
import * as THREE from '../../vendor/three/three.module.js';

const S = 512;
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), (s ^= s >>> 16) >>> 0) / 4294967296); }
// tileable value noise on a period-p lattice
function noise2(seed, p) {
  const r = rng(seed), g = new Float32Array(p * p).map(() => r());
  const at = (x, y) => g[((y % p + p) % p) * p + ((x % p + p) % p)];
  return (x, y) => { // x,y in lattice units
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return at(xi, yi) * (1 - u) * (1 - v) + at(xi + 1, yi) * u * (1 - v) + at(xi, yi + 1) * (1 - u) * v + at(xi + 1, yi + 1) * u * v;
  };
}
function fbm(seed, base, oct = 4) {
  const ns = Array.from({ length: oct }, (_, i) => noise2(seed + i * 101, base << i));
  return (x, y) => { let a = 0, w = .5, t = 0; for (let i = 0; i < oct; i++) { a += ns[i](x * (base << i), y * (base << i)) * w; t += w; w *= .5; } return a / t; }; // x,y in 0..1
}
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function pixels(fn) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), id = x.createImageData(S, S), d = id.data;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const [r, g, b] = fn(i / S, j / S, i, j); const o = (j * S + i) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255; }
  x.putImageData(id, 0, 0); return c;
}

const GEN = {
  wood: (a, b, seed = 1) => { const n = fbm(seed, 4, 4), m = fbm(seed + 7, 2, 3), A = hex(a), B = hex(b);
    return pixels((u, v) => { const t = (Math.sin((v * 26 + n(u, v) * 9 + m(u * .3, v) * 4) * Math.PI) + 1) / 2, g = n(u * 8 % 1, v); return mix(A, B, Math.pow(t, 2.2) * .85 + g * .15); }); },
  parquet: (a, b, seed = 3) => { const n = fbm(seed, 8, 3), A = hex(a), B = hex(b), r = rng(seed), shade = Array.from({ length: 64 }, () => .8 + r() * .35);
    return pixels((u, v) => { const row = Math.floor(v * 8), off = (row % 2) * .5, col = Math.floor((u + off) * 2), k = shade[(row * 3 + col) & 63];
      const fv = v * 8 % 1, fu = (u + off) * 2 % 1, edge = Math.min(fv, 1 - fv, fu * 4, (1 - fu) * 4) < .04 ? .55 : 1;
      return mix(A, B, n(u, v) * .7).map((c) => c * k * edge); }); },
  brick: (a, mortar, seed = 5) => { const n = fbm(seed, 8, 4), A = hex(a), M = hex(mortar), r = rng(seed), sh = Array.from({ length: 128 }, () => .78 + r() * .4);
    return pixels((u, v) => { const rows = 8, row = Math.floor(v * rows), off = (row % 2) * .5, uu = u * 4 + off, col = Math.floor(uu);
      const fv = v * rows % 1, fu = uu % 1; if (fv < .09 || fu < .045) return mix(M, [0, 0, 0], n(u, v) * .25);
      return A.map((c) => c * sh[(row * 5 + col) & 127] * (.82 + n(u, v) * .3)); }); },
  tiles: (a, grout, k = 4, seed = 9) => { const n = fbm(seed, 4, 3), A = hex(a), G = hex(grout), r = rng(seed), sh = Array.from({ length: 64 }, () => .93 + r() * .1);
    return pixels((u, v) => { const fu = u * k % 1, fv = v * k % 1; if (fu < .03 || fv < .03) return G; return A.map((c) => Math.min(255, c * sh[(Math.floor(u * k) * 7 + Math.floor(v * k)) & 63] * (.96 + n(u, v) * .06))); }); },
  checker: (a, b, k = 4) => { const A = hex(a), B = hex(b); return pixels((u, v) => ((Math.floor(u * k) + Math.floor(v * k)) % 2 ? A : B)); },
  concrete: (a, seed = 11) => { const n = fbm(seed, 6, 5), m = fbm(seed + 3, 32, 2), A = hex(a), r = rng(seed);
    return pixels((u, v) => { const pit = r() < .004 ? .7 : 1; return A.map((c) => c * (.8 + n(u, v) * .3 + (m(u, v) - .5) * .12) * pit); }); },
  plaster: (a, seed = 13) => { const n = fbm(seed, 4, 5), A = hex(a); return pixels((u, v) => A.map((c) => Math.min(255, c * (.93 + n(u, v) * .1)))); },
  marble: (a, vein, seed = 17) => { const n = fbm(seed, 3, 5), A = hex(a), V = hex(vein);
    return pixels((u, v) => { const t = Math.abs(Math.sin((u * 3 + v * 2 + n(u, v) * 5) * Math.PI)); return mix(V, A, Math.pow(t, .35)); }); },
  stone: (a, b, seed = 19) => { const r = rng(seed), pts = Array.from({ length: 36 }, () => [r(), r(), .75 + r() * .4]), n = fbm(seed, 8, 3), A = hex(a), B = hex(b);
    return pixels((u, v) => { let d1 = 9, d2 = 9, k = 1; for (const [px, py, s] of pts) for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) { const d = Math.hypot(u - px - ox, v - py - oy); if (d < d1) { d2 = d1; d1 = d; k = s; } else if (d < d2) d2 = d; }
      return d2 - d1 < .012 ? B : A.map((c) => c * k * (.85 + n(u, v) * .25)); }); },
  grass: (a, b, seed = 23) => { const n = fbm(seed, 8, 4), m = noise2(seed + 1, 128), A = hex(a), B = hex(b);
    return pixels((u, v) => mix(A, B, n(u, v) * .6 + m(u * 128, v * 32) * .4)); },
  fabric: (a, seed = 29) => { const n = fbm(seed, 8, 3), A = hex(a);
    return pixels((u, v, i, j) => { const w = ((i >> 1) + (j >> 1)) % 2 ? Math.sin(i * 1.6) : Math.sin(j * 1.6); return A.map((c) => c * (.88 + w * .06 + n(u, v) * .1)); }); },
  carpet: (a, seed = 31) => { const r = rng(seed), A = hex(a), n = fbm(seed, 6, 3); return pixels((u, v) => A.map((c) => c * (.82 + r() * .22 + n(u, v) * .08))); },
  brushed: (a, seed = 37) => { const n = noise2(seed, 256), A = hex(a); return pixels((u, v) => A.map((c) => Math.min(255, c * (.86 + n(u * 4, v * 256) * .22)))); },
};

// Library. size = metres covered by one texture tile.
export const LIBRARY = [
  { id: 'c-white', name: 'White', color: '#f4f4f2', rough: .9 }, { id: 'c-warm', name: 'Warm white', color: '#efe6d6', rough: .9 },
  { id: 'c-grey', name: 'Grey', color: '#9a9ca0', rough: .85 }, { id: 'c-charcoal', name: 'Charcoal', color: '#35363a', rough: .8 },
  { id: 'c-black', name: 'Black', color: '#16161a', rough: .6 }, { id: 'c-sand', name: 'Sand', color: '#d8c39a', rough: .9 },
  { id: 'c-terracotta', name: 'Terracotta', color: '#c06a45', rough: .85 }, { id: 'c-red', name: 'Red', color: '#c8323a', rough: .6 },
  { id: 'c-mustard', name: 'Mustard', color: '#d6a531', rough: .7 }, { id: 'c-olive', name: 'Olive', color: '#7d8a4a', rough: .8 },
  { id: 'c-sage', name: 'Sage', color: '#a9b8a0', rough: .85 }, { id: 'c-teal', name: 'Teal', color: '#2f7f86', rough: .6 },
  { id: 'c-navy', name: 'Navy', color: '#2a3a63', rough: .7 }, { id: 'c-sky', name: 'Sky blue', color: '#8fc0e4', rough: .7 },
  { id: 'c-lilac', name: 'Lilac', color: '#b6a3d6', rough: .8 }, { id: 'c-pink', name: 'Blush', color: '#e9b8b4', rough: .8 },
  { id: 'c-lime', name: 'Strova lime', color: '#d4f25a', rough: .6 },
  { id: 't-oak', name: 'Oak', tex: ['wood', '#c99a63', '#8a5a2e', 1], size: [1, 1], rough: .7 },
  { id: 't-walnut', name: 'Walnut', tex: ['wood', '#6e4528', '#3a2113', 2], size: [1, 1], rough: .65 },
  { id: 't-pine', name: 'Pine', tex: ['wood', '#e4c08a', '#b58448', 4], size: [1.2, 1.2], rough: .75 },
  { id: 't-parquet', name: 'Parquet', tex: ['parquet', '#b9814b', '#7a4b25'], size: [1.6, 1.6], rough: .55 },
  { id: 't-brick', name: 'Red brick', tex: ['brick', '#a3452f', '#cfc6b8'], size: [1, .55], rough: .9 },
  { id: 't-brick-w', name: 'White brick', tex: ['brick', '#e8e4dc', '#bdb7ad', 6], size: [1, .55], rough: .9 },
  { id: 't-concrete', name: 'Concrete', tex: ['concrete', '#a8a6a0'], size: [2, 2], rough: .95 },
  { id: 't-plaster', name: 'Plaster', tex: ['plaster', '#ece7de'], size: [2, 2], rough: .95 },
  { id: 't-marble', name: 'Marble', tex: ['marble', '#f2f0ec', '#8f8d8a'], size: [1.5, 1.5], rough: .2 },
  { id: 't-marble-g', name: 'Green marble', tex: ['marble', '#2f5c4b', '#d7e3da', 4], size: [1.5, 1.5], rough: .2 },
  { id: 't-tiles', name: 'White tiles', tex: ['tiles', '#f3f3f0', '#c8c6c0'], size: [1.2, 1.2], rough: .3 },
  { id: 't-tiles-b', name: 'Blue tiles', tex: ['tiles', '#3d6f9e', '#e6e6e6', 8], size: [1, 1], rough: .3 },
  { id: 't-checker', name: 'Checker floor', tex: ['checker', '#222226', '#ecebe6'], size: [1.2, 1.2], rough: .4 },
  { id: 't-stone', name: 'Stone', tex: ['stone', '#9b958a', '#5d5850'], size: [2, 2], rough: .95 },
  { id: 't-grass', name: 'Grass', tex: ['grass', '#4f7d2f', '#8bb94b'], size: [2, 2], rough: 1 },
  { id: 't-fabric', name: 'Linen', tex: ['fabric', '#cdbfa8'], size: [.4, .4], rough: 1 },
  { id: 't-fabric-b', name: 'Blue fabric', tex: ['fabric', '#4d6a8f', 3], size: [.4, .4], rough: 1 },
  { id: 't-velvet', name: 'Green velvet', tex: ['fabric', '#2f5a45', 5], size: [.4, .4], rough: 1 },
  { id: 't-carpet', name: 'Carpet', tex: ['carpet', '#8d8173'], size: [.8, .8], rough: 1 },
  { id: 't-steel', name: 'Brushed steel', tex: ['brushed', '#b9bcc0'], size: [.6, .6], rough: .35, metal: 1 },
  { id: 'm-gold', name: 'Gold', color: '#d4a64a', rough: .3, metal: 1 },
  { id: 'm-chrome', name: 'Chrome', color: '#dfe3e6', rough: .08, metal: 1 },
  { id: 'm-glass', name: 'Glass', color: '#bfe0ee', rough: .05, opacity: .3 },
  { id: 'm-water', name: 'Water', color: '#3f8fb5', rough: .05, opacity: .7 },
  { id: 'm-mirror', name: 'Mirror', color: '#f4f6f8', rough: 0, metal: 1 },
];
export const LIB = new Map(LIBRARY.map((m) => [m.id, m]));

const canvasCache = new Map();
export function libCanvas(id) {
  const d = LIB.get(id); if (!d?.tex) return null;
  if (!canvasCache.has(id)) { const [k, ...args] = d.tex; canvasCache.set(id, GEN[k](...args)); }
  return canvasCache.get(id);
}
// small swatch for the library UI
export function swatchURL(id) {
  const d = LIB.get(id), c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  if (d?.tex) x.drawImage(libCanvas(id), 0, 0, 160, 160, 0, 0, 64, 64); else { x.fillStyle = d?.color || '#888'; x.fillRect(0, 0, 64, 64); }
  return c.toDataURL();
}

// Materials used by a scene: library ids, plus custom ones (imports, colour picks) described in `custom`.
export class MaterialStore {
  constructor(onChange) {
    this.custom = new Map(); // id -> desc {id,name,color,blob?:tid,native?,rough,metal,opacity,alphaTest,double}
    this.blobs = new Map(); // tid -> Blob (imported texture images)
    this.mats = new Map(); this.texs = new Map(); this.onChange = onChange;
  }
  desc(id) { return this.custom.get(id) || LIB.get(id) || LIB.get('c-grey'); }
  add(desc) { this.custom.set(desc.id, desc); this.mats.get(desc.id)?.dispose(); this.mats.delete(desc.id); return desc.id; }
  get(id) {
    let m = this.mats.get(id); if (m) return m;
    const d = this.desc(id);
    m = new THREE.MeshStandardMaterial({ color: new THREE.Color().setStyle(d.color || '#ffffff'), roughness: d.rough ?? .8, metalness: d.metal ?? 0 });
    if (d.opacity !== undefined && d.opacity < 1) { m.transparent = true; m.opacity = d.opacity; m.depthWrite = d.opacity > .6; }
    if (d.alphaTest) m.alphaTest = d.alphaTest;
    if (d.double || d.opacity < 1) m.side = THREE.DoubleSide;
    const tex = this.texture(d); if (tex) { m.map = tex; if (!d.blob) m.color.set('#ffffff'); }
    m.name = d.name || id; m.userData.mid = id;
    this.mats.set(id, m); return m;
  }
  texture(d) {
    const key = d.blob ? `b:${d.blob}` : d.tex ? `l:${d.id}` : null; if (!key) return null;
    let t = this.texs.get(key); if (t) return t;
    if (d.tex) { t = new THREE.CanvasTexture(libCanvas(d.id)); t.repeat.set(1 / d.size[0], 1 / d.size[1]); }
    else {
      t = new THREE.Texture(); const blob = this.blobs.get(d.blob);
      // SketchUp UVs have v pointing up the image (flip); glTF UVs start at the image's top-left (no flip).
      t.flipY = false;
      if (blob) createImageBitmap(blob, { imageOrientation: d.uv === 'skp' ? 'flipY' : 'from-image' }).then((img) => { t.image = img; t.needsUpdate = true; this.onChange?.(); }).catch(() => {});
    }
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    this.texs.set(key, t); return t;
  }
  // PNG/JPEG bytes + real-world tile size (m) of a material's texture, for exporters
  async textureBytes(id) {
    const d = this.desc(id);
    if (d.blob) { const b = this.blobs.get(d.blob); return b ? { bytes: new Uint8Array(await b.arrayBuffer()), mime: b.type, native: true } : null; }
    if (d.tex) { const c = libCanvas(id), b = await new Promise((r) => c.toBlob(r, 'image/png')); return { bytes: new Uint8Array(await b.arrayBuffer()), mime: 'image/png', size: d.size }; }
    return null;
  }
  isTextured(id) { const d = this.desc(id); return !!(d.tex || d.blob); }
  usesMetres(id) { return !!this.desc(id).tex; }
  dispose() { this.mats.forEach((m) => m.dispose()); this.texs.forEach((t) => { t.dispose(); t.image?.close?.(); }); this.mats.clear(); this.texs.clear(); }
  toJSON() { return { custom: [...this.custom.values()] }; }
}
