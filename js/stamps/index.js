// Stamp registry: 16 procedural collections × 25 stamps + the user's own stamps.
// Images are rendered on demand (high-res 512 px, thumbnails 112 px) and kept in small LRU caches,
// so nothing is generated until it is shown and memory stays bounded on iPad.
import { NATURAL } from './natural.js';
import { CRAFTED } from './crafted.js';
import { rng, hex } from './kit.js';

export const STAMP_SIZE = 512;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const COLLECTIONS = [...NATURAL, ...CRAFTED].map((c, ci) => ({
  name: c.name, icon: c.icon, draw: c.draw,
  stamps: c.items.map(([name, params], i) => ({ id: `${slug(c.name)}-${i}`, name, params, seed: (ci + 1) * 7919 + i * 104729, col: c.name })),
}));
export const ALL = COLLECTIONS.flatMap((c) => c.stamps.map((s) => ({ ...s, draw: c.draw })));
const BY_ID = new Map(ALL.map((s) => [s.id, s]));

// User stamps (created from artwork or imported) — { id, name, canvas, src }
export const CUSTOM = [];
export function addCustom(rec) { const i = CUSTOM.findIndex((s) => s.id === rec.id); if (i >= 0) CUSTOM[i] = rec; else CUSTOM.unshift(rec); }
export function removeCustom(id) { const i = CUSTOM.findIndex((s) => s.id === id); if (i >= 0) CUSTOM.splice(i, 1); for (const k of [...big.keys(), ...small.keys(), ...vari.keys()]) if (k.startsWith(`${id}|`)) { big.delete(k); small.delete(k); vari.delete(k); } }
export function getStamp(id) { return BY_ID.get(id) || CUSTOM.find((s) => s.id === id) || null; }

class LRU { constructor(n) { this.n = n; this.m = new Map(); } get(k) { const v = this.m.get(k); if (v) { this.m.delete(k); this.m.set(k, v); } return v; } set(k, v) { this.m.set(k, v); if (this.m.size > this.n) this.m.delete(this.m.keys().next().value); } has(k) { return this.m.has(k); } keys() { return this.m.keys(); } delete(k) { this.m.delete(k); } }
const big = new LRU(24), small = new LRU(420), vari = new LRU(16);

function paint(stamp, size) {
  const c = document.createElement('canvas');
  if (stamp.canvas) { // custom: fit into a square, keep aspect
    const s = stamp.canvas, k = size / Math.max(s.width, s.height); c.width = Math.max(1, Math.round(s.width * k)); c.height = Math.max(1, Math.round(s.height * k));
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, c.width, c.height); return c;
  }
  c.width = c.height = size;
  const x = c.getContext('2d'); x.save(); x.scale(size, size);
  try { stamp.draw(x, stamp.params, rng(stamp.seed), size); } catch (err) { console.warn('stamp failed', stamp.id, err); }
  x.restore(); return c;
}
export function stampCanvas(id, size = STAMP_SIZE) {
  const k = `${id}|${size}`, cache = size > 160 ? big : small;
  let c = cache.get(k); if (c) return c;
  const s = getStamp(id); if (!s) return null;
  c = paint(s, size); cache.set(k, c); return c;
}

// Colour modes: 'color' (as designed), 'mono' (tinted with your colour, keeping light/dark), 'outline'.
export function stampVariant(id, mode = 'color', rgb = [0, 0, 0], size = STAMP_SIZE) {
  const base = stampCanvas(id, size); if (!base || mode === 'color') return base;
  const key = `${id}|${size}|${mode}|${rgb.map((v) => Math.round(v * 255)).join(',')}`;
  let c = vari.get(key); if (c) return c;
  const W = base.width, H = base.height, src = base.getContext('2d').getImageData(0, 0, W, H).data;
  c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), out = x.createImageData(W, H), d = out.data, [R, G, B] = rgb.map((v) => v * 255);
  if (mode === 'mono') {
    for (let i = 0; i < src.length; i += 4) { const l = (src[i] * .299 + src[i + 1] * .587 + src[i + 2] * .114) / 255, k = .45 + .55 * (1 - l) * 0 + .55 * l; d[i] = R * (.35 + .65 * l) + 255 * Math.max(0, l - .85) * 2; d[i + 1] = G * (.35 + .65 * l) + 255 * Math.max(0, l - .85) * 2; d[i + 2] = B * (.35 + .65 * l) + 255 * Math.max(0, l - .85) * 2; d[i + 3] = src[i + 3]; void k; }
  } else { // outline: alpha edge (dilated minus eroded), 2–3 px at 512
    const A = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) A[i] = src[i * 4 + 3] > 40 ? 1 : 0;
    const rad = Math.max(1, Math.round(W / 170));
    for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) {
      const i = y * W + X; let edge = false;
      const me = A[i];
      for (let dy = -rad; dy <= rad && !edge; dy++) for (let dx = -rad; dx <= rad; dx++) { const yy = y + dy, xx = X + dx; const v = yy < 0 || xx < 0 || yy >= H || xx >= W ? 0 : A[yy * W + xx]; if (v !== me) { edge = true; break; } }
      if (edge && (me || A[i])) { d[i * 4] = R; d[i * 4 + 1] = G; d[i * 4 + 2] = B; d[i * 4 + 3] = 255; }
      else if (edge) { d[i * 4] = R; d[i * 4 + 1] = G; d[i * 4 + 2] = B; d[i * 4 + 3] = 200; }
    }
  }
  x.putImageData(out, 0, 0); vari.set(key, c); return c;
}

export function searchStamps(q) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const words = q.split(/\s+/);
  return [...CUSTOM, ...ALL].filter((s) => { const hay = `${s.name} ${s.col || 'my stamps'}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
}

export const LICENSE_TEXT = 'All 400 built-in stamps are original artwork generated procedurally by Strova’s own code (js/stamps/*.js). No third-party images, brush packs or fonts are used. You may use them freely in your artwork, including commercially. Stamps you import or create remain yours; you are responsible for having the rights to imported files.';
export { hex };
