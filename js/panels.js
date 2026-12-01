// Draggable panels: drag a panel by its title bar to place it anywhere; positions are remembered.
// Double-tap a title bar to put that panel back. "Reset panel positions" restores the default layout.
const IDS = ['brush-panel', 'layers-panel', 'palette-panel', 'color-studio', 'trace-panel', 'brush-settings', 'brush-library', 'color-coach', 'wc-studio'];

export class Panels {
  constructor(ed) {
    this.ed = ed;
    for (const id of IDS) {
      const p = document.getElementById(id), head = p?.querySelector('.panel-head');
      if (head) this.wire(p, head);
    }
    addEventListener('resize', () => this.apply());
  }
  get pos() { return (this.ed.prefs.panelPos ||= {}); }

  wire(p, head) {
    head.classList.add('drag-head');
    let drag = null, lastTap = 0;
    head.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('button,input,select,textarea,a')) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      const now = performance.now();
      if (now - lastTap < 320) { this.resetOne(p.id); lastTap = 0; return; }
      lastTap = now;
      const r = p.getBoundingClientRect();
      drag = { id: ev.pointerId, dx: ev.clientX - r.left, dy: ev.clientY - r.top, x0: ev.clientX, y0: ev.clientY, moved: false };
      try { head.setPointerCapture(ev.pointerId); } catch { /* synthetic */ }
    });
    head.addEventListener('pointermove', (ev) => {
      if (!drag || ev.pointerId !== drag.id) return;
      if (!drag.moved && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) < 6) return;
      drag.moved = true; ev.preventDefault();
      this.place(p, ev.clientX - drag.dx, ev.clientY - drag.dy);
    });
    const end = (ev) => {
      if (!drag || ev.pointerId !== drag.id) return;
      if (drag.moved) { const r = p.getBoundingClientRect(); this.pos[p.id] = { x: r.left, y: r.top }; this.ed.savePrefs(); }
      drag = null;
    };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
  }

  place(p, x, y) {
    const w = p.offsetWidth, h = p.offsetHeight;
    x = Math.max(4 - w * .6, Math.min(innerWidth - w * .4, x)); // keep at least 40% on screen
    y = Math.max(4, Math.min(innerHeight - 48, y));
    p.classList.add('floating');
    Object.assign(p.style, { position: 'fixed', left: `${Math.round(x)}px`, top: `${Math.round(y)}px`, right: 'auto', bottom: 'auto', margin: '0' });
    if (h > innerHeight - y - 8) p.style.maxHeight = `${innerHeight - y - 8}px`; else p.style.maxHeight = '';
  }

  apply() {
    for (const id of IDS) {
      const p = document.getElementById(id); if (!p) continue;
      const q = this.pos[id];
      if (q) this.place(p, q.x, q.y); else this.clear(p);
    }
  }
  clear(p) { p.classList.remove('floating'); for (const k of ['position', 'left', 'top', 'right', 'bottom', 'margin', 'maxHeight']) p.style[k] = ''; }
  resetOne(id) { delete this.pos[id]; this.clear(document.getElementById(id)); this.ed.savePrefs(); }
  reset() { this.ed.prefs.panelPos = {}; this.apply(); this.ed.savePrefs(); }
}
