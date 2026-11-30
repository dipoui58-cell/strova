// Exports: layered PSD, WebP, auto-watermark, Instagram carousel splitter and editable .strova project files.
import { BLEND_MODES } from './gl.js';
import { zipStore } from './colorstudio.js';
import { unzip } from './brushset.js';
import { withDpi } from './canvas.js';
import { store } from './store.js';

// ---------- flat image with optional watermark ----------
export function flatCanvas(engine, { watermark = null, white = false } = {}) {
  const d = engine.doc, bg0 = d.bg;
  if (white && bg0[3] < 1) d.bg = [1, 1, 1, 1];
  const img = engine.compositeImageData(true); d.bg = bg0; engine.dirty();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.putImageData(img, 0, 0);
  if (watermark?.on && watermark.text) drawWatermark(x, c.width, c.height, watermark);
  return c;
}

export function drawWatermark(x, w, h, wm) {
  const fs = Math.max(12, Math.round(Math.min(w, h) * (wm.size || .035))), pad = Math.round(fs * .8);
  x.save(); x.globalAlpha = wm.opacity ?? .6;
  x.font = `600 ${fs}px -apple-system, "Hind Siliguri", "Noto Sans Bengali", system-ui, sans-serif`;
  x.textBaseline = wm.pos?.startsWith('t') ? 'top' : 'bottom'; x.textAlign = wm.pos?.endsWith('l') ? 'left' : 'right';
  const tx = wm.pos?.endsWith('l') ? pad : w - pad, ty = wm.pos?.startsWith('t') ? pad : h - pad;
  x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = fs * .25; x.fillStyle = wm.color || '#fff';
  x.fillText(wm.text, tx, ty); x.restore();
}

export const toBlob = (c, type, q = .92) => new Promise((r) => c.toBlob(r, type, q));

export async function exportFlat(engine, type, dpi, watermark) {
  const c = flatCanvas(engine, { watermark, white: type === 'image/jpeg' });
  let blob = await toBlob(c, type, .92);
  if (type === 'image/webp' && blob.type !== 'image/webp') return { blob: await withDpi(await toBlob(c, 'image/png'), 'image/png', dpi), ext: 'png', fallback: true };
  return { blob: await withDpi(blob, type, dpi), ext: { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[type] };
}

// ---------- Instagram carousel ----------
export async function carouselSlides(engine, n, aspect = 4 / 5, watermark) {
  const src = flatCanvas(engine, { watermark, white: true }), W = 1080, H = Math.round(W / aspect);
  const sx = Math.max(n * W / src.width, H / src.height); // cover the whole strip
  const ox = (n * W - src.width * sx) / 2, oy = (H - src.height * sx) / 2, out = [];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    x.imageSmoothingQuality = 'high'; x.drawImage(src, ox - i * W, oy, src.width * sx, src.height * sx);
    out.push(await toBlob(c, 'image/jpeg', .93));
  }
  return out;
}

// ---------- PSD (layered, RLE) ----------
const BLEND_KEY = { normal: 'norm', multiply: 'mul ', screen: 'scrn', overlay: 'over', add: 'lddg', darken: 'dark', lighten: 'lite' };

class W8 {
  constructor() { this.parts = []; this.len = 0; }
  bytes(u) { this.parts.push(u); this.len += u.length; }
  u8(v) { this.bytes(new Uint8Array([v & 255])); }
  u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v); this.bytes(b); }
  i16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setInt16(0, v); this.bytes(b); }
  u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0); this.bytes(b); }
  str(s) { this.bytes(new Uint8Array([...s].map((c) => c.charCodeAt(0)))); }
  concat() { const o = new Uint8Array(this.len); let p = 0; for (const u of this.parts) { o.set(u, p); p += u.length; } return o; }
}

function packRow(src, off, n, out) { // PackBits; returns bytes written
  let i = 0, o = 0;
  while (i < n) {
    let j = i + 1; while (j < n && j - i < 128 && src[off + j * 4] === src[off + i * 4]) j++;
    if (j - i >= 3) { out[o++] = 257 - (j - i); out[o++] = src[off + i * 4]; i = j; continue; }
    const s = i; let k = i;
    while (k < n && k - s < 128) { if (k + 2 < n && src[off + k * 4] === src[off + (k + 1) * 4] && src[off + k * 4] === src[off + (k + 2) * 4]) break; k++; }
    out[o++] = k - s - 1; for (let t = s; t < k; t++) out[o++] = src[off + t * 4];
    i = k;
  }
  return o;
}

// One channel (c = 0..3 of RGBA) of straight-alpha pixels, RLE: [counts table][rows]
function rleChannel(px, w, h, c) {
  const counts = new Uint8Array(h * 2), rows = [], tmp = new Uint8Array(w + Math.ceil(w / 128) + 8); let total = 0;
  for (let y = 0; y < h; y++) {
    const n = packRow(px, (y * w) * 4 + c, w, tmp); rows.push(tmp.slice(0, n)); total += n;
    counts[y * 2] = n >> 8; counts[y * 2 + 1] = n & 255;
  }
  const out = new Uint8Array(counts.length + total); out.set(counts); let p = counts.length;
  for (const r of rows) { out.set(r, p); p += r.length; }
  return out;
}

export async function exportPSD(engine, dpi = 300, onProgress = () => {}) {
  const d = engine.doc, w = d.w, h = d.h, layers = d.layers;
  const f = new W8();
  f.str('8BPS'); f.u16(1); f.bytes(new Uint8Array(6)); f.u16(4); f.u32(h); f.u32(w); f.u16(8); f.u16(3);
  f.u32(0); // colour mode data
  const res = new W8(); // image resources: 1005 resolution info
  res.str('8BIM'); res.u16(1005); res.u16(0); res.u32(16);
  res.u32(dpi * 65536); res.u16(1); res.u16(1); res.u32(dpi * 65536); res.u16(1); res.u16(1);
  f.u32(res.len); f.bytes(res.concat());

  // layer records + channel data
  const recs = new W8(), chans = new W8();
  recs.i16(-layers.length); // negative: merged result's first alpha channel = transparency
  for (let li = 0; li < layers.length; li++) {
    const l = layers[li], img = engine.layerImageData(l), px = img.data;
    if (l.mask) { const m = engine.layerImageData(l, 0, 'mask').data; for (let i = 3; i < px.length; i += 4) px[i] = Math.round(px[i] * m[i] / 255); }
    const order = [[-1, 3], [0, 0], [1, 1], [2, 2]], data = order.map(([, c]) => rleChannel(px, w, h, c));
    recs.u32(0); recs.u32(0); recs.u32(h); recs.u32(w); recs.u16(4);
    order.forEach(([id], k) => { recs.i16(id); recs.u32(2 + data[k].length); });
    recs.str('8BIM'); recs.str(BLEND_KEY[BLEND_MODES[l.blend]] || 'norm');
    recs.u8(Math.round(l.opacity * 255)); recs.u8(l.clip && li > 0 ? 1 : 0); recs.u8(l.visible ? 0 : 2); recs.u8(0);
    const name = String(l.name || `Layer ${li + 1}`), ascii = [...name].map((ch) => (ch.charCodeAt(0) < 128 ? ch.charCodeAt(0) : 63)).slice(0, 255);
    const pl = ascii.length + 1, padN = (4 - (pl % 4)) % 4;
    const extra = new W8();
    extra.u32(0); extra.u32(0); // no layer mask / blending ranges
    extra.bytes(new Uint8Array([ascii.length, ...ascii, ...new Array(padN).fill(0)]));
    const units = [...name].flatMap((ch) => { const cp = ch.codePointAt(0); return cp > 0xFFFF ? [0xD800 + ((cp - 0x10000) >> 10), 0xDC00 + ((cp - 0x10000) & 1023)] : [cp]; });
    extra.str('8BIM'); extra.str('luni'); extra.u32(4 + units.length * 2 + (units.length % 2 ? 2 : 0)); extra.u32(units.length);
    units.forEach((u) => extra.u16(u)); if (units.length % 2) extra.u16(0);
    recs.u32(extra.len); recs.bytes(extra.concat());
    data.forEach((c) => { chans.u16(1); chans.bytes(c); });
    onProgress((li + 1) / (layers.length + 1)); await new Promise((r) => setTimeout(r, 0));
  }
  let infoLen = recs.len + chans.len; const pad = infoLen % 2; infoLen += pad;
  f.u32(4 + infoLen + 4); f.u32(infoLen); f.bytes(recs.concat()); f.bytes(chans.concat()); if (pad) f.u8(0);
  f.u32(0); // global layer mask info

  // merged image (RLE, planar R G B A)
  const merged = engine.compositeImageData(true).data; engine.dirty();
  const mc = [0, 1, 2, 3].map((c) => rleChannel(merged, w, h, c));
  f.u16(1); mc.forEach((c) => f.bytes(c.subarray(0, h * 2))); mc.forEach((c) => f.bytes(c.subarray(h * 2)));
  onProgress(1);
  return new Blob([f.concat()], { type: 'image/vnd.adobe.photoshop' });
}

// ---------- .strova project file (zip: project.json + PNG layers/masks + strokes) ----------
export async function exportProject(editor, imageDataToBlob, { strokes: withStrokes = true } = {}) {
  const e = editor.engine, d = e.doc, p = editor.project;
  const meta = {
    format: 'strova', version: 1, name: d.name, w: d.w, h: d.h, bg: d.bg, dpi: p.dpi || 300, active: d.active,
    anim: p.anim, guide: p.guide,
    groups: d.groups, layers: d.layers.map(({ id, name, visible, opacity, blend, alphaLock, clip, locked, group, reference, mask }) => ({ id, name, visible, opacity, blend, alphaLock, clip, locked, group, reference, hasMask: !!mask })),
  };
  const enc = new TextEncoder(), entries = [['project.json', enc.encode(JSON.stringify(meta))]];
  for (const l of d.layers) {
    entries.push([`layers/${l.id}.png`, new Uint8Array(await (await imageDataToBlob(e.layerImageData(l), 'image/png')).arrayBuffer())]);
    if (l.mask) entries.push([`layers/${l.id}~mask.png`, new Uint8Array(await (await imageDataToBlob(e.layerImageData(l, 0, 'mask'), 'image/png')).arrayBuffer())]);
  }
  const strokes = withStrokes ? await store.getStrokes(p.id) : [];
  if (strokes.length) entries.push(['strokes.json', enc.encode(JSON.stringify(strokes.map(({ id, projectId, pts, ...r }) => ({ ...r, pts: Array.from(pts, (v) => Math.round(v * 10) / 10) }))))]);
  return zipStore(entries);
}

export async function importProject(file, { into = null } = {}) {
  const zip = await unzip(await file.arrayBuffer());
  if (!zip.names.includes('project.json')) throw new Error('Not a Strova project file');
  const meta = JSON.parse(new TextDecoder().decode(await zip.read('project.json')));
  if (meta.format !== 'strova') throw new Error('Not a Strova project file');
  const id = into || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  const entries = [];
  for (const l of meta.layers) {
    const png = await zip.read(`layers/${l.id}.png`); if (png) entries.push([l.id, new Blob([png], { type: 'image/png' })]);
    const m = await zip.read(`layers/${l.id}~mask.png`); if (m) entries.push([`${l.id}~mask`, new Blob([m], { type: 'image/png' })]);
  }
  await store.putLayers(id, entries);
  if (!into && zip.names.includes('strokes.json')) {
    for (const r of JSON.parse(new TextDecoder().decode(await zip.read('strokes.json')))) await store.addStroke(id, { ...r, pts: new Float32Array(r.pts) });
  }
  const old = into ? await store.getProject(into) : null;
  const p = { ...(old || {}), id, name: meta.name || 'Imported', w: meta.w, h: meta.h, bg: meta.bg || [1, 1, 1, 1], dpi: meta.dpi || 300, active: meta.active, groups: meta.groups || [], layers: meta.layers, anim: meta.anim, guide: meta.guide, created: old?.created || Date.now(), updated: Date.now() };
  if (old) { const keep = new Set(meta.layers.flatMap((l) => [l.id, `${l.id}~mask`])); await store.deleteLayers(id, (old.layers || []).flatMap((l) => [l.id, `${l.id}~mask`]).filter((k) => !keep.has(k))); }
  await store.putProject(p);
  return p;
}
