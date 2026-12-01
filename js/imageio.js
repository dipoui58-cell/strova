// Robust image decoding for every import path (Import Image, Tracing Studio, stamps, palettes, brushes).
// 1) createImageBitmap honouring EXIF orientation, 2) plain createImageBitmap, 3) <img> element fallback —
// Safari decodes HEIC/HEIF and SVG reliably only through <img>. Very large photos are scaled down so
// they never exceed the GPU texture limit or blow iPad memory.
export async function decodeImage(file, { maxSide = 8192 } = {}) {
  let src = null, lastErr = null;
  for (const opts of [{ imageOrientation: 'from-image' }, undefined]) {
    if (src) break;
    try { src = opts ? await createImageBitmap(file, opts) : await createImageBitmap(file); if (!src.width || !src.height) src = null; } catch (err) { lastErr = err; }
  }
  if (!src) {
    try { src = await viaImgElement(file); } catch (err) { lastErr = err; }
  }
  if (!src) {
    const kind = (file.type || file.name?.split('.').pop() || 'this').toString().replace('image/', '').toUpperCase();
    const e = new Error(`this ${kind} file looks damaged or uses a format this device can’t decode`); e.cause = lastErr; throw e;
  }
  const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight, k = Math.min(1, maxSide / Math.max(w, h));
  if (k < 1) {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); src.close?.(); return c;
  }
  return src;
}

function viaImgElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      try { await img.decode?.(); } catch { /* already decoded */ }
      const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024, c = document.createElement('canvas');
      c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url); resolve(c);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
    img.src = url;
  });
}

// File picked from a drop / paste event (first image only).
export function imageFromTransfer(dt) {
  if (!dt) return null;
  for (const it of dt.items || []) if (it.kind === 'file' && (it.type.startsWith('image/') || !it.type)) { const f = it.getAsFile(); if (f) return f; }
  for (const f of dt.files || []) if (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|heif|svg|bmp|avif)$/i.test(f.name)) return f;
  return null;
}
