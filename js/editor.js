// Editor screen: wires Engine + Input + panels + autosave.

import { Engine, BLEND_MODES } from './engine.js';
import { Input } from './input.js';
import { getBrush, sliderToPx, setPressureCalibration, allCategories, brushesIn, applyOverrides } from './brushes.js';
import { BrushLibrary, CAT_ICON } from './library.js';
import { loadCustomBrushes } from './brushset.js';
import { Slider } from './slider.js';
import { symmetryTransform, drawGuides, quickShape, SYM_MODES } from './assist.js';
import { snapshots, SNAPSHOT_BACKEND } from './snapshots.js';
import { wandMask, Selection, Transformer, SEL_MODES, rectPath, ellipsePath, drawSelectionOverlay, rotHandle } from './selection.js';
import { renderTimelapse, TIMELAPSE_FORMATS } from './timelapse.js';
import { ColorStudio } from './colorstudio.js';
import { Tracing } from './tracing.js';
import { sizeDialog, withDpi, Navigator, MAX_SIDE, toastLimit } from './canvas.js';
import { exportFlat, exportPSD, carouselSlides, exportProject } from './exporters.js';
import { Palette } from './color.js';
import { GUIDE_TYPES, RULER_UNITS, defaultGuide, isPersp, resetVps, vpsDoc, drawGuide, drawRulers, Snapper } from './guides.js';
import { Animation } from './animation.js';
import { Recovery } from './recovery.js';
import { decodeImage, imageFromTransfer } from './imageio.js';
import { ColorCoach } from './colorcoach.js';
import { WatercolorStudio } from './wcstudio.js';
import { StampStudio } from './stampstudio.js';
import { RadialMenu } from './radial.js';
import { CommandPalette } from './commands.js';
import { Panels } from './panels.js';
import { Gradients } from './gradients.js';
import { store } from './store.js';
import { $, $$, toast, modal, showMenu, closeMenus, download, esc } from './ui.js';

const DEFAULT_PREFS = {
  brushId: 'hb', eraserId: 'round', smudgeId: 'air', fingerTool: 'none', streamline: 0,
  rulers: false, rulerUnit: 'px', wandTol: 40, wandSample: 'layer',
  symmetry: 'off', symSegments: 6, quickShape: true, navigator: false, leftHanded: false, brushCursor: true,
  watermark: { on: false, text: '', pos: 'br', opacity: .6, size: .035 },
  tools: { brush: { size: 24, opacity: 100, flow: 85 }, eraser: { size: 40, opacity: 100, flow: 100 }, shape: { size: 12, opacity: 100, flow: 100 }, smudge: { size: 30, opacity: 60, flow: 100 } },
};

export class Editor {
  constructor(app) {
    this.app = app;
    this.el = $('#screen-editor');
    this.engine = new Engine($('#gl'));
    this.tool = 'brush'; this.shapeKind = 'line'; this.eyedrop = false;
    this.prefs = structuredClone(DEFAULT_PREFS);
    this.dirtyLayers = new Set(); this.saveTimer = 0; this.saving = null;
    this.palette = new Palette((rgb) => this.onColor(rgb));
    this.wireEngine(); this.wireInput(); this.wireUI();
    this.library = new BrushLibrary(this);
    this.studio = new ColorStudio(this);
    this.tracing = new Tracing(this);
    this.nav = new Navigator(this.engine);
    this.anim = new Animation(this);
    this.gradients = new Gradients(this);
    this.panels = new Panels(this);
    this.cmdk = new CommandPalette(this);
    this.radial = new RadialMenu(this);
    this.stamps = new StampStudio(this);
    this.coach = new ColorCoach(this);
    $('#open-coach')?.addEventListener('click', () => this.coach.toggle());
    this.wcs = new WatercolorStudio(this);
    $('#open-wcs')?.addEventListener('click', () => this.wcs.toggle());
    for (const id of ['color-coach', 'wc-studio']) { const p = document.getElementById(id), h = p?.querySelector('.panel-head'); if (p && h && !h.classList.contains('drag-head')) this.panels.wire(p, h); }
    this.recovery = new Recovery(this, imageDataToBlob);
    $('#tb-cmd').onclick = () => this.cmdk.open();
    this.guide = defaultGuide();
    $('#guide-bar').onclick = (ev) => { const b = ev.target.closest('[data-gb]'); if (!b) return; if (b.dataset.gb === 'reset') { resetVps(this.guide); this.scheduleSave(); this.drawGuides(); } else { this.setGuideEdit(false); this.engine.fitView(); } };
  }

  // ---------- open / save ----------
  async open(id) {
    const p = await store.getProject(id);
    if (!p) { toast('Project not found'); return false; }
    this.project = p;
    const saved = await store.get('editorPrefs', null);
    if (saved) this.prefs = { ...structuredClone(DEFAULT_PREFS), ...saved, tools: { ...DEFAULT_PREFS.tools, ...saved.tools } };
    setPressureCalibration(await store.get('calibration', null));
    if (!this._brushesLoaded) {
      this._brushesLoaded = true;
      applyOverrides(await store.get('brushOverrides', {}));
      await loadCustomBrushes().catch((e) => console.warn(e));
    }
    const layers = [];
    for (const meta of p.layers || []) {
      const blob = await store.getLayer(p.id, meta.id);
      const bmp = (b) => (b ? createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : null);
      const image = await bmp(blob), maskImage = meta.hasMask ? await bmp(await store.getLayer(p.id, `${meta.id}~mask`)) : null;
      layers.push({ ...meta, image, maskImage });
    }
    this.engine.open({ id: p.id, name: p.name, w: p.w, h: p.h, bg: p.bg || [1, 1, 1, 1], layers, groups: p.groups || [] });
    this.multi = new Set();
    this.tracing.load(p.id);
    const gd = defaultGuide(); this.guide = { ...gd, ...(p.guide || {}), vps: { ...gd.vps, ...(p.guide?.vps || {}) } }; p.guide = this.guide; this.guideEdit = false;
    this.anim.load(p);
    this.lastAuto = Date.now();
    this.applyUiPrefs();
    this.wcs.applyPrefs();
    if (p.active !== undefined) this.engine.doc.active = Math.min(p.active, this.engine.doc.layers.length - 1);
    this.knownLayerIds = new Set(this.engine.doc.layers.map((l) => l.id));
    $('#doc-title').textContent = p.name;
    this.el.classList.remove('ui-hidden');
    this.setTool('brush');
    this.renderLayers(); this.refreshThumbs(true); this.updateUndo();
    if (!p.layers?.length) { this.engine.doc.layers.forEach((l) => this.dirtyLayers.add(l.id)); this.scheduleSave(0); }
    if (!(await store.get('calibration', null))) setTimeout(() => this.calibrate(true), 400);
    this.recovery.start(p);
    return true;
  }

  scheduleSave(delay = 400) {
    this.recovery?.changed();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), delay);
  }

  async save() {
    if (!this.project || !this.engine.doc) return;
    if (this.saving) { await this.saving; }
    const e = this.engine, d = e.doc, p = this.project;
    this.recovery?.saving(true);
    const work = (async () => {
      const ids = [...this.dirtyLayers]; this.dirtyLayers.clear();
      const entries = [];
      for (const id of ids) {
        const l = e.layerById(id); if (!l) continue;
        entries.push([id, await imageDataToBlob(e.layerImageData(l), 'image/png')]);
        if (l.mask) entries.push([`${id}~mask`, await imageDataToBlob(e.layerImageData(l, 0, 'mask'), 'image/png')]);
      }
      if (entries.length) await store.putLayers(p.id, entries);
      const current = new Set(d.layers.map((l) => l.id));
      // Keep blobs of layers that are only removed via undoable ops until the doc is closed.
      p.layers = d.layers.map(({ id, name, visible, opacity, blend, alphaLock, clip, locked, group, reference, mask }) => ({ id, name, visible, opacity, blend, alphaLock, clip, locked, group, reference, hasMask: !!mask }));
      p.groups = d.groups.map(({ id, name, visible, opacity, collapsed }) => ({ id, name, visible, opacity, collapsed }));
      p.active = d.active; p.name = d.name; p.updated = Date.now(); p.w = d.w; p.h = d.h; p.bg = d.bg;
      p.thumb = await imageDataToBlob(e.compositeImageData(true, 480), 'image/jpeg', .85);
      await store.putProject(p);
      const gone = [...this.knownLayerIds].filter((id) => !current.has(id));
      this.knownLayerIds = new Set([...current, ...gone]);
      this._gone = gone;
    })();
    this.saving = work.catch((err) => { console.error(err); toast('Autosave failed'); });
    await this.saving; this.saving = null;
    this.recovery?.saving(false);
  }

  async close() {
    clearTimeout(this.saveTimer);
    this.stamps?.commit();
    if (this.xf?.on) this.xf.commit();
    this.sel?.clear();
    this.tracing?.unload(); this.studio?.close(); this.tracing?.close(); this.anim?.stop(); this.setGuideEdit?.(false);
    await this.save();
    if (this._gone?.length) {
      const live = new Set(this.engine.doc.layers.map((l) => l.id));
      await store.deleteLayers(this.project.id, this._gone.filter((id) => !live.has(id)));
    }
    await this.recovery?.stop();
    this.engine.close(); this.project = null;
  }

  // ---------- engine hooks ----------
  wireEngine() {
    const e = this.engine;
    e.onChange = (ids) => { this.nav?.refresh(); this.anim?.refresh(); this.autoSnapshot(); ids.forEach((id) => this.dirtyLayers.add(id)); this.scheduleSave(); this.refreshThumbs(false, ids); };
    e.onLayers = () => this.renderLayers();
    this.sel = new Selection(e); this.xf = new Transformer(e, this.sel); this.selMode = 'lasso';
    e.beforeHistory = () => { if (this.stamps?.pending) { this.stamps.discard(); return true; } if (!this.xf.on) return false; this.xf.cancel(); this.setTool('brush'); return true; };
    e.onReshape = () => { this.engine.fitView(); this.drawGuides(); this.tracing.draw(); this.nav.refresh(); };
    e.onLimit = (n) => toastLimit(n);
    e.onView = (v) => { $('#zoom-val').textContent = `${Math.round(v.zoom * 100)}%`; this.drawGuides(); this.tracing?.draw(); this.nav?.draw(); };
    e.onStrokeRecorded = (rec) => { if (this.project) store.addStroke(this.project.id, { ...rec, sym: this.prefs.symmetry, seg: this.prefs.symSegments }).catch(() => {}); };
    e.history.onChange = () => this.updateUndo();
  }

  updateUndo() {
    $('#tb-undo').disabled = !this.engine.history.canUndo;
    $('#tb-redo').disabled = !this.engine.history.canRedo;
  }

  // ---------- input ----------
  wireInput() {
    const e = this.engine;
    let snap = null, vpDrag = -1;
    let shapeStart = null, activeTool = null, g0 = null, qsPts = [], qsTimer = 0, qsLast = null, shaped = false;
    const qsClear = () => { clearTimeout(qsTimer); qsTimer = 0; };
    // Pencil azimuth is in screen space; bring it into document space so tilt shading follows the lead on a rotated
    // or flipped canvas.
    const doc = (pt) => {
      const [x, y] = e.screenToDoc(pt.sx, pt.sy), v = e.view;
      let az = pt.az - (v.rot || 0); if (v.flip) az = Math.PI - az;
      return { x, y, p: pt.p, alt: pt.alt, az, t: pt.t };
    };

    this.input = new Input($('#gl'), {
      fingerMode: () => (this.tool === 'stamp' || this.prefs.fingerTool !== 'none' ? 'draw' : 'none'),
      hover: (pt) => { this.cursor = pt; this.drawGuides(); },
      drawStart: (pt, kind) => {
        closeMenus(); this.cursor = null;
        if (!e.doc) return;
        if (this.anim.timer) this.anim.stop();
        if (e.split && e.focusPane(pt.sx, pt.sy)) this.applySplitUI();
        if ((kind === 'touch' ? this.prefs.fingerTool : this.tool) !== 'brush' || this.gradFill || this.eyedrop) e.wet.dryNow();
        const d = doc(pt);
        snap = null;
        if (this.gradFill) { this.gradients.begin(d); activeTool = 'gradient'; return; }
        if (this.guideEdit) {
          const hit = vpsDoc(this.guide, e.doc).map(([x, y], k) => [Math.hypot(...e.docToScreen(x, y).map((v, n) => v - [pt.sx, pt.sy][n])), k]).sort((p, q) => p[0] - q[0])[0];
          if (hit && hit[0] < 34) { vpDrag = hit[1]; activeTool = 'vpdrag'; } else activeTool = null;
          return;
        }
        if (this.eyedrop) { const c = e.pick(d.x, d.y); if (c) this.palette.set(c); this.setEyedrop(false); activeTool = null; return; }
        if (this.tracing.moving || this.tracing.cropping) { this.tracing.dragStart(d); activeTool = 'refmove'; return; }
        activeTool = kind === 'touch' ? (this.tool === 'stamp' ? 'stamp' : this.prefs.fingerTool) : this.tool;
        if (['brush', 'eraser', 'smudge', 'shape', 'fill', 'stamp'].includes(activeTool) && e.layer?.locked) { toast('Layer is locked'); activeTool = null; return; }
        e.dabTransform = symmetryTransform(this.prefs.symmetry, this.prefs.symSegments);
        if (activeTool === 'brush' || activeTool === 'eraser' || activeTool === 'smudge') {
          e.beginStroke(this.strokeParams(activeTool)); e.strokePoint(d);
          if (this.guide.assist && this.guide.type !== 'off') { snap = new Snapper(this.guide, e.doc, e.view.zoom); snap.o = d; }
          qsPts = [d]; qsLast = d; shaped = false; qsClear();
        } else if (activeTool === 'shape') {
          shapeStart = d; e.beginStroke({ ...this.strokeParams('shape'), streamline: 0 });
        } else if (activeTool === 'stamp') { if (!this.stamps.down(d, pt)) activeTool = null;
        } else if (activeTool === 'fill') {
          e.floodFill(d.x, d.y, this.palette.rgb, this.prefs.fillTol ?? 40, this.prefs.fillGap ?? 0); this.palette.pushRecent(); activeTool = null;
        } else if (activeTool === 'text') { this.addText(d); activeTool = null; }
        else if (activeTool === 'select') { if (this.selMode === 'wand') { this.wandStart(d, pt); activeTool = 'wand'; } else { this.selDraft = [d]; this.selStart = d; } }
        else if (activeTool === 'transform') {
          if (!this.xf.on) { activeTool = null; return; }
          const cs = this.xf.corners().map(([x, y]) => e.docToScreen(x, y)), rh = rotHandle(cs), sp = [pt.sx, pt.sy];
          const near = (q) => Math.hypot(q[0] - sp[0], q[1] - sp[1]) < 26;
          const st = this.xf.st, ctr = this.xf.map(st.cx, st.cy);
          const ck = cs.findIndex(near);
          this.xfDrag = this.xf.distort ? { mode: ck >= 0 ? 'corner' : 'qmove', k: ck, d0: d, q0: st.q.map((p) => [...p]) } : { mode: near(rh) ? 'rot' : ck >= 0 ? 'scale' : 'move', d0: d, st0: { ...st }, ctr };
        }
        else activeTool = null;
      },
      drawMove: (pts) => {
        if (!activeTool) return;
        if (activeTool === 'wand') { this.wandMove(pts[pts.length - 1]); return; }
        if (activeTool === 'gradient') { this.gradients.move(doc(pts[pts.length - 1])); return; }
        if (activeTool === 'vpdrag') { const q = doc(pts[pts.length - 1]); this.guide.vps[this.guide.type][vpDrag] = [q.x / e.doc.w, q.y / e.doc.h]; this.drawGuides(); return; }
        if (snap && (activeTool === 'brush' || activeTool === 'eraser' || activeTool === 'smudge')) { for (const q of snap.feed(pts.map(doc))) e.strokePoint(q); return; }
        if (activeTool === 'shape') { e.restroke(shapePoints(this.shapeKind, shapeStart, doc(pts[pts.length - 1]))); return; }
        if (activeTool === 'refmove') { this.tracing.dragMove(doc(pts[pts.length - 1])); return; }
        if (activeTool === 'stamp') { for (const q of pts) this.stamps.move(doc(q), q); return; }
        if (activeTool === 'select') {
          const d = doc(pts[pts.length - 1]);
          if (this.selMode === 'lasso') for (const p of pts) this.selDraft.push(doc(p));
          else this.selDraft = this.selMode === 'rect' ? rectPath(this.selStart, d) : ellipsePath(this.selStart, d);
          this.drawGuides(); return;
        }
        if (activeTool === 'transform') {
          const x = this.xfDrag, d = doc(pts[pts.length - 1]), st = this.xf.st, c = x.ctr;
          if (x.mode === 'corner') { this.xf.moveCorner(x.k, d.x, d.y); this.drawGuides(); return; }
          if (x.mode === 'qmove') { st.q = x.q0.map(([qx, qy]) => [qx + d.x - x.d0.x, qy + d.y - x.d0.y]); this.xf.update(); this.drawGuides(); return; }
          if (x.mode === 'move') { st.tx = x.st0.tx + d.x - x.d0.x; st.ty = x.st0.ty + d.y - x.d0.y; }
          else if (x.mode === 'scale') st.s = Math.max(.02, x.st0.s * Math.hypot(d.x - c[0], d.y - c[1]) / (Math.hypot(x.d0.x - c[0], x.d0.y - c[1]) || 1));
          else {
            let r = x.st0.rot + Math.atan2(d.y - c[1], d.x - c[0]) - Math.atan2(x.d0.y - c[1], x.d0.x - c[0]);
            const snap = Math.round(r / (Math.PI / 4)) * (Math.PI / 4); if (Math.abs(r - snap) < .05) r = snap;
            st.rot = r;
          }
          this.xf.update(); this.drawGuides(); return;
        }
        if (shaped) return;
        for (const p of pts) { const d = doc(p); qsPts.push(d); e.strokePoint(d); }
        // QuickShape: holding still at the end of a stroke snaps it to a clean shape.
        const last = qsPts[qsPts.length - 1];
        if (this.prefs.quickShape && Math.hypot(last.x - qsLast.x, last.y - qsLast.y) * e.view.zoom > 4) { qsLast = last; qsClear(); }
        if (this.prefs.quickShape && !qsTimer) qsTimer = setTimeout(() => {
          qsTimer = 0; if (!activeTool || shaped || !e.stroke) return;
          const q = quickShape(qsPts); if (!q) return;
          shaped = true; e.restroke(q.points); toast(q.kind, 700);
        }, 550);
      },
      drawEnd: () => {
        if (activeTool === 'brush' || activeTool === 'shape') this.palette.pushRecent();
        qsClear();
        if (activeTool === 'vpdrag') { activeTool = null; this.scheduleSave(); return; }
        if (activeTool === 'gradient') { activeTool = null; this.gradients.end(); return; }
        if (activeTool === 'wand') { activeTool = null; const w = this.wand; if (w?.raf) { clearTimeout(w.raf); this.wandRun(); } this.wand = null; this.savePrefs(); return; }
        if (snap) { for (const q of snap.flush()) e.strokePoint(q); snap = null; }
        if (activeTool === 'refmove') { this.tracing.dragEnd(); activeTool = null; return; }
        if (activeTool === 'stamp') { this.stamps.up(); activeTool = null; return; }
        if (activeTool === 'select') {
          const path = this.selDraft || [];
          let len = 0; for (let i = 1; i < path.length; i++) len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
          if (len * e.view.zoom < 8) this.sel.clear(); else this.sel.set(path);
          this.selDraft = null; this.drawGuides(); activeTool = null; return;
        }
        if (activeTool === 'transform') { this.xfDrag = null; activeTool = null; return; }
        if (activeTool) e.endStroke();
        e.dabTransform = null;
        activeTool = null; shapeStart = null; shaped = false;
      },
      drawCancel: () => { if (activeTool === 'stamp') { this.stamps.cancel(); activeTool = null; return; } if (activeTool === 'gradient') { activeTool = null; this.gradients.cancel(); return; } qsClear(); this.selDraft = null; this.xfDrag = null; if (activeTool === 'select' || activeTool === 'transform') { activeTool = null; this.drawGuides(); return; } if (activeTool) e.cancelStroke(); e.dabTransform = null; activeTool = null; shaped = false; },
      gesture: (g) => {
        if (!e.doc) return;
        if (g.start && e.split && e.focusPane(g.cx, g.cy)) this.applySplitUI();
        const v = e.view;
        // Re-anchor on every (re)start so adding/removing fingers never jumps the canvas.
        if (g.start) { g0 = { zoom: v.zoom, rot: v.rot, anchor: e.screenToDoc(g.cx, g.cy), rotOn: false, rotOff: 0 }; return; }
        // Pinch: zoom around the fingers' midpoint; soft-snap to 100%.
        let z = Math.max(.05, Math.min(64, g0.zoom * g.scale));
        if (Math.abs(z - 1) < .04) z = 1;
        v.zoom = z;
        // Twist: dead zone so a plain pinch never rotates the artboard.
        if (!g0.rotOn && Math.abs(g.rot) > .21) { g0.rotOn = true; g0.rotOff = g.rot; }
        if (g0.rotOn) {
          let rot = g0.rot + g.rot - g0.rotOff;
          const snap = Math.round(rot / (Math.PI / 2)) * (Math.PI / 2);
          if (Math.abs(rot - snap) < .07) rot = snap;
          v.rot = rot;
        }
        const [sx, sy] = e.docToScreen(...g0.anchor);
        v.x += g.cx - sx; v.y += g.cy - sy;
        e.viewChanged();
      },
      gestureEnd: () => {
        g0 = null;
      },
      longPress: (pt) => this.radial.open(pt),
      holdEnabled: () => this.prefs.radialHold !== false,
      tap: (n, at) => {
        if (n === 2 && this.prefs.twoFingerTap === 'radial') this.radial.open(at);
        else if (n === 2) { e.undo(); toast('Undo', 700); }
        else if (n === 3) { e.redo(); toast('Redo', 700); }
        else if (n >= 4) this.el.classList.toggle('ui-hidden');
      },
      wheel: (ev) => {
        if (!e.doc) return;
        const r = ev.currentTarget?.getBoundingClientRect?.() || e.canvas.getBoundingClientRect();
        if (e.split && e.focusPane(ev.clientX - r.left, ev.clientY - r.top)) this.applySplitUI();
        if (ev.ctrlKey || ev.metaKey) e.setZoom(e.view.zoom * Math.exp(-ev.deltaY * .01), ev.clientX - r.left, ev.clientY - r.top);
        else { e.view.x -= ev.deltaX; e.view.y -= ev.deltaY; e.viewChanged(); }
      },
    });

    addEventListener('keydown', (ev) => {
      if (!this.project || ev.target.closest?.('input,textarea')) return;
      const k = ev.key.toLowerCase(), mod = ev.metaKey || ev.ctrlKey;
      if (mod && k === 'z') { ev.preventDefault(); ev.shiftKey ? e.redo() : e.undo(); }
      else if (k === '/') { ev.preventDefault(); this.cmdk.open(); }
      else if (k === 'b') this.setTool('brush');
      else if (k === 'e') this.setTool('eraser');
      else if (k === 's') this.setTool('smudge');
      else if (k === '[' || k === ']') { const t = this.toolPrefs(); t.size = Math.max(1, Math.min(100, t.size + (k === ']' ? 4 : -4))); this.syncSliders(); this.savePrefs(); }
    });
  }

  toolKey(tool = this.tool) { return tool === 'eraser' ? 'eraser' : tool === 'shape' ? 'shape' : tool === 'smudge' ? 'smudge' : 'brush'; }
  toolPrefs(tool) { return this.prefs.tools[this.toolKey(tool)]; }
  currentBrush(tool = this.tool) { return getBrush(tool === 'eraser' ? this.prefs.eraserId : tool === 'smudge' ? this.prefs.smudgeId : this.prefs.brushId); }

  strokeParams(tool) {
    const t = this.toolPrefs(tool), brush = this.currentBrush(tool);
    return {
      tool: tool === 'eraser' ? 'eraser' : tool === 'smudge' ? 'smudge' : 'brush', brush, rgb: this.palette.rgb,
      size: sliderToPx(brush, t.size), opacity: t.opacity / 100, flow: t.flow / 100, streamline: this.prefs.streamline,
    };
  }

  // ---------- UI ----------
  wireUI() {
    $$('#rail .rail-btn[data-tool], .tb-left [data-tool]').forEach((b) => b.addEventListener('click', () => this.onToolButton(b.dataset.tool, b)));
    $('#tb-undo').onclick = () => this.engine.undo();
    $('#tb-redo').onclick = () => this.engine.redo();
    $('#tb-done').onclick = () => this.app.showProjects();
    $('#tb-share').onclick = (ev) => this.shareMenu(ev.currentTarget);
    $('#tb-more').onclick = (ev) => this.moreMenu(ev.currentTarget);
    $('#tb-title').onclick = (ev) => this.titleMenu(ev.currentTarget);
    [$('#tb-share'), $('#tb-more'), $('#tb-title'), $('#finger-toggle')].forEach((b) => b.setAttribute('data-menu-anchor', ''));

    $('#zoom-in').onclick = () => this.engine.setZoom(this.engine.view.zoom * 1.25);
    $('#zoom-out').onclick = () => this.engine.setZoom(this.engine.view.zoom / 1.25);
    $('#zoom-val').onclick = () => this.engine.fitView();
    $('#finger-toggle').onclick = (ev) => this.fingerMenu(ev.currentTarget);

    // collapse / expand panels
    $$('[data-collapse]').forEach((b) => b.addEventListener('click', () => this.togglePanel(b.dataset.collapse, false)));
    $$('[data-expand]').forEach((b) => b.addEventListener('click', () => this.togglePanel(b.dataset.expand, true)));

    // brush panel
    this.sliders = {
      size: new Slider($('#sl-size'), { label: 'Size', min: 1, max: 100, value: 24, format: (v) => `${Math.round(sliderToPx(this.currentBrush(), v))} px` }),
      opacity: new Slider($('#sl-opacity'), { label: 'Opacity', min: 1, max: 100, value: 100, format: (v) => `${Math.round(v)}%` }),
      flow: new Slider($('#sl-flow'), { label: 'Flow', min: 1, max: 100, value: 85, format: (v) => `${Math.round(v)}%` }),
    };
    for (const [id, sl] of Object.entries(this.sliders)) {
      sl.oninput = (v) => { this.toolPrefs()[id] = v; this.drawPreview(); };
      sl.onchange = () => this.savePrefs();
    }
    $('#open-library').onclick = () => (this.library.el.hidden ? this.library.open() : this.library.close());
    $('#stroke-preview').onclick = () => this.library.openSettings(this.currentBrush().id);
    $$('#shape-kind button').forEach((b) => b.addEventListener('click', () => {
      this.shapeKind = b.dataset.shape; $$('#shape-kind button').forEach((x) => x.classList.toggle('active', x === b));
    }));

    $('#layer-add').onclick = () => this.engine.addLayer();
    $('#open-studio').onclick = () => this.studio.toggle();
    $('#focus-exit').onclick = () => this.el.classList.remove('ui-hidden');
    $$('#sel-bar [data-sel]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.sel;
      if (SEL_MODES[k]) { this.selMode = k; this.syncSelBar(); if (k === 'wand') toast('Tap to select · drag left/right to change the threshold', 2200); return; }
      if (k === 'wsample') { this.prefs.wandSample = this.prefs.wandSample === 'all' ? 'layer' : 'all'; this.savePrefs(); this.syncSelBar(); return; }
      if (k === 'all') this.sel.all(); else if (k === 'invert') this.sel.invert(); else if (k === 'clear') this.sel.clear();
      this.drawGuides(); toast({ all: 'Selected all', invert: 'Selection inverted', clear: 'Selection cleared' }[k], 700);
    }));
    $$('#xf-bar [data-xf]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.xf, x = this.xf; if (!x.on) return;
      if (k === 'fh') x.flip('h'); else if (k === 'fv') x.flip('v'); else if (k === 'r90') x.rotate(Math.PI / 2);
      else if (k === 'reset') x.reset();
      else if (k === 'fit') x.fit();
      else if (k === 'distort') x.setDistort(!x.distort);
      else if (k === 'cancel') { x.cancel(); this.setTool('brush'); }
      else if (k === 'done') { x.commit(); this.setTool('brush'); }
      $('#xf-bar [data-xf="distort"]').classList.toggle('active', !!x.distort);
      this.drawGuides();
    }));
    $('#eyedropper').onclick = () => this.setEyedrop(!this.eyedrop);
    // Import Image. The rail button is a real <input type=file> (a native tap opens the picker on iPad even
    // with Apple Pencil, where script-triggered pickers can be refused). Work is saved before the picker opens
    // because iPadOS may reclaim GPU memory while it is up.
    for (const id of ['file-image', 'file-image-rail']) {
      const inp = document.getElementById(id); if (!inp) continue;
      inp.addEventListener('pointerdown', () => { if (this.project) { clearTimeout(this.saveTimer); this.save(); } });
      inp.addEventListener('change', async (ev) => { const f = ev.target.files?.[0]; if (f) await this.importImageFile(f); ev.target.value = ''; });
    }
    const stage = $('#screen-editor');
    stage.addEventListener('dragover', (ev) => { if ([...(ev.dataTransfer?.types || [])].includes('Files')) ev.preventDefault(); });
    stage.addEventListener('drop', (ev) => { const f = imageFromTransfer(ev.dataTransfer); if (!f || !this.project) return; ev.preventDefault(); this.importImageFile(f); });
    addEventListener('paste', (ev) => { if (!this.project || ev.target.closest?.('input,textarea')) return; const f = imageFromTransfer(ev.clipboardData); if (f) { ev.preventDefault(); this.importImageFile(f); } });
  }

  async importImageFile(f) {
    const e = this.engine; if (!e.doc) return;
    if (e.layer && e.doc.layers.length >= e.maxLayers) { e.onLimit?.(e.maxLayers); return; }
    toast('Opening image…', 1200);
    let img;
    try { img = await decodeImage(f, { maxSide: Math.min(8192, e.g.maxTex || 8192) }); }
    catch (err) { console.error('image import failed', err); toast('Could not open that image: ' + err.message, 3200); return; }
    if (this.xf?.on) this.xf.commit();
    this.stamps?.commit();
    // place it where you are looking (centre of the visible canvas), fitted to 80% of the document
    const r = e.paneRect(), c = e.screenToDoc(r.x + r.w / 2, r.y + r.h / 2);
    const n = e.doc.layers.length;
    e.addImageLayer(img, (f.name || 'Image').replace(/\.\w+$/, '').slice(0, 24) || 'Image', { cx: c[0], cy: c[1] });
    img.close?.();
    if (e.doc.layers.length === n) return; // layer limit
    this.sel.clear(); this.setTool('transform');
    toast(this.xf.on ? 'Drag a corner to resize · top handle rotates · Done when finished' : 'Image added as a new layer', 2600);
  }

  onToolButton(tool, btn) {
    if (tool === 'image') { $('#file-image').click(); return; }
    if (tool === 'stamp' && this.tool === 'stamp') { this.stamps.toggle(); return; }
    if (tool === 'more') { btn.setAttribute('data-menu-anchor', ''); this.moreMenu(btn, 'right'); return; }
    if (tool === 'fill' && this.tool === 'fill') { btn.setAttribute('data-menu-anchor', ''); return this.fillMenu(btn); }
    if (tool === 'fill' && !this.fillTipShown) { this.fillTipShown = true; toast('Fill: tap Fill again for Smart Fill (closes gaps in line art)', 2600); }
    if (tool === this.tool && ['brush', 'eraser', 'smudge', 'shape'].includes(tool)) { this.togglePanel('brush-panel'); return; }
    this.setTool(tool);
  }

  fillMenu(btn) {
    const g = this.prefs.fillGap ?? 0, t = this.prefs.fillTol ?? 40, set = (k, v) => { this.prefs[k] = v; this.savePrefs?.(); toast(k === 'fillGap' ? (v ? `Smart Fill: closes gaps up to ${v * 2} px` : 'Smart Fill off (plain fill)') : `Fill tolerance ${v}`); };
    showMenu($('#more-menu'), [{ header: 'Smart Fill · close gaps' },
      ...[[0, 'Off (plain fill)'], [2, 'Small gaps'], [5, 'Medium gaps'], [9, 'Large gaps']].map(([v, n]) => ({ label: n, check: g === v, action: () => set('fillGap', v) })),
      { sep: true }, { header: 'Tolerance' }, ...[[15, 'Strict'], [40, 'Normal'], [80, 'Loose']].map(([v, n]) => ({ label: n, check: t === v, action: () => set('fillTol', v) })),
      { sep: true }, { label: 'Tip: set line layer as Reference', disabled: true }], btn);
  }

  setTool(tool) {
    this.gradFill = false;
    if (tool !== 'stamp') { this.stamps?.commit(); this.stamps?.close(); if (this.tool === 'stamp' && ['brush', 'eraser', 'smudge', 'shape'].includes(tool)) setTimeout(() => this.togglePanel('brush-panel', true)); } else if (this.tool !== 'stamp') this.stamps?.open();
    this.tool = tool;
    $$('#rail .rail-btn').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
    $$('.tb-left [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
    const paintTool = ['brush', 'eraser', 'smudge', 'shape'].includes(tool);
    $('#brush-panel-title').textContent = { brush: 'Brush', eraser: 'Eraser', smudge: 'Smudge', shape: 'Shape' }[tool] || 'Brush';
    $('#shape-opts').hidden = tool !== 'shape';
    if (paintTool) { this.renderBrushPanel(); this.syncSliders(); }
    else this.library?.close();
    if (tool !== 'transform' && this.xf?.on) this.xf.commit();
    $('#sel-bar').hidden = tool !== 'select';
    $('#xf-bar').hidden = tool !== 'transform';
    $('#xf-bar [data-xf="distort"]').classList.toggle('active', !!this.xf?.distort);
    if (tool === 'transform' && this.engine.doc) {
      const r = this.xf.begin();
      if (r === 'locked') { toast('Layer is locked'); return this.setTool('brush'); }
      if (r === 'empty') { toast('Nothing to transform on this layer'); return this.setTool('brush'); }
    }
    if (tool === 'select') this.syncSelBar();
    this.drawGuides();
  }

  // Split canvas: two live views (own zoom / pan / rotation). Overlays follow the pane you last touched.
  toggleSplit(mode = this.engine.split ? null : (innerWidth >= innerHeight ? 'v' : 'h')) {
    this.engine.setSplit(mode); this.applySplitUI();
    toast(mode ? 'Split canvas — touch a side to work in it' : 'Split canvas off', 1200);
  }
  applySplitUI() {
    const e = this.engine, ui = document.getElementById('split-ui') || (() => { const d = document.createElement('div'); d.id = 'split-ui'; d.innerHTML = '<i></i><b></b>'; $('#gl').after(d); return d; })();
    ui.hidden = !e.split; ui.className = e.split ? `split-${e.split}` : '';
    let clip = '';
    if (e.split) {
      const r = e.paneRect(), W = e.canvas.clientWidth, H = e.canvas.clientHeight;
      clip = `inset(${r.y}px ${W - r.x - r.w}px ${H - r.y - r.h}px ${r.x}px)`;
      Object.assign(ui.querySelector('b').style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }
    for (const id of ['ref', 'guides']) { const c = document.getElementById(id); if (c) c.style.clipPath = clip; }
    this.drawGuides(); this.tracing?.draw(); this.nav?.draw();
  }

  togglePanel(id, show) {
    const p = $(`#${id}`), isCollapsed = p.classList.contains('collapsed') || p.classList.contains('closing'); // a close still animating counts as closed
    const collapse = show === undefined ? !isCollapsed : !show;
    if (collapse === isCollapsed) return;
    clearTimeout(p._t);
    if (collapse) {
      p.classList.add('closing');
      p._t = setTimeout(() => { p.classList.remove('closing'); p.classList.add('collapsed'); this.updateDock(); }, 220);
      if (id === 'brush-panel') { this.library.close(); this.library.closeSettings(); }
    } else {
      p.classList.remove('collapsed', 'closing'); p.classList.add('opening');
      p._t = setTimeout(() => p.classList.remove('opening'), 450);
      this.updateDock();
    }
  }

  updateDock() {
    const any = ['brush-panel', 'layers-panel', 'palette-panel'].some((x) => $(`#${x}`).classList.contains('collapsed'));
    $('#dock').hidden = !any;
    $$('#dock [data-expand]').forEach((b) => { b.hidden = !$(`#${b.dataset.expand}`).classList.contains('collapsed'); });
  }

  selectBrush(id) {
    if (this.tool === 'eraser') this.prefs.eraserId = id; else if (this.tool === 'smudge') this.prefs.smudgeId = id; else this.prefs.brushId = id;
    this.savePrefs(); this.renderBrushPanel(); this.syncSliders();
  }

  renderBrushPanel() {
    const brush = this.currentBrush(), cats = $('#brush-cats');
    cats.innerHTML = '';
    for (const c of allCategories()) {
      const b = document.createElement('button'); b.dataset.cat = c; b.classList.toggle('active', c === brush.cat);
      b.innerHTML = `<svg><use href="#${CAT_ICON[c] || 'c-import'}"/></svg>${c}`;
      b.onclick = () => { const first = brushesIn(c)[0]; if (first) this.selectBrush(first.id); else this.library.open(c); };
      cats.append(b);
    }
    const act = cats.querySelector('.active');
    if (act) cats.scrollTop = act.offsetTop - cats.clientHeight / 2 + act.offsetHeight / 2;
    this.renderChips();
    this.drawPreview();
  }

  renderChips() {
    const brush = this.currentBrush(), list = $('#brush-list');
    list.innerHTML = '';
    for (const b of brushesIn(brush.cat)) {
      const btn = document.createElement('button'); btn.classList.toggle('active', b.id === brush.id);
      const c = document.createElement('canvas'); c.width = 144; c.height = 44;
      btn.append(c, document.createTextNode(b.name));
      btn.onclick = () => (b.id === this.currentBrush().id ? this.library.openSettings(b.id) : this.selectBrush(b.id));
      list.append(btn);
      this.library?.paint(c, b);
    }
    const act = list.querySelector('.active');
    if (act) list.scrollLeft = act.offsetLeft - 8;
  }

  syncSliders() {
    const t = this.toolPrefs();
    for (const id of ['size', 'opacity', 'flow']) { this.sliders[id].v = null; this.sliders[id].set(t[id]); }
    this.drawPreview();
  }

  drawPreview() {
    if (this._pvPending) return;
    this._pvPending = true;
    requestAnimationFrame(() => {
      this._pvPending = false;
      const t = this.toolPrefs(), brush = this.currentBrush(), c = $('#stroke-preview');
      const px = Math.min(sliderToPx(brush, t.size) * 2, c.height * .45);
      this.engine.previewBrush(c, brush, Math.max(4, px), [.95, .95, .95], { opacity: t.opacity / 100, flow: t.flow / 100, dark: true });
    });
  }

  onColor() { $$('#recent-colors button')[0]?.style.setProperty('background', this.palette.hex); }

  setEyedrop(on) { this.eyedrop = on; $('#eyedropper').classList.toggle('active', on); if (on) toast('Tap the canvas to pick a color'); }

  savePrefs() { store.set('editorPrefs', this.prefs); }

  // ---------- layers panel ----------
  renderLayers() {
    const e = this.engine, d = e.doc, list = $('#layer-list'); if (!d) return;
    this.anim?.refresh();
    this.multi ||= new Set();
    for (const id of [...this.multi]) if (!e.layerById(id)) this.multi.delete(id);
    list.innerHTML = '';
    const groups = new Map(d.groups.map((x) => [x.id, x]));
    let lastGroup = null;
    for (let i = d.layers.length - 1; i >= 0; i--) {
      const l = d.layers[i], G = l.group && groups.get(l.group);
      if (G && G.id !== lastGroup) list.append(this.groupRow(G));
      lastGroup = G ? G.id : null;
      if (G?.collapsed) continue;
      const row = document.createElement('div');
      row.className = 'layer' + (i === d.active ? ' active' : '') + (l.clip && i > 0 ? ' clipped' : '') + (G ? ' in-group' : '') + (this.multi.has(l.id) ? ' multi' : '');
      row.dataset.index = i;
      const tags = [l.clip ? '↳' : '', `${Math.round(l.opacity * 100)}%`, BLEND_MODES[l.blend], l.alphaLock ? 'α' : '', l.locked ? '🔒' : '', l.reference ? 'Ref' : ''].filter(Boolean).join(' · ');
      row.innerHTML = `<button class="eye ${l.visible ? '' : 'off'}"><svg><use href="#${l.visible ? 'i-eye' : 'i-eye-off'}"/></svg></button>
        <canvas class="${l.mask && !l.editMask ? 'target' : ''}" data-layer="${l.id}"></canvas>
        ${l.mask ? `<canvas class="lmask ${l.editMask ? 'target' : ''}" data-mask="${l.id}" title="Mask"></canvas>` : ''}
        <div class="lname"><b>${esc(l.name)}</b><small>${tags}</small></div>
        <button class="lmenu" data-menu-anchor><svg><use href="#i-more"/></svg></button>`;
      row.querySelector('.eye').onclick = (ev) => { ev.stopPropagation(); e.setLayer(i, { visible: !l.visible }); };
      row.querySelector('.lmenu').onclick = (ev) => { ev.stopPropagation(); this.layerMenu(i, ev.currentTarget); };
      if (l.mask) {
        row.querySelector('canvas.lmask').onpointerup = (ev) => { ev.stopPropagation(); e.selectLayer(i); e.setMaskEditing(i, true); toast('Painting on mask: white shows, black hides', 1400); };
        row.querySelector('canvas[data-layer]').onpointerup = (ev) => { if (!l.editMask) return; ev.stopPropagation(); e.selectLayer(i); e.setMaskEditing(i, false); };
      }
      this.wireLayerDrag(row, i);
      list.append(row);
    }
    this.renderMultiBar();
    this.refreshThumbs(true);
  }

  groupRow(G) {
    const e = this.engine, row = document.createElement('div');
    row.className = 'lgroup' + (G.visible ? '' : ' off');
    row.innerHTML = `<button class="eye ${G.visible ? '' : 'off'}"><svg><use href="#${G.visible ? 'i-eye' : 'i-eye-off'}"/></svg></button>
      <button class="gtoggle">${G.collapsed ? '▸' : '▾'}</button><div class="lname"><b>${esc(G.name)}</b><small>Group · ${Math.round(G.opacity * 100)}%</small></div>
      <button class="lmenu" data-menu-anchor><svg><use href="#i-more"/></svg></button>`;
    row.querySelector('.eye').onclick = () => e.setGroup(G.id, { visible: !G.visible });
    row.querySelector('.gtoggle').onclick = () => e.setGroup(G.id, { collapsed: !G.collapsed }, false);
    row.querySelector('.lmenu').onclick = (ev) => this.groupMenu(G, ev.currentTarget);
    return row;
  }

  groupMenu(G, anchor) {
    const e = this.engine, idx = () => e.doc.layers.map((l, i) => (l.group === G.id ? i : -1)).filter((i) => i >= 0);
    let orig = G.opacity;
    showMenu($('#layer-menu'), [
      { header: G.name },
      { label: 'Opacity', range: { min: 0, max: 100, value: Math.round(G.opacity * 100), oninput: (v) => e.setGroup(G.id, { opacity: v / 100 }, false), onchange: (v) => { e.setGroup(G.id, { opacity: orig }, false); e.setGroup(G.id, { opacity: v / 100 }); orig = v / 100; } } },
      { label: 'Rename', action: async () => { const n = await promptText('Rename Group', G.name); if (n) e.setGroup(G.id, { name: n }); } },
      { label: 'Merge group', action: () => { const ix = idx(); if (ix.length > 1) e.mergeLayers(ix); else e.ungroup(G.id); } },
      { label: 'Ungroup', action: () => e.ungroup(G.id) },
      { sep: true },
      { label: 'Delete group', danger: true, action: () => e.deleteLayers(idx()) },
    ], anchor, 'left');
  }

  selectedIndices() { const d = this.engine.doc; return d.layers.map((l, i) => (this.multi.has(l.id) ? i : -1)).filter((i) => i >= 0); }

  renderMultiBar() {
    let bar = $('#multi-bar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'multi-bar'; bar.className = 'cs-actions multi-bar'; $('#layer-list').before(bar); }
    const n = this.multi.size; bar.hidden = !n; if (!n) return;
    bar.innerHTML = `<span>${n}</span><button data-m="group">Group</button><button data-m="merge">Merge</button><button data-m="hide">Hide</button><button data-m="delete">Delete</button><button data-m="none" aria-label="Clear selection">✕</button>`;
    const e = this.engine;
    bar.onclick = (ev) => {
      const k = ev.target.closest('[data-m]')?.dataset.m; if (!k) return;
      const ix = this.selectedIndices(); if (k !== 'none' && !ix.length) return;
      if (k === 'group') e.groupLayers(ix); else if (k === 'merge') { if (ix.length > 1) e.mergeLayers(ix); else toast('Select 2 or more layers'); }
      else if (k === 'hide') e.setLayers(ix, { visible: !ix.every((i) => !e.doc.layers[i].visible) ? false : true });
      else if (k === 'delete') e.deleteLayers(ix);
      this.multi.clear(); this.renderLayers();
    };
  }

  toggleMulti(i) {
    const l = this.engine.doc.layers[i]; if (!l) return;
    if (!this.multi.size) this.multi.add(this.engine.layer.id); // include the active layer, like Procreate
    this.multi.has(l.id) ? this.multi.delete(l.id) : this.multi.add(l.id);
    this.renderLayers();
  }

  wireLayerDrag(row, i) {
    let timer = 0, dragging = false, startY = 0, startX = 0, swiped = false, id = null;
    row.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('button')) return;
      startY = ev.clientY; startX = ev.clientX; swiped = false; id = ev.pointerId;
      timer = setTimeout(() => { dragging = true; row.classList.add('dragging'); row.setPointerCapture(id); }, 280);
    });
    row.addEventListener('pointermove', (ev) => {
      if (!dragging) {
        if (Math.abs(ev.clientY - startY) > 8 || Math.abs(ev.clientX - startX) > 8) clearTimeout(timer);
        if (!swiped && ev.clientX - startX > 46 && Math.abs(ev.clientY - startY) < 24) { swiped = true; this.toggleMulti(i); }
        return;
      }
      row.style.transform = `translateY(${ev.clientY - startY}px) scale(1.04)`;
    });
    const end = (ev) => {
      clearTimeout(timer);
      if (!dragging) { if (!swiped && ev.type === 'pointerup' && !ev.target.closest('button,canvas.lmask')) this.engine.selectLayer(i); return; }
      dragging = false; row.classList.remove('dragging'); row.style.transform = '';
      const h = row.offsetHeight + 6, steps = Math.round((ev.clientY - startY) / h);
      const to = Math.max(0, Math.min(this.engine.doc.layers.length - 1, i - steps)); // list is reversed
      if (to !== i) this.engine.moveLayer(i, to); else this.renderLayers();
    };
    row.addEventListener('pointerup', end); row.addEventListener('pointercancel', end);
  }

  refreshThumbs(all, ids) {
    clearTimeout(this._thumbT);
    this._thumbT = setTimeout(() => {
      const e = this.engine; if (!e.doc) return;
      for (const c of $$('#layer-list canvas')) {
        if (!all && ids && !ids.includes(c.dataset.layer)) continue;
        const l = e.layerById(c.dataset.layer); if (!l) continue;
        const img = e.layerImageData(l, 72);
        c.width = img.width; c.height = img.height; c.getContext('2d').putImageData(img, 0, 0);
      }
      for (const c of $$('#layer-list canvas[data-mask]')) {
        const l = e.layerById(c.dataset.mask); if (!l?.mask || (!all && ids && !ids.includes(l.id))) continue;
        const img = e.layerImageData(l, 72, 'mask'), x = c.getContext('2d');
        c.width = img.width; c.height = img.height; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
        const tmp = new OffscreenCanvas(img.width, img.height); tmp.getContext('2d').putImageData(img, 0, 0); x.drawImage(tmp, 0, 0);
      }
    }, all ? 0 : 120);
  }

  layerMenu(i, anchor) {
    const e = this.engine, l = e.doc.layers[i], n = e.doc.layers.length;
    let orig = l.opacity;
    showMenu($('#layer-menu'), [
      { header: l.name },
      { label: 'Opacity', range: { min: 0, max: 100, value: Math.round(l.opacity * 100), oninput: (v) => e.previewLayer(i, { opacity: v / 100 }), onchange: (v) => { e.previewLayer(i, { opacity: orig }); e.setLayer(i, { opacity: v / 100 }); orig = v / 100; } } },
      { label: `Blend: ${BLEND_MODES[l.blend]}`, action: () => this.blendMenu(i, anchor) },
      { sep: true },
      { label: 'Alpha Lock', check: !!l.alphaLock, action: () => e.setLayer(i, { alphaLock: !l.alphaLock }) },
      { label: 'Clipping Mask', check: !!l.clip, action: () => (i > 0 ? e.setLayer(i, { clip: !l.clip }) : toast('Needs a layer below')) },
      { label: 'Lock', check: !!l.locked, action: () => e.setLayer(i, { locked: !l.locked }) },
      { label: 'Smart Shade (light & shadow)…', action: () => import('./smartshade.js').then((m) => { this.engine.doc.active = i; return m.smartShade(this); }) },
      { label: 'Reference (fill uses this)', check: !!l.reference, action: () => { const on = !l.reference; e._structural('reference', () => e.doc.layers.forEach((x, k) => { x.reference = k === i && on; })); } },
      { sep: true },
      ...(l.mask ? [
        { label: l.editMask ? 'Paint on layer' : 'Paint on mask', action: () => { e.selectLayer(i); e.setMaskEditing(i, !l.editMask); } },
        { label: 'Invert mask', action: () => e.invertMask(i) },
        { label: 'Apply mask', action: () => e.applyMask(i) },
        { label: 'Delete mask', action: () => e.deleteMask(i) },
      ] : [{ label: e.sel ? 'Add mask from selection' : 'Add mask', action: () => { e.selectLayer(i); e.addMask(i); } }]),
      { label: 'Select (multi)', check: this.multi?.has(l.id), action: () => this.toggleMulti(i) },
      { label: l.group ? 'Remove from group' : 'Group', action: () => (l.group ? e.setLayer(i, { group: null }) : e.groupLayers([i])) },
      { sep: true },
      { label: 'Rename', action: () => this.renameLayer(i) },
      { label: 'Duplicate', action: () => e.duplicateLayer(i) },
      { label: 'Merge Down', action: () => (i > 0 ? e.mergeDown(i) : toast('Nothing below to merge into')) },
      { label: 'Move Up', action: () => e.moveLayer(i, Math.min(n - 1, i + 1)) },
      { label: 'Move Down', action: () => e.moveLayer(i, Math.max(0, i - 1)) },
      { label: 'Clear', action: () => e.clearLayer(i) },
      { sep: true },
      { label: 'Flatten all', action: () => e.flatten() },
      { label: 'Delete', danger: true, action: () => e.deleteLayer(i) },
    ], anchor, 'left');
  }

  blendMenu(i, anchor) {
    const e = this.engine, l = e.doc.layers[i];
    showMenu($('#layer-menu'), [{ header: 'Blend mode' }, ...BLEND_MODES.map((m, k) => ({ label: m[0].toUpperCase() + m.slice(1), check: l.blend === k, action: () => e.setLayer(i, { blend: k }) }))], anchor, 'left');
  }

  async renameLayer(i) {
    const l = this.engine.doc.layers[i];
    const name = await promptText('Rename Layer', l.name);
    if (name) this.engine.setLayer(i, { name });
  }

  // ---------- menus ----------
  moreMenu(anchor, place) {
    const e = this.engine;
    showMenu($('#more-menu'), [
      { label: 'Grayscale value check', check: e.gray, action: () => { e.gray = !e.gray; e.render(); toast(e.gray ? 'Grayscale on' : 'Grayscale off'); } },
      { label: 'Flip canvas horizontally', check: e.view.flip, action: () => { e.view.flip = !e.view.flip; e.viewChanged(); } },
      { label: 'Fit to screen', action: () => e.fitView() },
      { label: 'Reset rotation', action: () => { e.view.rot = 0; e.viewChanged(); } },
      { sep: true },
      { label: 'StreamLine', range: { min: 0, max: 100, value: Math.round(this.prefs.streamline * 100), oninput: (v) => { this.prefs.streamline = v / 100; }, onchange: () => this.savePrefs() } },
      { label: 'Color Studio…', action: () => this.studio.toggle() },
      { label: 'Tracing Studio…', action: () => this.tracing.toggle() },
      { label: `Symmetry: ${SYM_MODES[this.prefs.symmetry]}`, action: () => this.symmetryMenu(anchor) },
      { label: `Guides: ${GUIDE_TYPES[this.guide.type]}${this.prefs.rulers ? ' · rulers' : ''}`, action: () => this.guideMenu(anchor) },
      { label: 'Animation (frames + onion skin)', check: this.anim.cfg.on, action: () => this.anim.toggle() },
      { label: 'QuickShape (hold at stroke end)', check: this.prefs.quickShape, action: () => { this.prefs.quickShape = !this.prefs.quickShape; this.savePrefs(); } },
      { label: `Finger: ${fingerLabel(this.prefs.fingerTool)}`, action: () => this.fingerMenu(anchor) },
      { label: 'Calibrate pressure…', action: () => this.calibrate(false) },
      { label: 'Split canvas: side by side', check: e.split === 'v', action: () => this.toggleSplit(e.split === 'v' ? null : 'v') },
      { label: 'Split canvas: top & bottom', check: e.split === 'h', action: () => this.toggleSplit(e.split === 'h' ? null : 'h') },
      { label: 'Navigator', check: this.prefs.navigator, action: () => { this.prefs.navigator = !this.prefs.navigator; this.savePrefs(); this.applyUiPrefs(); } },
      { label: 'Brush cursor (hover)', check: this.prefs.brushCursor, action: () => { this.prefs.brushCursor = !this.prefs.brushCursor; this.savePrefs(); this.drawGuides(); } },
      { label: 'Left-handed layout', check: this.prefs.leftHanded, action: () => { this.prefs.leftHanded = !this.prefs.leftHanded; this.savePrefs(); this.applyUiPrefs(); } },
      { label: 'Focus mode (4-finger tap)', action: () => this.el.classList.add('ui-hidden') },
    ], anchor, place);
  }

  symmetryMenu(anchor) {
    const set = (v) => { this.prefs.symmetry = v; this.savePrefs(); this.drawGuides(); toast(`Symmetry: ${SYM_MODES[v]}`); };
    showMenu($('#more-menu'), [
      { header: 'Drawing guide' },
      ...Object.entries(SYM_MODES).map(([k, label]) => ({ label, check: this.prefs.symmetry === k, action: () => set(k) })),
      { label: 'Kaleidoscope segments', range: { min: 2, max: 16, format: String, value: this.prefs.symSegments, oninput: (v) => { this.prefs.symSegments = v; this.drawGuides(); }, onchange: () => this.savePrefs() } },
    ], anchor);
  }

  guideMenu(anchor) {
    const g = this.guide, save = () => this.scheduleSave(), redraw = () => this.drawGuides();
    const set = (t) => { g.type = t; if (!isPersp(t)) this.setGuideEdit(false); save(); redraw(); this.guideMenu(anchor); toast(`Guide: ${GUIDE_TYPES[t]}`, 900); };
    const sizeLabel = { grid: 'Grid size', iso: 'Grid size', bangla: 'Letter height (matra → base)' }[g.type];
    showMenu($('#more-menu'), [
      { header: 'Drawing guide' },
      ...Object.entries(GUIDE_TYPES).map(([k, label]) => ({ label, check: g.type === k, action: () => set(k) })),
      ...(g.type === 'off' ? [] : [
        { sep: true },
        ...(sizeLabel ? [{ label: sizeLabel, range: { min: 10, max: 600, value: g.size, format: (v) => `${Math.round(v)} px`, oninput: (v) => { g.size = Math.round(v); redraw(); }, onchange: save } }] : []),
        ...(isPersp(g.type) ? [
          { label: 'Line density', range: { min: 6, max: 72, value: g.density, format: (v) => String(Math.round(v)), oninput: (v) => { g.density = Math.round(v); redraw(); }, onchange: save } },
          { label: 'Edit vanishing points…', action: () => this.setGuideEdit(true) },
          { label: 'Reset vanishing points', action: () => { resetVps(g); save(); redraw(); } },
        ] : []),
        ...(g.type === 'bangla' ? [{ label: 'Slant', range: { min: -30, max: 30, value: g.slant, format: (v) => `${Math.round(v)}°`, oninput: (v) => { g.slant = Math.round(v); redraw(); }, onchange: save } }] : []),
        { label: 'Guide opacity', range: { min: 10, max: 100, value: Math.round(g.opacity * 100), oninput: (v) => { g.opacity = v / 100; redraw(); }, onchange: save } },
        { label: 'Drawing Assist (snap strokes)', check: g.assist, action: () => { g.assist = !g.assist; save(); toast(g.assist ? 'Drawing Assist on' : 'Drawing Assist off', 900); } },
      ]),
      { sep: true },
      { label: 'Rulers', check: this.prefs.rulers, action: () => { this.prefs.rulers = !this.prefs.rulers; this.savePrefs(); redraw(); } },
      { label: `Ruler units: ${this.prefs.rulerUnit}`, action: () => { const k = Object.keys(RULER_UNITS); this.prefs.rulerUnit = k[(k.indexOf(this.prefs.rulerUnit) + 1) % k.length]; this.savePrefs(); redraw(); this.guideMenu(anchor); } },
    ], anchor);
  }

  setGuideEdit(on) {
    this.guideEdit = !!on && isPersp(this.guide.type);
    $('#guide-bar').hidden = !this.guideEdit;
    if (this.guideEdit) { this.engine.view.zoom = Math.min(this.engine.view.zoom, this.engine.fitZoom() * .45); this.engine.view.x = this.engine.canvas.clientWidth / 2; this.engine.view.y = this.engine.canvas.clientHeight / 2; this.engine.view.rot = 0; this.engine.viewChanged(); }
    this.drawGuides();
  }

  drawGuides() {
    const c = $('#guides'); if (!c) return;
    this._gctx ||= c.getContext('2d');
    drawGuides(this._gctx, this.engine, this.prefs.symmetry, this.prefs.symSegments);
    if (this.engine.doc) {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      this._gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawGuide(this._gctx, this.engine, this.guide, { edit: this.guideEdit });
    }
    if (this.engine.doc && this.sel) {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      this._gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawSelectionOverlay(this._gctx, this.engine, this.sel, this.xf, this.selDraft);
      this.stamps?.drawOverlay(this._gctx);
      const cp = this.cursor;
      if (cp && this.prefs.brushCursor && ['brush', 'eraser', 'smudge'].includes(this.tool)) {
        const r = Math.max(2, this.strokeParams(this.tool).size * this.engine.view.zoom / 2), x = this._gctx;
        x.beginPath(); x.arc(cp.sx, cp.sy, r, 0, Math.PI * 2); x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,.45)'; x.stroke();
        x.lineWidth = 1.2; x.strokeStyle = 'rgba(255,255,255,.95)'; x.stroke();
      }
      if (this.prefs.rulers) {
        const tb = $('.topbar')?.getBoundingClientRect(), top = this.el.classList.contains('ui-hidden') || !tb ? 0 : Math.max(0, tb.bottom - c.getBoundingClientRect().top + 4);
        drawRulers(this._gctx, this.engine, this.prefs.rulerUnit, this.project?.dpi || 300, { top, cursor: this.cursor });
      }
    }
  }

  syncSelBar() {
    $$('#sel-bar [data-sel]').forEach((b) => b.classList.toggle('active', b.dataset.sel === this.selMode));
    $('#sel-bar').classList.toggle('wand', this.selMode === 'wand');
    $('#sel-bar [data-sel="wsample"]').textContent = this.prefs.wandSample === 'all' ? 'All layers' : 'Layer';
  }

  // Magic Wand: tap picks the region; dragging sideways changes the threshold live (like a slider).
  wandStart(d, pt) {
    const e = this.engine, img = this.prefs.wandSample === 'all' ? e.compositeImageData(false) : e.layerImageData(e.layer);
    this.wand = { px: img.data, x: d.x, y: d.y, sx: pt.sx, tol0: this.prefs.wandTol, tol: this.prefs.wandTol };
    this.wandRun();
  }
  wandMove(pt) {
    const w = this.wand; if (!w) return;
    const tol = Math.max(0, Math.min(255, Math.round(w.tol0 + (pt.sx - w.sx) / 2)));
    if (tol === w.tol) return;
    w.tol = tol; this.prefs.wandTol = tol;
    toast(`Threshold ${Math.round(tol / 2.55)}%`, 700);
    if (!w.raf) w.raf = setTimeout(() => { w.raf = 0; if (this.wand === w) this.wandRun(); }, 24);
  }
  wandRun() {
    const w = this.wand, d = this.engine.doc, r = wandMask(w.px, d.w, d.h, w.x, w.y, w.tol);
    if (r) this.sel.setMask(r.mask, r.box); else this.sel.clear();
    this.drawGuides();
  }

  autoSnapshot() {
    if (this._autoBusy || Date.now() - (this.lastAuto || 0) < 10 * 60e3) return;
    this.lastAuto = Date.now(); this._autoBusy = true;
    setTimeout(() => snapshots.save(this, 'Auto-save', { auto: true, imageDataToBlob }).catch((err) => console.warn('auto snapshot', err)).finally(() => { this._autoBusy = false; }), 1500);
  }

  async versionsDialog() {
    const list = await snapshots.list(this.project.id), urls = [];
    const thumb = (r) => { if (!r.thumb) return ''; const u = URL.createObjectURL(r.thumb); urls.push(u); return u; };
    const row = (r) => `<div class="ver-row" data-k="${r.key}"><img alt="" src="${thumb(r)}"><div class="ver-meta"><b>${esc(r.name)}</b><small>${new Date(r.t).toLocaleString()} · ${(r.size / 1048576).toFixed(1)} MB · ${r.layers} layers${r.auto ? ' · automatic' : ''}</small></div><button class="btn-secondary" data-a="restore">Restore</button><button class="btn-secondary" data-a="copy">Open copy</button><button class="ver-del" data-a="del" aria-label="Delete version">✕</button></div>`;
    const res = await modal(`<h2>Versions</h2><p>Full copies of this artwork, kept on this device (${SNAPSHOT_BACKEND}). An automatic version is also saved every 10 minutes while you draw (last 5 kept).</p>
      <button class="btn-primary" id="ver-save">Save current version</button>
      <div class="ver-list" data-scroll>${list.map(row).join('') || '<p style="color:#8E8E94">No versions yet.</p>'}</div>
      <div class="actions"><button class="btn-secondary" data-close>Close</button></div>`,
    (box, close) => {
      box.querySelector('#ver-save').onclick = () => close({ a: 'save' });
      box.querySelector('.ver-list').onclick = (ev) => { const b = ev.target.closest('[data-a]'); if (b) close({ a: b.dataset.a, rec: list.find((r) => r.key === b.closest('[data-k]').dataset.k) }); };
    });
    urls.forEach((u) => URL.revokeObjectURL(u));
    if (!res) return;
    try {
      if (res.a === 'save') {
        const n = await promptText('Version name', `Version ${list.filter((r) => !r.auto).length + 1}`); if (!n) return this.versionsDialog();
        toast('Saving version…', 4000); await snapshots.save(this, n, { imageDataToBlob }); toast(`Saved “${n}”`);
        return this.versionsDialog();
      }
      if (res.a === 'del') {
        const ok = await modal(`<h2>Delete version?</h2><p>“${esc(res.rec.name)}” will be permanently removed from this device. This can’t be undone.</p><div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" id="vd-ok">Delete</button></div>`, (box, close) => { box.querySelector('#vd-ok').onclick = () => close(true); });
        if (ok) await snapshots.remove(res.rec);
        return this.versionsDialog();
      }
      if (res.a === 'copy') {
        toast('Opening copy…'); const p = await snapshots.restore(res.rec, { asCopy: true });
        p.name = `${p.name} (${res.rec.name})`; await store.putProject(p); toast('Opened as a new project'); this.app.openProject(p.id);
        return;
      }
      if (res.a === 'restore') {
        toast('Restoring…', 5000);
        await snapshots.save(this, 'Before restore', { auto: true, imageDataToBlob });
        const id = this.project.id; await this.close(); await snapshots.restore(res.rec); await this.open(id);
        toast(`Restored “${res.rec.name}”`);
      }
    } catch (err) { console.error(err); toast(err.message || 'Version action failed'); }
  }

  fingerMenu(anchor) {
    const set = (v) => { this.prefs.fingerTool = v; this.savePrefs(); $('#finger-toggle').classList.toggle('on', v !== 'none'); toast(`Finger: ${fingerLabel(v)}`); };
    showMenu($('#more-menu'), [
      { header: 'Finger does…' },
      { label: 'Gestures only', check: this.prefs.fingerTool === 'none', action: () => set('none') },
      { label: 'Paint with brush', check: this.prefs.fingerTool === 'brush', action: () => set('brush') },
      { label: 'Erase', check: this.prefs.fingerTool === 'eraser', action: () => set('eraser') },
    ], anchor);
  }

  shareMenu(anchor) {
    showMenu($('#more-menu'), [
      { header: 'Export' },
      { label: 'PNG', action: () => this.export('image/png', 'png') },
      { label: 'JPG', action: () => this.export('image/jpeg', 'jpg') },
      { label: 'WebP', action: () => this.export('image/webp', 'webp') },
      { label: 'PSD (layers)', action: () => this.exportPsd() },
      { label: 'Instagram carousel…', action: () => this.carousel() },
      { label: 'Strova project (.strova)', action: () => this.exportStrova() },
      { label: `Watermark: ${this.prefs.watermark?.on ? 'on' : 'off'}…`, action: () => this.watermarkDialog() },
      { sep: true },
      { header: 'Timelapse video' },
      ...Object.keys(TIMELAPSE_FORMATS).map((f) => ({ label: `Timelapse ${f}`, action: () => this.exportTimelapse(f) })),
    ], anchor);
  }

  async exportTimelapse(format) {
    if (this._tlBusy) return;
    if (this.xf?.on) this.xf.commit();
    this._tlBusy = true;
    try {
      const strokes = await store.getStrokes(this.project.id);
      if (!strokes.length) { toast('No strokes recorded yet'); return; }
      let last = -1;
      const { blob, ext } = await renderTimelapse(this.engine, strokes, format, (p) => {
        const pc = Math.round(p * 100); if (pc !== last) { last = pc; toast(`Rendering timelapse… ${pc}%`, 1500); }
      });
      const name = `${(this.engine.doc.name || 'Strova').replace(/[^\w\- ]+/g, '')} timelapse ${format.replace(':', 'x')}.${ext}`;
      const file = new File([blob], name, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (err) { if (err.name === 'AbortError') return; } }
      download(blob, name); toast('Timelapse saved');
    } catch (err) { console.error(err); toast(err.message || 'Timelapse failed'); }
    finally { this._tlBusy = false; }
  }

  titleMenu(anchor) {
    const d = this.engine.doc;
    showMenu($('#title-menu'), [
      { header: `${d.w} × ${d.h} px · ${this.project.dpi || 300} DPI · ${d.layers.length}/${this.engine.maxLayers} layers` },
      { label: 'Canvas…', action: () => this.canvasMenu(anchor) },
      { label: 'Versions…', action: () => this.versionsDialog() },
      { label: 'Rename', action: async () => { const n = await promptText('Rename Project', d.name); if (n) { d.name = n; $('#doc-title').textContent = n; this.scheduleSave(0); } } },
      { label: 'Duplicate', action: async () => { await this.save(); const c = await this.app.projects.duplicate(this.project); if (c) toast(`Created “${c.name}” in your projects`); } },
      { label: 'Save As…', action: async () => { const n = await promptText('Save As', `${d.name} copy`); if (!n) return; await this.save(); const c = await this.app.projects.duplicate(this.project, n); if (c) this.app.openProject(c.id); } },
      { label: 'Export…', action: () => this.shareMenu($('#tb-share')) },
      { label: 'Export PNG', action: () => this.export('image/png', 'png') },
      { sep: true },
      { label: 'Back to Projects', action: () => this.app.showProjects() },
      { label: 'Delete Project…', danger: true, action: async () => { const p = this.project; await this.app.showProjects(); await this.app.projects.remove(p); } },
    ], anchor);
  }

  canvasMenu(anchor) {
    const e = this.engine, d = e.doc, bgIs = (a) => d.bg[3] === a;
    const setBg = (bg) => { const old = d.bg; e._structural('background', () => { d.bg = bg; }); const cmd = e.history.stack.at(-1); const u = cmd.undo, r = cmd.redo; cmd.undo = () => { d.bg = old; u(); }; cmd.redo = () => { d.bg = bg; r(); }; this.scheduleSave(0); };
    showMenu($('#title-menu'), [
      { header: 'Canvas' },
      { label: 'Resize (resample)…', action: () => this.canvasSize(false) },
      { label: 'Crop / extend…', action: () => this.canvasSize(true) },
      { label: 'Crop to selection', action: () => { if (!this.sel.active || (this.sel.inverted && !this.sel.path && !this.sel.mask)) return toast('Make a selection first'); e.cropTo(...this.sel.bounds()); this.sel.clear(); } },
      { label: 'Rotate 90° right', action: () => e.rotateCanvas(true) },
      { label: 'Rotate 90° left', action: () => e.rotateCanvas(false) },
      { label: 'Flip horizontal', action: () => e.flipCanvas(true) },
      { label: 'Flip vertical', action: () => e.flipCanvas(false) },
      { sep: true },
      { label: 'DPI…', action: async () => { const v = await promptText('DPI (for print)', String(this.project.dpi || 300)); const n = Math.round(+v); if (n >= 36 && n <= 1200) { this.project.dpi = n; this.scheduleSave(0); toast(`${n} DPI`); } } },
      { label: 'Background: white', check: bgIs(1) && d.bg.slice(0, 3).every((c) => c === 1), action: () => setBg([1, 1, 1, 1]) },
      { label: 'Background: current color', action: () => setBg([...this.palette.rgb, 1]) },
      { label: 'Background: transparent', check: bgIs(0), action: () => setBg([0, 0, 0, 0]) },
    ], anchor);
  }

  async canvasSize(anchor) {
    const e = this.engine, d = e.doc, maxSide = MAX_SIDE(this.app.maxTex);
    const r = await sizeDialog({ title: anchor ? 'Crop / extend canvas' : 'Resize canvas', w: d.w, h: d.h, maxSide, anchor });
    if (!r || (r.w === d.w && r.h === d.h)) return;
    if (d.layers.length > (await import('./engine.js')).maxLayersFor(r.w, r.h)) return toast('Too many layers for that size — merge some first');
    if (anchor) e.cropExtend(r.w, r.h, r.ax, r.ay); else e.resizeCanvas(r.w, r.h);
    toast(`${r.w} × ${r.h} px`);
  }

  applyUiPrefs() {
    this.el.classList.toggle('lefty', !!this.prefs.leftHanded);
    this.nav.toggle(!!this.prefs.navigator);
    this.panels?.apply();
  }

  baseName() { return (this.engine.doc.name || 'Strova').replace(/[^\w\- ]+/g, '').trim() || 'Strova'; }

  async shareFiles(files) {
    try { if (navigator.canShare?.({ files })) { await navigator.share({ files }); return true; } }
    catch (err) { if (err.name === 'AbortError') return true; }
    for (const f of files) download(f, f.name);
    toast(files.length > 1 ? `Saved ${files.length} files` : `Saved ${files[0].name}`);
    return true;
  }

  async export(type, ext) {
    toast('Exporting…');
    const r = await exportFlat(this.engine, type, this.project.dpi || 300, this.prefs.watermark);
    if (r.fallback) toast('This browser can’t write WebP — saved PNG instead', 2500);
    await this.shareFiles([new File([r.blob], `${this.baseName()}.${r.ext}`, { type: r.blob.type })]);
  }

  async exportPsd() {
    toast('Building PSD…', 4000);
    try {
      const blob = await exportPSD(this.engine, this.project.dpi || 300);
      await this.shareFiles([new File([blob], `${this.baseName()}.psd`, { type: 'image/vnd.adobe.photoshop' })]);
    } catch (err) { console.error(err); toast('PSD export failed'); }
  }

  async exportStrova() {
    toast('Packing project…');
    const blob = await exportProject(this, imageDataToBlob);
    await this.shareFiles([new File([blob], `${this.baseName()}.strova`, { type: 'application/zip' })]);
  }

  async carousel() {
    const r = await modal(`<h2>Instagram carousel</h2><p>Splits the artwork into seamless slides (1080 px wide). Upload them in order.</p>
      <label class="f">Slides</label><div class="seg z-seg" id="cr-n">${[2, 3, 4, 5, 6, 8, 10].map((n) => `<button data-v="${n}" class="${n === 3 ? 'active' : ''}">${n}</button>`).join('')}</div>
      <label class="f">Shape</label><div class="seg z-seg" id="cr-a"><button data-v="0.8" class="active">4:5 portrait</button><button data-v="1">1:1 square</button></div>
      <div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" id="cr-ok">Export</button></div>`,
    (box, close) => {
      let n = 3, a = .8;
      box.querySelectorAll('.z-seg').forEach((seg) => seg.onclick = (ev) => { const b = ev.target.closest('[data-v]'); if (!b) return; seg.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b)); if (seg.id === 'cr-n') n = +b.dataset.v; else a = +b.dataset.v; });
      box.querySelector('#cr-ok').onclick = () => close({ n, a });
    });
    if (!r) return;
    toast('Cutting slides…');
    const blobs = await carouselSlides(this.engine, r.n, r.a, this.prefs.watermark);
    await this.shareFiles(blobs.map((b, i) => new File([b], `${this.baseName()} ${i + 1} of ${r.n}.jpg`, { type: 'image/jpeg' })));
  }

  async watermarkDialog() {
    const wm = { on: false, text: '', pos: 'br', opacity: .6, size: .035, ...this.prefs.watermark };
    const r = await modal(`<h2>Auto watermark</h2><p>Added to PNG, JPG, WebP and carousel exports (never to the canvas or PSD).</p>
      <label class="z-lock"><input type="checkbox" id="wm-on" ${wm.on ? 'checked' : ''}> Watermark on</label>
      <label class="f">Text</label><input id="wm-text" maxlength="40" placeholder="@yourname" value="${(wm.text || '').replace(/"/g, '&quot;')}">
      <label class="f">Corner</label><div class="seg z-seg" id="wm-pos">${[['tl', 'Top left'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['br', 'Bottom right']].map(([k, t]) => `<button data-v="${k}" class="${wm.pos === k ? 'active' : ''}">${t}</button>`).join('')}</div>
      <label class="f">Opacity</label><div class="seg z-seg" id="wm-op">${[.3, .5, .7, 1].map((v) => `<button data-v="${v}" class="${Math.abs(wm.opacity - v) < .06 ? 'active' : ''}">${v * 100}%</button>`).join('')}</div>
      <label class="f">Size</label><div class="seg z-seg" id="wm-sz">${[[.025, 'Small'], [.035, 'Medium'], [.055, 'Large']].map(([v, t]) => `<button data-v="${v}" class="${Math.abs(wm.size - v) < .004 ? 'active' : ''}">${t}</button>`).join('')}</div>
      <div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" id="wm-ok">Save</button></div>`,
    (box, close) => {
      box.querySelectorAll('.z-seg').forEach((seg) => seg.onclick = (ev) => { const b = ev.target.closest('[data-v]'); if (!b) return; seg.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b)); const k = { 'wm-pos': 'pos', 'wm-op': 'opacity', 'wm-sz': 'size' }[seg.id]; wm[k] = k === 'pos' ? b.dataset.v : +b.dataset.v; });
      box.querySelector('#wm-ok').onclick = () => close({ ...wm, on: box.querySelector('#wm-on').checked, text: box.querySelector('#wm-text').value.trim() });
    });
    if (!r) return;
    this.prefs.watermark = r; this.savePrefs(); toast(r.on && r.text ? `Watermark “${r.text}” on` : 'Watermark off');
  }

  // ---------- text ----------
  async addText(at) {
    const res = await modal(`<h2>Add Text</h2><p>Type in any script — Latin or বাংলা.</p>
      <textarea id="t-text" placeholder="Your text"></textarea>
      <label class="f">Size (px)</label><input type="number" id="t-size" value="${Math.round(this.engine.doc.h / 12)}">
      <div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" id="t-ok">Add</button></div>`,
    (box, close) => { box.querySelector('#t-text').focus(); box.querySelector('#t-ok').onclick = () => close({ text: box.querySelector('#t-text').value, size: +box.querySelector('#t-size').value || 64 }); });
    if (!res?.text?.trim()) return;
    const d = this.engine.doc, c = document.createElement('canvas'); c.width = d.w; c.height = d.h;
    const x = c.getContext('2d');
    x.fillStyle = this.palette.hex; x.textBaseline = 'top';
    x.font = `700 ${res.size}px -apple-system, "SF Pro Display", "Noto Sans Bengali", "Kohinoor Bangla", system-ui, sans-serif`;
    res.text.split('\n').forEach((line, k) => x.fillText(line, at.x, at.y + k * res.size * 1.25));
    this.engine.addImageLayer(c, res.text.slice(0, 18));
  }

  // ---------- pressure calibration ----------
  async calibrate(firstRun) {
    const samples = [];
    const result = await modal(`<h2>Pressure calibration</h2>
      <p>Draw a few strokes with your natural pressure, from light to firm.</p>
      <canvas class="calib-pad" id="calib" width="960" height="440"></canvas>
      <div class="calib-meter"><i id="calib-meter"></i></div>
      <div class="actions"><button class="btn-secondary" data-close="skip">${firstRun ? 'Skip' : 'Cancel'}</button><button class="btn-primary" id="calib-ok">Save</button></div>`,
    (box, close) => {
      box.dataset.sticky = '1';
      const c = box.querySelector('#calib'), x = c.getContext('2d'), meter = box.querySelector('#calib-meter');
      let last = null;
      c.addEventListener('pointerdown', (ev) => { c.setPointerCapture(ev.pointerId); last = null; });
      c.addEventListener('pointermove', (ev) => {
        if (!ev.buttons && ev.pointerType !== 'pen') return;
        if (ev.pointerType === 'pen' && ev.pressure === 0) return;
        const r = c.getBoundingClientRect(), k = c.width / r.width;
        for (const p of (ev.getCoalescedEvents?.() || [ev])) {
          const px = (p.clientX - r.left) * k, py = (p.clientY - r.top) * k, pr = p.pressure || .5;
          samples.push(pr); meter.style.width = `${Math.min(100, samples.length / 3)}%`;
          if (last) { x.lineCap = 'round'; x.strokeStyle = '#111'; x.lineWidth = 1 + pr * 14; x.beginPath(); x.moveTo(last[0], last[1]); x.lineTo(px, py); x.stroke(); }
          last = [px, py];
        }
      });
      c.addEventListener('pointerup', () => { last = null; });
      box.querySelector('#calib-ok').onclick = () => close('ok');
    });
    if (result !== 'ok' || samples.length < 30) {
      if (firstRun) await store.set('calibration', { gamma: 1, max: 1, skipped: true });
      return;
    }
    const s = samples.slice().sort((a, b) => a - b);
    const max = Math.max(.3, s[Math.floor(s.length * .97)]), med = s[Math.floor(s.length / 2)] / max;
    const gamma = Math.max(.45, Math.min(2.2, Math.log(.5) / Math.log(Math.max(.05, Math.min(.95, med)))));
    const cal = { gamma, max, at: Date.now() };
    await store.set('calibration', cal); setPressureCalibration(cal);
    toast('Pressure calibrated');
  }
}

function fingerLabel(v) { return { none: 'Gestures only', brush: 'Paint', eraser: 'Erase' }[v] || v; }

function shapePoints(kind, a, b) {
  const pts = [], N = 96, P = 1;
  const push = (x, y) => pts.push({ x, y, p: P, alt: Math.PI / 2, az: 0 });
  if (kind === 'line') { for (let i = 0; i <= N; i++) push(a.x + (b.x - a.x) * i / N, a.y + (b.y - a.y) * i / N); }
  else if (kind === 'rect') { const c = [[a.x, a.y], [b.x, a.y], [b.x, b.y], [a.x, b.y], [a.x, a.y]]; for (let s = 0; s < 4; s++) for (let i = 0; i <= 24; i++) push(c[s][0] + (c[s + 1][0] - c[s][0]) * i / 24, c[s][1] + (c[s + 1][1] - c[s][1]) * i / 24); }
  else { const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2; for (let i = 0; i <= N * 2; i++) { const t = i / (N * 2) * Math.PI * 2; push(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry); } }
  return pts;
}

export function promptText(title, value = '') {
  return modal(`<h2>${esc(title)}</h2><input type="text" id="pt-in" value="${esc(value)}">
    <div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" id="pt-ok">Save</button></div>`,
  (box, close) => {
    const inp = box.querySelector('#pt-in'); inp.focus(); inp.select();
    const ok = () => close(inp.value.trim() || null);
    box.querySelector('#pt-ok').onclick = ok; inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
  });
}

// PNG/JPEG encoding off the main thread (OffscreenCanvas worker) so drawing stays smooth
// while autosave runs; falls back to a regular canvas where unsupported.
let worker = null, jobs = 0;
const pending = new Map();
function getWorker() {
  if (worker !== null) return worker;
  try {
    if (typeof OffscreenCanvas === 'undefined') throw new Error('no OffscreenCanvas');
    worker = new Worker(new URL('./encoder.worker.js', import.meta.url));
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id); pending.delete(e.data.id);
      if (p) { if (e.data.blob) p.res(e.data.blob); else p.rej(new Error(e.data.error)); }
    };
    worker.onerror = () => { worker = false; for (const p of pending.values()) p.rej(new Error('worker failed')); pending.clear(); };
  } catch { worker = false; }
  return worker;
}

function canvasEncode(img, type, q) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  c.getContext('2d').putImageData(img, 0, 0);
  return new Promise((r) => c.toBlob(r, type, q));
}

export async function imageDataToBlob(img, type, q) {
  const w = getWorker();
  if (!w) return canvasEncode(img, type, q);
  const copy = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height); // keep a fallback copy
  const id = ++jobs, buf = img.data.buffer;
  try {
    return await new Promise((res, rej) => { pending.set(id, { res, rej }); w.postMessage({ id, w: img.width, h: img.height, buf, type, q }, [buf]); });
  } catch { return canvasEncode(copy, type, q); }
}
