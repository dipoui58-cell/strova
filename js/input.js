// Pointer input: Apple Pencil draws, fingers do gestures (or draw if the finger tool is enabled).
// - Coalesced events for full 240Hz Pencil resolution.
// - Palm rejection: touches are ignored while the Pencil is down / just lifted, and large contacts are ignored.
// - Gestures: 2-finger pinch/pan/twist, 2-finger tap = undo, 3-finger tap = redo, 4-finger tap = toggle UI.

const PALM_WINDOW = 350;    // ms after pen activity during which touches are ignored
const PALM_SIZE = 70;       // css px contact width treated as a palm
const TAP_TIME = 280, TAP_MOVE = 14, HOLD_TIME = 450; // one still finger held this long → longPress (quick menu)

function tiltToAngles(e) {
  if (typeof e.altitudeAngle === 'number' && e.pointerType === 'pen') return { alt: e.altitudeAngle, az: e.azimuthAngle || 0 };
  const tx = (e.tiltX || 0) * Math.PI / 180, ty = (e.tiltY || 0) * Math.PI / 180;
  if (!tx && !ty) return { alt: Math.PI / 2, az: 0 };
  const a = Math.tan(tx), b = Math.tan(ty);
  return { alt: Math.atan(1 / Math.hypot(a, b)), az: Math.atan2(b, a) };
}

export class Input {
  /**
   * @param {HTMLElement} el
   * @param {object} h handlers: drawStart(pt,kind) drawMove(pts) drawEnd() drawCancel()
   *                 gesture({cx,cy,scale,rot,start}) gestureEnd() tap(fingers) fingerMode() -> 'draw'|'none'
   *                 hover(pt|null)
   */
  constructor(el, h) {
    this.el = el; this.h = h;
    this.touches = new Map();
    this.drawId = null; this.drawKind = null; this.drawStartT = 0;
    this.lastPen = -1e9; this.penDown = false;
    this.gesture = null; this.blockFingerDraw = false;
    this.tap = null;
    const opt = { passive: false };
    el.addEventListener('pointerdown', (e) => this.down(e), opt);
    el.addEventListener('pointermove', (e) => this.move(e), opt);
    el.addEventListener('pointerup', (e) => this.up(e, false), opt);
    el.addEventListener('pointercancel', (e) => this.up(e, true), opt);
    el.addEventListener('pointerleave', (e) => { if (!e.buttons) h.hover?.(null); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => this.wheel(e), opt);
  }

  cap(e) { try { this.el.setPointerCapture(e.pointerId); } catch { /* synthetic or already released */ } }

  pt(e) {
    const { alt, az } = tiltToAngles(e);
    let p = e.pressure;
    if (e.pointerType === 'mouse' || (e.pointerType === 'touch')) p = .6;
    // A pen touching with zero reported force is a feather-light touch, not mid pressure (0.5 made dark blobs at
    // the start of light strokes). Hardware without pressure support reports 0.5 itself, per the spec.
    else if (!p) p = .02;
    const r = this.rect || this.el.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top, p, alt, az, t: e.timeStamp };
  }

  down(e) {
    e.preventDefault();
    this.rect = this.el.getBoundingClientRect();
    const now = e.timeStamp;
    if (e.pointerType === 'pen' || e.pointerType === 'mouse') {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // Pencil wins over any finger stroke/gesture in progress.
      if (this.drawKind === 'touch') { this.h.drawCancel(); this.drawId = null; }
      if (this.gesture) { this.gesture = null; this.h.gestureEnd(); }
      this.tap = null;
      this.penDown = e.pointerType === 'pen'; this.lastPen = now;
      this.cap(e);
      this.drawId = e.pointerId; this.drawKind = e.pointerType; this.drawStartT = now;
      this.h.drawStart(this.pt(e), e.pointerType);
      return;
    }
    // touch — a fresh primary touch means every earlier finger is gone, even if iPadOS lost its pointerup.
    if (e.isPrimary && this.touches.size) { this.touches.clear(); if (this.gesture) { this.gesture = null; this.h.gestureEnd(); } }
    if (this.penDown || now - this.lastPen < PALM_WINDOW) return;
    if ((e.width || 0) > PALM_SIZE) return;
    this.cap(e);
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    if (this.touches.size === 1) {
      this.tap = { t0: now, max: 1, moved: false, sx: e.clientX - this.rect.left, sy: e.clientY - this.rect.top, cx: e.clientX, cy: e.clientY }; this.blockFingerDraw = false;
      clearTimeout(this.holdTimer);
      if (this.h.longPress && this.h.holdEnabled?.() !== false) this.holdTimer = setTimeout(() => this.hold(), HOLD_TIME);
    } else { clearTimeout(this.holdTimer); if (this.tap) this.tap.max = Math.max(this.tap.max, this.touches.size); }

    if (this.touches.size === 1 && this.h.fingerMode() === 'draw' && !this.blockFingerDraw) {
      this.drawId = e.pointerId; this.drawKind = 'touch'; this.drawStartT = now;
      this.h.drawStart(this.pt(e), 'touch');
    } else if (this.touches.size >= 2) {
      if (this.drawKind === 'touch') {
        // A second finger soon after a finger stroke started means it was a gesture.
        this.h.drawCancel(); this.drawId = null; this.drawKind = null;
      }
      this.blockFingerDraw = true;
      this.startGesture();
    }
  }

  move(e) {
    if (e.pointerId === this.drawId) {
      e.preventDefault();
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      const list = evs.length ? evs : [e];
      this.h.drawMove(list.map((c) => this.pt(c)));
      if (this.drawKind === 'pen') this.lastPen = e.timeStamp;
      return;
    }
    if ((e.pointerType === 'pen' || e.pointerType === 'mouse') && !e.buttons) { this.h.hover?.(this.pt(e)); return; }
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    e.preventDefault();
    t.x = e.clientX; t.y = e.clientY;
    if (this.tap && Math.hypot(t.x - t.x0, t.y - t.y0) > TAP_MOVE) { this.tap.moved = true; clearTimeout(this.holdTimer); }
    if (this.gesture) this.updateGesture();
  }

  up(e, cancelled) {
    if (e.pointerId === this.drawId) {
      this.drawId = null;
      if (this.drawKind === 'pen') { this.penDown = false; this.lastPen = e.timeStamp; }
      const kind = this.drawKind; this.drawKind = null;
      if (kind === 'touch') this.touches.delete(e.pointerId);
      cancelled ? this.h.drawCancel() : this.h.drawEnd();
      if (kind !== 'touch') return;
      if (this.touches.size === 0) this.finishTap(e.timeStamp);
      return;
    }
    if (!this.touches.has(e.pointerId)) return;
    this.touches.delete(e.pointerId);
    if (this.gesture && this.touches.size < 2) { this.gesture = null; this.h.gestureEnd(); }
    else if (this.gesture) this.startGesture();
    if (this.touches.size === 0) this.finishTap(e.timeStamp);
  }

  // A still single finger held down: cancel any finger stroke it started and open the quick menu.
  hold() {
    const t = this.tap;
    if (!t || t.moved || t.max !== 1 || this.touches.size !== 1 || this.gesture || this.penDown) return;
    if (this.drawKind === 'touch') { this.h.drawCancel(); this.drawId = null; this.drawKind = null; }
    this.tap = null; this.blockFingerDraw = true;
    this.h.longPress({ x: t.cx, y: t.cy, sx: t.sx, sy: t.sy });
  }

  finishTap(now) {
    clearTimeout(this.holdTimer);
    const t = this.tap; this.tap = null;
    if (t && !t.moved && now - t.t0 < TAP_TIME && t.max >= 2) this.h.tap(t.max, { x: t.cx, y: t.cy });
  }

  _geo() {
    const pts = [...this.touches.values()].slice(0, 2);
    const r = this.rect || { left: 0, top: 0 };
    const cx = (pts[0].x + pts[1].x) / 2 - r.left, cy = (pts[0].y + pts[1].y) / 2 - r.top;
    return { cx, cy, d: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1, a: Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) };
  }

  startGesture() {
    if (this.touches.size < 2) return;
    this.gesture = this._geo();
    this.h.gesture({ ...this.gesture, scale: 1, rot: 0, start: true });
  }

  updateGesture() {
    const g = this.gesture, n = this._geo();
    let rot = n.a - g.a;
    if (rot > Math.PI) rot -= 2 * Math.PI; if (rot < -Math.PI) rot += 2 * Math.PI;
    this.h.gesture({ cx: n.cx, cy: n.cy, scale: n.d / g.d, rot, start: false });
  }

  wheel(e) {
    e.preventDefault();
    this.h.wheel?.(e);
  }
}

// Stop Safari from zooming, scrolling, selecting or showing callouts anywhere except real scroll areas.
export function lockSafariGestures() {
  const stop = (e) => e.preventDefault();
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((t) => document.addEventListener(t, stop, { passive: false }));
  document.addEventListener('touchmove', (e) => { if (!e.target.closest('[data-scroll]')) e.preventDefault(); }, { passive: false });
  document.addEventListener('dblclick', stop, { passive: false });
  document.addEventListener('selectstart', (e) => { if (!e.target.closest('input,textarea')) e.preventDefault(); });
  document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input,textarea')) e.preventDefault(); });
  // Apple Pencil taps on buttons/menus: iPadOS drops the click when the Pencil tip wobbles a few px while
  // the page uses touch-action:none. Turn a short, still Pencil tap into a click ourselves, and swallow the
  // native click if it does arrive, so it never fires twice.
  let pen = null, synth = 0;
  const skip = 'input,textarea,select,canvas,[contenteditable],.sl,.picker,.navigator';
  document.addEventListener('pointerdown', (e) => {
    pen = e.pointerType === 'pen' && e.target instanceof Element && !e.target.closest(skip)
      ? { t: e.target, x: e.clientX, y: e.clientY, t0: e.timeStamp } : null;
  }, true);
  document.addEventListener('pointerup', (e) => {
    const p = pen; pen = null;
    if (!p || e.pointerType !== 'pen' || e.timeStamp - p.t0 > 800 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 22) return;
    if (!p.t.isConnected || p.t.closest('button:disabled')) return;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    if (hit && hit !== p.t && !p.t.contains(hit) && !hit.contains(p.t)) return;
    synth = performance.now();
    p.t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: e.clientX, clientY: e.clientY }));
  }, true);
  document.addEventListener('click', (e) => {
    if (e.isTrusted && performance.now() - synth < 450) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  let lastTouchEnd = 0; // kill double-tap zoom
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTouchEnd < 320 && !e.target.closest('input,textarea,button')) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
}
