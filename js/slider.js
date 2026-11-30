// Smooth custom slider built on Pointer Events.
// Native <input type=range> can't be dragged on iPad once page-level touchmove is blocked
// (which we must do to stop Safari zoom/scroll), so every slider in Strova uses this instead.
// Works with Apple Pencil, finger and mouse. Drag the thumb for relative moves; tap the track
// to jump; move the pointer away from the track vertically for fine control.

export class Slider {
  constructor(el, { label = '', min = 0, max = 100, step = 1, value = 50, format = (v) => String(v), oninput, onchange } = {}) {
    Object.assign(this, { el, min, max, step, format, oninput, onchange });
    el.classList.add('sl');
    el.innerHTML = `${label ? `<div class="sl-top"><label></label><output></output></div>` : ''}
      <div class="sl-track"><div class="sl-fill"></div><div class="sl-thumb"></div></div>`;
    if (label) el.querySelector('label').textContent = label;
    this.out = el.querySelector('output');
    this.track = el.querySelector('.sl-track');
    this.v = value; this._render();
    this.track.addEventListener('pointerdown', (e) => this._down(e));
    this.track.addEventListener('pointermove', (e) => this._move(e));
    this.track.addEventListener('pointerup', (e) => this._up(e));
    this.track.addEventListener('pointercancel', (e) => this._up(e));
  }

  get value() { return this.v; }

  set(v, emit = false) {
    v = this._clamp(v);
    if (v === this.v) return;
    this.v = v; this._render();
    if (emit) this.oninput?.(v);
  }

  setRange(min, max) { this.min = min; this.max = max; this.v = this._clamp(this.v); this._render(); }

  _clamp(v) {
    v = Math.min(this.max, Math.max(this.min, v));
    return this.step ? Math.round(v / this.step) * this.step : v;
  }

  _p() { return (this.v - this.min) / (this.max - this.min || 1); }

  _render() {
    this.el.style.setProperty('--p', this._p().toFixed(4));
    if (this.out) this.out.textContent = this.format(this.v);
  }

  _down(e) {
    e.preventDefault(); e.stopPropagation();
    try { this.track.setPointerCapture(e.pointerId); } catch { /* synthetic or already released */ }
    const r = this.track.getBoundingClientRect();
    this.rect = r; this.id = e.pointerId; this.lastX = e.clientX; this.raw = this.v;
    const thumbX = r.left + this._p() * r.width;
    if (Math.abs(e.clientX - thumbX) > 22) { // jump to the tapped position
      this.raw = this.min + ((e.clientX - r.left) / r.width) * (this.max - this.min);
      this._apply();
    }
    this.el.classList.add('active');
  }

  _move(e) {
    if (e.pointerId !== this.id) return;
    e.preventDefault();
    const r = this.rect;
    const dy = Math.max(0, Math.abs(e.clientY - (r.top + r.height / 2)) - 30);
    const fine = 1 / (1 + dy / 50); // further away = finer
    const evs = e.getCoalescedEvents?.() || [];
    const x = (evs.length ? evs[evs.length - 1] : e).clientX;
    this.raw += ((x - this.lastX) / r.width) * (this.max - this.min) * fine;
    this.raw = Math.min(this.max, Math.max(this.min, this.raw));
    this.lastX = x;
    this._apply();
  }

  _apply() {
    const v = this._clamp(this.raw);
    if (v !== this.v) { this.v = v; this._render(); this._queue(); }
  }

  _queue() { // coalesce callbacks to one per frame
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.oninput?.(this.v); });
  }

  _up(e) {
    if (e.pointerId !== this.id) return;
    this.id = null; this.el.classList.remove('active');
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; this.oninput?.(this.v); }
    this.onchange?.(this.v);
  }
}

export const fmt = {
  pct: (v) => `${Math.round(v * 100)}%`,
  pct100: (v) => `${Math.round(v)}%`,
  px: (v) => `${Math.round(v * 10) / 10} px`,
  int: (v) => String(Math.round(v)),
  deg: (v) => `${Math.round(v * 180 / Math.PI)}°`,
  x: (v) => `${v.toFixed(1)}×`,
};
