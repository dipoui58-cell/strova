// Strova 3D Studio — Beginner Mode.
// A simpler face for the studio: big quick actions (shop-first), tap-to-place from the library,
// a floating bar for the selection (rotate 90°, resize, duplicate, snap to wall, colour, delete)
// with a live size readout, recent items and help. Installed as methods on Studio3D.
import * as THREE from '../../vendor/three/three.module.js';
import { toast, modal, showMenu, esc } from '../ui.js';
import { ROOMS, PRESET } from './presets.js';

const PI = Math.PI;
const WALL_ITEMS = new Set(['shop-wall-rack', 'shop-fold-shelf', 'shop-shoe-shelf', 'shop-bag-shelf', 'shop-storage', 'shop-sign', 'shop-trial-room', 'shop-cash-counter', 'shop-reception',
  'bookcase', 'wall-shelf', 'wardrobe', 'dresser', 'tv-unit', 'sideboard', 'kitchen-base', 'kitchen-upper', 'mirror-round', 'mirror-rect', 'gallery', 'frame', 'clock', 'tv-wall', 'headboard']);
const QUICK = [
  ['templates', 'Templates'],
  ['pre:shop-wall-rack', 'Add Rack'], ['pre:shop-cash-counter', 'Add Counter'], ['pre:shop-mirror', 'Add Mirror'], ['pre:shop-trial-room', 'Add Trial Room'],
  ['pre:shop-mannequin', 'Add Mannequin'], ['pre:shop-fold-shelf', 'Add Shelf'],
  ['materials', 'Materials'], ['floor', 'Change Floor'], ['wallcol', 'Wall Colour'], ['help', 'Help'],
];
const FLOORS = [['t-oak', 'Oak planks'], ['t-herring', 'Herringbone'], ['t-parquet', 'Parquet'], ['t-concrete-p', 'Polished concrete'], ['t-terrazzo', 'Terrazzo'], ['t-marble', 'White marble'], ['t-tiles-g', 'Grey tiles'], ['t-travertine', 'Travertine'], ['c-charcoal', 'Dark grey']];
const WALLS = [['c-white', 'White'], ['c-cream', 'Cream'], ['c-sand', 'Sand'], ['c-sage', 'Sage'], ['c-pink', 'Blush'], ['c-terracotta', 'Terracotta'], ['c-navy', 'Navy'], ['c-charcoal', 'Charcoal'], ['t-plaster', 'Plaster'], ['t-brick', 'Brick'], ['t-concrete', 'Concrete']];
const COLOURS = [['c-white', 'White'], ['c-black', 'Black'], ['c-charcoal', 'Charcoal'], ['c-cream', 'Cream'], ['c-sand', 'Sand'], ['c-sage', 'Sage'], ['c-navy', 'Navy'], ['c-terracotta', 'Terracotta'], ['c-pink', 'Blush'], ['t-oak', 'Oak'], ['t-walnut', 'Walnut'], ['t-marble', 'Marble'], ['m-brass', 'Brass'], ['m-chrome', 'Chrome'], ['m-blacksteel', 'Black steel']];
const HELP = [
  ['Start from a template', 'Tap <b>Templates</b> and pick a shop. Everything in it can be moved, resized, recoloured or deleted.'],
  ['Add things', 'Tap a quick button (Add Rack, Add Counter…) or any item in the <b>Add</b> panel, then tap the floor where it should go. You can also drag items straight into the room.'],
  ['Move it', 'Tap an object to select it, then drag the coloured arrows. Wall racks and shelves snap flat against the nearest wall by themselves.'],
  ['Turn, resize, copy', 'Use the bar at the bottom: <b>⟲ ⟳</b> turn by 90°, <b>Resize</b> shows handles, <b>Size</b> lets you type exact metres, <b>Duplicate</b>, <b>Snap to wall</b>, <b>Colour</b> and <b>Delete</b>.'],
  ['Look around', 'Drag empty space to orbit, pinch to zoom, two fingers to pan. <b>3D</b>, <b>Top</b> and <b>Fit all</b> are at the bottom; <b>⋯ › Reset Camera</b> if you get lost.'],
  ['Undo anything', 'The arrows at the top undo and redo every change. Your project saves itself.'],
  ['Need more tools?', 'Switch <b>Beginner</b> off at the top for Push/Pull, Rectangle, Scale and the Scene settings.'],
];

export function installEasy(C) {
  Object.assign(C.prototype, {
    initEasy() {
      const sc = this.el;
      sc.querySelector('.s3-r').insertAdjacentHTML('afterbegin', '<button class="s3-easybtn" data-a="easy" title="Beginner mode: fewer, bigger tools"><i></i>Beginner</button>');
      sc.insertAdjacentHTML('beforeend', `<div class="s3-quick" data-scroll>${QUICK.map(([k, n]) => `<button data-q="${k}">${n}</button>`).join('')}</div>
        <div class="s3-selbar" hidden><span class="s3-selname"></span><button data-s="size" class="s3-size" title="Type exact sizes"></button><i></i>
          <button data-s="left" title="Turn left 90°">⟲</button><button data-s="right" title="Turn right 90°">⟳</button><button data-s="resize">Resize</button>
          <button data-s="dup">Duplicate</button><button data-s="wall">Snap to wall</button><button data-s="floor">To floor</button><button data-s="colour">Colour</button><button data-s="del" class="danger">Delete</button></div>`);
      sc.querySelector('.s3-quick').addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) this.quick(b.dataset.q, b); });
      sc.querySelector('.s3-selbar').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) this.selAction(b.dataset.s, b); });
      this.recent = (() => { try { return JSON.parse(localStorage.getItem('s3-recent') || '[]'); } catch { return []; } })();
      this.setEasy(localStorage.getItem('s3-easy') !== '0', true);
    },
    setEasy(on, quiet = false) {
      this.easy = on; localStorage.setItem('s3-easy', on ? '1' : '0');
      this.el.classList.toggle('s3-easy', on);
      this.el.querySelector('.s3-easybtn')?.classList.toggle('on', on);
      if (!this.project) return;
      if (on && !['select', 'move', 'rotate', 'tape', 'paint', 'walls', 'cut'].includes(this.tool)) this.setTool('select');
      if (on && this.tab === 'scene') this.setTab('add');
      if (!quiet) toast(on ? 'Beginner mode: just the essentials, with bigger buttons' : 'All tools are back (Push/Pull, Rectangle, Scale, Scene)');
      this.updateSelBar();
    },
    // ------------------------------------------------------------ quick actions
    quick(k, btn) {
      if (k === 'templates') return this.chooseTemplate();
      if (k === 'help') return this.showHelp();
      if (k === 'materials') return this.materialStudio();
      if (k === 'floor') return showMenu(this.q('.s3-menu'), [{ header: 'Floor' }, ...FLOORS.map(([id, n]) => ({ label: n, action: () => this.paintNamed(/floor/i, id, 'floor') }))], btn);
      if (k === 'wallcol') return showMenu(this.q('.s3-menu'), [{ header: 'Wall colour' }, ...WALLS.map(([id, n]) => ({ label: n, action: () => this.paintNamed(/wall/i, id, 'walls') }))], btn);
      this.arm(k);
    },
    async chooseTemplate() {
      const shop = ROOMS.filter((r) => r.shop), other = ROOMS.filter((r) => !r.shop);
      const card = (r) => `<button class="s3-room r-${r.id}" data-close="${r.id}"><i></i><b>${esc(r.name)}</b><small>${esc(r.desc)}</small></button>`;
      const id = await modal(`<h2>Start from a template</h2><p class="s3-sub">Every piece stays editable. You can undo.</p>
        <h4 class="s3-mh">Clothing shops</h4><div class="s3-rooms s3-rooms3">${shop.map(card).join('')}</div>
        <h4 class="s3-mh">Rooms</h4><div class="s3-rooms s3-rooms3">${other.map(card).join('')}</div>
        <div class="actions"><button class="btn-secondary" data-close>Cancel</button></div>`);
      if (id) this.addRoom(id);
    },
    showHelp() {
      modal(`<h2>3D Studio in 7 steps</h2><ol class="s3-help">${HELP.map(([t, d]) => `<li><b>${t}</b><span>${d}</span></li>`).join('')}</ol><div class="actions"><button class="btn-primary" data-close>Got it</button></div>`);
    },
    // paint every object whose name matches (floors / walls) — walls keep their door and window parts
    paintNamed(re, mid, what) {
      const objs = []; this.world.traverse((o) => { if (o.userData.obj && re.test(o.name || '')) objs.push(o); });
      if (!objs.length) return toast(`There are no ${what} yet. Tap Templates to start from a shop or a room.`);
      let n = 0;
      for (const o of objs) o.traverse((p) => {
        if (!p.userData.part || p.userData.line) return;
        if (what === 'walls' && o.userData.kind === 'preset' && !/wall/i.test(p.name || '')) return;
        this.paintPart(p, mid); n++;
      });
      this.commit(); toast(`Changed ${objs.length} ${what}`);
    },
    // ------------------------------------------------------------ tap-to-place
    arm(spec) {
      const o = this.libObject(spec); if (!o) return; // rooms place themselves
      this.armed = { spec, name: o.name };
      this.canvas.style.cursor = 'crosshair'; this.el.classList.add('s3-arming');
      this.hint(`Tap the floor where the ${o.name.toLowerCase()} should go · Esc or tap the button again to cancel`);
      toast(`Tap the floor to place: ${o.name}`);
    },
    disarm() { if (!this.armed) return; this.armed = null; this.canvas.style.cursor = ''; this.el.classList.remove('s3-arming'); this.setTool(this.tool); this.updateSelBar(); },
    placeArmed(e) {
      const { spec } = this.armed; const o = this.libObject(spec); this.disarm(); if (!o) return;
      const p = this.dropPoint(e, o) || new THREE.Vector3(); this.addObject(o, p); this.addRecent(spec);
      const id = o.userData.shape?.preset || spec.split(':')[1];
      if (WALL_ITEMS.has(id) && this.snapToWall(o, 1.2, true)) this.hint('Placed against the wall. Drag the arrows to slide it along.');
      else this.hint('Placed. Drag the arrows to move it, or use the bar below.');
      if (this.easy) this.setTool('move');
    },
    addRecent(spec) {
      if (!spec || spec === 'room') return;
      this.recent = [spec, ...(this.recent || []).filter((s) => s !== spec)].slice(0, 10);
      try { localStorage.setItem('s3-recent', JSON.stringify(this.recent)); } catch { /* storage full */ }
    },
    // ------------------------------------------------------------ selection bar
    updateSelBar() {
      const bar = this.q('.s3-selbar'); if (!bar) return;
      const s = this.sel; bar.hidden = !s.length || !!this.armed;
      this.el.classList.toggle('s3-hassel', !bar.hidden);
      if (bar.hidden) return;
      const size = this.worldBox(s).getSize(new THREE.Vector3()), f = (v) => (v < 10 ? v.toFixed(2) : v.toFixed(1));
      bar.querySelector('.s3-selname').textContent = s.length > 1 ? `${s.length} objects` : (s[0].name || 'Object');
      bar.querySelector('.s3-size').textContent = `${f(size.x)} × ${f(size.z)} × ${f(size.y)} m`;
      bar.querySelector('.s3-size').title = 'Width × depth × height. Tap to type exact sizes';
    },
    selAction(k, btn) {
      const s = this.sel.filter((o) => !o.userData.locked); if (!this.sel.length) return;
      if (k === 'del') return this.remove();
      if (k === 'dup') return this.duplicate();
      if (k === 'floor') return this.dropToFloor();
      if (k === 'resize') { this.setTool('scale'); return this.hint('Drag a handle to make it wider, deeper or taller. Tap Size to type exact metres.'); }
      if (k === 'size') { this.q('.s3-side').classList.remove('collapsed'); return this.setTab('edit'); }
      if (k === 'left' || k === 'right') {
        if (!s.length) return toast('This object is locked');
        s.forEach((o) => { o.rotation.y += k === 'left' ? PI / 2 : -PI / 2; o.updateMatrixWorld(); });
        this.updateSelBoxes(); this.attachGizmo(); this.commit(); this.liveProps(); return;
      }
      if (k === 'wall') { let n = 0; s.forEach((o) => { if (this.snapToWall(o, 4, true)) n++; }); if (n) this.commit(); return toast(n ? `Snapped ${n > 1 ? `${n} objects` : 'it'} to the nearest wall` : 'No wall nearby (within 4 m). Move it closer to a wall first.'); }
      if (k === 'colour') return showMenu(this.q('.s3-menu'), [{ header: 'Colour / material' }, ...COLOURS.map(([id, n]) => ({ label: n, action: () => this.colourSel(id) })), { sep: true }, { label: 'Material Studio…', action: () => this.materialStudio() }], btn);
    },
    // presets: recolour the main body (first part) and keep clothes, rails and glass; anything else: every part
    colourSel(mid) {
      this.sel.forEach((o) => {
        if (o.userData.kind === 'preset') { let first = null; o.traverse((p) => { if (!first && p.userData.part && !p.userData.line) first = p; }); if (first) this.paintPart(first, mid); }
        else o.traverse((p) => { if (p.userData.part && !p.userData.line) this.paintPart(p, mid); });
      });
      this.commit();
    },
    // ------------------------------------------------------------ snap to wall
    // Finds the nearest tall vertical surface around the object, turns the object's back towards it and
    // slides it flat against it, keeping its height and its position along the wall.
    snapToWall(o, maxDist = 3, quiet = false) {
      if (o.userData.locked) return false;
      o.updateMatrixWorld(true);
      const box = this.worldBox([o]), c = box.getCenter(new THREE.Vector3());
      const own = new Set(); o.traverse((x) => own.add(x));
      const parts = this.allParts().filter((m) => !own.has(m) && !m.userData.line);
      const y = THREE.MathUtils.clamp(box.min.y + 1, box.min.y + .2, box.max.y + .5);
      const ray = new THREE.Raycaster(); ray.layers.enableAll();
      const back = new THREE.Vector3(0, 0, -1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
      const dirs = [back, new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
      const found = [];
      for (const d of dirs) {
        ray.set(new THREE.Vector3(c.x, y, c.z), d); ray.far = maxDist + Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
        for (const h of ray.intersectObjects(parts, false)) {
          if (!h.face) continue;
          const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
          if (Math.abs(n.y) > .3) continue;
          n.setY(0).normalize(); if (n.dot(d) > 0) n.negate(); // facing the object
          const hb = new THREE.Box3().setFromObject(h.object); if (hb.max.y - hb.min.y < 2.1) continue; // furniture, not a wall
          found.push({ d, h, n }); break;
        }
      }
      let best = found.reduce((a, b) => (!a || b.h.distance < a.h.distance ? b : a), null);
      const viaBack = found.find((f) => f.d === back); if (viaBack && best && viaBack.h.distance <= best.h.distance + .3) best = viaBack;
      if (!best) { if (!quiet) toast('No wall nearby'); return false; }
      const { h, n } = best, parent = o.parent;
      // turn so the object's back (local −z) faces the wall (world −n)
      const ry = Math.atan2(n.x, n.z);
      if (parent === this.world || !parent) o.rotation.set(0, ry, 0);
      o.updateMatrixWorld(true);
      // depth from the object's origin to its back face, in world units
      const inv = o.matrixWorld.clone().invert(), lb = new THREE.Box3(), tmp = new THREE.Box3();
      o.traverse((p) => { if (p.userData.part && p.geometry) { p.geometry.boundingBox || p.geometry.computeBoundingBox(); tmp.copy(p.geometry.boundingBox).applyMatrix4(inv.clone().multiply(p.matrixWorld)); lb.union(tmp); } });
      const backDist = -lb.min.z * o.getWorldScale(new THREE.Vector3()).z;
      const wp = o.getWorldPosition(new THREE.Vector3()), off = wp.clone().sub(h.point).dot(n);
      const move = n.clone().multiplyScalar(backDist + .005 - off);
      o.position.add(parent && parent !== this.world ? this.toLocalDelta(o, move) : move);
      o.updateMatrixWorld(true); this.updateSelBoxes(); this.attachGizmo(); this.needs = true; this.liveProps();
      return true;
    },
  });
  // wrap a few studio methods instead of editing them in place
  const P = C.prototype, wrap = (name, fn) => { const orig = P[name]; P[name] = function (...a) { return fn.call(this, orig, ...a); }; };
  wrap('select', function (orig, ...a) { const r = orig.apply(this, a); this.updateSelBar?.(); return r; });
  wrap('updateSelBoxes', function (orig, ...a) { const r = orig.apply(this, a); if (!this.selBarT) this.selBarT = requestAnimationFrame(() => { this.selBarT = 0; this.updateSelBar(); }); return r; });
  wrap('tap', function (orig, e) { if (this.armed) return this.placeArmed(e); return orig.call(this, e); });
  wrap('setTool', function (orig, t) { if (this.armed && t !== this.tool) this.disarm(); return orig.call(this, t); });
  wrap('onKey', function (orig, e) { if (this.armed && e.key === 'Escape') { this.disarm(); return; } return orig.call(this, e); });
  wrap('addObject', function (orig, o, at) { const r = orig.call(this, o, at); if (o.userData.libSpec) this.addRecent(o.userData.libSpec); return r; });
  wrap('libObject', function (orig, spec) { const o = orig.call(this, spec); if (o) o.userData.libSpec = spec; return o; });
  // Tags (SketchUp layers) above the outliner: show/hide every object on a tag, tap a name to select them
  wrap('renderObjects', function (orig, pane) {
    orig.call(this, pane);
    const byTag = new Map(); this.world.traverse((o) => { if (o.userData.obj && o.userData.tag) (byTag.get(o.userData.tag) || byTag.set(o.userData.tag, []).get(o.userData.tag)).push(o); });
    if (!byTag.size) return;
    const open = this.tagsOpen !== false, names = [...byTag.keys()].sort((a, b) => a.localeCompare(b));
    pane.insertAdjacentHTML('afterbegin', `<div class="s3-tags"><button class="s3-tags-h" data-tags-t>${open ? '▾' : '▸'} Tags (layers) <small>${names.length}</small></button>${open ? names.map((t) => { const os = byTag.get(t), on = os.some((o) => o.visible); return `<div class="s3-row s3-tag${on ? '' : ' off'}" data-tag="${esc(t)}"><span class="nm">${esc(t)}</span><small>${os.length}</small><button class="ic" data-tvis aria-label="Show or hide tag">${on ? '●' : '○'}</button></div>`; }).join('') : ''}</div><h4 class="s3-mh" style="margin:10px 8px 6px">Objects</h4>`);
    pane.querySelector('[data-tags-t]').onclick = () => { this.tagsOpen = !open; this.renderObjects(pane); };
    pane.querySelectorAll('.s3-tag').forEach((r) => r.addEventListener('click', (e) => {
      const os = byTag.get(r.dataset.tag);
      if (e.target.closest('[data-tvis]')) { const on = !os.some((o) => o.visible); os.forEach((o) => { o.visible = on; }); if (!on) this.select(this.sel.filter((o) => !os.includes(o)), true); this.commit(); return this.renderObjects(pane); }
      this.ctx = null; this.updateCrumb?.(); this.select(os.filter((o) => o.visible), true); this.renderObjects(pane); this.updateSelBar();
    }));
  });
  wrap('commit', function (orig, ...a) { const r = orig.apply(this, a); this.updateSelBar?.(); return r; });
}
export { WALL_ITEMS, PRESET };
