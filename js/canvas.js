// Canvas tools UI: resize / crop-extend dialogs, DPI metadata on export, and the Navigator.
import { $, modal, toast } from './ui.js';
import { maxLayersFor } from './engine.js';

export const MAX_SIDE = (maxTex) => Math.min(8192, maxTex || 4096);
export const memText = (w, h) => {
  const mb = (w * h * 4) / 1048576;
  return `${mb.toFixed(mb < 10 ? 1 : 0)} MB per layer · up to ${maxLayersFor(w, h)} layers`;
};

// ---------- dialogs ----------
export function sizeDialog({ title, w, h, dpi, maxSide, anchor = false, okLabel = 'Apply' }) {
  const anchors = [0, .5, 1].flatMap((y) => [0, .5, 1].map((x) => [x, y]));
  return modal(`<h2>${title}</h2>
    <div class="two"><div><label class="f">Width (px)</label><input type="number" id="z-w" value="${w}" min="16" max="${maxSide}"></div>
      <div><label class="f">Height (px)</label><input type="number" id="z-h" value="${h}" min="16" max="${maxSide}"></div></div>
    <label class="z-lock"><input type="checkbox" id="z-lock" ${anchor ? '' : 'checked'}> Keep proportions</label>
    ${dpi !== undefined ? `<label class="f">DPI</label><input type="number" id="z-dpi" value="${dpi}" min="36" max="1200">` : ''}
    ${anchor ? `<label class="f">Anchor</label><div class="z-anchor">${anchors.map(([x, y]) => `<button data-a="${x},${y}" class="${x === .5 && y === .5 ? 'on' : ''}"></button>`).join('')}</div>` : ''}
    <p class="z-mem" id="z-mem"></p>
    <div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" id="z-ok">${okLabel}</button></div>`,
  (box, close) => {
    const W = box.querySelector('#z-w'), H = box.querySelector('#z-h'), lock = box.querySelector('#z-lock'), mem = box.querySelector('#z-mem');
    let ax = .5, ay = .5; const ratio = w / h;
    const clamp = (v) => Math.max(16, Math.min(maxSide, Math.round(+v || 16)));
    const upd = () => { mem.textContent = `${clamp(W.value)} × ${clamp(H.value)} px · ${memText(clamp(W.value), clamp(H.value))} · max ${maxSide} px`; };
    W.oninput = () => { if (lock.checked) H.value = Math.round(W.value / ratio); upd(); };
    H.oninput = () => { if (lock.checked) W.value = Math.round(H.value * ratio); upd(); };
    box.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => { [ax, ay] = b.dataset.a.split(',').map(Number); box.querySelectorAll('[data-a]').forEach((x) => x.classList.toggle('on', x === b)); });
    box.querySelector('#z-ok').onclick = () => close({ w: clamp(W.value), h: clamp(H.value), dpi: box.querySelector('#z-dpi') ? Math.max(36, Math.min(1200, +box.querySelector('#z-dpi').value || 300)) : undefined, ax, ay });
    upd();
  });
}

// ---------- DPI metadata ----------
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (u) => { let c = ~0; for (const b of u) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };

export async function withDpi(blob, type, dpi) {
  if (!dpi) return blob;
  const u = new Uint8Array(await blob.arrayBuffer());
  if (type === 'image/png' && u[12] === 0x49 && u[13] === 0x48) { // IHDR first; insert pHYs right after it
    const ppm = Math.round(dpi / .0254), chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
    dv.setUint32(17, crc32(chunk.subarray(4, 17)));
    const at = 8 + 25;
    return new Blob([u.subarray(0, at), chunk, u.subarray(at)], { type });
  }
  if (type === 'image/jpeg' && u[0] === 0xFF && u[1] === 0xD8) {
    if (u[2] === 0xFF && u[3] === 0xE0 && String.fromCharCode(...u.subarray(6, 10)) === 'JFIF') {
      const out = u.slice(); out[13] = 1; out[14] = dpi >> 8; out[15] = dpi & 255; out[16] = dpi >> 8; out[17] = dpi & 255;
      return new Blob([out], { type });
    }
    const app0 = new Uint8Array([0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0]);
    return new Blob([u.subarray(0, 2), app0, u.subarray(2)], { type });
  }
  return blob;
}

// ---------- Navigator ----------
export class Navigator {
  constructor(engine) {
    this.e = engine; this.el = $('#navigator'); this.cv = this.el.querySelector('canvas'); this.on = false;
    const go = (ev) => {
      const r = this.cv.getBoundingClientRect(), d = this.e.doc; if (!d || !this.k) return;
      const x = (ev.clientX - r.left - this.ox) / this.k, y = (ev.clientY - r.top - this.oy) / this.k;
      const v = this.e.view, c = this.e.canvas, [sx, sy] = this.e.docToScreen(x, y);
      v.x += c.clientWidth / 2 - sx; v.y += c.clientHeight / 2 - sy; this.e.viewChanged();
    };
    this.cv.addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); try { this.cv.setPointerCapture(ev.pointerId); } catch { /* */ } this.drag = true; go(ev); });
    this.cv.addEventListener('pointermove', (ev) => { if (this.drag) go(ev); });
    this.cv.addEventListener('pointerup', () => { this.drag = false; });
    this.cv.addEventListener('pointercancel', () => { this.drag = false; });
  }
  toggle(on = !this.on) { this.on = on; this.el.hidden = !on; if (on) this.refresh(); }
  refresh() { // thumbnail (throttled) + viewport
    if (!this.on || !this.e.doc) return;
    clearTimeout(this._t);
    this._t = setTimeout(() => { if (this.on && this.e.doc) { this.img = this.e.compositeImageData(true, 220); this.e.dirty(); this.draw(); } }, 250);
    this.draw();
  }
  draw() {
    if (!this.on || !this.e.doc) return;
    const cv = this.cv, dpr = Math.min(devicePixelRatio || 1, 2), W = cv.clientWidth, H = cv.clientHeight, d = this.e.doc;
    if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    this.k = Math.min((W - 12) / d.w, (H - 12) / d.h); this.ox = (W - d.w * this.k) / 2; this.oy = (H - d.h * this.k) / 2;
    if (d.bg[3] < 1) { x.fillStyle = '#d9d9dc'; x.fillRect(this.ox, this.oy, d.w * this.k, d.h * this.k); }
    if (this.img) { const t = new OffscreenCanvas(this.img.width, this.img.height); t.getContext('2d').putImageData(this.img, 0, 0); x.drawImage(t, this.ox, this.oy, d.w * this.k, d.h * this.k); }
    const c = this.e.canvas, pts = [[0, 0], [c.clientWidth, 0], [c.clientWidth, c.clientHeight], [0, c.clientHeight]].map(([sx, sy]) => this.e.screenToDoc(sx, sy));
    x.beginPath(); pts.forEach(([px, py], i) => { const X = this.ox + px * this.k, Y = this.oy + py * this.k; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.closePath();
    x.lineWidth = 2; x.strokeStyle = '#D4F25A'; x.stroke(); x.fillStyle = 'rgba(212,242,90,.08)'; x.fill();
  }
}

export function toastLimit(n) { toast(`Layer limit for this canvas size: ${n} layers (memory)`); }
