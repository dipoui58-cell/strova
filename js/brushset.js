// Import brushes the user owns: Procreate-format .brushset / .brush files (zip archives
// with Brush.archive + Shape.png + Grain.png), or any PNG/JPG as a brush shape.
// No libraries: zip via DecompressionStream, binary plist + NSKeyedArchiver parsed here.
//
// Shape and grain images are used exactly. The brush *settings* inside Brush.archive are
// an undocumented format, so they are mapped best-effort (known keys only) and every value
// can be adjusted afterwards in Brush Settings.

import { registerTexture, textureSource } from './textures.js';
import { store } from './store.js';
import { addCustomBrush, removeCustomBrush, BRUSH_KEYS } from './brushes.js';
import { zipStore } from './colorstudio.js';
import { download } from './ui.js';
import { parseABR, abrToRecords } from './abr.js';

// ---------- zip ----------
export async function unzip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a brush file (zip header missing)');
  const count = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const files = new Map(), dec = new TextDecoder();
  for (let n = 0; n < count && dv.getUint32(off, true) === 0x02014b50; n++) {
    const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true);
    const nameLen = dv.getUint16(off + 28, true), extra = dv.getUint16(off + 30, true), comment = dv.getUint16(off + 32, true);
    const local = dv.getUint32(off + 42, true);
    const name = dec.decode(u8.subarray(off + 46, off + 46 + nameLen));
    off += 46 + nameLen + extra + comment;
    if (name.endsWith('/') || name.includes('__MACOSX')) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    files.set(name, { method, data: u8.subarray(start, start + csize) });
  }
  return {
    names: [...files.keys()],
    async read(name) {
      const f = files.get(name); if (!f) return null;
      if (f.method === 0) return f.data;
      if (f.method !== 8) throw new Error('Unsupported compression');
      const s = new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(s).arrayBuffer());
    },
  };
}

// ---------- binary plist ----------
export function parseBplist(u8) {
  if (new TextDecoder().decode(u8.subarray(0, 6)) !== 'bplist') throw new Error('Not a binary plist');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), L = u8.length;
  const offSize = u8[L - 26], refSize = u8[L - 25];
  const num = Number(dv.getBigUint64(L - 24)), top = Number(dv.getBigUint64(L - 16)), table = Number(dv.getBigUint64(L - 8));
  const rd = (p, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + u8[p + i]; return v; };
  const offs = Array.from({ length: num }, (_, i) => rd(table + i * offSize, offSize));
  const latin = new TextDecoder('latin1'), memo = new Map();
  const len = (p, info) => { if (info !== 15) return [info, p + 1]; const n = 1 << (u8[p + 1] & 15); return [rd(p + 2, n), p + 2 + n]; };
  const obj = (ref) => {
    if (memo.has(ref)) return memo.get(ref);
    const p = offs[ref], type = u8[p] >> 4, info = u8[p] & 15; let v = null;
    if (type === 0) v = info === 8 ? false : info === 9 ? true : null;
    else if (type === 1) { const n = 1 << info; v = n === 8 ? Number(dv.getBigInt64(p + 1)) : rd(p + 1, n); }
    else if (type === 2) v = info === 2 ? dv.getFloat32(p + 1) : dv.getFloat64(p + 1);
    else if (type === 3) v = new Date((dv.getFloat64(p + 1) + 978307200) * 1000);
    else if (type === 4) { const [n, q] = len(p, info); v = u8.slice(q, q + n); }
    else if (type === 5) { const [n, q] = len(p, info); v = latin.decode(u8.subarray(q, q + n)); }
    else if (type === 6) { const [n, q] = len(p, info); let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint16(q + i * 2)); v = s; }
    else if (type === 8) v = { UID: rd(p + 1, info + 1) };
    else if (type === 10) { const [n, q] = len(p, info); v = []; memo.set(ref, v); for (let i = 0; i < n; i++) v.push(obj(rd(q + i * refSize, refSize))); return v; }
    else if (type === 13) { const [n, q] = len(p, info); v = {}; memo.set(ref, v); for (let i = 0; i < n; i++) v[obj(rd(q + i * refSize, refSize))] = obj(rd(q + (n + i) * refSize, refSize)); return v; }
    memo.set(ref, v); return v;
  };
  return obj(top);
}

export function unarchive(root) {
  if (!root?.$objects) return root;
  const objs = root.$objects, seen = new Map();
  const isUID = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'UID' in v && Object.keys(v).length === 1;
  const res = (v) => (isUID(v) ? deref(v.UID) : v);
  const deref = (i) => {
    if (seen.has(i)) return seen.get(i);
    const o = objs[i];
    if (o === '$null') return null;
    if (!o || typeof o !== 'object' || Array.isArray(o) || o instanceof Uint8Array || o instanceof Date) return o;
    if (o['NS.keys']) { const out = {}; seen.set(i, out); o['NS.keys'].forEach((k, j) => { out[res(k)] = res(o['NS.objects'][j]); }); return out; }
    if (o['NS.objects']) { const out = []; seen.set(i, out); o['NS.objects'].forEach((x) => out.push(res(x))); return out; }
    if ('NS.string' in o) return o['NS.string'];
    const out = {}; seen.set(i, out);
    for (const [k, v] of Object.entries(o)) if (k !== '$class') out[k] = res(v);
    return out;
  };
  const t = root.$top || {};
  return res(t.root ?? t[Object.keys(t)[0]]);
}

// ---------- settings mapping (best effort) ----------
const num = (o, keys, d) => { for (const k of keys) { const v = o?.[k]; if (typeof v === 'number' && Number.isFinite(v)) return v; } return d; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function mapSettings(a = {}) {
  const max = num(a, ['maxSize', 'paintSize'], .3);
  const min = num(a, ['minSize'], 0);
  return {
    name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : null,
    spacing: clamp(num(a, ['plotSpacing'], .08), .01, 1.5),
    scatter: clamp(num(a, ['plotJitter', 'shapeScatter'], 0) * 2, 0, 3),
    maxSize: max <= 1 ? clamp(4 + max * 400, 2, 600) : clamp(max, 2, 600),
    minSize: min <= 1 ? clamp(min * 20, .5, 50) : clamp(min, .5, 50),
    pressureSize: clamp(num(a, ['dynamicsPressureSize'], .5), 0, 1),
    pressureOpacity: clamp(num(a, ['dynamicsPressureOpacity'], .3), 0, 1),
    tiltSize: clamp(num(a, ['dynamicsTiltSize', 'pencilTiltSize'], 0), 0, 3),
    tiltOpacity: clamp(num(a, ['dynamicsTiltOpacity', 'pencilTiltOpacity'], 0), 0, 1),
    sizeJitter: clamp(num(a, ['dynamicsJitterSize'], 0), 0, 1),
    opacityJitter: clamp(num(a, ['dynamicsJitterOpacity'], 0), 0, 1),
    roundness: clamp(num(a, ['shapeRoundness'], 1), .05, 1),
    angle: num(a, ['shapeRotation'], 0) * Math.PI / 180,
    angleMode: a.shapeAzimuth ? 'azimuth' : 'fixed',
    grain: clamp(num(a, ['textureDepth', 'grainDepth'], .7), 0, 1),
    grainScale: clamp(num(a, ['textureScale', 'grainScale'], 1) * 4, .5, 20),
    smoothing: clamp(num(a, ['plotSmoothing', 'streamLine'], .2), 0, 1),
    flowMul: clamp(num(a, ['paintOpacity', 'maxOpacity'], 1), .05, 1),
    taper: .2,
  };
}

// ---------- import ----------
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

async function bitmap(blob) { return createImageBitmap(blob); }

async function install(rec) {
  // rec: { def, shapeBlob, grainBlob }
  const def = { ...rec.def };
  if (rec.shapeBlob) { const r = registerTexture(`img:${def.id}:shape`, await bitmap(rec.shapeBlob), 256); def.shape = `img:${def.id}:shape`; if (def.shapeInvert === undefined) def.shapeInvert = r.invert; }
  if (rec.grainBlob) { registerTexture(`img:${def.id}:grain`, await bitmap(rec.grainBlob), 512); def.grainTex = `img:${def.id}:grain`; }
  if (rec.dualBlob) { registerTexture(`img:${def.id}:dual`, await bitmap(rec.dualBlob), 256); def.dualShape = `img:${def.id}:dual`; }
  return addCustomBrush(def);
}

export async function loadCustomBrushes() {
  const list = await store.get('customBrushes', []);
  for (const rec of list) { try { await install(rec); } catch (e) { console.warn('brush failed to load', e); } }
  return list.length;
}

async function saveRecs(recs) {
  const list = await store.get('customBrushes', []);
  await store.set('customBrushes', [...list.filter((r) => !recs.some((n) => n.def.id === r.def.id)), ...recs]);
}

export async function deleteCustomBrush(id) {
  const list = await store.get('customBrushes', []);
  await store.set('customBrushes', list.filter((r) => r.def.id !== id));
  removeCustomBrush(id);
}

export async function saveCustomBrushDef(brush) {
  const list = await store.get('customBrushes', []);
  const rec = list.find((r) => r.def.id === brush.id); if (!rec) return;
  const { shape, grainTex, ...rest } = brush; rec.def = { ...rec.def, ...rest };
  if (shape && !String(shape).startsWith('img:')) rec.def.shape = shape;
  if (grainTex && !String(grainTex).startsWith('img:')) rec.def.grainTex = grainTex;
  await store.set('customBrushes', list);
}

/** Import one File. Returns the installed brush objects. */
export async function importBrushFile(file) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.abr')) { // Photoshop brushes: real parser, unsupported properties are reported
    const parsed = parseABR(await file.arrayBuffer());
    const { recs, report, version } = await abrToRecords(parsed, file.name.replace(/\.\w+$/, ''), uid);
    if (recs.length) await saveRecs(recs);
    const out = []; for (const r of recs) out.push(await install(r));
    out.report = { file: file.name, version, items: report };
    return out;
  }
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/.test(lower)) {
    const rec = { def: { id: uid(), name: file.name.replace(/\.\w+$/, '').slice(0, 28), ...mapSettings({}), spacing: .15, angleJitter: 0 }, shapeBlob: file };
    await saveRecs([rec]); return [await install(rec)];
  }
  const zip = await unzip(await file.arrayBuffer());
  if (zip.names.includes('brush.json')) { // native Strova brush
    const def = JSON.parse(new TextDecoder().decode(await zip.read('brush.json')));
    const shape = await zip.read('shape.png'), grain = await zip.read('grain.png');
    const rec = { def: { ...pickKeys(def), id: uid(), name: String(def.name || 'Brush').slice(0, 28) },
      shapeBlob: shape ? new Blob([shape], { type: 'image/png' }) : null, grainBlob: grain ? new Blob([grain], { type: 'image/png' }) : null };
    await saveRecs([rec]); return [await install(rec)];
  }
  const archives = zip.names.filter((n) => n.endsWith('Brush.archive'));
  if (!archives.length) throw new Error('No brushes found in this file');
  const recs = [];
  for (const path of archives) {
    const dir = path.slice(0, -'Brush.archive'.length);
    let settings = {};
    try { settings = unarchive(parseBplist(await zip.read(path))) || {}; } catch (e) { console.warn('settings unreadable', e); }
    const shape = await zip.read(`${dir}Shape.png`), grain = await zip.read(`${dir}Grain.png`);
    const m = mapSettings(settings);
    const name = m.name || (dir.split('/').filter(Boolean).pop() || file.name.replace(/\.\w+$/, '')).slice(0, 28);
    recs.push({
      def: { id: uid(), ...m, name, hardness: .9 },
      shapeBlob: shape ? new Blob([shape], { type: 'image/png' }) : null,
      grainBlob: grain ? new Blob([grain], { type: 'image/png' }) : null,
    });
  }
  await saveRecs(recs);
  const out = [];
  for (const r of recs) out.push(await install(r));
  return out;
}

// ---------- duplicate / export (native .strovabrush = zip of brush.json + shape.png + grain.png) ----------
function pickKeys(b) { const o = {}; for (const k of BRUSH_KEYS) if (b[k] !== undefined) o[k] = b[k]; return o; }

async function sourceRec(id) { return (await store.get('customBrushes', [])).find((r) => r.def.id === id) || null; }

async function texBlob(id) {
  const src = id && textureSource(id); if (!src) return null;
  const c = new OffscreenCanvas(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0);
  return c.convertToBlob({ type: 'image/png' });
}

export async function duplicateBrush(b) {
  const src = await sourceRec(b.id), def = { ...pickKeys(b), id: uid(), name: `${b.name} copy`.slice(0, 28) };
  const isImg = (v) => v && String(v).startsWith('img:');
  if (isImg(def.shape)) delete def.shape; if (isImg(def.grainTex)) delete def.grainTex;
  const rec = { def, shapeBlob: isImg(b.shape) ? src?.shapeBlob || await texBlob(b.shape) : null, grainBlob: isImg(b.grainTex) ? src?.grainBlob || await texBlob(b.grainTex) : null };
  await saveRecs([rec]);
  return install(rec);
}

export async function exportBrush(b) {
  const def = pickKeys(b); def.name = b.name; delete def.shape; delete def.grainTex;
  const src = await sourceRec(b.id);
  const shape = src?.shapeBlob || await texBlob(b.shape), grain = src?.grainBlob || await texBlob(b.grainTex);
  const entries = [['brush.json', new TextEncoder().encode(JSON.stringify(def, null, 1))]];
  if (shape) entries.push(['shape.png', new Uint8Array(await shape.arrayBuffer())]);
  if (grain) entries.push(['grain.png', new Uint8Array(await grain.arrayBuffer())]);
  download(zipStore(entries), `${b.name.replace(/[^\w\- ]+/g, '') || 'Brush'}.strovabrush`);
}
