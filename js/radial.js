// Radial quick menu: a ring of six favourite actions around your finger.
// Open: touch-and-hold one finger on the canvas (finger stays still ~0.45 s), or two-finger tap when
// "Two-finger tap → Quick menu" is chosen (default keeps two-finger tap = Undo, so nothing changes).
// Customize from the ⚙ in the middle of the ring: pick any action for each of the six slots.
import { toast, modal, esc } from './ui.js';
import { Slider, fmt } from './slider.js';

const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const RADIAL_ACTIONS = {
  undo: { label: 'Undo', icon: I('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'), keep: true, run: (ed) => ed.engine.undo() },
  redo: { label: 'Redo', icon: I('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'), keep: true, run: (ed) => ed.engine.redo() },
  eyedrop: { label: 'Eyedropper', icon: I('<path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"/>'), run: (ed) => ed.setEyedrop(true) },
  size: { label: 'Brush size', icon: I('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/>'), slider: 'size' },
  opacity: { label: 'Opacity', icon: I('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor"/>'), slider: 'opacity' },
  color: { label: 'Color', icon: I('<circle cx="13.5" cy="6.5" r="1.3"/><circle cx="17.5" cy="10.5" r="1.3"/><circle cx="8.5" cy="7.5" r="1.3"/><circle cx="6.5" cy="12.5" r="1.3"/><path d="M12 2a10 10 0 1 0 0 20c1 0 1.7-.8 1.7-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.8-1.7 1.7-1.7h2A5.6 5.6 0 0 0 22 11c0-5-4.5-9-10-9Z"/>'), run: (ed) => ed.togglePanel('palette-panel', true) },
  studio: { label: 'Color Studio', icon: I('<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/>'), run: (ed) => ed.studio.open() },
  layers: { label: 'Layers', icon: I('<path d="m12 2 10 5-10 5L2 7Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>'), run: (ed) => ed.togglePanel('layers-panel') },
  transform: { label: 'Transform', icon: I('<path d="M5 9 2 12l3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>'), run: (ed) => ed.onToolButton ? ed.onToolButton('transform') : ed.setTool('transform') },
  select: { label: 'Select', icon: I('<path d="M4 4h4M12 4h4M20 4v4M20 12v4M20 20h-4M12 20H8M4 20v-4M4 12V8"/>'), run: (ed) => ed.onToolButton ? ed.onToolButton('select') : ed.setTool('select') },
  brush: { label: 'Brush', icon: I('<path d="M18.4 2.6a2 2 0 0 1 3 3L12 15l-4 1 1-4Z"/><path d="M7 21c-2 0-4-1-4-3 1 0 3-1 3-3a3 3 0 0 1 6 0c0 3-3 6-5 6Z"/>'), run: (ed) => ed.setTool('brush') },
  eraser: { label: 'Eraser', icon: I('<path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21Z"/><path d="M22 21H7M5 11l9 9"/>'), run: (ed) => ed.setTool('eraser') },
  smudge: { label: 'Smudge', icon: I('<path d="M12 2c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11Z"/>'), run: (ed) => ed.setTool('smudge') },
  newlayer: { label: 'New layer', icon: I('<path d="m12 2 10 5-10 5L2 7Z"/><path d="M12 15v6M9 18h6"/>'), run: (ed) => ed.engine.addLayer() },
  fit: { label: 'Fit to screen', icon: I('<path d="M3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5"/>'), run: (ed) => ed.engine.fitView() },
  flip: { label: 'Mirror view', icon: I('<path d="M12 3v18"/><path d="m8 7-5 5 5 5ZM16 7l5 5-5 5Z"/>'), run: (ed) => { const v = ed.engine.view; v.flip = !v.flip; ed.engine.viewChanged(); } },
  focus: { label: 'Focus mode', icon: I('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'), run: (ed) => ed.el.classList.toggle('ui-hidden') },
  split: { label: 'Split canvas', icon: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>'), run: (ed) => ed.toggleSplit() },
  stamps: { label: 'Stamps', icon: I('<path d="M9.5 4.5a2.5 2.5 0 0 1 5 0c0 1.6-1.2 2.4-1.2 4.2V11H18a2 2 0 0 1 2 2v2H4v-2a2 2 0 0 1 2-2h4.7V8.7c0-1.8-1.2-2.6-1.2-4.2Z"/><path d="M5 18.5h14"/>'), run: (ed) => { ed.setTool('stamp'); ed.stamps.open(); } },
  coach: { label: 'Color Coach', icon: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>'), run: (ed) => ed.coach.toggle() },
  wcstudio: { label: 'Watercolor Studio', icon: I('<path d="M12 3.2c3.2 4.1 6 7.3 6 10.6a6 6 0 0 1-12 0c0-3.3 2.8-6.5 6-10.6z"/>'), run: (ed) => ed.wcs.toggle() },
  drywc: { label: 'Dry watercolour', icon: I('<path d="M4 12h11a3 3 0 1 0-3-3M4 16h14a3 3 0 1 1-3 3M4 8h5"/>'), run: (ed) => ed.engine.wet.dryNow() },
  cmd: { label: 'Search commands', icon: I('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'), run: (ed) => ed.cmdk.open() },
};
export const RADIAL_DEFAULT = ['undo', 'eyedrop', 'size', 'color', 'layers', 'transform'];

export class RadialMenu {
  constructor(ed) {
    this.ed = ed;
    this.el = document.createElement('div'); this.el.id = 'radial'; this.el.hidden = true;
    document.body.append(this.el);
    this.el.addEventListener('pointerdown', (ev) => { if (ev.target === this.el) { ev.preventDefault(); this.close(); } });
  }
  get slots() { const s = this.ed.prefs.radial; return Array.isArray(s) && s.length === 6 ? s : RADIAL_DEFAULT; }

  open({ x, y }) {
    if (!this.ed.project) return;
    const R = 86, W = innerWidth, H = innerHeight;
    this.cx = Math.max(R + 34, Math.min(W - R - 34, x)); this.cy = Math.max(R + 34, Math.min(H - R - 34, y));
    this.render(); this.el.hidden = false;
    requestAnimationFrame(() => this.el.classList.add('open'));
    try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(8); } catch { /* no haptics */ }
  }
  close() { this.el.classList.remove('open'); this.el.hidden = true; this.el.innerHTML = ''; }

  render() {
    const t = this.ed.toolPrefs(), slots = this.slots, R = 86;
    this.el.innerHTML = `<div class="rad-ring" style="left:${this.cx}px;top:${this.cy}px">
      ${slots.map((id, i) => { const a = RADIAL_ACTIONS[id] || RADIAL_ACTIONS.undo, ang = -Math.PI / 2 + i * Math.PI / 3;
        return `<button class="rad-btn" data-i="${i}" style="transform:translate(${Math.cos(ang) * R}px,${Math.sin(ang) * R}px)" aria-label="${esc(a.label)}">${a.icon}<span>${esc(a.label)}</span></button>`; }).join('')}
      <button class="rad-center" aria-label="Customize quick menu"><b>${Math.round(t.size)}</b><small>⚙</small></button>
    </div>`;
    this.el.querySelectorAll('.rad-btn').forEach((b) => b.onclick = () => this.run(slots[+b.dataset.i]));
    this.el.querySelector('.rad-center').onclick = () => { this.close(); this.customize(); };
  }

  run(id) {
    const a = RADIAL_ACTIONS[id]; if (!a) return;
    if (a.slider) return this.slider(a.slider);
    try { a.run(this.ed); } catch (err) { console.error(err); toast('That action failed'); }
    if (a.keep) { toast(a.label, 600); this.render(); } else this.close();
  }

  // Size / opacity: an inline slider replaces the ring (drag, then tap outside to close).
  slider(key) {
    const t = this.ed.toolPrefs();
    this.el.innerHTML = `<div class="rad-slider" style="left:${this.cx}px;top:${this.cy}px"><div></div></div>`;
    new Slider(this.el.querySelector('.rad-slider div'), {
      label: key === 'size' ? 'Brush size' : 'Opacity', min: 1, max: 100, step: 1, value: t[key], format: key === 'size' ? fmt.int : fmt.pct100,
      oninput: (v) => { t[key] = v; this.ed.syncSliders(); }, onchange: () => this.ed.savePrefs(),
    });
  }

  async customize() {
    const p = this.ed.prefs, opts = Object.entries(RADIAL_ACTIONS);
    const sel = (i) => `<label class="f">Slot ${i + 1}</label><select data-i="${i}">${opts.map(([k, a]) => `<option value="${k}" ${this.slots[i] === k ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}</select>`;
    const r = await modal(`<h2>Quick menu</h2>
      <p>Touch and hold one finger on the canvas to open it.</p>
      <div class="rad-cfg">${[0, 1, 2, 3, 4, 5].map(sel).join('')}</div>
      <label class="z-lock"><input type="checkbox" id="rad-hold" ${p.radialHold !== false ? 'checked' : ''}> Open with touch-and-hold</label>
      <label class="z-lock"><input type="checkbox" id="rad-two" ${p.twoFingerTap === 'radial' ? 'checked' : ''}> Two-finger tap opens it (instead of Undo)</label>
      <div class="actions"><button class="btn-secondary" id="rad-reset">Reset</button><button class="btn-primary" id="rad-ok">Save</button></div>`,
    (box, close) => {
      box.querySelector('#rad-reset').onclick = () => close({ reset: true });
      box.querySelector('#rad-ok').onclick = () => close({ slots: [...box.querySelectorAll('select')].map((s) => s.value), hold: box.querySelector('#rad-hold').checked, two: box.querySelector('#rad-two').checked });
    });
    if (!r) return;
    if (r.reset) { p.radial = [...RADIAL_DEFAULT]; p.radialHold = true; p.twoFingerTap = 'undo'; }
    else { p.radial = r.slots; p.radialHold = r.hold; p.twoFingerTap = r.two ? 'radial' : 'undo'; }
    this.ed.savePrefs(); toast('Quick menu saved', 900);
  }
}
