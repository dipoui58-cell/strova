// Command palette: search every action, tool, guide, export and brush by name (Cmd/Ctrl+K or the ⌘ button).
import { $, toast } from './ui.js';
import { allCategories, brushesIn } from './brushes.js';
import { GUIDE_TYPES } from './guides.js';
import { SYM_MODES } from './assist.js';

function buildCommands(ed) {
  const e = ed.engine, C = [];
  const add = (group, label, run, keys = '') => C.push({ group, label, run, keys: `${label} ${keys}`.toLowerCase() });
  // Tools
  for (const [t, n, k] of [['brush', 'Brush', 'paint draw b'], ['smudge', 'Smudge', 'blend s'], ['eraser', 'Eraser', 'erase e'], ['fill', 'Fill', 'bucket'], ['shape', 'Shape', 'line rectangle ellipse'], ['text', 'Text', 'type font bangla'], ['select', 'Select', 'lasso marquee'], ['transform', 'Transform', 'move scale rotate distort'], ['image', 'Import image', 'photo picture']])
    add('Tool', n, () => ed.onToolButton ? ed.onToolButton(t) : ed.setTool(t), k);
  add('Tool', 'Stamps', () => ed.onToolButton('stamp'), 'stamp studio scatter');
  add('Panel', 'Watercolor Studio', () => ed.wcs.open(), 'watercolour paper wet bleed granulation pigment assist wash');
  add('Brush', 'Dry watercolour now', () => e.wet.dryNow(), 'hair dryer wet');
  add('Brush', 'Beginner Assist (watercolour) on/off', () => { const A = e.wet.assist; A.on = !A.on; ed.prefs.wc = { ...(ed.prefs.wc || {}), assist: { ...A } }; ed.savePrefs(); ed.wcs.render(); }, 'watercolor help');
  add('Panel', 'Color Coach', () => ed.coach.open(), 'palette shading tones lighting value skin hair metal glass wood fabric');
  add('View', 'Grayscale value check (toggle)', () => { e.gray = !e.gray; e.render(); }, 'values coach');
  add('Panel', 'Stamp Studio', () => { ed.setTool('stamp'); ed.stamps.open(); }, 'stamps library 400');
  add('Tool', 'Magic Wand', () => { ed.setTool('select'); ed.selMode = 'wand'; ed.syncSelBar(); }, 'select color region');
  add('Tool', 'Gradient fill', () => ed.gradients.startFill(), 'linear radial colour');
  add('Tool', 'Eyedropper', () => ed.setEyedrop(true), 'pick color sample');
  // Edit
  add('Edit', 'Undo', () => e.undo(), 'back'); add('Edit', 'Redo', () => e.redo());
  add('Edit', 'Select all', () => { ed.sel.all(); ed.drawGuides(); }); add('Edit', 'Invert selection', () => { ed.sel.invert(); ed.drawGuides(); }); add('Edit', 'Clear selection', () => { ed.sel.clear(); ed.drawGuides(); }, 'deselect');
  // Layers
  add('Layer', 'New layer', () => e.addLayer(), 'add'); add('Layer', 'Duplicate layer', () => e.duplicateLayer(), 'copy');
  add('Layer', 'Delete layer', () => e.deleteLayer(), 'remove'); add('Layer', 'Merge down', () => e.mergeDown(), 'combine');
  add('Layer', 'Smart Shade (light & shadow)…', () => import('./smartshade.js').then((m) => m.smartShade(ed)), 'shading highlight shadow light direction assisted');
  add('Layer', 'Clear layer', () => e.clearLayer(), 'empty'); add('Layer', 'Flatten', () => e.flatten(), 'merge all');
  add('Layer', 'Add layer mask', () => e.addMask()); add('Layer', 'Gradient map', () => ed.gradients.applyMap(), 'recolor colour tone');
  // Canvas & view
  add('Canvas', 'Resize canvas…', () => ed.canvasSize(false), 'resample'); add('Canvas', 'Crop / extend canvas…', () => ed.canvasSize(true));
  add('Canvas', 'Rotate canvas 90° right', () => e.rotateCanvas(true)); add('Canvas', 'Rotate canvas 90° left', () => e.rotateCanvas(false));
  add('Canvas', 'Flip canvas horizontal', () => e.flipCanvas(true)); add('Canvas', 'Flip canvas vertical', () => e.flipCanvas(false));
  add('View', 'Fit to screen', () => e.fitView(), 'zoom'); add('View', 'Reset rotation', () => { e.view.rot = 0; e.viewChanged(); });
  add('View', 'Mirror view (flip)', () => { e.view.flip = !e.view.flip; e.viewChanged(); }); add('View', 'Grayscale value check', () => { e.gray = !e.gray; e.render(); });
  add('View', 'Focus mode', () => ed.el.classList.add('ui-hidden'), 'hide interface');
  add('View', 'Navigator', () => { ed.prefs.navigator = !ed.prefs.navigator; ed.savePrefs(); ed.applyUiPrefs(); }, 'minimap');
  add('View', 'Rulers', () => { ed.prefs.rulers = !ed.prefs.rulers; ed.savePrefs(); ed.drawGuides(); });
  add('View', 'Split canvas: side by side', () => ed.toggleSplit(ed.engine.split === 'v' ? null : 'v'), 'two views compare');
  add('View', 'Split canvas: top & bottom', () => ed.toggleSplit(ed.engine.split === 'h' ? null : 'h'), 'two views compare');
  add('View', 'Quick menu (radial)', () => ed.radial.open({ x: innerWidth / 2, y: innerHeight / 2 }), 'radial wheel pie');
  add('View', 'Customize quick menu…', () => ed.radial.customize(), 'radial wheel');
  add('View', 'Reset panel positions', () => ed.panels.reset(), 'layout move');
  add('View', 'Left-handed layout', () => { ed.prefs.leftHanded = !ed.prefs.leftHanded; ed.savePrefs(); ed.applyUiPrefs(); });
  // Guides & assist
  for (const [k, n] of Object.entries(GUIDE_TYPES)) add('Guide', `Guide: ${n}`, () => { ed.guide.type = k; ed.scheduleSave(); ed.drawGuides(); toast(`Guide: ${n}`, 900); }, 'grid perspective isometric lettering');
  add('Guide', 'Drawing Assist', () => { ed.guide.assist = !ed.guide.assist; ed.scheduleSave(); toast(ed.guide.assist ? 'Drawing Assist on' : 'Drawing Assist off', 900); }, 'snap');
  for (const [k, n] of Object.entries(SYM_MODES)) add('Guide', `Symmetry: ${n}`, () => { ed.prefs.symmetry = k; ed.savePrefs(); ed.drawGuides(); }, 'mirror kaleidoscope');
  add('Guide', 'QuickShape', () => { ed.prefs.quickShape = !ed.prefs.quickShape; ed.savePrefs(); toast(`QuickShape ${ed.prefs.quickShape ? 'on' : 'off'}`, 900); });
  // Studios & panels
  add('Panel', 'Brush library', () => ed.library.open(), 'brushes'); add('Panel', 'Color Studio', () => ed.studio.open(), 'palette harmony gradient');
  add('Panel', 'Tracing Studio', () => ed.tracing.toggle(), 'reference'); add('Panel', 'Layers panel', () => ed.togglePanel('layers-panel', true));
  add('Panel', 'Brush panel', () => ed.togglePanel('brush-panel', true)); add('Panel', 'Palette panel', () => ed.togglePanel('palette-panel', true));
  add('Panel', 'Calibrate pressure', () => ed.calibrate(false), 'pencil');
  // Animation
  add('Animation', 'Animation on/off', () => ed.anim.toggle(), 'frames onion'); add('Animation', 'Play animation', () => { if (!ed.anim.cfg.on) ed.anim.toggle(true); ed.anim.play(); });
  add('Animation', 'Add frame', () => { if (!ed.anim.cfg.on) ed.anim.toggle(true); ed.anim.addFrame(); }); add('Animation', 'Export animated GIF', () => ed.anim.exportGif());
  add('Animation', 'Export animation video', () => ed.anim.exportVideo(), 'mp4');
  // Project & export
  add('Project', 'Versions…', () => ed.versionsDialog(), 'snapshot history restore backup');
  for (const [n, run, k] of [['PNG', () => ed.export('image/png', 'png')], ['JPG', () => ed.export('image/jpeg', 'jpg'), 'jpeg'], ['WebP', () => ed.export('image/webp', 'webp')], ['PSD (layers)', () => ed.exportPsd(), 'photoshop'], ['Strova project', () => ed.exportStrova(), 'backup file'], ['Instagram carousel', () => ed.carousel(), 'slides']])
    add('Export', `Export ${n}`, run, `share save ${k || ''}`);
  add('Export', 'Timelapse video 9:16', () => ed.exportTimelapse('9:16'), 'reels replay');
  add('Export', 'Watermark…', () => ed.watermarkDialog());
  add('Project', 'What’s new in Strova', () => import('./whatsnew.js').then((m) => m.showWhatsNew()), 'release notes update changelog');
  add('Project', 'Update history', () => import('./whatsnew.js').then((m) => m.showHistory()), 'release notes changelog version');
  add('Project', 'Back to projects', () => ed.app.showProjects(), 'gallery home');
  // Brushes (every brush, searchable by name or collection)
  for (const cat of allCategories()) for (const b of brushesIn(cat)) add('Brush', b.name, () => { ed.setTool('brush'); ed.selectBrush(b.id); toast(b.name, 800); }, cat);
  return C;
}

// Ranking: every word typed must match. Whole-substring hits (especially at a word start, and in the
// label rather than the keywords) beat scattered subsequence hits; shorter labels win ties.
function sub(q, s) {
  let i = 0, sc = 0, run = 0;
  for (let j = 0; j < s.length && i < q.length; j++) {
    if (s[j] === q[i]) { run++; sc += 1 + run + (j === 0 || s[j - 1] === ' ' ? 2 : 0); i++; } else run = 0;
  }
  return i === q.length ? sc : -1;
}
function score(q, c) {
  const label = c.label.toLowerCase(); let total = 0;
  for (const t of q.split(/\s+/).filter(Boolean)) {
    const li = label.indexOf(t), ki = c.keys.indexOf(t);
    if (li >= 0) total += 40 + (li === 0 || label[li - 1] === ' ' || label[li - 1] === ':' ? 25 : 0) + t.length;
    else if (ki >= 0) total += 22 + (ki === 0 || c.keys[ki - 1] === ' ' ? 10 : 0) + t.length;
    else { const f = sub(t, label); if (f < 0) return -1; total += Math.min(18, f); }
  }
  return total - label.length * .05 - (c.group === 'Brush' ? 3 : 0);
}

export class CommandPalette {
  constructor(ed) {
    this.ed = ed; this.el = $('#cmdk'); this.input = $('#cmdk-input'); this.list = $('#cmdk-list');
    this.input.addEventListener('input', () => { this.sel = 0; this.render(); });
    this.input.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); this.sel = Math.max(0, Math.min(this.items.length - 1, this.sel + (ev.key === 'ArrowDown' ? 1 : -1))); this.render(false); }
      else if (ev.key === 'Enter') { ev.preventDefault(); this.run(this.items[this.sel]); }
      else if (ev.key === 'Escape') this.close();
    });
    this.list.addEventListener('click', (ev) => { const b = ev.target.closest('[data-i]'); if (b) this.run(this.items[+b.dataset.i]); });
    this.el.addEventListener('click', (ev) => { if (ev.target === this.el) this.close(); });
    addEventListener('keydown', (ev) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k' && this.ed.project) { ev.preventDefault(); this.el.hidden ? this.open() : this.close(); }
    });
  }
  open() {
    this.all = buildCommands(this.ed); this.sel = 0; this.input.value = '';
    this.el.hidden = false; this.render();
    setTimeout(() => this.input.focus(), 30);
  }
  close() { this.el.hidden = true; this.input.blur(); }
  run(c) { if (!c) return; this.close(); this.recent = [c.label, ...(this.recent || []).filter((l) => l !== c.label)].slice(0, 6); try { c.run(); } catch (err) { console.error(err); toast('That action failed'); } }
  render(rebuild = true) {
    if (rebuild) {
      const q = this.input.value.trim().toLowerCase();
      if (!q) {
        const rec = (this.recent || []).map((l) => this.all.find((c) => c.label === l)).filter(Boolean);
        this.items = [...rec, ...this.all.filter((c) => c.group !== 'Brush' && !rec.includes(c))].slice(0, 60);
      } else {
        this.items = this.all.map((c) => [c, score(q, c)]).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([c]) => c);
      }
    }
    this.list.innerHTML = this.items.length
      ? this.items.map((c, i) => `<button data-i="${i}" class="${i === this.sel ? 'sel' : ''}"><span>${c.label.replace(/[<&]/g, (m) => (m === '<' ? '&lt;' : '&amp;'))}</span><small>${c.group}</small></button>`).join('')
      : '<p class="cmdk-empty">No matching command</p>';
    this.list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  }
}
