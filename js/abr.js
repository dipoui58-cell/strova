// Photoshop .abr brush importer (no libraries).
// Supported: ABR v1 / v2 (computed + sampled brushes) and v6+ ("8BIM" sections: 'samp' sampled tips,
// 'desc' brush presets as an ActionDescriptor). Tips are converted to Strova shape textures; known preset
// settings are mapped to Strova brush keys; everything else is listed as unsupported in the report.
// Patterns ('patt', used by Texture) and other Photoshop-only dynamics are reported, not faked.

class Reader {
  constructor(buf) { this.u8 = new Uint8Array(buf); this.dv = new DataView(this.u8.buffer, this.u8.byteOffset, this.u8.byteLength); this.p = 0; }
  get left() { return this.u8.length - this.p; }
  u8v() { return this.u8[this.p++]; }
  i16() { const v = this.dv.getInt16(this.p); this.p += 2; return v; }
  u16() { const v = this.dv.getUint16(this.p); this.p += 2; return v; }
  i32() { const v = this.dv.getInt32(this.p); this.p += 4; return v; }
  u32() { const v = this.dv.getUint32(this.p); this.p += 4; return v; }
  f64() { const v = this.dv.getFloat64(this.p); this.p += 8; return v; }
  ascii(n) { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(this.u8[this.p + i]); this.p += n; return s; }
  bytes(n) { const b = this.u8.subarray(this.p, this.p + n); this.p += n; return b; }
  ucs2() { const n = this.u32(); let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(this.u16()); return s.replace(/\0+$/, ''); }
  id() { const n = this.u32(); return this.ascii(n || 4); }
}

// ---------- tip pixels ----------
function rle(r, w, h) { // PackBits per scanline, preceded by per-line byte counts
  const counts = []; for (let y = 0; y < h; y++) counts.push(r.u16());
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const end = r.p + counts[y]; let x = 0;
    while (r.p < end && x < w) {
      let n = r.u8v(); if (n > 127) n -= 256;
      if (n >= 0) { for (let i = 0; i <= n && x < w; i++) out[y * w + x++] = r.u8v(); }
      else if (n !== -128) { const v = r.u8v(); for (let i = 0; i < 1 - n && x < w; i++) out[y * w + x++] = v; }
    }
    r.p = end;
  }
  return out;
}

function readTip(r, top, left, bottom, right) {
  const depth = r.u16(), comp = r.u8v(), w = right - left, h = bottom - top;
  if (w <= 0 || h <= 0 || w > 8192 || h > 8192) throw new Error('bad tip size');
  if (depth !== 8 && depth !== 16) throw new Error(`${depth}-bit tips are not supported`);
  let px;
  if (comp === 0) {
    const raw = r.bytes(w * h * (depth >> 3));
    px = depth === 8 ? raw.slice() : Uint8Array.from({ length: w * h }, (_, i) => raw[i * 2]); // 16-bit: high byte
  } else px = rle(r, w, h);
  return { w, h, px };
}

// ---------- v1 / v2 ----------
function parseV12(r, version) {
  const count = r.u16(), out = [];
  for (let i = 0; i < count && r.left > 6; i++) {
    const type = r.u16(), size = r.u32(), next = r.p + size;
    try {
      if (type === 1) { // computed
        r.u32(); const spacing = r.u16(), diameter = r.u16(), roundness = r.u16(), angle = r.i16(), hardness = r.u16();
        out.push({ name: `Computed ${diameter}`, computed: { diameter, roundness, angle, hardness }, spacing, extra: [] });
      } else if (type === 2) { // sampled
        r.u32(); const spacing = r.u16();
        const name = version === 2 ? r.ucs2() : '';
        r.u8v(); // antialias
        r.i16(); r.i16(); r.i16(); r.i16(); // short bounds
        const top = r.i32(), left = r.i32(), bottom = r.i32(), right = r.i32();
        out.push({ name: name || `Sampled ${i + 1}`, tip: readTip(r, top, left, bottom, right), spacing, extra: [] });
      } else out.push({ name: `Brush ${i + 1}`, failed: `brush type ${type} is not supported` });
    } catch (e) { out.push({ name: `Brush ${i + 1}`, failed: e.message }); }
    r.p = next;
  }
  return out;
}

// ---------- v6+ ----------
function parseSamp(r, end, sub) {
  const tips = new Map();
  while (r.p < end - 4) {
    const size = r.u32(), start = r.p; let next = start + size; while (next % 4) next++;
    try {
      const keyLen = r.u8v(), key = r.ascii(keyLen);
      if (sub === 1) { r.p += 10; } else { r.p = start + 1 + keyLen + 264; } // Photoshop layouts: v6.1 / v6.2
      const top = r.i32(), left = r.i32(), bottom = r.i32(), right = r.i32();
      tips.set(key, readTip(r, top, left, bottom, right));
    } catch (e) { console.warn('ABR tip skipped', e); }
    r.p = next;
  }
  return tips;
}

// ActionDescriptor
function descriptor(r) {
  r.ucs2(); const cls = r.id(), n = r.u32(), o = { _class: cls };
  for (let i = 0; i < n; i++) { const k = r.id(); o[k] = value(r, r.ascii(4)); }
  return o;
}
function value(r, t) {
  switch (t) {
    case 'Objc': case 'GlbO': return descriptor(r);
    case 'VlLs': { const n = r.u32(), a = []; for (let i = 0; i < n; i++) a.push(value(r, r.ascii(4))); return a; }
    case 'doub': return r.f64();
    case 'UntF': { const unit = r.ascii(4); return { unit, v: r.f64() }; }
    case 'UnFl': { const unit = r.ascii(4), n = r.u32(), a = []; for (let i = 0; i < n; i++) a.push(r.f64()); return { unit, v: a[0], all: a }; }
    case 'TEXT': return r.ucs2();
    case 'enum': { const type = r.id(); return { type, e: r.id() }; }
    case 'long': return r.i32();
    case 'comp': { const hi = r.i32(), lo = r.u32(); return hi * 4294967296 + lo; }
    case 'bool': return !!r.u8v();
    case 'type': case 'GlbC': { r.ucs2(); return { cls: r.id() }; }
    case 'alis': case 'tdta': case 'Pth ': { const n = r.u32(); return r.bytes(n); }
    case 'obj ': {
      const n = r.u32(), a = [];
      for (let i = 0; i < n; i++) {
        const k = r.ascii(4);
        if (k === 'prop') { r.ucs2(); r.id(); a.push(r.id()); } else if (k === 'Clss') { r.ucs2(); a.push(r.id()); }
        else if (k === 'Enmr') { r.ucs2(); r.id(); r.id(); a.push(r.id()); } else if (k === 'rele' || k === 'Idnt' || k === 'indx') { if (k === 'rele') { r.ucs2(); r.id(); } a.push(r.u32()); }
        else if (k === 'name') { r.ucs2(); r.id(); a.push(r.ucs2()); } else throw new Error(`reference ${k}`);
      }
      return a;
    }
    default: throw new Error(`descriptor type ${t}`);
  }
}

function parseV6(r, sub) {
  let tips = new Map(), desc = null, patterns = false;
  while (r.left >= 12) {
    if (r.ascii(4) !== '8BIM') { r.p -= 3; continue; } // resync
    const tag = r.ascii(4), len = r.u32(), end = r.p + len;
    try {
      if (tag === 'samp') tips = parseSamp(r, end, sub);
      else if (tag === 'desc') { r.u32(); desc = descriptor(r); }
      else if (tag === 'patt') patterns = len > 0;
    } catch (e) { console.warn(`ABR ${tag} section unreadable`, e); }
    r.p = end; while (r.p % 2 && r.left) r.p++;
  }
  const out = [];
  const presets = desc?.Brsh;
  if (Array.isArray(presets) && presets.length) {
    for (const p of presets) out.push(fromPreset(p, tips, patterns));
  } else for (const [key, tip] of tips) out.push({ name: 'Sampled brush', tip, key, extra: [] });
  return out;
}

const pct = (x) => (x && typeof x.v === 'number' ? x.v / 100 : null);
const num = (x) => (x && typeof x.v === 'number' ? x.v : typeof x === 'number' ? x : null);
const CONTROL = { 0: 'off', 1: 'fade', 2: 'pressure', 3: 'tilt', 4: 'wheel', 5: 'rotation' };

function fromPreset(p, tips, patterns) {
  const b = p.Brsh || {}, rec = { name: p['Nm  '] || 'Brush', extra: [], unsupported: [] };
  const key = b.sampledData;
  if (key && tips.has(key)) { rec.tip = tips.get(key); rec.key = key; }
  else if (b._class === 'computedBrush' || !key) rec.computed = { diameter: num(b.Dmtr) ?? 30, roundness: (pct(b.Rndn) ?? 1) * 100, angle: num(b.Angl) ?? 0, hardness: (pct(b.Hrdn) ?? 1) * 100 };
  else return { ...rec, failed: 'its tip image is missing from the file' };
  rec.diameter = num(b.Dmtr); rec.spacing = b.Intr === false ? 1000 : (pct(b.Spcn) ?? .25) * 100;
  rec.angle = num(b.Angl); rec.roundness = pct(b.Rndn); rec.flipX = !!b.flipX; rec.flipY = !!b.flipY;
  const m = rec.map = {};
  if (p.useTipDynamics) {
    const sz = p.szVr, ang = p.angleDynamics, rnd = p.roundnessDynamics;
    if (sz) { if (sz.bVTy === 2) m.pressureSize = 1 - (pct(p.minimumDiameter) ?? 0); else if (sz.bVTy === 3) m.tiltSize = 1; else if (sz.bVTy && sz.bVTy !== 0) rec.unsupported.push(`size control "${CONTROL[sz.bVTy] || sz.bVTy}"`); if (pct(sz.jitter)) m.sizeJitter = pct(sz.jitter); }
    if (ang) { if (pct(ang.jitter)) m.angleJitter = pct(ang.jitter) * 2; if (ang.bVTy === 3 || ang.bVTy === 5) m.angleMode = 'azimuth'; else if (ang.bVTy === 6) m.angleMode = 'direction'; }
    if (rnd && pct(rnd.jitter)) rec.unsupported.push('roundness jitter');
  }
  if (p.useScatter) {
    const sc = p.scatterDynamics; if (sc && pct(sc.jitter)) m.scatter = Math.min(3, pct(sc.jitter) / 2);
    if (p['Cnt '] > 1) m.count = Math.min(12, p['Cnt ']);
    if (sc?.bVTy) rec.unsupported.push('scatter control');
  }
  if (p.usePaintDynamics) {
    const op = p.opVr, fl = p.prVr;
    if (op) { if (op.bVTy === 2) m.pressureOpacity = 1; if (pct(op.jitter)) m.opacityJitter = pct(op.jitter); }
    if (fl && fl.bVTy === 2) m.pressureOpacity = Math.max(m.pressureOpacity || 0, .7);
  }
  if (p.useColorDynamics) { const h = pct(p['H   ']); if (h) m.hueJitter = h; const s = pct(p.Strt); if (s) m.satJitter = s; const br = pct(p.Brgh); if (br) m.briJitter = br; rec.unsupported.push('per-tip colour dynamics (applied per stroke instead)'); }
  if (p.useDualBrush && p.dualBrush) {
    const d = p.dualBrush, dk = d.Brsh?.sampledData;
    if (dk && tips.has(dk)) { rec.dual = { tip: tips.get(dk), key: dk, size: num(d.Brsh?.Dmtr), spacing: (pct(d.Brsh?.Spcn) ?? .25), scatter: pct(d.scatterDynamics?.jitter) ?? 0, count: d['Cnt '] || 1 }; }
    else rec.unsupported.push('dual brush (computed secondary tip)');
  }
  if (p.useTexture) rec.unsupported.push(patterns ? 'texture pattern (patterns are not converted)' : 'texture');
  if (p.Wtdg) rec.unsupported.push('wet edges (try the Watercolor brushes)');
  if (p.Nose) m.noise = true;
  if (p['Rpt ']) rec.unsupported.push('airbrush build-up');
  if (p.useBrushPose) rec.unsupported.push('brush pose');
  if (p.Txtr && !p.useTexture) { /* inactive texture: ignore */ }
  return rec;
}

// ---------- public ----------
export function parseABR(buf) {
  const r = new Reader(buf);
  if (r.left < 4) throw new Error('File is too small to be an .abr');
  const version = r.u16();
  if (version === 1 || version === 2) return { version: String(version), brushes: parseV12(r, version) };
  if (version >= 6 && version <= 10) { const sub = r.u16(); return { version: `${version}.${sub}`, brushes: parseV6(r, sub) }; }
  throw new Error(`ABR version ${version} is not supported`);
}

// Tip → PNG blob (gray = paint amount, white = paint, Strova convention). Large tips are scaled to 512.
export async function tipToBlob(tip, flipX = false, flipY = false) {
  const k = Math.min(1, 512 / Math.max(tip.w, tip.h)), W = Math.max(1, Math.round(tip.w * k)), H = Math.max(1, Math.round(tip.h * k));
  const src = new OffscreenCanvas(tip.w, tip.h), sx = src.getContext('2d'), im = sx.createImageData(tip.w, tip.h);
  for (let i = 0; i < tip.px.length; i++) { const v = tip.px[i]; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  sx.putImageData(im, 0, 0);
  const side = Math.max(W, H), c = new OffscreenCanvas(side, side), x = c.getContext('2d'); // square, centred (Strova tips are square)
  x.fillStyle = '#000'; x.fillRect(0, 0, side, side);
  x.translate(side / 2, side / 2); x.scale(flipX ? -1 : 1, flipY ? -1 : 1); x.drawImage(src, -W / 2, -H / 2, W, H);
  return c.convertToBlob({ type: 'image/png' });
}

// Convert parsed brushes to Strova brush records { def, shapeBlob, report }.
export async function abrToRecords(parsed, fileName, uid) {
  const recs = [], report = [];
  for (const b of parsed.brushes) {
    if (b.failed) { report.push({ name: b.name, ok: false, notes: [b.failed] }); continue; }
    const id = uid(), m = b.map || {}, notes = [...(b.unsupported || [])];
    const diameter = b.diameter || b.computed?.diameter || (b.tip ? Math.max(b.tip.w, b.tip.h) : 30);
    const def = {
      id, name: String(b.name || fileName).slice(0, 28),
      spacing: Math.max(.01, Math.min(1.5, (b.spacing ?? 25) / 100)),
      maxSize: Math.max(2, Math.min(600, diameter * 1.25)), defaultSize: 45, minSize: 1,
      angle: ((b.angle ?? b.computed?.angle ?? 0) * Math.PI) / 180, roundness: Math.max(.05, Math.min(1, b.roundness ?? (b.computed ? b.computed.roundness / 100 : 1))),
      pressureSize: m.pressureSize ?? 0, pressureOpacity: m.pressureOpacity ?? 0, tiltSize: m.tiltSize ?? 0,
      sizeJitter: Math.min(1, m.sizeJitter || 0), angleJitter: Math.min(2, m.angleJitter || 0), angleMode: m.angleMode || 'fixed',
      scatter: m.scatter || 0, count: m.count || 1, opacityJitter: Math.min(1, m.opacityJitter || 0),
      hueJitter: Math.min(1, m.hueJitter || 0), satJitter: Math.min(1, m.satJitter || 0), briJitter: Math.min(1, m.briJitter || 0),
      taper: 0, smoothing: .2, flowMul: 1, buildup: 'over', shapeInvert: false,
    };
    if (m.noise) { def.grainTex = 'g-noise'; def.grain = .5; def.grainScale = 1; }
    if (b.computed) { def.hardness = Math.max(0, Math.min(1, b.computed.hardness / 100)); }
    if (b.dual) { def.dualShape = `img:${id}:dual`; def.dualSize = b.dual.size && diameter ? Math.max(.1, Math.min(2, b.dual.size / diameter)) : .5; def.dualSpacing = Math.max(.05, Math.min(2, b.dual.spacing)); def.dualScatter = Math.min(3, b.dual.scatter / 2); def.dualCount = Math.min(8, b.dual.count); }
    const rec = { def, shapeBlob: b.tip ? await tipToBlob(b.tip, b.flipX, b.flipY) : null, dualBlob: b.dual ? await tipToBlob(b.dual.tip) : null };
    recs.push(rec); report.push({ name: def.name, ok: true, notes });
  }
  return { recs, report, version: parsed.version };
}
