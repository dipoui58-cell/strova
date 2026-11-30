// Minimal animated GIF89a encoder (no dependencies): one shared median-cut palette for all frames
// (no colour flicker), 1-bit transparency, LZW compression, NETSCAPE loop extension.

function medianCutPalette(frames, maxColors = 255) {
  let total = 0; for (const f of frames) total += f.width * f.height;
  const stride = Math.max(1, Math.floor(total / 90000));
  const px = []; let n = 0;
  for (const f of frames) { const d = f.data; for (let i = 0; i < d.length; i += 4 * stride) if (d[i + 3] >= 128) { px.push(d[i], d[i + 1], d[i + 2]); n++; } }
  if (!n) return [[0, 0, 0]];
  const idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i;
  const boxes = [{ a: 0, b: n }];
  const range = (bx) => { const lo = [255, 255, 255], hi = [0, 0, 0]; for (let i = bx.a; i < bx.b; i++) { const o = idx[i] * 3; for (let c = 0; c < 3; c++) { const v = px[o + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } } const r = hi.map((h, c) => h - lo[c]); const ch = r.indexOf(Math.max(...r)); return { ch, r: r[ch] }; };
  while (boxes.length < maxColors) {
    let best = -1, bs = 0, info = null;
    boxes.forEach((bx, i) => { if (bx.b - bx.a < 2) return; const q = range(bx); const s = q.r * Math.sqrt(bx.b - bx.a); if (s > bs) { bs = s; best = i; info = q; } });
    if (best < 0 || !bs) break;
    const bx = boxes[best], sub = Array.from(idx.subarray(bx.a, bx.b)).sort((p, q) => px[p * 3 + info.ch] - px[q * 3 + info.ch]);
    idx.set(sub, bx.a);
    const mid = bx.a + (sub.length >> 1);
    boxes.splice(best, 1, { a: bx.a, b: mid }, { a: mid, b: bx.b });
  }
  return boxes.map((bx) => { const s = [0, 0, 0]; for (let i = bx.a; i < bx.b; i++) { const o = idx[i] * 3; s[0] += px[o]; s[1] += px[o + 1]; s[2] += px[o + 2]; } const k = bx.b - bx.a; return s.map((v) => Math.round(v / k)); });
}

function lzw(indices, out, minCode = 8) {
  const clear = 1 << minCode, eoi = clear + 1;
  let size = minCode + 1, next = eoi + 1, cur = 0, bits = 0;
  const bytes = [], dict = new Map();
  const emit = (c) => { cur |= c << bits; bits += size; while (bits >= 8) { bytes.push(cur & 255); cur >>>= 8; bits -= 8; } };
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i], key = prefix * 256 + k, v = dict.get(key);
    if (v !== undefined) { prefix = v; continue; }
    emit(prefix);
    if (next === 4096) { emit(clear); dict.clear(); size = minCode + 1; next = eoi + 1; }
    else { if (next >= (1 << size)) size++; dict.set(key, next++); }
    prefix = k;
  }
  emit(prefix); emit(eoi);
  if (bits > 0) bytes.push(cur & 255);
  out.push(minCode);
  for (let i = 0; i < bytes.length; i += 255) { const chunk = bytes.slice(i, i + 255); out.push(chunk.length, ...chunk); }
  out.push(0);
}

/** frames: ImageData[] (same size). delay in 1/100 s. loop: true = forever, false = play once. */
export function encodeGIF(frames, { delay = 10, loop = true } = {}) {
  const w = frames[0].width, h = frames[0].height;
  const pal = medianCutPalette(frames, 255), T = 255; // index 255 is the transparent slot
  const out = [];
  const u16 = (v) => out.push(v & 255, (v >> 8) & 255);
  out.push(...[...'GIF89a'].map((c) => c.charCodeAt(0)));
  u16(w); u16(h); out.push(0xF7, 0, 0); // global table, 8 bpp, 256 entries
  for (let i = 0; i < 256; i++) { const c = pal[i] || [0, 0, 0]; out.push(c[0], c[1], c[2]); }
  if (loop) out.push(0x21, 0xFF, 0x0B, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  const cache = new Int16Array(32768).fill(-1);
  const nearest = (r, g, b) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let v = cache[key]; if (v >= 0) return v;
    let bd = 1e9; for (let i = 0; i < pal.length; i++) { const c = pal[i], dr = c[0] - r, dg = c[1] - g, db = c[2] - b, dd = dr * dr * 2 + dg * dg * 4 + db * db * 3; if (dd < bd) { bd = dd; v = i; } }
    cache[key] = v; return v;
  };
  for (const f of frames) {
    const d = f.data, ind = new Uint8Array(w * h);
    let transp = false;
    for (let i = 0, j = 0; j < ind.length; i += 4, j++) {
      if (d[i + 3] < 128) { ind[j] = T; transp = true; continue; }
      ind[j] = nearest(d[i], d[i + 1], d[i + 2]);
    }
    out.push(0x21, 0xF9, 4, (2 << 2) | (transp ? 1 : 0)); u16(Math.max(2, Math.round(delay))); out.push(T, 0);
    out.push(0x2C); u16(0); u16(0); u16(w); u16(h); out.push(0);
    lzw(ind, out);
  }
  out.push(0x3B);
  return new Blob([new Uint8Array(out)], { type: 'image/gif' });
}
