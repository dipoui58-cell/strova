// Strova 3D Studio — Cut tool: real wall openings (rectangular and round), doors/windows/glass inserted into them,
// and wall splitting. Openings are true Boolean cuts (csg.js): new faces, reveals and all, so they export to SketchUp.
// Walls drawn in Strova (Wall/Box shapes) keep their openings editable: drag to move, change sizes in the panel, delete.
// Imported or pushed/pulled geometry is cut for good (Undo brings it back).
import * as THREE from '../../vendor/three/three.module.js';
import { toast, esc } from '../ui.js';
import { SHAPES, boxUV, soup, newGid } from './geom.js';
import { PRESET } from './presets.js';
import { cutter, cutGeometry, xform, splitByPlane } from './csg.js';

const V = (a) => new THREE.Vector3().fromArray(a);
const TYPES = { door: { kind: 'rect', w: .9, h: 2.1, sill: 0, name: 'Door' }, window: { kind: 'rect', w: 1.2, h: 1.2, sill: .9, name: 'Window' }, circle: { kind: 'circle', w: .8, h: .8, sill: 1.1, name: 'Round' }, custom: { kind: 'rect', w: 1, h: 1, sill: null, name: 'Custom' } };
const FILLS = [['none', 'Nothing (just the opening)'], ['door-single', 'Door'], ['win-casement', 'Window'], ['glass-pane', 'Glass pane'], ['glass-door-frameless', 'Frameless glass door'], ['glass-door-double', 'Frameless double glass door'], ['door-sliding', 'Sliding glass door'], ['glass-sliding', 'Frameless sliding door'], ['glass-storefront', 'Glass storefront'], ['win-round', 'Round window']];
const AUTOFILL = { door: 'door-single', window: 'win-casement', circle: 'win-round', custom: 'none' };
const meshes = (st, o) => st.parts(o).filter((p) => p.isMesh);
function extent(st, o, dir) { // [min, max] of the object's parts along a local direction
  let mn = Infinity, mx = -Infinity; const b = new THREE.Box3(), q = new THREE.Vector3();
  for (const p of meshes(st, o)) { p.geometry.computeBoundingBox(); b.copy(p.geometry.boundingBox).applyMatrix4(p.matrix); for (let i = 0; i < 8; i++) { q.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z); const d = q.dot(dir); mn = Math.min(mn, d); mx = Math.max(mx, d); } }
  return [mn, mx];
}

export function installCut(C) {
  const P = C.prototype, wrap = (name, fn) => { const orig = P[name]; P[name] = function (...a) { return fn.call(this, orig, ...a); }; };
  Object.assign(P, {
    initCut() {
      this.cutOpts = { type: 'door', w: .9, h: 2.1, sill: 0, fill: 'door-single', mode: 'cut' };
      this.el.insertAdjacentHTML('beforeend', `<div class="s3-wallopts s3-cutopts" hidden><b>Cut</b>
        <div class="s3-seg" data-seg="mode"><button data-v="cut" class="on">Cut opening</button><button data-v="split">Split wall</button></div>
        <div class="s3-seg" data-seg="type">${Object.entries(TYPES).map(([k, t]) => `<button data-v="${k}"${k === 'door' ? ' class="on"' : ''}>${t.name}</button>`).join('')}</div>
        <label>Width <input type="number" step=".05" min=".05" max="30" data-c="w"> m</label>
        <label>Height <input type="number" step=".05" min=".05" max="30" data-c="h"> m</label>
        <label>From floor <input type="number" step=".05" min="0" max="30" data-c="sill"> m</label>
        <label data-only="sel">From left <input type="number" step=".05" min="0" max="100" data-c="left"> m</label>
        <label>Insert <select data-c="fill">${FILLS.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select></label>
        <span class="s3-cutinfo"></span><button data-c="del" hidden>Delete opening</button><button data-c="new" hidden>New opening</button><button class="btn-primary" data-c="done">Done</button></div>`);
      const box = this.q('.s3-cutopts');
      box.addEventListener('click', (e) => {
        const sb = e.target.closest('.s3-seg button'), k = e.target.closest('[data-c]')?.dataset.c;
        if (sb) { const seg = sb.parentElement.dataset.seg, v = sb.dataset.v; if (seg === 'mode') this.cutOpts.mode = v; else { this.cutSel = null; Object.assign(this.cutOpts, { type: v, w: TYPES[v].w, h: TYPES[v].h, sill: TYPES[v].sill ?? 1, fill: AUTOFILL[v] }); } this.syncCut(); return; }
        if (k === 'done') this.setTool('select');
        if (k === 'new') { this.cutSel = null; this.syncCut(); }
        if (k === 'del') this.deleteOpening();
      });
      const edit = (e, final) => { const k = e.target.dataset.c; if (!k) return; const v = k === 'fill' ? e.target.value : parseFloat(e.target.value); if (k !== 'fill' && !(v >= 0)) return; this.cutEdit(k, v, final); };
      box.addEventListener('input', (e) => edit(e, false)); box.addEventListener('change', (e) => edit(e, true));
    },
    // ------------------------------------------------------------ geometry
    isParam(o) { return o.userData.kind === 'shape' && !!SHAPES[o.userData.shape?.type]; },
    // the face frame under a tap: object, local point, outward normal n, up v, across u, and the wall thickness
    cutFrame(h) {
      const mesh = h.object, o = mesh.parent?.userData.obj ? mesh.parent : this.ownerOf(mesh); if (!o || !h.face) return null;
      o.updateMatrixWorld(true); const inv = o.matrixWorld.clone().invert(), s = o.getWorldScale(new THREE.Vector3()).x || 1;
      const nW = h.face.normal.clone().transformDirection(mesh.matrixWorld); if (nW.dot(this.ray.ray.direction) > 0) nW.negate();
      const rc = new THREE.Raycaster(h.point.clone().addScaledVector(nW, -1e-3), nW.clone().negate(), 0, 1);
      const back = rc.intersectObjects(meshes(this, o), false).find((x) => x.distance > 2e-3), t = back ? (back.distance + 1e-3) / s : 0;
      const n = nW.clone().transformDirection(inv);
      let v = new THREE.Vector3(0, 1, 0).transformDirection(inv); v.addScaledVector(n, -v.dot(n)); if (v.length() < .3) { v = new THREE.Vector3(0, 0, -1).transformDirection(inv); v.addScaledVector(n, -v.dot(n)); } v.normalize();
      return { o, p: h.point.clone().applyMatrix4(inv), n, v, u: new THREE.Vector3().crossVectors(v, n).normalize(), t, solid: t > .003 && t < .8 };
    },
    newOpening(F) {
      const O = this.cutOpts, T = TYPES[O.type], w = O.w, h = T.kind === 'circle' ? w : O.h, step = this.settings.snap ? .05 : 0;
      const [mnU, mxU] = extent(this, F.o, F.u), [mnV] = extent(this, F.o, F.v);
      let a = F.p.dot(F.u); if (step) a = Math.round(a / step) * step;
      if (Math.abs(a - (mnU + mxU) / 2) < .08) a = (mnU + mxU) / 2; // snap to the wall's centre
      if (mxU - mnU > w + .06) a = Math.max(mnU + w / 2 + .03, Math.min(mxU - w / 2 - .03, a));
      let b = T.sill == null ? F.p.dot(F.v) : mnV + O.sill + h / 2; if (step && T.sill == null) b = Math.round(b / step) * step;
      const c = F.p.clone().addScaledVector(F.u, a - F.p.dot(F.u)).addScaledVector(F.v, b - F.p.dot(F.v)).addScaledVector(F.n, F.solid ? -F.t / 2 : 0);
      return { id: newGid(), type: O.type, kind: T.kind, w, h, c: c.toArray(), n: F.n.toArray(), v: F.v.toArray(), depth: F.solid ? F.t + .04 : .03, solid: F.solid, floor: T.sill === 0 || (T.sill != null && O.sill < .005), fill: O.fill !== 'none' ? { preset: O.fill } : null };
    },
    opCutter(op, m = null) {
      const v = V(op.v), n = V(op.n), u = new THREE.Vector3().crossVectors(v, n); let c = V(op.c), h = op.h;
      if (op.floor && op.kind === 'rect') { h += .06; c = c.addScaledVector(v, -.03); }
      const ps = cutter({ kind: op.kind, w: op.w, h }, c, u, v, n, op.depth); return m ? xform(ps, m) : ps;
    },
    // Strova shapes: rebuild from parameters, then cut every opening (stays editable). temp = during a drag
    recut(o, temp = false) {
      const sh = o.userData.shape, part = meshes(this, o)[0]; if (!part) return;
      let g = SHAPES[sh.type].make(sh.p); g.computeBoundingBox();
      const bb = g.boundingBox, cs = []; for (let i = 0; i < 8; i++) cs.push(new THREE.Vector3(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z));
      o.userData.openings = (o.userData.openings || []).map((op) => {
        if (op.baked) return op; const n = V(op.n), d = cs.map((q) => q.dot(n)), mn = Math.min(...d), mx = Math.max(...d), c = V(op.c);
        const fixed = { ...op, c: c.addScaledVector(n, (mn + mx) / 2 - c.dot(n)).toArray(), depth: mx - mn + .04, solid: true };
        const out = cutGeometry(g, this.opCutter(fixed, part.matrix.equals(new THREE.Matrix4()) ? null : part.matrix.clone().invert()), true); if (out) g = boxUV(soup(out));
        return fixed;
      });
      g.userData.uvMetres = true;
      if (temp) { if (part.userData.tempGeo) part.geometry.dispose(); part.userData.tempGeo = true; part.geometry = g; }
      else { part.userData.tempGeo = false; part.geometry = g; part.userData.gid = this.regGeo(g); }
      o.userData.def = newGid(); this.needs = this.shadowDirty = true;
    },
    // imported / solid geometry: cut once, for good
    bakeCut(o, op) {
      let changed = false;
      for (const p of meshes(this, o)) {
        const inv = p.matrix.clone().invert(), out = cutGeometry(p.geometry, this.opCutter(op, inv), op.solid); if (!out) continue;
        const metres = p.geometry.userData.uvMetres, g = metres ? boxUV(soup(out)) : out; if (metres) g.userData.uvMetres = true;
        p.geometry = g; p.userData.gid = this.regGeo(g); p.material = this.mats.get(p.userData.mat, !!g.userData.back); changed = true;
      }
      if (changed) { o.userData.def = newGid(); if (o.userData.kind !== 'solid' && o.userData.kind !== 'group') o.userData.kind = 'solid'; }
      return changed;
    },
    // a door / window / glass object sitting in the opening, as a child of the wall so it moves with it
    placeFill(o, op, rebuild = true) {
      const old = this.objChildren(o).find((c) => c.userData.openingOf === op.id);
      if (!op.fill?.preset) { if (old) o.remove(old); return; }
      let f = old;
      if (rebuild || !old) {
        const def = PRESET.get(op.fill.preset); if (!def) return; const p = {};
        for (const k of Object.keys(def.p)) { if (k === 'w') p.w = op.w; else if (k === 'h') p.h = op.kind === 'circle' ? op.w : op.h; else if (k === 'd') p.d = Math.max(.04, op.depth - .04); else if (k === 'e') p.e = 0; }
        f = this.presetObject(op.fill.preset, p); f.userData.openingOf = op.id; if (old) o.remove(old); o.add(f);
      }
      const v = V(op.v), n = V(op.n), u = new THREE.Vector3().crossVectors(v, n);
      f.position.copy(V(op.c).addScaledVector(v, -(op.kind === 'circle' ? op.w : op.h) / 2)); f.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
    },
    cutAt(F) {
      const o = F.o; if (o.userData.locked) return toast('This object is locked');
      const op = this.newOpening(F), param = this.isParam(o);
      try {
        if (param) { o.userData.openings = [...(o.userData.openings || []), op]; this.recut(o); }
        else { op.baked = true; if (!this.bakeCut(o, op)) return toast('Nothing to cut here'); o.userData.openings = [...(o.userData.openings || []), op]; }
      } catch (e) { console.error(e); o.userData.openings = (o.userData.openings || []).filter((x) => x.id !== op.id); if (param) this.recut(o); return toast(e.message === 'too-big' ? 'This model is too detailed to cut here. Try a simpler wall.' : 'Could not cut this shape'); }
      this.placeFill(o, op); this.cutSel = { id: o.userData.id, op: op.id };
      this.updateSelBoxes(); this.applySettings(); this.commit(); this.syncCut();
      toast(`${op.kind === 'circle' ? `Round opening ⌀ ${this.fmt(op.w)}` : `Opening ${this.fmt(op.w)} × ${this.fmt(op.h)}`} cut${param ? ' — drag it to move' : ''}`);
    },
    // ------------------------------------------------------------ split
    splitAt(F) {
      const o = F.o; if (o.userData.locked) return toast('This object is locked');
      const step = this.settings.snap ? .05 : 0; let a = F.p.dot(F.u); if (step) a = Math.round(a / step) * step;
      const [mn, mx] = extent(this, o, F.u); if (a < mn + .05 || a > mx - .05) return toast('Tap further from the end of the wall');
      const ops = o.userData.openings || [];
      if (ops.some((op) => { const c = V(op.c).dot(F.u); return Math.abs(c - a) < op.w / 2 + .01; })) return toast('That point is inside an opening. Split beside it.');
      const parent = o.parent, sh = o.userData.shape, axisX = this.isParam(o) && sh.type === 'wall' && Math.abs(F.u.x) > .999;
      if (axisX) { // a Strova wall: two editable walls, openings and inserts go with their side
        const sg = Math.sign(F.u.x), x = a * sg, w = sh.p.w, mat = meshes(this, o)[0]?.userData.mat || 'c-white', mk = (x0, x1) => {
          const wall = this.shapeObject('wall', { ...sh.p, w: x1 - x0 }, mat); wall.name = o.name; if (o.userData.tag) wall.userData.tag = o.userData.tag;
          wall.matrix.copy(o.matrix).multiply(new THREE.Matrix4().makeTranslation((x0 + x1) / 2, 0, 0)); wall.matrix.decompose(wall.position, wall.quaternion, wall.scale);
          const mine = ops.filter((op) => { const cx = op.c[0]; return cx > x0 && cx < x1; }).map((op) => ({ ...op, c: [op.c[0] - (x0 + x1) / 2, op.c[1], op.c[2]] }));
          wall.userData.openings = mine; this.recut(wall); mine.forEach((op) => this.placeFill(wall, op)); return wall;
        };
        o.updateMatrix(); const A = mk(-w / 2, x), B = mk(x, w / 2); parent.remove(o); parent.add(A, B); this.select([A, B], true);
      } else {
        const keepW = new THREE.Vector3(), solid = F.solid, bParts = [];
        for (const p of meshes(this, o)) {
          const inv = p.matrix.clone().invert(), keep = xform(cutter({ kind: 'rect', w: 400, h: 400 }, F.p.clone().addScaledVector(F.u, -200), F.v, F.n, F.u, 400), inv);
          const pn = F.u.clone().transformDirection(inv), pp = F.p.clone().applyMatrix4(inv); keepW.copy(pn);
          const [ga, gb] = splitByPlane(p.geometry, pn.toArray(), pn.dot(pp), keep, solid);
          const fin = (g) => { if (p.geometry.userData.uvMetres) { const q = boxUV(soup(g)); q.userData.uvMetres = true; return q; } return g; };
          if (gb) bParts.push({ gid: this.regGeo(fin(gb)), mat: p.userData.mat, name: p.name, m: p.matrix.equals(new THREE.Matrix4()) ? null : p.matrix.toArray() });
          if (ga) { const g = fin(ga); p.geometry = g; p.userData.gid = this.regGeo(g); p.material = this.mats.get(p.userData.mat, !!g.userData.back); } else o.remove(p);
        }
        if (!bParts.length || !meshes(this, o).length) return toast('Nothing to split there');
        const B = this.makeObject({ name: `${o.name} (2)`, kind: 'solid', parts: bParts });
        B.matrix.copy(o.matrix); B.matrix.decompose(B.position, B.quaternion, B.scale); if (o.userData.tag) B.userData.tag = o.userData.tag;
        o.userData.kind = 'solid'; o.userData.def = newGid(); o.userData.openings = []; parent.add(B); this.select([o, B], true);
      }
      this.updateSelBoxes(); this.applySettings(); this.commit(); toast('Wall split in two');
    },
    // ------------------------------------------------------------ picking, dragging, editing
    findOpening() { // { o, op } for the current selection (the object may have been rebuilt by undo)
      if (!this.cutSel) return null; let o = null; this.world.traverse((x) => { if (x.userData.obj && x.userData.id === this.cutSel.id) o = x; });
      const op = o?.userData.openings?.find((x) => x.id === this.cutSel.op); return op ? { o, op } : null;
    },
    openingAt(e) {
      this.ray.setFromCamera(this.ndc(e), this.camera); let best = null;
      this.world.traverse((o) => {
        if (!o.userData.obj || !o.userData.openings?.length || !o.visible) return;
        o.updateMatrixWorld(true); const r = this.ray.ray.clone().applyMatrix4(o.matrixWorld.clone().invert()), q = new THREE.Vector3();
        for (const op of o.userData.openings) {
          const n = V(op.n), c = V(op.c); if (!r.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, c), q)) continue;
          const v = V(op.v), u = new THREE.Vector3().crossVectors(v, n), du = q.clone().sub(c).dot(u), dv = q.clone().sub(c).dot(v);
          const inside = op.kind === 'circle' ? Math.hypot(du, dv) < op.w / 2 : Math.abs(du) < op.w / 2 && Math.abs(dv) < op.h / 2;
          const d = r.origin.distanceTo(q); if (inside && (!best || d < best.d)) best = { o, op, d };
        }
      });
      return best;
    },
    replaceOp(o, op) { o.userData.openings = o.userData.openings.map((x) => (x.id === op.id ? op : x)); return op; },
    cutEdit(k, v, final) {
      const sel = this.findOpening();
      if (!sel) { if (k === 'sill' && TYPES[this.cutOpts.type].sill == null) return; this.cutOpts[k] = v; return; }
      const { o, op } = sel; if (op.baked && k !== 'fill') { this.syncCut(); return toast('Openings in imported models are fixed. Undo, then cut again.'); }
      const vv = V(op.v), u = new THREE.Vector3().crossVectors(vv, V(op.n)), [mnV] = extent(this, o, vv), [mnU] = extent(this, o, u); let c = V(op.c), nop = { ...op };
      const bottom = c.dot(vv) - op.h / 2;
      if (k === 'w') { nop.w = Math.max(.05, v); if (op.kind === 'circle') { nop.h = nop.w; } }
      if (k === 'h' && op.kind !== 'circle') { nop.h = Math.max(.05, v); c.addScaledVector(vv, (nop.h - op.h) / 2); }
      if (k === 'sill') { c.addScaledVector(vv, mnV + v - bottom); nop.floor = v < .005 && op.kind === 'rect'; }
      if (k === 'left') c.addScaledVector(u, mnU + v - (c.dot(u) - op.w / 2));
      if (k === 'fill') nop.fill = v === 'none' ? null : { preset: v };
      nop.c = c.toArray(); this.replaceOp(o, nop);
      if (!op.baked) this.recut(o, !final);
      this.placeFill(o, nop, final || k === 'fill');
      if (final) { this.updateSelBoxes(); this.commit(); this.syncCut(); }
    },
    deleteOpening() {
      const sel = this.findOpening(); if (!sel) return; const { o, op } = sel;
      if (op.baked) return toast('Openings in imported models are fixed. Use Undo to bring the wall back.');
      o.userData.openings = o.userData.openings.filter((x) => x.id !== op.id); this.placeFill(o, { ...op, fill: null });
      this.recut(o); this.cutSel = null; this.updateSelBoxes(); this.commit(); this.syncCut(); toast('Opening deleted');
    },
    syncCut() {
      const box = this.q('.s3-cutopts'); if (!box) return; const O = this.cutOpts, sel = O.mode === 'split' ? null : this.findOpening(), info = box.querySelector('.s3-cutinfo');
      box.querySelectorAll('[data-seg="mode"] button').forEach((b) => b.classList.toggle('on', b.dataset.v === O.mode));
      box.querySelectorAll('[data-seg="type"] button').forEach((b) => b.classList.toggle('on', b.dataset.v === (sel ? sel.op.type : O.type)));
      const split = O.mode === 'split'; box.querySelectorAll('[data-seg="type"], label').forEach((l) => { l.hidden = split; });
      const set = (k, v) => { const i = box.querySelector(`[data-c="${k}"]`); if (i && document.activeElement !== i) i.value = typeof v === 'number' ? +v.toFixed(3) : v; };
      if (sel) {
        const { o, op } = sel, vv = V(op.v), u = new THREE.Vector3().crossVectors(vv, V(op.n)), [mnV] = extent(this, o, vv), [mnU] = extent(this, o, u), c = V(op.c);
        set('w', op.w); set('h', op.kind === 'circle' ? op.w : op.h); set('sill', Math.max(0, c.dot(vv) - op.h / 2 - mnV)); set('left', Math.max(0, c.dot(u) - op.w / 2 - mnU)); set('fill', op.fill?.preset || 'none');
        info.textContent = op.baked ? `Opening in ${o.name} (cut into the model)` : `Editing an opening in ${o.name}: drag it, or type sizes`;
      } else { set('w', O.w); set('h', O.h); set('sill', TYPES[O.type].sill == null ? '' : O.sill); set('fill', O.fill); info.textContent = split ? 'Tap a wall where it should be split in two' : 'Tap a wall to cut an opening'; }
      box.querySelector('[data-only="sel"]').hidden = split || !sel; box.querySelector('[data-c="del"]').hidden = !sel || sel.op.baked; box.querySelector('[data-c="new"]').hidden = !sel;
      box.querySelector('[data-c="h"]').closest('label').hidden = split || (sel ? sel.op.kind : TYPES[O.type].kind) === 'circle';
      this.drawCutMark(sel);
    },
    drawCutMark(sel, ghost = null) { // outline of the selected opening (accent) or of where a tap would cut (ghost)
      if (this.cutMark) { this.helpers.remove(this.cutMark); this.cutMark.geometry.dispose(); this.cutMark = null; }
      const it = ghost || sel; if (!it || this.tool !== 'cut') { this.needs = true; return; }
      const { o, op } = it, v = V(op.v), n = V(op.n), u = new THREE.Vector3().crossVectors(v, n), pts = [];
      for (const s of [1, -1]) {
        const c = V(op.c).addScaledVector(n, s * (op.depth / 2 - .015));
        const ring = op.kind === 'circle' ? Array.from({ length: 48 }, (_, i) => [Math.cos(i / 48 * Math.PI * 2) * op.w / 2, Math.sin(i / 48 * Math.PI * 2) * op.w / 2]) : [[-op.w / 2, -op.h / 2], [op.w / 2, -op.h / 2], [op.w / 2, op.h / 2], [-op.w / 2, op.h / 2]];
        ring.forEach(([x, y], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; pts.push(c.clone().addScaledVector(u, x).addScaledVector(v, y), c.clone().addScaledVector(u, x2).addScaledVector(v, y2)); });
      }
      const L = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: ghost ? 0x7c8cff : 0xd4f25a, depthTest: false, transparent: true, opacity: ghost ? .8 : 1 }));
      o.updateMatrixWorld(true); L.matrixAutoUpdate = false; L.matrix.copy(o.matrixWorld); L.renderOrder = 10; this.helpers.add(L); this.cutMark = L; this.needs = true;
    },
  });

  wrap('tap', function (orig, e) {
    if (this.tool !== 'cut' || this.walking) return orig.call(this, e);
    const at = this.openingAt(e); if (at && this.cutOpts.mode === 'cut') { this.cutSel = { id: at.o.userData.id, op: at.op.id }; return this.syncCut(); }
    const h = this.hit(e, this.pickables().filter((m) => m.isMesh)); if (!h?.face) return this.hint('Tap a wall (or any solid) to cut it');
    if (h.object.parent?.userData.openingOf) { const w = h.object.parent.parent; this.cutSel = { id: w.userData.id, op: h.object.parent.userData.openingOf }; return this.syncCut(); }
    const F = this.cutFrame(h); if (!F) return;
    return this.cutOpts.mode === 'split' ? this.splitAt(F) : this.cutAt(F);
  });
  wrap('startOp', function (orig, e) {
    if (this.tool !== 'cut' || this.cutOpts.mode !== 'cut') return orig.call(this, e);
    const at = this.openingAt(e); if (!at || at.op.baked) return null;
    const { o } = at; let op = at.op; this.cutSel = { id: o.userData.id, op: op.id }; this.syncCut();
    const n = V(op.n), v = V(op.v), u = new THREE.Vector3().crossVectors(v, n), c0 = V(op.c), plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, c0);
    const local = (ev) => { this.ray.setFromCamera(this.ndc(ev), this.camera); const q = new THREE.Vector3(); return this.ray.ray.clone().applyMatrix4(o.matrixWorld.clone().invert()).intersectPlane(plane, q) ? q : null; };
    const q0 = local(e); if (!q0) return null; const [mnU, mxU] = extent(this, o, u), [mnV, mxV] = extent(this, o, v), step = this.settings.snap ? .05 : 0; let raf = 0, moved = false;
    return {
      move: (ev) => {
        const q = local(ev); if (!q) return; let du = q.clone().sub(q0).dot(u), dv = op.floor ? 0 : q.clone().sub(q0).dot(v);
        let cu = c0.dot(u) + du, cv = c0.dot(v) + dv; if (step) { cu = Math.round(cu / step) * step; cv = Math.round(cv / step) * step; }
        if (Math.abs(cu - (mnU + mxU) / 2) < .06) cu = (mnU + mxU) / 2;
        cu = Math.max(mnU + op.w / 2 + .02, Math.min(mxU - op.w / 2 - .02, cu)); const hh = op.kind === 'circle' ? op.w / 2 : op.h / 2; if (!op.floor) cv = Math.max(mnV + hh + .02, Math.min(mxV - hh - .02, cv));
        op = this.replaceOp(o, { ...op, c: c0.clone().addScaledVector(u, cu - c0.dot(u)).addScaledVector(v, cv - c0.dot(v)).toArray() }); moved = true;
        this.placeFill(o, op, false); this.drawCutMark({ o, op });
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; this.recut(o, true); this.needs = true; });
        this.showLabel?.(ev, `${this.fmt(Math.max(0, cu - op.w / 2 - mnU))} from left`);
      },
      up: () => { cancelAnimationFrame(raf); if (moved) { this.recut(o); this.updateSelBoxes(); this.commit(); } this.syncCut(); },
      cancel: () => { cancelAnimationFrame(raf); this.replaceOp(o, at.op); this.recut(o); this.syncCut(); },
    };
  });
  wrap('hover', function (orig, e) {
    if (this.tool !== 'cut') return orig?.call(this, e);
    if (this.cutOpts.mode !== 'cut' || this.openingAt(e)) return this.drawCutMark(this.findOpening());
    const h = this.hit(e, this.pickables().filter((m) => m.isMesh)); const F = h?.face && !h.object.parent?.userData.openingOf ? this.cutFrame(h) : null;
    this.drawCutMark(this.findOpening(), F ? { o: F.o, op: this.newOpening(F) } : null);
  });
  wrap('setTool', function (orig, t) {
    const r = orig.call(this, t), box = this.q('.s3-cutopts');
    if (box) box.hidden = t !== 'cut'; if (t === 'cut') { this.select([], true); this.syncCut(); } else this.drawCutMark(null);
    return r;
  });
  wrap('onKey', function (orig, e) { if (this.tool === 'cut' && e.key === 'Escape') { if (this.cutSel) { this.cutSel = null; this.syncCut(); } else this.setTool('select'); return; } return orig.call(this, e); });
  // openings are saved with the object (and copied with it)
  wrap('snap', function (orig, o) { const n = orig.call(this, o); if (o.userData.openings?.length) n.openings = o.userData.openings.map((x) => ({ ...x })); if (o.userData.openingOf) n.openingOf = o.userData.openingOf; return n; });
  wrap('unsnap', function (orig, n) { const o = orig.call(this, n); if (n.openings) o.userData.openings = n.openings.map((x) => ({ ...x })); if (n.openingOf) o.userData.openingOf = n.openingOf; return o; });
  // changing a wall's size or thickness re-cuts its openings (one undo step)
  wrap('shapeEdit', function (orig, o, k, v) {
    if (!o.userData.openings?.some((x) => !x.baked)) return orig.call(this, o, k, v);
    const commit = this.commit; this.commit = () => {}; try { orig.call(this, o, k, v); } finally { this.commit = commit; }
    this.recut(o); o.userData.openings.forEach((op) => this.placeFill(o, op)); this.updateSelBoxes(); this.commit();
  });
}
