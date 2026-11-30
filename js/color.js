// Color math + Palette panel (hue ring, SB square, swatches, recent colors).
// Extension point: `Palette.setSwatches()` is what "palette from photo" should call
// after extracting dominant colors (e.g. k-means on a downsampled image).

import { $ } from './ui.js';
import { store } from './store.js';

export function hsvToRgb(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}
export function rgbToHsv([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, max ? d / max : 0, max];
}
export const rgbToHex = (c) => '#' + c.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');
export const hexToRgb = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };

const DEFAULT_SWATCHES = ['#C8F06A', '#6E8B3D', '#F2D46B', '#F5C27A', '#EFE3C9', '#F2CFA6', '#8C7D8E', '#8F80F2'];

export class Palette {
  constructor(onChange) {
    this.onChange = onChange;
    this.h = 75; this.s = .1; this.v = .12;
    this.ring = $('#hue-ring'); this.sq = $('#sb-square');
    this.ringKnob = $('#ring-knob'); this.sbKnob = $('#sb-knob');
    this.swatches = DEFAULT_SWATCHES.slice(); this.recent = [];
    this.drawRing(); this.drawSquare(); this.bind();
    store.get('swatches', null).then((s) => { if (s?.length) this.swatches = s; this.renderSwatches(); });
    store.get('recentColors', []).then((r) => { this.recent = r; this.renderRecent(); });
    this.renderSwatches(); this.update(false);
  }

  get rgb() { return hsvToRgb(this.h, this.s, this.v); }
  get hex() { return rgbToHex(this.rgb); }

  set(rgb, emit = true) {
    const [h, s, v] = rgbToHsv(rgb);
    if (s > .001 && v > .001) this.h = h;
    this.s = s; this.v = v; this.drawSquare(); this.update(emit);
  }

  drawRing() {
    const c = this.ring, x = c.getContext('2d'), w = c.width, r = w / 2;
    x.clearRect(0, 0, w, w);
    const g = x.createConicGradient ? x.createConicGradient(0, r, r) : null;
    if (g) { for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, `hsl(${i * 30},100%,50%)`); x.strokeStyle = g; x.lineWidth = w * .1; x.beginPath(); x.arc(r, r, r * .89, 0, Math.PI * 2); x.stroke(); }
    else for (let a = 0; a < 360; a++) { x.strokeStyle = `hsl(${a},100%,50%)`; x.lineWidth = w * .1; x.beginPath(); x.arc(r, r, r * .89, (a - 1) * Math.PI / 180, (a + 1) * Math.PI / 180); x.stroke(); }
  }

  drawSquare() {
    const c = this.sq, x = c.getContext('2d'), w = c.width, h = c.height;
    x.fillStyle = `hsl(${this.h},100%,50%)`; x.fillRect(0, 0, w, h);
    let g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0000'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  }

  bind() {
    const picker = $('#picker');
    let mode = null;
    const handle = (e) => {
      const r = picker.getBoundingClientRect(), cx = r.width / 2, x = e.clientX - r.left, y = e.clientY - r.top;
      const sr = this.sq.getBoundingClientRect();
      if (!mode) mode = Math.hypot(x - cx, y - cx) > r.width * .38 ? 'ring' : 'sb';
      if (mode === 'ring') {
        this.h = (Math.atan2(y - cx, x - cx) * 180 / Math.PI + 360) % 360; this.drawSquare();
      } else {
        this.s = Math.max(0, Math.min(1, (e.clientX - sr.left) / sr.width));
        this.v = 1 - Math.max(0, Math.min(1, (e.clientY - sr.top) / sr.height));
      }
      this.update(true);
    };
    picker.addEventListener('pointerdown', (e) => { e.preventDefault(); picker.setPointerCapture(e.pointerId); mode = null; handle(e); });
    picker.addEventListener('pointermove', (e) => { if (picker.hasPointerCapture(e.pointerId)) handle(e); });
    picker.addEventListener('pointerup', () => { mode = null; });
    $('#swatch-add').addEventListener('click', () => {
      if (!this.swatches.includes(this.hex)) { this.swatches.push(this.hex); if (this.swatches.length > 16) this.swatches.shift(); }
      store.set('swatches', this.swatches); this.renderSwatches();
    });
  }

  update(emit) {
    const ring = this.ring.getBoundingClientRect().width || 150, r = ring / 2, a = this.h * Math.PI / 180, rr = r * .89;
    this.ringKnob.style.left = `${r + Math.cos(a) * rr}px`; this.ringKnob.style.top = `${r + Math.sin(a) * rr}px`;
    this.ringKnob.style.background = `hsl(${this.h},100%,50%)`;
    const sq = this.sq, off = sq.offsetLeft || 36, w = sq.offsetWidth || 78;
    this.sbKnob.style.left = `${off + this.s * w}px`; this.sbKnob.style.top = `${(sq.offsetTop || 36) + (1 - this.v) * w}px`;
    this.sbKnob.style.background = this.hex;
    const first = $('#recent-colors button'); if (first) first.style.background = this.hex;
    if (emit) this.onChange(this.rgb);
  }

  renderSwatches() {
    const el = $('#swatches'); el.innerHTML = '';
    this.swatches.slice(0, 8 + Math.max(0, this.swatches.length - 8)).forEach((hex) => {
      const b = document.createElement('button'); b.style.background = hex; b.title = hex;
      b.addEventListener('click', () => this.set(hexToRgb(hex)));
      el.append(b);
    });
  }
  setSwatches(list) { this.swatches = list; store.set('swatches', list); this.renderSwatches(); }

  pushRecent() {
    const hex = this.hex;
    this.recent = [hex, ...this.recent.filter((c) => c !== hex)].slice(0, 12);
    store.set('recentColors', this.recent); this.renderRecent();
  }

  renderRecent() {
    const el = $('#recent-colors'); el.innerHTML = '';
    const list = [this.hex, ...this.recent.filter((c) => c !== this.hex)].slice(0, 4);
    list.forEach((hex) => {
      const b = document.createElement('button'); b.style.background = hex;
      b.addEventListener('click', () => this.set(hexToRgb(hex)));
      el.append(b);
    });
  }
}
