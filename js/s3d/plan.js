// Strova 3D Studio — floor planning (Walls tool) and walkthrough. Installed as methods on Studio3D.
// Walls: tap corner after corner on the ground; every tap adds a real wall (an editable Wall shape). Tap the first
// corner again to close the room (a floor slab is added under it); double-tap, Done or Esc to stop.
// Walk: first-person view at eye height with a joystick (or WASD/arrows) and drag-to-look; walls stop you.
import * as THREE from '../../vendor/three/three.module.js';
import { toast, esc } from '../ui.js';
import { H } from './geom.js';

const PI = Math.PI;
export function installPlan(C) {
  const P = C.prototype, wrap = (name, fn) => { const orig = P[name]; P[name] = function (...a) { return fn.call(this, orig, ...a); }; };
  Object.assign(P, {
    initPlan() {
      this.wallH = 2.7; this.wallT = .15;
      this.el.insertAdjacentHTML('beforeend', `<div class="s3-wallopts" hidden><b>Walls</b>
        <label>Height <input type="number" step=".05" min=".3" max="20" value="2.7" data-w="h"> m</label>
        <label>Thickness <input type="number" step=".01" min=".02" max="2" value=".15" data-w="t"> m</label>
        <button data-w="undo">Undo last</button><button class="btn-primary" data-w="done">Done</button></div>
        <div class="s3-walk" hidden><div class="s3-joy"><i></i></div><div class="s3-walkbar"><span>Walkthrough · drag to look · joystick or W A S D to walk</span>
        <button data-k="up">Eye ↑</button><button data-k="down">Eye ↓</button><button class="btn-primary" data-k="exit">Exit walk</button></div></div>`);
      const wo = this.q('.s3-wallopts');
      wo.addEventListener('change', (e) => { const k = e.target.dataset.w, v = parseFloat(e.target.value); if (!(v > 0)) return; if (k === 'h') this.wallH = v; if (k === 't') this.wallT = v; });
      wo.addEventListener('click', (e) => { const k = e.target.closest('[data-w]')?.dataset.w; if (k === 'done') this.finishWalls(); if (k === 'undo') { if (this.wallRun?.pts.length > 1) { this.wallRun.pts.pop(); this.undo(); this.drawWallRun(); } else this.undo(); } });
      this.q('.s3-views').insertAdjacentHTML('beforeend', '<i></i><button data-v="walk" title="Walk through the scene at eye height">Walk</button>');
      const wk = this.q('.s3-walk');
      wk.addEventListener('click', (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k === 'exit') this.walk(false); if (k === 'up') this.eye = Math.min(3, this.eye + .1); if (k === 'down') this.eye = Math.max(.6, this.eye - .1); });
      const joy = this.q('.s3-joy'), knob = joy.querySelector('i');
      joy.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation(); try { joy.setPointerCapture(e.pointerId); } catch { /* */ }
        const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2;
        const mv = (ev) => { let dx = (ev.clientX - cx) / R, dy = (ev.clientY - cy) / R; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } this.joy = { x: dx, y: dy }; knob.style.transform = `translate(${dx * R * .6}px,${dy * R * .6}px)`; };
        const up = () => { this.joy = null; knob.style.transform = ''; joy.removeEventListener('pointermove', mv); joy.removeEventListener('pointerup', up); joy.removeEventListener('pointercancel', up); };
        mv(e); joy.addEventListener('pointermove', mv); joy.addEventListener('pointerup', up); joy.addEventListener('pointercancel', up);
      });
      this.keys = new Set();
      addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    },

    // ------------------------------------------------------------ walls
    wallPoint(e) {
      const p = this.groundPoint(e); if (!p) return null;
      const run = this.wallRun;
      if (run?.pts.length) {
        const s = run.pts[0]; if (run.pts.length > 2 && Math.hypot(p.x - s.x, p.z - s.z) < .35) return { x: s.x, z: s.z, close: true };
        const l = run.pts[run.pts.length - 1], dx = p.x - l.x, dz = p.z - l.z, a = Math.atan2(dz, dx), snapA = Math.round(a / (PI / 4)) * (PI / 4);
        if (Math.abs(a - snapA) < 8 * PI / 180) { const len = Math.hypot(dx, dz); p.x = l.x + Math.cos(snapA) * len; p.z = l.z + Math.sin(snapA) * len; }
        if (this.settings.snap) { const st = this.settings.step, len = Math.round(Math.hypot(p.x - l.x, p.z - l.z) / st) * st, a2 = Math.atan2(p.z - l.z, p.x - l.x); p.x = l.x + Math.cos(a2) * len; p.z = l.z + Math.sin(a2) * len; }
      } else this.snapV(p);
      return { x: p.x, z: p.z };
    },
    wallTap(e) {
      const p = this.wallPoint(e); if (!p) return;
      const run = (this.wallRun ||= { pts: [], walls: [] });
      if (!run.pts.length) { run.pts.push(p); this.drawWallRun(); return this.hint('First corner set. Tap the next corner; walls snap to 45° steps.'); }
      const a = run.pts[run.pts.length - 1], len = Math.hypot(p.x - a.x, p.z - a.z); if (len < .05) return;
      const o = this.shapeObject('wall', { w: len + this.wallT, h: this.wallH, d: this.wallT }, 'c-white'); o.name = 'Wall';
      o.position.set((a.x + p.x) / 2, 0, (a.z + p.z) / 2); o.rotation.y = -Math.atan2(p.z - a.z, p.x - a.x);
      this.world.add(o); run.walls.push(o); run.pts.push(p); this.applySettings(); this.commit(); this.drawWallRun();
      if (p.close) {
        const poly = run.pts.slice(0, -1); this.addFloor(poly);
        toast(`Room closed: ${run.walls.length} walls and a floor (${this.area(poly).toFixed(1)} m²)`); return this.finishWalls(true);
      }
      this.hint(`Wall ${this.fmt(len)} · tap the next corner · tap the first corner to close the room · Done to stop`);
    },
    area(poly) { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a.x * b.z - b.x * a.z; } return Math.abs(s) / 2; },
    addFloor(poly) {
      const shape = new THREE.Shape(poly.map((q) => new THREE.Vector2(q.x, -q.z)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: .1, bevelEnabled: false }).rotateX(-PI / 2).translate(0, -.1, 0);
      const gid = this.regGeo(H.fin(g));
      const o = this.makeObject({ name: 'Floor', kind: 'solid', parts: [{ gid, mat: 't-oak', name: 'Floor' }] });
      this.world.add(o); this.applySettings(); this.commit();
    },
    drawWallRun() {
      if (this.wallLine) { this.helpers.remove(this.wallLine); this.wallLine.geometry.dispose(); this.wallLine = null; }
      const pts = this.wallRun?.pts || []; if (!pts.length) return;
      const g = new THREE.BufferGeometry().setFromPoints(pts.map((q) => new THREE.Vector3(q.x, .02, q.z)));
      this.wallLine = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x5b8cff, depthTest: false }));
      const dot = new THREE.Mesh(new THREE.SphereGeometry(.06, 12, 8), new THREE.MeshBasicMaterial({ color: 0x5b8cff, depthTest: false })); dot.position.set(pts[0].x, .02, pts[0].z); this.wallLine.add(dot);
      this.wallLine.renderOrder = 5; this.helpers.add(this.wallLine); this.needs = true;
    },
    finishWalls(closed = false) {
      const n = this.wallRun?.walls.length || 0; this.wallRun = null; this.drawWallRun();
      if (this.tool === 'walls') this.setTool('select');
      if (n && !closed) toast(`Added ${n} wall${n > 1 ? 's' : ''}`);
    },

    // ------------------------------------------------------------ walkthrough
    walk(on) {
      if (on === this.walking) return;
      const wk = this.q('.s3-walk');
      if (on) {
        if (this.camera === this.ortho) this.useOrtho(false);
        this.walkSaved = { pos: this.cam.position.clone(), target: this.controls.target.clone() };
        const b = this.worldBox(); if (b.isEmpty()) return toast('Add something to walk around first');
        const c = b.getCenter(new THREE.Vector3()); this.eye = 1.6;
        const start = new THREE.Vector3(c.x, 0, c.z); // stand in the middle, facing the far (back) side
        this.cam.position.set(start.x, this.eye, start.z); this.yaw = 0; this.pitch = 0;
        this.walking = true; this.controls.enabled = false; this.select([]); this.tc.detach?.();
        this.walkParts = this.allParts().filter((m) => m.isMesh); wk.hidden = false; this.el.classList.add('s3-walking');
        this.q('[data-v="walk"]')?.classList.add('on');
        const c2 = this.canvas; let last = null;
        this.walkLook = (e) => { if (e.type === 'pointerdown') { last = [e.clientX, e.clientY]; return; } if (e.type === 'pointerup' || e.type === 'pointercancel') { last = null; return; } if (!last) return; this.yaw -= (e.clientX - last[0]) * .005; this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch - (e.clientY - last[1]) * .005)); last = [e.clientX, e.clientY]; };
        for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) c2.addEventListener(t, this.walkLook);
        let t0 = performance.now();
        const step = () => {
          if (!this.walking) return; requestAnimationFrame(step);
          const now = performance.now(), dt = Math.min(.05, (now - t0) / 1000); t0 = now;
          const k = this.keys; let f = 0, s = 0;
          if (this.joy) { f = -this.joy.y; s = this.joy.x; }
          if (k.has('w') || k.has('arrowup')) f = 1; if (k.has('s') || k.has('arrowdown')) f = -1; if (k.has('a')) s = -1; if (k.has('d')) s = 1;
          if (k.has('arrowleft')) this.yaw += dt * 1.6; if (k.has('arrowright')) this.yaw -= dt * 1.6;
          const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
          const mv = fwd.multiplyScalar(f).add(right.multiplyScalar(s)); const len = mv.length();
          if (len > .01) {
            mv.normalize(); const dist = 1.5 * dt * Math.min(1, len);
            const ray = new THREE.Raycaster(new THREE.Vector3(this.cam.position.x, Math.max(.5, this.eye - .6), this.cam.position.z), mv, 0, dist + .3); ray.layers.enableAll();
            if (!ray.intersectObjects(this.walkParts, false).length) this.cam.position.addScaledVector(mv, dist);
          }
          this.cam.position.y = this.eye;
          this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); this.needs = true;
        };
        step(); toast('Walkthrough: drag to look around, use the joystick to walk');
      } else {
        this.walking = false; wk.hidden = true; this.el.classList.remove('s3-walking'); this.q('[data-v="walk"]')?.classList.remove('on');
        for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) this.canvas.removeEventListener(t, this.walkLook);
        if (this.walkSaved) { this.cam.position.copy(this.walkSaved.pos); this.controls.target.copy(this.walkSaved.target); }
        this.controls.enabled = true; this.controls.update(); this.needs = true;
      }
    },
  });
  wrap('tap', function (orig, e) { if (this.walking) return; if (this.tool === 'walls') { const now = performance.now(); if (e.pointerType !== 'mouse' && now - (this.lastWallTap || 0) < 320) { this.lastWallTap = 0; return this.finishWalls(); } this.lastWallTap = now; return this.wallTap(e); } return orig.call(this, e); });
  wrap('doubleTap', function (orig, e) { if (this.tool === 'walls') return this.finishWalls(); if (this.walking) return; return orig.call(this, e); });
  wrap('setTool', function (orig, t) { if (this.tool === 'walls' && t !== 'walls' && this.wallRun) { this.wallRun = null; this.drawWallRun(); } const r = orig.call(this, t); const wo = this.q('.s3-wallopts'); if (wo) wo.hidden = t !== 'walls'; if (t === 'walls') this.viewBtn('top'); return r; });
  wrap('viewBtn', function (orig, v) { if (v === 'walk') return this.walk(!this.walking); if (this.walking) this.walk(false); return orig.call(this, v); });
  wrap('onKey', function (orig, e) {
    if (this.walking) { const k = e.key.toLowerCase(); if (k === 'escape') return this.walk(false); if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { e.preventDefault(); this.keys.add(k); return; } }
    if (this.tool === 'walls' && e.key === 'Escape') return this.finishWalls();
    return orig.call(this, e);
  });
  wrap('close', function (orig, ...a) { if (this.walking) this.walk(false); this.wallRun = null; return orig.apply(this, a); });
}
export { esc };
