// Strova — Smart Shade: assisted shadows and highlights for any medium. Reads the shape of the current layer, takes a
// light direction, and adds two clipped layers above it — "Shadow" (multiply, cool tint) and "Highlight" (screen,
// warm light) — that stay fully editable (erase, blur, change opacity, recolour).
import { toast, modal } from './ui.js';

const WORK = 1024;
function boxBlur(a, w, h, r) { // 3-pass box blur on a Float32 field, in place
  if (r < 1) return a; const t = new Float32Array(a.length), row = new Float32Array(Math.max(w, h) + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) { const o = y * w; row[0] = 0; for (let x = 0; x < w; x++) row[x + 1] = row[x] + a[o + x]; for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1); t[o + x] = (row[x1] - row[x0]) / (x1 - x0); } }
    for (let x = 0; x < w; x++) { row[0] = 0; for (let y = 0; y < h; y++) row[y + 1] = row[y] + t[y * w + x]; for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); a[y * w + x] = (row[y1] - row[y0]) / (y1 - y0); } }
  }
  return a;
}
const hsl = (h, s, l) => { const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return [f(0), f(8), f(4)]; };
function toHsl([r, g, b]) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, s, l]; }

// alpha field + average colour of the layer at a working size
function readShape(img, maxSide) {
  const k = Math.min(1, maxSide / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const src = document.createElement('canvas'); src.width = img.width; src.height = img.height; src.getContext('2d').putImageData(img, 0, 0);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, A = new Float32Array(w * h); let r = 0, g = 0, b = 0, n = 0, minX = w, minY = h, maxX = 0, maxY = 0;
  for (let i = 0; i < w * h; i++) { const a = d[i * 4 + 3] / 255; A[i] = a; if (a > .5) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; n++; const px = i % w, py = (i / w) | 0; if (px < minX) minX = px; if (px > maxX) maxX = px; if (py < minY) minY = py; if (py > maxY) maxY = py; } }
  return { w, h, A, n, avg: n ? [r / n / 255, g / n / 255, b / n / 255] : [.5, .5, .5], size: n ? Math.max(maxX - minX, maxY - minY) : 0 };
}
// shadow/highlight amounts (0..1) for a light at `angle` degrees (0 = from the right, 90 = from above)
function shade(S, o) {
  const { w, h, A } = S, rad = o.angle * Math.PI / 180, L = [Math.cos(rad), -Math.sin(rad)], dist = Math.max(1, S.size * o.depth / 100);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : A[y * w + x]);
  const sh = new Float32Array(w * h), hi = new Float32Array(w * h);
  const vx = Math.round(L[0] * dist * .45), vy = Math.round(L[1] * dist * .45), hx = Math.round(-L[0] * dist), hy = Math.round(-L[1] * dist);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = A[i]; if (!a) continue; sh[i] = a * (1 - at(x + vx, y + vy)); hi[i] = a * (1 - at(x + hx, y + hy)); }
  // note: (x + v) is a step toward the light; if that leaves the shape we are on the lit side → swap
  const soft = Math.max(1, Math.round(S.size * o.soft / 100));
  boxBlur(hi, w, h, soft); boxBlur(sh, w, h, Math.max(1, Math.round(soft * .6)));
  return { lit: sh, shadow: hi }; // see note above: the field that steps toward the light marks the lit edge
}
function colours(avg, warm) {
  const [hh, s] = toHsl(avg);
  if (!warm) return { shadow: [.42, .42, .46], light: [1, 1, 1] };
  const sh = hsl((hh + (hh > 60 && hh < 240 ? 25 : -35) + 360) % 360, Math.min(1, s * .6 + .25), .5), li = hsl(45, .75, .82);
  return { shadow: sh, light: li };
}
function paint(S, field, rgb, strength) {
  const c = document.createElement('canvas'); c.width = S.w; c.height = S.h; const x = c.getContext('2d'), id = x.createImageData(S.w, S.h), d = id.data;
  for (let i = 0; i < S.w * S.h; i++) { const a = Math.min(1, field[i] * S.A[i] * strength * 1.6); d[i * 4] = rgb[0] * 255; d[i * 4 + 1] = rgb[1] * 255; d[i * 4 + 2] = rgb[2] * 255; d[i * 4 + 3] = a * 255; }
  x.putImageData(id, 0, 0); return c;
}

export async function smartShade(ed) {
  const e = ed.engine, base = e.layer; if (!base || !e.doc) return;
  if (base.locked) return toast('Layer is locked');
  const img = e.layerImageData(base), S = readShape(img, WORK);
  if (!S.n) return toast('Paint or fill a shape on this layer first, then add Smart Shade');
  const P = readShape(img, 300);
  const o = { angle: 135, depth: 14, soft: 6, shadow: 70, light: 55, warm: true };
  const ok = await modal(`<h2>Smart Shade</h2><p class="s3-sub">Adds an editable Shadow and Highlight layer, clipped to “${base.name}”.</p>
    <div class="ss-wrap"><canvas class="ss-prev" width="${P.w}" height="${P.h}"></canvas>
    <div class="ss-ctl"><div class="ss-dirs">${[[135, '↖'], [90, '↑'], [45, '↗'], [180, '←'], [null, '☀'], [0, '→'], [225, '↙'], [270, '↓'], [315, '↘']].map(([a, t]) => a === null ? `<span>${t}</span>` : `<button data-a="${a}" title="Light from here">${t}</button>`).join('')}</div>
      ${[['angle', 'Light angle', 0, 359, 1, '°'], ['depth', 'Shadow depth', 2, 40, 1, '%'], ['soft', 'Softness', 1, 20, 1, '%'], ['shadow', 'Shadow strength', 0, 100, 1, '%'], ['light', 'Highlight strength', 0, 100, 1, '%']].map(([k, n, a, b, st, u]) => `<label>${n}<input type="range" min="${a}" max="${b}" step="${st}" value="${o[k]}" data-k="${k}"><em>${o[k]}${u}</em></label>`).join('')}
      <label class="ss-chk"><input type="checkbox" data-k="warm" checked> Warm light, cool shadows</label></div></div>
    <div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" data-close="ok">Add shading</button></div>`, (box) => {
    const cv = box.querySelector('.ss-prev'), cx = cv.getContext('2d');
    const draw = () => {
      const f = shade(P, o), col = colours(P.avg, o.warm), baseC = document.createElement('canvas'); baseC.width = P.w; baseC.height = P.h;
      const bx = baseC.getContext('2d'), id = bx.createImageData(P.w, P.h); for (let i = 0; i < P.w * P.h; i++) { id.data[i * 4] = P.avg[0] * 255; id.data[i * 4 + 1] = P.avg[1] * 255; id.data[i * 4 + 2] = P.avg[2] * 255; id.data[i * 4 + 3] = P.A[i] * 255; } bx.putImageData(id, 0, 0);
      cx.clearRect(0, 0, P.w, P.h); cx.fillStyle = '#fff'; cx.fillRect(0, 0, P.w, P.h); cx.drawImage(baseC, 0, 0);
      cx.globalCompositeOperation = 'multiply'; cx.drawImage(paint(P, f.shadow, col.shadow, o.shadow / 100), 0, 0);
      cx.globalCompositeOperation = 'screen'; cx.drawImage(paint(P, f.lit, col.light, o.light / 100), 0, 0); cx.globalCompositeOperation = 'source-over';
    };
    box.querySelectorAll('[data-k]').forEach((inp) => inp.addEventListener('input', () => { const k = inp.dataset.k; o[k] = inp.type === 'checkbox' ? inp.checked : +inp.value; const em = inp.nextElementSibling; if (em) em.textContent = `${o[k]}${k === 'angle' ? '°' : '%'}`; draw(); }));
    box.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => { o.angle = +b.dataset.a; const r = box.querySelector('[data-k="angle"]'); r.value = o.angle; r.nextElementSibling.textContent = `${o.angle}°`; draw(); });
    draw();
  });
  if (ok !== 'ok') return;
  toast('Shading…', 1000); await new Promise((r) => setTimeout(r, 20));
  const f = shade(S, o), col = colours(S.avg, o.warm), W = e.doc.w, H = e.doc.h;
  const full = (small) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(small, 0, 0, W, H); return c; };
  const bi = e.doc.active;
  e.addImageLayer(full(paint(S, f.shadow, col.shadow, o.shadow / 100)), 'Shadow');
  e.addImageLayer(full(paint(S, f.lit, col.light, o.light / 100)), 'Highlight');
  e._structural('smart shade', () => { const L = e.doc.layers; for (const [i, bl] of [[bi + 1, 1], [bi + 2, 2]]) if (L[i]) { L[i].clip = true; L[i].blend = bl; L[i].group = base.group; } });
  e.dirty?.(); ed.renderLayers?.(); ed.scheduleSave?.(0);
  toast('Added Shadow and Highlight layers (clipped). Erase or lower their opacity to taste.', 3200);
}
