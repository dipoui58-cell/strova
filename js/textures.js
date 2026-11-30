// Brush textures. Convention: white = paint, black = no paint (opaque grayscale canvases).
// Shapes are stamped per dab; grains are tileable and fixed to the canvas (doc space).
// Generated procedurally (no downloads, deterministic) or registered from imported files.

const S = 256;

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function mk(n = S) { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, n, n); return [c, x]; }

// tileable value noise (period p lattice cells over the canvas)
function tnoise(seed, p) {
  const r = rng(seed), g = new Float32Array(p * p).map(() => r());
  return (u, v) => { // u,v in [0,1)
    const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (a, b) => g[((b % p) + p) % p * p + ((a % p) + p) % p];
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
function fbm(seed, base, oct) { const ns = Array.from({ length: oct }, (_, k) => tnoise(seed + k * 97, base << k)); return (u, v) => { let s = 0, a = .5, t = 0; for (const n of ns) { s += n(u, v) * a; t += a; a *= .5; } return s / t; }; }

function pixels(fn, n = S) {
  const [c, x] = mk(n), img = x.createImageData(n, n), d = img.data;
  for (let y = 0; y < n; y++) for (let X = 0; X < n; X++) {
    const v = Math.max(0, Math.min(255, fn(X / n, y / n) * 255)), i = (y * n + X) * 4;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  x.putImageData(img, 0, 0); return c;
}
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const GEN = {
  // ---- shapes ----
  chalk() { const n = fbm(11, 6, 3), m = fbm(12, 24, 2); return pixels((u, v) => { const d = Math.hypot(u - .5, v - .5) * 2; return (1 - ss(.7 + .2 * n(u, v), .95, d)) * (.55 + .45 * ss(.3, .6, m(u, v))); }); },
  blot() { const n = fbm(21, 4, 3); return pixels((u, v) => { const a = Math.atan2(v - .5, u - .5), d = Math.hypot(u - .5, v - .5) * 2; const r = .72 + .2 * (n((Math.cos(a) + 1) / 2, (Math.sin(a) + 1) / 2) - .5) * 2; return 1 - ss(r - .04, r + .02, d); }); },
  dry() { const n = tnoise(31, 48), e = fbm(32, 6, 2); return pixels((u, v) => { const d = Math.hypot(u - .5, v - .5) * 2; return (1 - ss(.75 + .15 * e(u, v), .95, d)) * ss(.25, .6, n(u * .08, v)); }); },
  sponge() { const n = fbm(41, 10, 3); return pixels((u, v) => { const d = Math.hypot(u - .5, v - .5) * 2; return (1 - ss(.75, .95, d)) * ss(.42, .55, n(u, v)); }); },
  hatch() { return pixels((u, v) => { const d = Math.hypot(u - .5, v - .5) * 2; const l = Math.abs(((u + v) * 9) % 1 - .5) < .14 ? 1 : 0; return (1 - ss(.8, .95, d)) * l; }); },
  square() { return pixels((u, v) => (1 - ss(.78, .92, Math.max(Math.abs(u - .5), Math.abs(v - .5)) * 2))); },
  flat() { const n = tnoise(51, 64); return pixels((u, v) => { const dx = Math.abs(u - .5) * 2, dy = Math.abs(v - .5) * 2; return (1 - ss(.8, .95, dx)) * (1 - ss(.25, .35, dy)) * (.45 + .55 * n(.5, u)); }); },
  blade() { return pixels((u, v) => { const t = v; const w = .1 * (1 - t) * Math.sin(Math.PI * Math.min(1, t * 1.2)); return 1 - ss(w * .6, w, Math.abs(u - .5 - (1 - t) * (1 - t) * .12)); }); },
  star() {
    const [c, x] = mk(); x.fillStyle = '#fff'; x.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 40 : 110, a = -Math.PI / 2 + i * Math.PI / 5; x.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); }
    x.closePath(); x.shadowColor = '#fff'; x.shadowBlur = 8; x.fill(); return c;
  },
  leaf() {
    const [c, x] = mk(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(128, 18);
    x.quadraticCurveTo(225, 128, 128, 238); x.quadraticCurveTo(31, 128, 128, 18); x.fill();
    x.strokeStyle = '#000'; x.lineWidth = 5; x.beginPath(); x.moveTo(128, 40); x.lineTo(128, 225); x.stroke(); return c;
  },
  bristle() {
    const [c, x] = mk(), r = rng(61);
    for (let i = 0; i < 90; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 100; x.fillStyle = `rgba(255,255,255,${.35 + r() * .65})`; x.beginPath(); x.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d * .35, 3 + r() * 7, 0, 7); x.fill(); }
    return c;
  },
  splatter() {
    const [c, x] = mk(), r = rng(71); x.fillStyle = '#fff';
    for (let i = 0; i < 36; i++) { const a = r() * Math.PI * 2, d = Math.pow(r(), .7) * 105, s = (1 - d / 120) * 22 * r() + 2; x.beginPath(); x.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, s, 0, 7); x.fill(); }
    return c;
  },
  bokeh() { return pixels((u, v) => { const d = Math.hypot(u - .5, v - .5) * 2; return (1 - ss(.86, .93, d)) * (.55 + .45 * ss(.6, .9, d)); }); },
  cloud() { const n = fbm(81, 4, 4); return pixels((u, v) => { const d = Math.hypot(u - .5, v - .5) * 2; return (1 - ss(.3, 1, d)) * ss(.35, .7, n(u, v)) * 1.3; }); },

  // ---- grains (tileable) ----
  'g-paper'() { const n = fbm(101, 16, 4); return pixels((u, v) => ss(.2, .8, n(u, v))); },
  'g-fine'() { const n = fbm(102, 64, 2); return pixels((u, v) => ss(.25, .75, n(u, v))); },
  'g-canvas'() { const n = fbm(103, 32, 2); return pixels((u, v) => .35 + .45 * Math.abs(Math.sin(u * Math.PI * 48)) * Math.abs(Math.sin(v * Math.PI * 48)) + .25 * n(u, v)); },
  'g-charcoal'() { const n = fbm(104, 8, 4), m = tnoise(105, 128); return pixels((u, v) => ss(.3, .75, n(u, v) * .6 + m(u, (v * 8) % 1) * .4)); },
  'g-sponge'() { const n = fbm(106, 12, 3); return pixels((u, v) => ss(.45, .52, n(u, v))); },
  'g-halftone'() { return pixels((u, v) => { const fx = (u * 32) % 1 - .5, fy = (v * 32) % 1 - .5; return 1 - ss(.3, .38, Math.hypot(fx, fy)); }); },
  'g-grunge'() { const n = fbm(107, 6, 5); return pixels((u, v) => ss(.42, .62, n(u, v))); },
  // ---- Phase 2 additions ----
  pencil() { const n = fbm(201, 20, 3); return pixels((u, v) => { const d = Math.hypot(u - .5, v - .5) * 2; return (1 - ss(.55, .9, d)) * ss(.25, .75, n(u, v)); }); },
  crayon() { const n = tnoise(202, 64), e = fbm(203, 8, 2); return pixels((u, v) => { const d = Math.hypot(u - .5, (v - .5) * 1.3) * 2; return (1 - ss(.7 + .2 * e(u, v), .95, d)) * ss(.3, .7, n(u, v * .25)); }); },
  oval() { return pixels((u, v) => 1 - ss(.82, .96, Math.hypot((u - .5) * 2, (v - .5) * 5))); },
  rake() { return pixels((u, v) => { const d = Math.abs(v - .5) * 2, k = (u * 7) % 1; return (1 - ss(.85, .97, d)) * (1 - ss(.18, .32, Math.abs(k - .5))); }); },
  speck() { const r = rng(204), pts = Array.from({ length: 34 }, () => [r(), r(), .015 + r() * .05]); return pixels((u, v) => { let a = 0; for (const [x, y, s] of pts) { const d = Math.hypot(u - x, v - y); if (Math.hypot(x - .5, y - .5) < .45) a = Math.max(a, 1 - ss(s * .6, s, d)); } return a; }); },
  grass() { const r = rng(205), bl = Array.from({ length: 14 }, () => [.2 + r() * .6, .25 + r() * .4, (r() - .5) * .5]); return pixels((u, v) => { let a = 0; for (const [x, h, c] of bl) { const t = (1 - v) / h; if (t < 0 || t > 1) continue; const cx = x + c * t * t * .3, w = .025 * (1 - t); a = Math.max(a, 1 - ss(w * .5, w + .004, Math.abs(u - cx))); } return a; }); },
  'g-noise'() { const r = rng(206); return pixels(() => r() > .5 ? .35 + r() * .65 : r() * .4); },
  'g-wood'() { const n = fbm(207, 4, 3); return pixels((u, v) => { const w = Math.sin((u * 18 + n(u, v) * 6) * Math.PI); return .45 + .55 * ss(-.3, 1, w); }); },
  'g-linen'() { const n = tnoise(208, 128); return pixels((u, v) => .5 + .25 * Math.sin(u * 2 * Math.PI * 48) * Math.sin(v * 2 * Math.PI * 48) + .25 * (n(u, v) - .5) * 2); },
  'g-stone'() { const n = fbm(209, 8, 5), m = fbm(210, 3, 2); return pixels((u, v) => ss(.3, .7, n(u, v)) * (.6 + .4 * m(u, v))); },
  'g-tooth'() { const n = fbm(211, 24, 3), f = fbm(212, 96, 2); return pixels((u, v) => ss(.18, .82, n(u, v) * .55 + f(u, v) * .45)); }, // cold-press drawing paper
  'g-smooth'() { const n = fbm(213, 128, 2), m = fbm(214, 12, 2); return pixels((u, v) => ss(.1, .9, n(u, v) * .7 + m(u, v) * .3)); }, // bristol / smooth
  'g-laid'() { const n = fbm(215, 64, 2); return pixels((u, v) => .55 + .25 * Math.sin(v * Math.PI * 2 * 40) + .35 * (n(u, v) - .5) * 2); }, // laid sketch paper
  'g-dots'() { return pixels((u, v) => { const x = (u * 40) % 1 - .5, y = (v * 40) % 1 - .5; return 1 - ss(.25, .32, Math.hypot(x, y)); }); },
};

const cache = new Map();
const external = new Map();

export function textureSource(id) {
  if (!id) return null;
  if (external.has(id)) return external.get(id);
  if (!cache.has(id)) { const f = GEN[id]; if (!f) return null; cache.set(id, f()); }
  return cache.get(id);
}

export function hasTexture(id) { return !!(id && (external.has(id) || GEN[id])); }

// Register an imported image. Converted to the white = paint convention:
// images with transparency use alpha; opaque images use luminance.
// Returns { invert } — true when the image looks like black-on-white (border is bright).
export function registerTexture(id, img, maxSide = 512) {
  const k = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
  const im = x.getImageData(0, 0, w, h), d = im.data;
  let transparent = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) transparent++;
  const useAlpha = transparent > d.length / 4 * .05;
  let border = 0, bn = 0;
  for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) {
    const i = (y * w + X) * 4, lum = (d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114);
    const v = useAlpha ? d[i + 3] : lum;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    if (y === 0 || X === 0 || y === h - 1 || X === w - 1) { border += v; bn++; }
  }
  x.putImageData(im, 0, 0);
  external.set(id, c);
  return { invert: border / bn > 127 };
}

export function unregisterTexture(id) { external.delete(id); }
