// Strova 3D Studio — a beginner-friendly 3D workspace (three.js r187, vendored). Loaded lazily when a 3D project opens;
// the renderer and every GPU resource are released when you leave, so the Drawing Studio keeps its memory.
//
// Scene model: `world` holds objects (THREE.Group, userData.obj). An object owns parts (THREE.Mesh, userData.part:
// { gid, mat }) and may contain child objects (groups, imported SketchUp hierarchies). Geometry is registered by gid
// and shared between duplicates (components); edits like push/pull give the part a new gid ("make unique").
import * as THREE from '../../vendor/three/three.module.js';
import { OrbitControls } from '../../vendor/three/addons/controls/OrbitControls.js';
import { TransformControls } from '../../vendor/three/addons/controls/TransformControls.js';
import { RoomEnvironment } from '../../vendor/three/addons/environments/RoomEnvironment.js';
import { SHAPES, FURNITURE, PARAM_LABELS, boxUV, pushPull, planarRegion, newGid, soup, withoutTris } from './geom.js';
import { MaterialStore, LIBRARY, swatchURL } from './materials.js';
import { store } from '../store.js';
import { toast, modal, showMenu, esc, download } from '../ui.js';
import * as IO from './io.js';
import { PRESET, presetParts, ROOMS, EXTRA_LABELS } from './presets.js';
import { renderLibrary } from './library.js';
import { installEasy } from './easy.js';
import { installPlan } from './plan.js';
import { installMatStudio } from './matstudio.js';
import { installLineArt } from './lineart.js';
import { installCut } from './cut.js';

const ICON = {
  select: 'M6 3l12 9-6 1 3.5 7-2.5 1-3.5-7L6 18z',
  move: 'M12 2l3 3h-2v6h6V9l3 3-3 3v-2h-6v6h2l-3 3-3-3h2v-6H5v2l-3-3 3-3v2h6V5H9z',
  rotate: 'M12 4a8 8 0 1 0 8 8h-2a6 6 0 1 1-1.76-4.24L14 10h7V3l-2.35 2.35A7.96 7.96 0 0 0 12 4z',
  scale: 'M4 4h7v2H7.4l4.3 4.3-1.4 1.4L6 7.4V11H4zm16 16h-7v-2h3.6l-4.3-4.3 1.4-1.4 4.3 4.3V13h2z',
  pushpull: 'M12 2l5 5h-3.5v6h-3V7H7zM4 14h16v7H4zm2 2v3h12v-3z',
  rect: 'M3 5h18v14H3zm2 2v10h14V7z',
  walls: 'M3 3h18v18H3V3zm2 2v14h6v-4h2v4h6V5h-6v6h-2V5z',
  cut: 'M2 4h20v16H2V4zm2 2v12h4v-8h5v8h7V6H4zm11 3h3v3h-3V9z',
  tape: 'M2 8h20v8H2zm2 2v4h16v-4h-2v2h-1.5v-2h-2v3h-1.5v-3h-2v2h-1.5v-2h-2v3H6v-3z',
  paint: 'M16.5 3.5 21 8l-9 9-6-6zM5 13l6 6-4 2-4-4zm14 2s2 2.6 2 4a2 2 0 0 1-4 0c0-1.4 2-4 2-4z',
  orbit: 'M12 5c5 0 9 3.1 9 7s-4 7-9 7-9-3.1-9-7 4-7 9-7zm0 2c-3.9 0-7 2.2-7 5s3.1 5 7 5 7-2.2 7-5-3.1-5-7-5zm0 2.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  undo: 'M8 7V3L2 9l6 6v-4h6a4 4 0 0 1 0 8h-3v2h3a6 6 0 0 0 0-12z', redo: 'M16 7V3l6 6-6 6v-4h-6a4 4 0 0 0 0 8h3v2h-3a6 6 0 0 1 0-12z',
  back: 'M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z', more: 'M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', eye: 'M12 5c5 0 9 4.5 10 7-1 2.5-5 7-10 7S3 14.5 2 12c1-2.5 5-7 10-7zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  eyeoff: 'M3 4.3 4.3 3 21 19.7 19.7 21l-3.2-3.2A10.6 10.6 0 0 1 12 19c-5 0-9-4.5-10-7 .6-1.5 2.1-3.6 4.2-5.1zM12 5c5 0 9 4.5 10 7-.4 1-1.2 2.3-2.4 3.5L8.6 6.6A10 10 0 0 1 12 5z',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10zm2 0h6V7a3 3 0 0 0-6 0z', chevron: 'M9 6l6 6-6 6-1.4-1.4L12.2 12 7.6 7.4z',
  export: 'M12 3l5 5-1.4 1.4L13 6.8V15h-2V6.8L8.4 9.4 7 8zM4 14h2v5h12v-5h2v7H4z', import: 'M11 3h2v8.2l2.6-2.6L17 10l-5 5-5-5 1.4-1.4 2.6 2.6zM4 14h2v5h12v-5h2v7H4z',
};
const svg = (k, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}"><path d="${ICON[k]}"/></svg>`;
const TOOLS = [
  ['select', 'Select', 'V', 'Tap an object to select it. Drag empty space to orbit; two fingers pan and zoom.'],
  ['move', 'Move', 'M', 'Drag the arrows to move along an axis, or the squares to slide on a plane.'],
  ['rotate', 'Rotate', 'Q', 'Drag a ring to rotate. With Snap on it turns in 15° steps.'],
  ['scale', 'Scale', 'S', 'Drag a handle to resize along that axis, or the centre to resize evenly.'],
  ['pushpull', 'Push/Pull', 'P', 'Drag any flat face to push or pull it, the way SketchUp does. Tap a face to repeat the last distance.'],
  ['walls', 'Walls', 'W', 'Floor plan: tap corner after corner to draw walls. Tap the first corner to close the room and add a floor.'],
  ['cut', 'Cut', 'C', 'Tap a wall to cut a door, window or round opening (real geometry). Drag an opening to move it, type sizes in the panel, or pick Split wall.'],
  ['rect', 'Rectangle', 'R', 'Drag on the ground or on a face to draw a rectangle, then Push/Pull it into a solid.'],
  ['tape', 'Measure', 'T', 'Tap two points to measure the distance between them (it snaps to corners).'],
  ['paint', 'Paint', 'B', 'Pick a material in Add › Materials, then tap parts to paint them.'],
  ['orbit', 'Orbit', 'O', 'Drag anywhere to orbit, even over objects. Two fingers or right-drag to pan.'],
];
const DEG = Math.PI / 180;
const isTouchMac = () => navigator.maxTouchPoints > 1;

export class Studio3D {
  constructor(app) {
    this.app = app; this.geos = new Map(); this.sel = []; this.tool = 'select'; this.history = []; this.hIndex = -1;
    this.settings = { time: 14, north: 30, shadows: true, realistic: true, bg: 'light', grid: true, units: 'metric', snap: true, step: .05 };
    this.measures = []; this.paintMat = 'c-white'; this.lastPull = null; this.ctx = null;
    this.buildDom();
  }

  // ---------------------------------------------------------------- DOM
  buildDom() {
    let sc = document.getElementById('screen-studio3d');
    if (!sc) { sc = document.createElement('section'); sc.id = 'screen-studio3d'; sc.className = 'screen'; document.body.insertBefore(sc, document.getElementById('modal')); }
    sc.innerHTML = `
      <canvas class="s3-gl"></canvas><div class="s3-labels"></div>
      <header class="s3-top">
        <div class="s3-l"><button class="icon-btn" data-a="back" aria-label="Back to projects">${svg('back')}</button><button class="s3-title" data-a="rename"></button><span class="s3-saved"></span></div>
        <div class="seg s3-ws"><button data-ws="draw">Drawing Studio</button><button class="active" data-ws="3d">3D Studio</button></div>
        <div class="s3-r"><button class="icon-btn" data-a="undo" aria-label="Undo">${svg('undo')}</button><button class="icon-btn" data-a="redo" aria-label="Redo">${svg('redo')}</button>
          <button class="icon-btn" data-a="import" data-menu-anchor aria-label="Import">${svg('import')}</button><button class="btn-primary s3-export" data-a="export" data-menu-anchor>${svg('export')}Export</button><button class="icon-btn" data-a="more" data-menu-anchor aria-label="Project menu" title="Project menu">${svg('more')}</button></div>
      </header>
      <nav class="s3-rail">${TOOLS.map(([k, n, key]) => `<button class="rail-btn" data-tool="${k}" title="${n} (${key})" aria-label="${n}">${svg(k)}<span>${n}</span></button>`).join('')}</nav>
      <aside class="s3-side" title="Tap the active tab to fold the panel away"><div class="seg wide s3-tabs"><button data-tab="add" class="active">Add</button><button data-tab="objects">Objects</button><button data-tab="edit">Edit</button><button data-tab="scene">Scene</button></div><div class="s3-pane" data-scroll></div></aside>
      <div class="s3-views">
        <button data-v="iso">3D</button><button data-v="top">Top</button><button data-v="front">Front</button><button data-v="right">Side</button><i></i>
        <button data-v="fit">Fit all</button><button data-v="persp">Perspective</button><i></i><button data-v="snap">Snap</button>
      </div>
      <div class="s3-crumb" hidden></div>
      <div class="s3-hint"></div>
      <div class="s3-busy" hidden><div class="s3-spin"></div><span></span></div>
      <div class="popover menu s3-menu" hidden></div>
      <input type="file" class="s3-file" hidden>`;
    this.el = sc; this.q = (s) => sc.querySelector(s);
    this.canvas = this.q('.s3-gl'); this.labels = this.q('.s3-labels');
    sc.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a, t = e.target.closest('[data-tool]')?.dataset.tool, tab = e.target.closest('[data-tab]')?.dataset.tab, v = e.target.closest('[data-v]')?.dataset.v, ws = e.target.closest('[data-ws]')?.dataset.ws;
      if (a) this.action(a, e.target.closest('[data-a]'));
      if (t) this.setTool(t);
      if (tab) { const side = this.q('.s3-side'); if (tab === this.tab && !side.classList.contains('collapsed')) side.classList.add('collapsed'); else { side.classList.remove('collapsed'); this.setTab(tab); } }
      if (v) this.viewBtn(v);
      if (ws === 'draw') this.app.showProjects('draw');
    });
    this.initEasy(); this.initPlan(); this.initCut();
    this.q('.s3-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) this.importFile(f); });
    this.onKey = this.onKey.bind(this);
  }

  // ---------------------------------------------------------------- lifecycle
  async open(id) {
    const p = await store.getProject(id); if (!p) return false;
    this.project = p; this.ctx = null; this.sel = []; this.measures = []; this.history = []; this.hIndex = -1;
    this.savedGeos = new Set(); this.savedBlobs = new Set();
    this.initGL();
    const st = await store.get(`s3d:${id}`, null);
    if (st) await this.load(st); else if (p.template === 'room') this.makeRoom(); else if (ROOMS.some((r) => r.id === p.template)) this.buildRoom(p.template);
    this.q('.s3-title').textContent = p.name;
    this.setTool('select'); this.setTab(this.world.children.length ? 'objects' : 'add');
    this.applySettings(); if (st?.cam) this.setCam(st.cam); else this.viewBtn('fit');
    this.commit(true); this.dirty = false;
    addEventListener('keydown', this.onKey);
    this.running = true; this.loop();
    if (!(await store.get('s3d-coached', false))) this.coach();
    return true;
  }

  async close() {
    if (!this.project) return;
    clearTimeout(this.saveTimer);
    if (!this.discard) { await this.save(true).catch((e) => console.error(e)); await this.gcStorage().catch(() => {}); }
    this.discard = false;
    removeEventListener('keydown', this.onKey);
    this.running = false; cancelAnimationFrame(this.raf);
    this.disposeGL(); this.project = null;
  }

  initGL() {
    if (this.renderer) return;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, isTouchMac() ? 1.75 : 2));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; // shadows redraw only when the model changes, not while orbiting
    this.scene = new THREE.Scene();
    this.world = new THREE.Group(); this.world.name = 'world'; this.scene.add(this.world);
    this.helpers = new THREE.Group(); this.scene.add(this.helpers);
    this.cam = new THREE.PerspectiveCamera(45, 1, .02, 4000); this.cam.position.set(8, 6, 8);
    this.ortho = new THREE.OrthographicCamera(-5, 5, 5, -5, -2000, 4000);
    this.camera = this.cam;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8d8a83, .9); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.4); this.sun.castShadow = true;
    const sm = isTouchMac() ? 2048 : 4096; this.sun.shadow.mapSize.set(sm, sm); this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .02;
    this.scene.add(this.sun, this.sun.target);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .22 }));
    this.ground.receiveShadow = true; this.ground.renderOrder = -1; this.scene.add(this.ground);
    this.grid = new THREE.GridHelper(60, 60, 0x9a9da3, 0xc9cbcf); this.grid.material.transparent = true; this.grid.material.opacity = .55; this.grid.material.depthWrite = false; this.scene.add(this.grid);
    this.axes = new THREE.AxesHelper(1.2); this.axes.material.depthTest = false; this.axes.renderOrder = 2; this.scene.add(this.axes);
    this.mats = new MaterialStore(() => this.needs = true);
    this.controls = new OrbitControls(this.cam, this.canvas);
    this.controls.enableDamping = false; this.controls.screenSpacePanning = true; this.controls.maxPolarAngle = Math.PI * .995;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener('change', () => { this.needs = true; });
    // big scenes: small parts (layer 1 only) are skipped while the camera moves, and come back when it stops
    this.controls.addEventListener('start', () => { this.moving = true; });
    this.controls.addEventListener('end', () => { this.moving = false; this.needs = true; });
    for (const c of [this.cam, this.ortho]) c.layers.enable(1);
    this.tc = new TransformControls(this.cam, this.canvas); this.tc.setSize(isTouchMac() ? 1.25 : 1);
    this.scene.add(this.tc.getHelper());
    this.tc.addEventListener('dragging-changed', (e) => { this.controls.enabled = !e.value; if (e.value) this.tcStart(); else this.tcEnd(); });
    this.tc.addEventListener('objectChange', () => { this.tcChange(); });
    this.tc.addEventListener('change', () => { this.needs = true; });
    this.pivot = new THREE.Object3D(); this.scene.add(this.pivot);
    this.selBoxes = new THREE.Group(); this.helpers.add(this.selBoxes);
    this.measureGroup = new THREE.Group(); this.helpers.add(this.measureGroup);
    this.ray = new THREE.Raycaster(); this.ray.layers.enableAll();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.canvas);
    this.bindPointer();
    this.resize();
  }

  disposeGL() {
    this.ro?.disconnect(); this.tc?.detach(); this.tc?.dispose(); this.controls?.dispose();
    this.unbindPointer?.();
    this.scene?.traverse((o) => { if (o.isMesh || o.isLine || o.isLineSegments) { if (!o.userData.part) o.geometry?.dispose(); if (o.material && !o.userData.part) [].concat(o.material).forEach((m) => m.dispose()); } });
    this.geos.forEach((g) => g.dispose()); this.geos.clear(); this.furnCache?.clear(); this.preCache?.clear(); // cached parts point at geometry just freed
    this.mats?.dispose(); this.envTex?.dispose(); this.envTex = null; this.pmrem?.dispose(); this.pmrem = null;
    this.renderer?.dispose(); this.renderer?.forceContextLoss?.(); this.renderer = null;
    // a canvas whose context was released can't host a new renderer: swap in a fresh one for next time
    const fresh = this.canvas.cloneNode(false); this.canvas.replaceWith(fresh); this.canvas = fresh;
    this.scene = this.world = null; this.labels.innerHTML = '';
  }

  resize() {
    if (!this.renderer) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.updateOrtho(); this.needs = true;
  }

  loop() {
    if (!this.running) return;
    this.raf = requestAnimationFrame(() => this.loop());
    if (!this.needs) return; this.needs = false;
    if (this.detailDirty && !this.moving) this.classifyDetail();
    const lite = this.moving && this.heavy;
    if (lite !== !!this.liteOn) { this.liteOn = lite; for (const c of [this.cam, this.ortho]) if (lite) c.layers.disable(1); else c.layers.enable(1); if (!lite) this.needs = true; }
    if (this.shadowDirty) { this.renderer.shadowMap.needsUpdate = true; this.shadowDirty = false; }
    this.renderer.render(this.scene, this.camera);
    this.drawLabels();
  }

  // Scenes with thousands of parts (large SketchUp imports) stay fluid: parts smaller than ~0.6% of the scene go on
  // layer 1, which the camera skips while orbiting/panning/zooming.
  classifyDetail() {
    this.detailDirty = false; this.world.updateMatrixWorld(); const parts = this.allParts(); this.heavy = parts.length > 2500;
    const sph = new THREE.Sphere();
    if (!this.heavy) { for (const p of parts) p.layers.set(0); return; }
    const R = this.worldBox().getBoundingSphere(sph).radius || 1, lim = R * .006;
    for (const p of parts) { const g = p.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); sph.copy(g.boundingSphere).applyMatrix4(p.matrixWorld); p.layers.set(sph.radius < lim ? 1 : 0); }
  }

  // ---------------------------------------------------------------- objects
  regGeo(g, gid) { g.userData.gid = gid || g.userData.gid || newGid(); this.geos.set(g.userData.gid, g); g.computeBoundingSphere(); return g.userData.gid; }
  makePart(gid, mat, name = '', m = null) {
    const g = this.geos.get(gid);
    // loose edges (imported SketchUp lines) draw as line segments; geometry with its own back faces renders one-sided
    const mesh = g.userData.lines ? new THREE.LineSegments(g, this.lineMat ||= new THREE.LineBasicMaterial({ color: 0x2b2b2b })) : new THREE.Mesh(g, this.mats.get(mat, !!g.userData.back));
    mesh.userData = { part: true, gid, mat, line: !!g.userData.lines }; mesh.name = name; mesh.castShadow = mesh.receiveShadow = !g.userData.lines;
    if (m) { mesh.matrix.fromArray(m); mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale); }
    return mesh;
  }
  makeObject({ name, kind = 'shape', shape = null, def = null, parts = [], children = [] }) {
    const o = new THREE.Group(); o.name = name;
    o.userData = { obj: true, id: crypto.randomUUID?.() || String(Math.random()), name, kind, shape, def: def || newGid(), locked: false };
    parts.forEach((p) => o.add(this.makePart(p.gid, p.mat, p.name, p.m)));
    children.forEach((c) => o.add(c));
    return o;
  }
  objChildren(o) { return o.children.filter((c) => c.userData.obj); }
  parts(o) { return o.children.filter((c) => c.userData.part); }
  shapeObject(type, params = SHAPES[type].p, mat = 'c-white') {
    const g = SHAPES[type].make(params); g.userData.uvMetres = true;
    return this.makeObject({ name: SHAPES[type].name, kind: 'shape', shape: { type, p: { ...params } }, parts: [{ gid: this.regGeo(g), mat }] });
  }
  furnitureObject(id) {
    const f = FURNITURE.find((x) => x.id === id);
    const cached = this.furnCache?.get(id);
    const parts = cached || f.make().map((p) => { p.geo.userData.uvMetres = true; return { gid: this.regGeo(p.geo), mat: p.mat, name: p.name }; });
    (this.furnCache ||= new Map()).set(id, parts);
    return this.makeObject({ name: f.name, kind: 'furniture', def: `furn:${id}`, parts });
  }
  // a parametric preset (presets.js): same parameters → same shared geometry (and one SketchUp component on export)
  presetObject(id, p = null) {
    const d = PRESET.get(id); if (!d) return null;
    const params = { ...d.p, ...(p || {}) }, key = `${id}|${Object.entries(params).map(([k, v]) => `${k}=${+(+v).toFixed(4)}`).join(',')}`;
    let parts = this.preCache?.get(key);
    if (!parts || parts.some((x) => !this.geos.has(x.gid))) {
      parts = presetParts(id, params).map((x) => { x.geo.userData.uvMetres = true; return { gid: this.regGeo(x.geo), mat: x.mat, name: x.name }; });
      (this.preCache ||= new Map()).set(key, parts);
    }
    return this.makeObject({ name: d.name, kind: 'preset', shape: { preset: id, p: params }, def: `pre:${key}`, parts });
  }
  presetEdit(o, k, v) {
    const sh = o.userData.shape; if (!Number.isFinite(v) || v < 0 || (v === 0 && !['e', 's'].includes(k))) return;
    const fresh = this.presetObject(sh.preset, { ...sh.p, [k]: k === 'n' ? Math.max(2, Math.round(v)) : v }); if (!fresh) return;
    // keep materials the user painted, matched by part name
    const painted = new Map(this.parts(o).map((m) => [m.name, m.userData.mat]));
    this.parts(o).forEach((m) => o.remove(m));
    let repainted = false;
    this.parts(fresh).forEach((m) => { const mid = painted.get(m.name); if (mid && mid !== m.userData.mat) { m.userData.mat = mid; m.material = this.mats.get(mid, !!m.geometry.userData.back); repainted = true; } o.add(m); });
    o.userData.shape = fresh.userData.shape; o.userData.def = repainted ? newGid() : fresh.userData.def;
    this.updateSelBoxes(); this.applySettings(); this.commit();
  }
  // a room template (presets.js ROOMS), placed at `at`; returns the objects it added
  buildRoom(id, at = new THREE.Vector3()) {
    const R = ROOMS.find((r) => r.id === id); if (!R) return [];
    const made = [];
    const place = (spec, x, z, ry = 0, params = null, mat = null, name = null, y = 0) => {
      const [t, k] = spec.split(':');
      const o = t === 'pre' ? this.presetObject(k, params) : t === 'furn' ? this.furnitureObject(k) : this.shapeObject(k, params || SHAPES[k].p, mat || 'c-white');
      if (!o) return;
      if (mat && t === 'pre') { const m = this.parts(o)[0]; m.userData.mat = mat; m.material = this.mats.get(mat); o.userData.def = newGid(); }
      if (name) o.name = name;
      o.position.set(at.x + x, at.y + y, at.z + z); o.rotation.y = ry; this.world.add(o); made.push(o);
    };
    R.build(place);
    return made;
  }
  async addRoom(id) {
    const R = ROOMS.find((r) => r.id === id); if (!R) return;
    let at = new THREE.Vector3();
    if (this.objChildren(this.world).length) {
      const ch = await modal(`<h2>Add “${esc(R.name)}”</h2><p>Your scene already has objects. Place the room next to them, or replace the scene (you can undo).</p>
        <div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-secondary" data-close="replace">Replace scene</button><button class="btn-primary" data-close="beside">Place beside</button></div>`);
      if (!ch) return;
      if (ch === 'replace') { this.tc.detach(); this.ctx = null; this.updateCrumb(); this.world.clear(); }
      else { const b = this.worldBox(); at = new THREE.Vector3(b.max.x + 5, 0, (b.min.z + b.max.z) / 2); }
    }
    const made = this.buildRoom(id, at); this.select([]); this.applySettings();
    this.focusBox(this.worldBox(made)); this.commit(); toast(`Added the ${R.name.toLowerCase()} · ${made.length} objects, all editable`);
  }
  focusBox(box) {
    if (box.isEmpty()) return; const c = box.getCenter(new THREE.Vector3()), r = Math.max(.5, box.getBoundingSphere(new THREE.Sphere()).radius);
    if (this.camera === this.ortho) this.useOrtho(false);
    const d = new THREE.Vector3(1, .75, 1).normalize(), dist = r / Math.sin(this.cam.fov * DEG / 2) * 1.05;
    this.controls.target.copy(c); this.cam.position.copy(c).addScaledVector(d, dist); this.controls.update(); this.needs = true;
  }
  makeRoom() {
    const add = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; this.world.add(o); return o; };
    add(this.shapeObject('floor', { w: 6, h: .1, d: 5 }, 't-parquet'), 0, -.1, 0).name = 'Floor';
    add(this.shapeObject('wall', { w: 6, h: 2.7, d: .15 }, 't-plaster'), 0, 0, -2.575).name = 'Back wall';
    add(this.shapeObject('wall', { w: 5.3, h: 2.7, d: .15 }, 'c-sage'), -3.075, 0, .075, Math.PI / 2).name = 'Left wall';
    add(this.furnitureObject('window'), -3.0, .9, .2, Math.PI / 2);
    add(this.furnitureObject('sofa'), 0, 0, -1.9);
    add(this.furnitureObject('rug'), 0, 0, -.6);
    add(this.furnitureObject('coffee'), 0, 0, -.6);
    add(this.furnitureObject('plant'), 2.4, 0, -2.1);
    add(this.furnitureObject('floorlamp'), -2.4, 0, -2.1);
  }

  // ---------------------------------------------------------------- snapshot / undo / save
  snap(o) {
    o.updateMatrix(); const u = o.userData;
    return { id: u.id, name: o.name, def: u.def, kind: u.kind, shape: u.shape, locked: u.locked, hidden: !o.visible, tag: u.tag || undefined, guid: u.guid || undefined, m: o.matrix.toArray(),
      parts: this.parts(o).map((p) => { p.updateMatrix(); return { gid: p.userData.gid, mat: p.userData.mat, name: p.name, m: p.matrix.equals(IDENT) ? null : p.matrix.toArray() }; }),
      children: this.objChildren(o).map((c) => this.snap(c)) };
  }
  unsnap(n) {
    const o = this.makeObject({ name: n.name, kind: n.kind, shape: n.shape, def: n.def, parts: n.parts.filter((p) => this.geos.has(p.gid)), children: n.children.map((c) => this.unsnap(c)) });
    Object.assign(o.userData, { id: n.id, locked: !!n.locked }); o.visible = !n.hidden;
    if (n.tag) o.userData.tag = n.tag; if (n.guid) o.userData.guid = n.guid;
    o.matrix.fromArray(n.m); o.matrix.decompose(o.position, o.quaternion, o.scale);
    return o;
  }
  state() { return this.world.children.filter((c) => c.userData.obj).map((c) => this.snap(c)); }
  setState(objs) {
    const keep = new Set(this.sel.map((o) => o.userData.id)), ctxId = this.ctx?.userData.id;
    this.tc.detach(); this.world.clear();
    objs.forEach((n) => this.world.add(this.unsnap(n)));
    const byId = new Map(); this.world.traverse((o) => { if (o.userData.obj) byId.set(o.userData.id, o); });
    this.ctx = ctxId && byId.get(ctxId) || null;
    this.select([...keep].map((id) => byId.get(id)).filter(Boolean), true);
    this.refreshPanels(); this.shadowDirty = this.needs = this.detailDirty = true;
  }
  commit(initial = false) {
    this.shadowDirty = this.needs = this.detailDirty = true;
    this.history.length = this.hIndex + 1;
    this.history.push({ objs: this.state(), measures: this.measures.map((m) => ({ ...m })) });
    if (this.history.length > 80) this.history.shift();
    this.hIndex = this.history.length - 1;
    if (!initial) { this.dirty = true; this.queueSave(); this.refreshPanels(); }
    this.updateUndo();
  }
  undo() { if (this.hIndex <= 0) return; this.hIndex--; this.restore(); toast('Undo'); }
  redo() { if (this.hIndex >= this.history.length - 1) return; this.hIndex++; this.restore(); toast('Redo'); }
  restore() { const h = this.history[this.hIndex]; this.measures = h.measures.map((m) => ({ ...m })); this.drawMeasures(); this.setState(h.objs); this.dirty = true; this.queueSave(); this.updateUndo(); }
  updateUndo() { this.q('[data-a="undo"]').disabled = this.hIndex <= 0; this.q('[data-a="redo"]').disabled = this.hIndex >= this.history.length - 1; }

  queueSave() { clearTimeout(this.saveTimer); this.q('.s3-saved').textContent = 'Editing…'; this.saveTimer = setTimeout(() => this.save().catch((e) => { console.error(e); toast('Could not save — storage may be full'); }), 1200); }
  async save(final = false) {
    if (!this.project || (!this.dirty && !final)) return;
    const pid = this.project.id, objs = this.history[this.hIndex]?.objs || this.state();
    const gids = new Set(), usedM = new Set([this.paintMat]); const walk = (n) => { n.parts.forEach((p) => { gids.add(p.gid); usedM.add(p.mat); }); n.children.forEach(walk); }; objs.forEach(walk);
    const mats = this.mats.toJSON(usedM), usedT = new Set(mats.custom.map((d) => d.blob).filter(Boolean));
    const newG = [...gids].filter((g) => !this.savedGeos.has(g) && this.geos.has(g)).map((g) => { const a = this.geos.get(g).attributes, ix = this.geos.get(g).index;
      const u = this.geos.get(g).userData;
      return [`s3dg:${pid}:${g}`, { position: a.position.array, normal: a.normal?.array || null, uv: a.uv?.array || null, index: ix?.array || null, uvMetres: !!u.uvMetres, back: u.back || null, lines: !!u.lines }]; });
    const newB = [...this.mats.blobs].filter(([t]) => usedT.has(t) && !this.savedBlobs.has(t)).map(([t, b]) => [`s3dt:${pid}:${t}`, b]);
    if (newG.length || newB.length) { await store.setMany([...newG, ...newB]); newG.forEach(([k]) => this.savedGeos.add(k.split(':')[2])); newB.forEach(([k]) => this.savedBlobs.add(k.split(':')[2])); }
    const cam = { pos: this.camera.position.toArray(), target: this.controls.target.toArray(), ortho: this.camera === this.ortho, zoom: this.ortho.zoom };
    await store.set(`s3d:${pid}`, { v: 1, objects: objs, mats, settings: this.settings, measures: this.measures, cam, paintMat: this.paintMat });
    this.project.updated = Date.now();
    // a hidden page can't render a reliable frame (pagehide/background save): keep the last thumbnail then
    if (!document.hidden && (final || !this.thumbAt || Date.now() - this.thumbAt > 8000)) { this.project.thumb = await this.thumbnail().catch(() => this.project.thumb); this.thumbAt = Date.now(); }
    await store.putProject(this.project);
    this.dirty = false; this.q('.s3-saved').textContent = 'Saved';
  }
  async load(st) {
    const pid = this.project.id;
    for (const d of st.mats?.custom || []) this.mats.add(d);
    const tids = [...new Set((st.mats?.custom || []).map((d) => d.blob).filter(Boolean))];
    const blobs = await store.getMany(tids.map((t) => `s3dt:${pid}:${t}`));
    tids.forEach((t, i) => { if (blobs[i]) { this.mats.blobs.set(t, blobs[i]); this.savedBlobs.add(t); } });
    const gids = new Set(); const walk = (n) => { n.parts.forEach((p) => gids.add(p.gid)); n.children.forEach(walk); }; st.objects.forEach(walk);
    const list = [...gids], recs = await store.getMany(list.map((g) => `s3dg:${pid}:${g}`));
    list.forEach((gid, i) => { const r = recs[i]; if (!r) return; const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(r.position, 3)); if (r.normal) g.setAttribute('normal', new THREE.BufferAttribute(r.normal, 3)); else if (!r.lines) g.computeVertexNormals();
      if (r.lines) g.userData.lines = true; if (r.back?.length) g.userData.back = r.back;
      if (r.uv) g.setAttribute('uv', new THREE.BufferAttribute(r.uv, 2)); if (r.index) g.setIndex(new THREE.BufferAttribute(r.index, 1));
      g.userData.uvMetres = !!r.uvMetres; this.regGeo(g, gid); this.savedGeos.add(gid); });
    Object.assign(this.settings, st.settings || {}); this.measures = st.measures || []; this.paintMat = st.paintMat || this.paintMat;
    st.objects.forEach((n) => this.world.add(this.unsnap(n)));
    this.drawMeasures();
  }
  // drop stored geometry/texture chunks the saved scene no longer uses
  async gcStorage() {
    const pid = this.project.id, st = await store.get(`s3d:${pid}`, null); if (!st) return;
    const used = new Set(); const walk = (n) => { n.parts.forEach((p) => used.add(p.gid)); n.children.forEach(walk); }; st.objects.forEach(walk);
    const usedT = new Set((st.mats?.custom || []).map((d) => d.blob).filter(Boolean));
    const drop = [...(await store.keys(`s3dg:${pid}:`)).filter((k) => !used.has(k.split(':')[2])), ...(await store.keys(`s3dt:${pid}:`)).filter((k) => !usedT.has(k.split(':')[2]))];
    if (drop.length) await store.delMany(drop);
  }
  async thumbnail() {
    this.renderer.render(this.scene, this.camera);
    const c = document.createElement('canvas'), W = 480, src = this.canvas, h = Math.round(W * src.height / src.width); c.width = W; c.height = h;
    c.getContext('2d').drawImage(src, 0, 0, W, h);
    return new Promise((r) => c.toBlob(r, 'image/jpeg', .85));
  }

  // ---------------------------------------------------------------- settings / lighting
  applySettings() {
    const s = this.settings, r = this.renderer;
    const h = (s.time - 6) / 12, el = Math.max(.08, Math.sin(Math.PI * Math.min(1, Math.max(0, h)))) * 70 * DEG, az = (s.north + (h - .5) * 160) * DEG;
    const b = this.worldBox(), c = b.isEmpty() ? new THREE.Vector3() : b.getCenter(new THREE.Vector3()), R = b.isEmpty() ? 10 : Math.max(6, b.getSize(new THREE.Vector3()).length() * .7);
    this.sun.position.set(c.x + Math.cos(az) * Math.cos(el) * R * 2, c.y + Math.sin(el) * R * 2, c.z + Math.sin(az) * Math.cos(el) * R * 2); this.sun.target.position.copy(c);
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.near = .1; sc.far = R * 5; sc.updateProjectionMatrix();
    const warm = Math.min(1, Math.abs(h - .5) * 2); this.sun.color.setRGB(1, 1 - warm * .18, 1 - warm * .42);
    this.sun.intensity = (s.realistic ? 2.6 : 2) * (.45 + .55 * Math.sin(Math.PI * Math.min(1, Math.max(0, h))));
    this.sun.castShadow = s.shadows; this.ground.visible = s.shadows; this.sun.shadow.radius = s.realistic ? 4 : 1;
    this.shadowDirty = true;
    if (s.realistic) { if (!this.envTex) { this.pmrem = new THREE.PMREMGenerator(r); this.envTex = this.pmrem.fromScene(new RoomEnvironment(), .04).texture; } this.scene.environment = this.envTex; this.scene.environmentIntensity = .55; this.hemi.intensity = .35; r.toneMapping = THREE.ACESFilmicToneMapping; }
    else { this.scene.environment = null; this.hemi.intensity = 1.15; r.toneMapping = THREE.NeutralToneMapping; }
    this.scene.background = new THREE.Color(s.bg === 'dark' ? '#1d1e21' : s.bg === 'sky' ? '#bcd6ec' : '#e7e8ea');
    this.grid.visible = s.grid; this.axes.visible = s.grid;
    const gs = Math.max(60, R * 6); this.ground.scale.set(gs, 1, gs); this.ground.position.set(c.x, 0, c.z);
    this.tc.setTranslationSnap(s.snap ? s.step : null); this.tc.setRotationSnap(s.snap ? 15 * DEG : null); this.tc.setScaleSnap(s.snap ? .05 : null);
    this.q('[data-v="snap"]').classList.toggle('on', s.snap);
    this.needs = true;
  }
  worldBox(objs = this.world?.children || []) { const b = new THREE.Box3(); objs.forEach((o) => { if (o.visible) b.expandByObject(o); }); return b; }

  // ---------------------------------------------------------------- camera
  setCam({ pos, target, ortho, zoom }) {
    this.cam.position.fromArray(pos); this.controls.target.fromArray(target);
    if (ortho) { this.ortho.zoom = zoom || 1; this.useOrtho(true); } this.controls.update(); this.needs = true;
  }
  useOrtho(on) {
    const from = this.camera, to = on ? this.ortho : this.cam; if (from === to) return;
    to.position.copy(from.position); to.quaternion.copy(from.quaternion); this.camera = to; this.updateOrtho();
    this.controls.object = to; this.tc.camera = to; this.controls.update();
    this.q('[data-v="persp"]').textContent = on ? 'Parallel' : 'Perspective'; this.needs = true;
  }
  updateOrtho() {
    const d = this.cam.position.distanceTo(this.controls?.target || new THREE.Vector3()), h = Math.tan(this.cam.fov * DEG / 2) * d, a = this.cam.aspect;
    Object.assign(this.ortho, { left: -h * a, right: h * a, top: h, bottom: -h }); this.ortho.updateProjectionMatrix();
  }
  viewBtn(v) {
    if (v === 'persp') return this.useOrtho(this.camera !== this.ortho);
    if (v === 'snap') { this.settings.snap = !this.settings.snap; this.applySettings(); toast(this.settings.snap ? `Snap on (${this.fmt(this.settings.step)} grid, 15°)` : 'Snap off'); return; }
    const box = v === 'fit' && this.sel.length ? this.worldBox(this.sel) : this.worldBox();
    const c = box.isEmpty() ? new THREE.Vector3(0, .5, 0) : box.getCenter(new THREE.Vector3()), r = box.isEmpty() ? 4 : Math.max(.5, box.getBoundingSphere(new THREE.Sphere()).radius);
    const dist = r / Math.sin(this.cam.fov * DEG / 2) * 1.08;
    const dir = { iso: [1, .75, 1], top: [0, 1, .0001], front: [0, 0, 1], right: [1, 0, 0] }[v] || this.camera.position.clone().sub(this.controls.target).normalize().toArray();
    const d = new THREE.Vector3(...dir).normalize();
    this.controls.target.copy(c); this.camera.position.copy(c).addScaledVector(d, dist);
    if (this.camera === this.ortho) { this.cam.position.copy(this.camera.position); this.ortho.zoom = 1; this.updateOrtho(); }
    this.cam.near = Math.max(.01, dist / 2000); this.cam.far = Math.max(1000, dist * 20); this.cam.updateProjectionMatrix();
    this.controls.update(); this.needs = true;
  }

  // ---------------------------------------------------------------- selection
  select(list, quiet = false) {
    this.sel = [...new Set(list)].filter((o) => o && o.userData.obj);
    this.selBoxes.clear();
    for (const o of this.sel) { const h = new THREE.BoxHelper(o, 0x5b8cff); h.material.depthTest = false; h.renderOrder = 3; h.userData.of = o; this.selBoxes.add(h); }
    this.attachGizmo();
    if (!quiet) { this.refreshPanels(); if (this.sel.length && this.tab === 'add') this.setTab('edit'); }
    this.needs = true;
  }
  updateSelBoxes() { this.selBoxes.children.forEach((h) => h.update()); }
  attachGizmo() {
    const xf = ['move', 'rotate', 'scale'].includes(this.tool), movable = this.sel.filter((o) => !o.userData.locked);
    if (!xf || !movable.length) { this.tc.detach(); return; }
    this.tc.setMode({ move: 'translate', rotate: 'rotate', scale: 'scale' }[this.tool]);
    if (movable.length === 1) { this.tc.setSpace(this.tool === 'move' ? 'world' : 'local'); this.tc.attach(movable[0]); }
    else { const b = this.worldBox(movable); b.getCenter(this.pivot.position); this.pivot.position.y = b.min.y; this.pivot.quaternion.identity(); this.pivot.scale.set(1, 1, 1); this.pivot.updateMatrixWorld(); this.tc.setSpace('world'); this.tc.attach(this.pivot); }
  }
  tcStart() { this.tcMoved = false; this.pivot.updateMatrixWorld(); this.pivotInv = this.pivot.matrixWorld.clone().invert(); this.tcStarts = this.sel.map((o) => o.matrixWorld.clone()); }
  tcChange() {
    this.tcMoved = true;
    if (this.tc.object === this.pivot) {
      this.pivot.updateMatrixWorld(); const delta = this.pivot.matrixWorld.clone().multiply(this.pivotInv);
      this.sel.forEach((o, i) => { if (o.userData.locked) return; const w = delta.clone().multiply(this.tcStarts[i]); const local = o.parent.matrixWorld.clone().invert().multiply(w); local.decompose(o.position, o.quaternion, o.scale); });
    }
    this.updateSelBoxes(); this.liveProps(); this.shadowDirty = this.needs = true;
  }
  tcEnd() { this.justDragged = true; if (this.tcMoved) { this.applySettings(); this.commit(); } }

  pickables() { const out = []; (this.ctx || this.world).traverseVisible((o) => { if (o.userData.part) out.push(o); }); return out; }
  ndc(e) { const r = this.canvas.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
  hit(e, objs = this.pickables()) {
    this.ray.setFromCamera(this.ndc(e), this.camera);
    // edges are picked within ~6 px: convert that to world units at the orbit target's distance
    const h = this.canvas.clientHeight || 600, d = this.camera.isOrthographicCamera ? 0 : this.camera.position.distanceTo(this.controls.target);
    this.ray.params.Line.threshold = 6 * (this.camera.isOrthographicCamera ? (this.camera.top - this.camera.bottom) / this.camera.zoom / h : 2 * d * Math.tan(this.camera.fov * DEG / 2) / h);
    return this.ray.intersectObjects(objs, false)[0] || null;
  }
  ownerOf(mesh) { // the object at the current editing level that contains this part
    const root = this.ctx || this.world; let o = mesh; while (o && o.parent !== root) o = o.parent; return o?.userData.obj ? o : null;
  }
  groundPoint(e, y = 0) { this.ray.setFromCamera(this.ndc(e), this.camera); const p = new THREE.Vector3(); return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null; }
  snapV(v) { if (!this.settings.snap) return v; const s = this.settings.step; v.x = Math.round(v.x / s) * s; v.z = Math.round(v.z / s) * s; return v; }

  // ---------------------------------------------------------------- pointer
  bindPointer() {
    const c = this.canvas; let down = null;
    const onDown = (e) => {
      if (e.button === 2 || !e.isPrimary) { this.cancelOp?.(); return; }
      down = { x: e.clientX, y: e.clientY, t: performance.now(), dragged: false, tcAxis: this.tc.axis };
      this.justDragged = false;
      if (this.tc.axis) return; // the gizmo handles it
      const op = this.startOp(e);
      if (op) { this.controls.enabled = false; try { c.setPointerCapture(e.pointerId); } catch { /* not capturable */ } this.op = op; }
    };
    const onMove = (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.dragged = true;
      if (this.op && e.isPrimary) { this.op.move?.(e); this.shadowDirty = this.needs = true; return; }
      if (!down && e.pointerType !== 'touch') this.hover?.(e);
    };
    const onUp = (e) => {
      if (!e.isPrimary) return;
      if (this.op) { const op = this.op; this.op = null; this.controls.enabled = true; op.up?.(e, down); down = null; this.needs = true; return; }
      if (down && !down.dragged && !this.justDragged && !down.tcAxis && performance.now() - down.t < 600) this.tap(e);
      down = null;
    };
    this.cancelOp = () => { if (this.op) { this.op.cancel?.(); this.op = null; this.controls.enabled = true; this.needs = true; } };
    c.addEventListener('pointerdown', onDown); addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', this.cancelOp);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('dblclick', (e) => this.doubleTap(e));
    this.unbindPointer = () => { c.removeEventListener('pointerdown', onDown); removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', this.cancelOp); };
  }

  tap(e) {
    const now = performance.now(); if (now - (this.lastTap || 0) < 320 && e.pointerType !== 'mouse') { this.lastTap = 0; return this.doubleTap(e); } this.lastTap = now;
    if (this.tool === 'tape') return this.tapeTap(e);
    if (this.tool === 'paint') return this.paintTap(e);
    if (this.tool === 'pushpull') return this.repeatPull(e);
    if (this.tool === 'orbit' || this.tool === 'rect') return;
    const h = this.hit(e);
    if (!h) { if (this.ctx && !this.hit(e, this.allParts())) this.exitContext(); else if (!h) this.select([]); return; }
    const o = this.ownerOf(h.object); if (!o) return;
    if (e.shiftKey || e.metaKey || this.multi) this.select(this.sel.includes(o) ? this.sel.filter((x) => x !== o) : [...this.sel, o]);
    else this.select([o]);
  }
  allParts() { const out = []; this.world.traverseVisible((o) => { if (o.userData.part) out.push(o); }); return out; }
  doubleTap(e) {
    if (this.tool === 'tape' || this.tool === 'rect') return;
    const h = this.hit(e); if (!h) { this.exitContext(); return; }
    const o = this.ownerOf(h.object);
    if (o && this.objChildren(o).length) { this.enterContext(o); const h2 = this.hit(e); const inner = h2 && this.ownerOf(h2.object); if (inner) this.select([inner]); }
    else if (o) this.focusSel();
  }
  enterContext(o) { this.ctx = o; this.select([]); this.updateCrumb(); toast(`Editing inside “${o.name}”. Tap outside to leave.`); }
  exitContext() { if (!this.ctx) { this.select([]); return; } const prev = this.ctx; const up = prev.parent; this.ctx = up === this.world ? null : up; this.select([prev]); this.updateCrumb(); }
  updateCrumb() {
    const el = this.q('.s3-crumb'); if (!this.ctx) { el.hidden = true; return; }
    const path = []; for (let o = this.ctx; o && o !== this.world; o = o.parent) path.unshift(o);
    el.hidden = false; el.innerHTML = `<button data-c="-1">Model</button>${path.map((o, i) => `${svg('chevron')}<button data-c="${i}">${esc(o.name)}</button>`).join('')}<button class="x" data-c="-1">Done</button>`;
    el.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => { const i = +b.dataset.c; this.ctx = i < 0 ? null : path[i]; this.select(i < 0 ? [path[0]] : []); this.updateCrumb(); });
  }

  // tool operations that drag on the model (push/pull, rectangle, measure)
  startOp(e) {
    if (this.tool === 'pushpull') return this.pullOp(e);
    if (this.tool === 'rect') return this.rectOp(e);
    if (this.tool === 'tape' && !this.tapeA) { const p = this.snapPoint(e); if (!p) return null; this.tapeA = p; return { move: (ev) => { this.tapeB = this.snapPoint(ev) || this.tapeB; this.drawMeasures(); }, up: (ev, d) => { if (d?.dragged && this.tapeB) this.finishTape(); }, cancel: () => { this.tapeA = this.tapeB = null; this.drawMeasures(); } }; }
    return null;
  }

  pullOp(e) {
    const h = this.hit(e); if (!h) return null;
    const mesh = h.object, owner = this.ownerOf(mesh); if (owner?.userData.locked) { toast('That object is locked'); return null; }
    if (!mesh.isMesh) { toast('Edges have no faces to push or pull'); return null; }
    let g = mesh.geometry; if (g.attributes.position.count > 600000) { toast('This part is too detailed to push/pull'); return null; }
    let tri = h.faceIndex, src = g.index ? soup(g.clone()) : g;
    // imported faces with a separate back side: push/pull the front; the back side is dropped from the edited part
    if (g.userData.back) { const r = withoutTris(g, new Set(g.userData.back), tri); if (r.tri < 0) { r.g.dispose(); toast('That’s the back of a face: push/pull it from the other side'); return null; } src = r.g; tri = r.tri; }
    const R = planarRegion(src, tri); if (!R) return null;
    // moving the face by d local units moves it M·n·d in the world: drag along that direction
    const dirW = R.normal.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld)), unit = dirW.length() || 1, nW = dirW.normalize();
    const origin = h.point.clone(), old = mesh.geometry; let dist = 0, preview = null;
    const hl = this.regionHighlight(src, R.tris, mesh); this.helpers.add(hl);
    const label = this.tmpLabel();
    const op = {
      move: (ev) => {
        this.ray.setFromCamera(this.ndc(ev), this.camera);
        const d = closestOnLine(this.ray.ray, origin, nW); let dw = d; if (this.settings.snap) dw = Math.round(dw / this.settings.step) * this.settings.step;
        if (Math.abs(dw - dist) < 1e-6) return; dist = dw;
        preview?.dispose(); preview = Math.abs(dist) > 1e-5 ? pushPull(src, tri, dist / unit) : null;
        mesh.geometry = preview || old; hl.visible = !preview;
        label.show(ev, `${dist > 0 ? '↑' : '↓'} ${this.fmt(Math.abs(dist))}`);
      },
      up: () => {
        this.helpers.remove(hl); hl.geometry.dispose(); label.remove();
        if (!preview) { mesh.geometry = old; return; }
        preview.userData.uvMetres = true; const gid = this.regGeo(preview); mesh.userData.gid = gid; mesh.geometry = preview;
        if (owner) { owner.userData.def = newGid(); if (owner.userData.kind === 'shape' || owner.userData.kind === 'rect') owner.userData.kind = 'solid'; }
        this.lastPull = dist / unit; this.updateSelBoxes(); this.applySettings(); this.commit(); this.hint(TOOLS.find((t) => t[0] === 'pushpull')[3]);
      },
      cancel: () => { this.helpers.remove(hl); label.remove(); preview?.dispose(); mesh.geometry = old; },
    };
    return op;
  }
  repeatPull(e) {
    if (!this.lastPull) return; const h = this.hit(e); if (!h || !h.object.isMesh) return; const mesh = h.object; let g = mesh.geometry.index ? soup(mesh.geometry.clone()) : mesh.geometry, tri = h.faceIndex;
    if (mesh.geometry.userData.back) { const r = withoutTris(mesh.geometry, new Set(mesh.geometry.userData.back), tri); if (r.tri < 0) return; g = r.g; tri = r.tri; }
    const out = pushPull(g, tri, this.lastPull); if (!out) return; out.userData.uvMetres = true;
    mesh.userData.gid = this.regGeo(out); mesh.geometry = out; const o = this.ownerOf(mesh); if (o) o.userData.def = newGid(); this.commit(); toast(`Pulled ${this.fmt(Math.abs(this.lastPull))} again`);
  }
  regionHighlight(g, tris, mesh) {
    const p = g.attributes.position.array, a = new Float32Array(tris.length * 9); tris.forEach((t, i) => a.set(p.subarray(t * 9, t * 9 + 9), i * 9));
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const m = new THREE.Mesh(hg, new THREE.MeshBasicMaterial({ color: 0x5b8cff, transparent: true, opacity: .35, depthTest: false, side: THREE.DoubleSide }));
    m.matrixAutoUpdate = false; m.matrix.copy(mesh.matrixWorld); m.renderOrder = 4; return m;
  }

  rectOp(e) {
    const h = this.hit(e); let n, p0, onFace = false;
    if (h && h.face) { n = h.face.normal.clone().transformDirection(h.object.matrixWorld); p0 = h.point.clone(); onFace = true; }
    else { p0 = this.groundPoint(e); if (!p0) return null; n = new THREE.Vector3(0, 1, 0); }
    if (!onFace || Math.abs(n.y) > .999) { this.snapV(p0); if (!onFace) p0.y = 0; }
    const u = Math.abs(n.y) > .99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize(), w = new THREE.Vector3().crossVectors(u, n);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, p0);
    const prev = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5b8cff, transparent: true, opacity: .35, side: THREE.DoubleSide, depthTest: false }));
    prev.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, n, w)); prev.visible = false; prev.renderOrder = 4; this.helpers.add(prev);
    const label = this.tmpLabel(); let W = 0, D = 0, ctr = null;
    return {
      move: (ev) => {
        this.ray.setFromCamera(this.ndc(ev), this.camera); const q = new THREE.Vector3(); if (!this.ray.ray.intersectPlane(plane, q)) return;
        const dv = q.sub(p0); let a = dv.dot(u), b = dv.dot(w);
        if (this.settings.snap) { const s = this.settings.step; a = Math.round(a / s) * s; b = Math.round(b / s) * s; }
        W = a; D = b; ctr = p0.clone().addScaledVector(u, a / 2).addScaledVector(w, b / 2).addScaledVector(n, .0008);
        prev.position.copy(ctr); prev.scale.set(Math.max(1e-4, Math.abs(a)), 1, Math.max(1e-4, Math.abs(b))); prev.visible = true;
        label.show(ev, `${this.fmt(Math.abs(a))} × ${this.fmt(Math.abs(b))}`);
      },
      up: () => {
        this.helpers.remove(prev); prev.geometry.dispose(); prev.material.dispose(); label.remove();
        if (!ctr || Math.abs(W) < .005 || Math.abs(D) < .005) return;
        const o = this.shapeObject('rect', { w: Math.abs(W), d: Math.abs(D) }, onFace ? 'c-warm' : 'c-white'); o.name = 'Rectangle'; o.userData.kind = 'rect';
        o.position.copy(ctr); o.quaternion.copy(prev.quaternion); (this.ctx || this.world).add(o); o.updateMatrixWorld();
        if (this.ctx) { const inv = this.ctx.matrixWorld.clone().invert(); o.applyMatrix4(inv); }
        this.select([o], true); this.commit(); this.setTool('pushpull'); this.hint('Now drag the rectangle with Push/Pull to give it height.');
      },
      cancel: () => { this.helpers.remove(prev); label.remove(); },
    };
  }

  // measuring
  snapPoint(e) {
    const h = this.hit(e, this.allParts());
    if (!h) { const g = this.groundPoint(e); return g && this.snapV(g).toArray(); }
    // snap to the nearest corner of the face under the pointer (within 16 px)
    const g = h.object.geometry, idx = h.object.isLineSegments ? [h.index, h.index + 1] : g.index ? [0, 1, 2].map((k) => g.index.array[h.faceIndex * 3 + k]) : [0, 1, 2].map((k) => h.faceIndex * 3 + k);
    const r = this.canvas.getBoundingClientRect(); let best = null, bd = 16;
    for (const i of idx) { const v = new THREE.Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(h.object.matrixWorld), s = v.clone().project(this.camera); const d = Math.hypot((s.x + 1) / 2 * r.width + r.left - e.clientX, (1 - s.y) / 2 * r.height + r.top - e.clientY); if (d < bd) { bd = d; best = v; } }
    return (best || h.point).toArray();
  }
  tapeTap(e) {
    const p = this.snapPoint(e); if (!p) return;
    if (!this.tapeA) { this.tapeA = p; this.hint('Now tap the second point.'); this.drawMeasures(); return; }
    this.tapeB = p; this.finishTape();
  }
  finishTape() {
    const a = this.tapeA, b = this.tapeB; this.tapeA = this.tapeB = null;
    if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-4) { this.measures.push({ a, b }); this.commit(); }
    this.drawMeasures(); this.hint(TOOLS.find((t) => t[0] === 'tape')[3]);
  }
  drawMeasures() {
    if (!this.measureGroup) return;
    this.measureGroup.children.forEach((c) => { c.geometry.dispose(); c.material.dispose(); }); this.measureGroup.clear();
    const list = [...this.measures]; if (this.tapeA) list.push({ a: this.tapeA, b: this.tapeB || this.tapeA, live: true });
    for (const m of list) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...m.a), new THREE.Vector3(...m.b)]);
      const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: 0xff7a1a, dashSize: .08, gapSize: .05, depthTest: false })); l.computeLineDistances(); l.renderOrder = 5; l.userData.m = m;
      const dots = new THREE.Points(g.clone(), new THREE.PointsMaterial({ color: 0xff7a1a, size: 9, sizeAttenuation: false, depthTest: false })); dots.renderOrder = 5;
      this.measureGroup.add(l, dots);
    }
    this.needs = true;
  }
  drawLabels() {
    const r = this.canvas.getBoundingClientRect(), html = [], v = new THREE.Vector3();
    const list = [...this.measures]; if (this.tapeA && this.tapeB) list.push({ a: this.tapeA, b: this.tapeB });
    list.forEach((m, i) => {
      v.set((m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2, (m.a[2] + m.b[2]) / 2).project(this.camera); if (v.z > 1) return;
      const d = Math.hypot(m.a[0] - m.b[0], m.a[1] - m.b[1], m.a[2] - m.b[2]);
      html.push(`<span class="s3-dim" data-i="${i < this.measures.length ? i : ''}" style="left:${(v.x + 1) / 2 * r.width}px;top:${(1 - v.y) / 2 * r.height}px">${this.fmt(d)}</span>`);
    });
    this.labels.innerHTML = html.join('');
  }
  tmpLabel() {
    const el = document.createElement('span'); el.className = 's3-dim live'; el.hidden = true; this.el.append(el);
    return { show: (e, t) => { el.hidden = false; el.textContent = t; el.style.left = `${e.clientX + 18}px`; el.style.top = `${e.clientY - 26}px`; }, remove: () => el.remove() };
  }
  fmt(m) {
    if (this.settings.units === 'imperial') { const inch = m * 39.3700787, ft = Math.floor(inch / 12 + 1e-6), i = inch - ft * 12; return ft ? `${ft}′ ${i.toFixed(1)}″` : `${inch.toFixed(1)}″`; }
    return Math.abs(m) < 1 ? `${Math.round(m * 1000) / 10} cm` : `${m.toFixed(2)} m`;
  }

  // painting
  paintTap(e) {
    const h = this.hit(e, this.allParts().filter((p) => !p.userData.line)); if (!h) return;
    this.paintPart(h.object, this.paintMat); this.commit();
  }
  paintPart(mesh, mid) {
    const owner = (() => { let o = mesh.parent; while (o && !o.userData.obj) o = o.parent; return o; })();
    if (owner?.userData.locked) return;
    // library textures are laid out in metres: give imported parts metre UVs (box projection) first
    if (this.mats.usesMetres(mid) && !mesh.geometry.userData.uvMetres) {
      const ws = new THREE.Vector3(); mesh.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), ws);
      const back = mesh.geometry.userData.back; // soup keeps the triangle order, so the back-side list still applies
      const g = boxUV(soup(mesh.geometry.clone()), ws.toArray()); g.userData.uvMetres = true; if (back) g.userData.back = back; mesh.userData.gid = this.regGeo(g); mesh.geometry = g;
    }
    mesh.userData.mat = mid; mesh.material = this.mats.get(mid, !!mesh.geometry.userData.back); if (owner) owner.userData.def = newGid();
    this.needs = true;
  }

  // ---------------------------------------------------------------- tools & keys
  setTool(t) {
    this.cancelOp?.(); this.tool = t; this.tapeA = this.tapeB = null; this.drawMeasures();
    this.el.querySelectorAll('.s3-rail [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
    this.controls.enabled = true; this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    this.attachGizmo(); this.hint(TOOLS.find((x) => x[0] === t)[3]);
    this.canvas.style.cursor = { pushpull: 'ns-resize', rect: 'crosshair', tape: 'crosshair', paint: 'cell' }[t] || 'default';
  }
  hint(t) { this.q('.s3-hint').textContent = t; }
  onKey(e) {
    if (!this.project || e.target.closest?.('input,textarea,[contenteditable]') || document.getElementById('modal')?.hidden === false) return;
    const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
    if (mod && k === 'z') { e.preventDefault(); return e.shiftKey ? this.redo() : this.undo(); }
    if (mod && k === 'y') { e.preventDefault(); return this.redo(); }
    if (mod && k === 'd') { e.preventDefault(); return this.duplicate(); }
    if (mod && k === 'g') { e.preventDefault(); return e.shiftKey ? this.ungroup() : this.group(); }
    if (mod && k === 'a') { e.preventDefault(); return this.select(this.objChildren(this.ctx || this.world)); }
    if (mod) return;
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); return this.remove(); }
    if (k === 'escape') { this.cancelOp(); this.tapeA = null; this.drawMeasures(); return this.ctx ? this.exitContext() : this.select([]); }
    if (k === 'f') return this.focusSel();
    if (k === 'z' && e.shiftKey) return this.viewBtn('fit');
    if (k.startsWith('arrow') && this.sel.length) { e.preventDefault(); const s = this.settings.step, d = { arrowleft: [-s, 0, 0], arrowright: [s, 0, 0], arrowup: e.shiftKey ? [0, s, 0] : [0, 0, -s], arrowdown: e.shiftKey ? [0, -s, 0] : [0, 0, s] }[k]; this.sel.forEach((o) => { if (!o.userData.locked) o.position.add(new THREE.Vector3(...d)); }); this.updateSelBoxes(); clearTimeout(this.nudgeT); this.nudgeT = setTimeout(() => this.commit(), 400); this.needs = true; this.liveProps(); return; }
    const t = TOOLS.find((x) => x[2].toLowerCase() === k); if (t) this.setTool(t[0]);
  }
  focusSel() { this.viewBtn('fit'); }

  // ---------------------------------------------------------------- edit actions
  addObject(o, at) {
    const parent = this.ctx || this.world;
    if (at) o.position.copy(at); parent.add(o);
    if (this.ctx) { o.updateMatrixWorld(); const inv = this.ctx.matrixWorld.clone().invert(); o.applyMatrix4(inv); }
    this.select([o]); this.applySettings(); this.commit();
  }
  duplicate() {
    if (!this.sel.length) return;
    const step = Math.max(.25, this.settings.step * 4), copies = this.sel.map((o) => { const c = this.unsnap({ ...this.snap(o), id: crypto.randomUUID?.() || String(Math.random()) }); this.reId(c); c.name = o.name; c.position.x += step; c.position.z += step; o.parent.add(c); return c; });
    this.select(copies); this.commit(); toast(copies.length > 1 ? `Duplicated ${copies.length} objects` : 'Duplicated (a linked copy: edits with Push/Pull make it unique)');
  }
  reId(o) { o.traverse((x) => { if (x.userData.obj) x.userData.id = crypto.randomUUID?.() || String(Math.random()); }); }
  remove() {
    if (!this.sel.length) return; const n = this.sel.length; this.tc.detach();
    this.sel.forEach((o) => o.parent?.remove(o)); this.select([]); this.commit(); toast(n > 1 ? `Deleted ${n} objects` : 'Deleted');
  }
  group() {
    const list = this.sel.filter((o) => o.parent === (this.ctx || this.world)); if (list.length < 1) return;
    const parent = this.ctx || this.world, g = this.makeObject({ name: list.length > 1 ? 'Group' : `${list[0].name} group`, kind: 'group' });
    const b = this.worldBox(list); b.getCenter(g.position); g.position.y = b.min.y; parent.add(g); g.updateMatrixWorld();
    list.forEach((o) => g.attach(o)); this.select([g]); this.commit(); toast(`Grouped ${list.length} object${list.length > 1 ? 's' : ''}`);
  }
  ungroup() {
    const out = [];
    for (const g of this.sel) { const kids = this.objChildren(g); if (!kids.length) continue; const parent = g.parent;
      kids.forEach((k) => { parent.attach(k); out.push(k); });
      if (this.parts(g).length) { const rest = this.makeObject({ name: g.name, kind: g.userData.kind, def: g.userData.def }); this.parts(g).forEach((p) => rest.add(p)); rest.position.copy(g.position); rest.quaternion.copy(g.quaternion); rest.scale.copy(g.scale); parent.add(rest); out.push(rest); }
      parent.remove(g); }
    if (!out.length) return toast('Nothing to ungroup');
    this.select(out); this.commit(); toast('Ungrouped');
  }
  makeUnique() { this.sel.forEach((o) => o.traverse((x) => { if (x.userData.obj) x.userData.def = newGid(); })); this.commit(); toast('Made unique'); }
  dropToFloor() {
    this.sel.forEach((o) => { if (o.userData.locked) return; const b = this.worldBox([o]); o.position.y -= b.min.y; o.updateMatrixWorld(); }); this.updateSelBoxes(); this.commit(); toast('Dropped to the floor');
  }
  align(axis, where) {
    if (this.sel.length < 2) return; const boxes = this.sel.map((o) => this.worldBox([o])), all = this.worldBox(this.sel), i = { x: 'x', y: 'y', z: 'z' }[axis];
    const target = where === 'min' ? all.min[i] : where === 'max' ? all.max[i] : (all.min[i] + all.max[i]) / 2;
    this.sel.forEach((o, k) => { if (o.userData.locked) return; const b = boxes[k], cur = where === 'min' ? b.min[i] : where === 'max' ? b.max[i] : (b.min[i] + b.max[i]) / 2; const d = new THREE.Vector3(); d[i] = target - cur; o.position.add(this.toLocalDelta(o, d)); });
    this.updateSelBoxes(); this.commit();
  }
  distribute(axis) {
    if (this.sel.length < 3) return toast('Select three or more objects to distribute');
    const list = this.sel.map((o) => ({ o, b: this.worldBox([o]) })).sort((a, b) => a.b.min[axis] - b.b.min[axis]);
    const first = list[0].b.getCenter(new THREE.Vector3())[axis], last = list.at(-1).b.getCenter(new THREE.Vector3())[axis];
    list.forEach(({ o, b }, k) => { const c = b.getCenter(new THREE.Vector3())[axis], d = new THREE.Vector3(); d[axis] = first + (last - first) * k / (list.length - 1) - c; o.position.add(this.toLocalDelta(o, d)); });
    this.updateSelBoxes(); this.commit();
  }
  toLocalDelta(o, d) { const m = new THREE.Matrix3().setFromMatrix4(o.parent.matrixWorld).invert(); return d.clone().applyMatrix3(m); }
  setLock(v) { this.sel.forEach((o) => { o.userData.locked = v; }); this.attachGizmo(); this.commit(); }
  setMaterialOnSel(mid) { this.sel.forEach((o) => o.traverse((x) => { if (x.userData.part && !x.userData.line) this.paintPart(x, mid); })); this.commit(); }

  action(a, btn) {
    if (a === 'back') return this.app.showProjects('3d');
    if (a === 'undo') return this.undo();
    if (a === 'redo') return this.redo();
    if (a === 'rename') return this.rename();
    if (a === 'easy') return this.setEasy(!this.easy);
    if (a === 'more') return showMenu(this.q('.s3-menu'), [
      { header: this.project?.name || 'Project' },
      { label: 'Save Project', action: async () => { await this.save(); this.dirty = false; toast('Project saved'); } },
      { label: 'Rename…', action: () => this.rename() },
      { label: 'Duplicate', action: () => this.duplicateProject() },
      { label: 'Save As…', action: () => this.saveAsProject() },
      { sep: true },
      { label: 'Import…', action: () => this.action('import', btn) },
      { label: 'Export…', action: () => this.action('export', btn) },
      { sep: true },
      { label: 'Material Studio…', action: () => this.materialStudio() },
      { label: 'Send to Drawing as line art', action: () => this.sendLineArt() },
      { label: 'Project Settings…', action: () => this.projectSettings() },
      { label: 'Reset Camera', action: () => this.resetCamera() },
      { sep: true },
      { label: 'Delete Project…', danger: true, action: () => this.deleteProject() },
    ], btn);
    if (a === 'import') return showMenu(this.q('.s3-menu'), [
      { header: 'Import into this scene' },
      { label: 'SketchUp model (.skp)', action: () => this.pickFile('.skp') },
      { label: 'glTF / GLB model', action: () => this.pickFile('.glb,.gltf') },
      { label: 'OBJ model (.obj, or .zip with .mtl + textures)', action: () => this.pickFile('.obj,.zip') },
      { label: 'STL model', action: () => this.pickFile('.stl') },
    ], btn);
    if (a === 'export') return showMenu(this.q('.s3-menu'), [
      { header: 'Export' },
      { label: 'SketchUp (.skp, SketchUp 2017+)', action: () => this.exportAs('skp') },
      { label: 'GLB (glTF binary)', action: () => this.exportAs('glb') },
      { label: 'OBJ + MTL + textures (.zip)', action: () => this.exportAs('obj') },
      { label: 'STL (3D printing)', action: () => this.exportAs('stl') },
      { label: 'PNG image (2×)', action: () => this.exportAs('png') },
    ], btn);
  }
  async duplicateProject(name) {
    await this.save(true).catch(() => {});
    try { const c = await store.duplicateProject(this.project.id, name); toast(`Created “${c.name}” in your 3D projects`); return c; }
    catch (err) { console.error(err); toast('Could not duplicate — storage may be full'); return null; }
  }
  async saveAsProject() {
    const { promptText } = await import('../editor.js'); const n = await promptText('Save As', `${this.project.name} copy`); if (!n) return;
    const c = await this.duplicateProject(n); if (c) this.app.openProject(c.id);
  }
  async deleteProject() {
    const p = this.project;
    const ok = await modal(`<h2>Delete “${esc(p.name)}”?</h2><p>This permanently removes the 3D model, its imported geometry and textures from this iPad. It can’t be undone.</p>
      <div class="actions"><button class="btn-secondary" data-close>Cancel</button><button class="btn-primary" data-close="yes" style="background:#ff6b6b;color:#fff">Delete</button></div>`);
    if (ok !== 'yes') return;
    this.discard = true; // closing must not save the project back
    await this.app.showProjects('3d').catch(() => {});
    await store.deleteProject(p.id); toast('Deleted'); this.app.projects.render();
  }
  resetCamera() { if (this.camera === this.ortho) this.useOrtho(false); this.viewBtn('iso'); this.dirty = true; this.queueSave(); toast('Camera reset'); }
  projectSettings() {
    const p = this.project;
    modal(`<h2>Project Settings</h2><p class="muted">${esc(p.name)} · created ${new Date(p.created || Date.now()).toLocaleDateString()}</p>
      <div class="s3-pane s3-pset"></div><div class="actions"><button class="btn-primary" data-close>Done</button></div>`, (box) => this.renderScene(box.querySelector('.s3-pset')));
  }
  async rename() {
    const { promptText } = await import('../editor.js'); const n = await promptText('Rename Project', this.project.name);
    if (n) { this.project.name = n; this.q('.s3-title').textContent = n; await store.putProject(this.project); }
  }
  pickFile(accept) { const f = this.q('.s3-file'); f.accept = isTouchMac() && accept === '.skp' ? '' : accept; f.click(); }
  busy(msg) { const b = this.q('.s3-busy'); b.hidden = !msg; if (msg) b.querySelector('span').textContent = msg; }

  async importFile(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['skp', 'glb', 'gltf', 'obj', 'stl', 'zip'].includes(ext)) return toast('Choose a .skp, .glb, .gltf, .obj (or .obj .zip) or .stl file');
    this.busy(`Opening ${file.name}…`);
    try {
      const res = await IO.importModel(this, file, ext, (m) => this.busy(m));
      if (!res) return;
      const { object, note, warnings, hiddenCount } = res; this.world.add(object); this.select([object]); this.applySettings(); this.viewBtn('fit'); this.commit();
      // say clearly what was left out instead of dropping it silently
      if (warnings?.length) modal(`<h2>Imported “${esc(file.name)}”</h2><p>${esc(note || '')}</p><p><b>Please note</b>:</p><ul class="s3-warn">${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>${warnings.some((w) => w.includes('could not read')) ? '' : '<p class="muted">Every visible face, edge, group and component was imported.</p>'}<div class="actions">${hiddenCount ? '<button class="btn-secondary" data-close="show">Show hidden objects</button>' : ''}<button class="btn-primary" data-close>OK</button></div>`).then((v) => {
        if (v !== 'show') return; object.traverse((o) => { if (o.userData.obj) o.visible = true; }); this.applySettings(); this.commit(); toast(`Showing ${hiddenCount} hidden object${hiddenCount > 1 ? 's' : ''}`);
      });
      else toast(note || `Imported ${file.name}`, 3500);
    } catch (err) { console.error(err); modal(`<h2>Couldn’t import “${esc(file.name)}”</h2><p>${esc(err.message || String(err))}</p><div class="actions"><button class="btn-primary" data-close>OK</button></div>`); }
    finally { this.busy(null); }
  }
  async exportAs(kind) {
    this.busy('Exporting…');
    try { const r = await IO.exportModel(this, kind, (m) => this.busy(m)); if (r) { download(r.blob, r.name); if (r.note) toast(r.note, 4000); } }
    catch (err) { console.error(err); modal(`<h2>Export failed</h2><p>${esc(err.message || String(err))}</p><div class="actions"><button class="btn-primary" data-close>OK</button></div>`); }
    finally { this.busy(null); }
  }

  // ---------------------------------------------------------------- panels
  setTab(t) { this.tab = t; this.el.querySelectorAll('.s3-tabs [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === t)); this.refreshPanels(); }
  refreshPanels() {
    if (!this.project && this.tab) return;
    const pane = this.q('.s3-pane');
    if (this.tab === 'add') { if (pane.dataset.t !== 'add') { pane.dataset.t = 'add'; this.renderAdd(pane); } return; }
    pane.dataset.t = this.tab;
    if (this.tab === 'objects') this.renderObjects(pane);
    if (this.tab === 'edit') this.renderEdit(pane);
    if (this.tab === 'scene') this.renderScene(pane);
  }
  renderAdd(pane) { renderLibrary(this, pane); }
  chooseMat(mid) {
    this.paintMat = mid; this.q('.s3-pane').querySelectorAll('.s3-sw').forEach((s) => s.classList.toggle('on', s.dataset.mat === mid));
    if (this.sel.length) { this.setMaterialOnSel(mid); toast(`Painted ${this.sel.length > 1 ? `${this.sel.length} objects` : `“${this.sel[0].name}”`}`); }
    else { this.setTool('paint'); toast('Tap parts of the model to paint them'); }
  }
  bindLibDrag(btn) {
    btn.addEventListener('pointerdown', (e) => {
      if (e.button) return; if (e.pointerType !== 'touch') e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      const sx = e.clientX, sy = e.clientY, spec = btn.dataset.add, mat = btn.dataset.mat; let ghost = null, over = false, lastHit = null;
      const move = (ev) => {
        if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 10) return;
        // the pointer is captured by the library button, so test the position (not the event target) against the panel
        const r = this.canvas.getBoundingClientRect(), side = this.q('.s3-side').getBoundingClientRect();
        over = ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom && !(ev.clientX > side.left && ev.clientY > side.top && ev.clientY < side.bottom);
        if (mat) { lastHit = over ? this.hit(ev, this.allParts()) : null; this.canvas.style.cursor = lastHit ? 'copy' : 'default'; return; }
        if (!ghost) { ghost = this.libObject(spec); if (!ghost) return; this.helpers.add(ghost); }
        ghost.visible = over; if (over) { const p = this.dropPoint(ev, ghost); if (p) ghost.position.copy(p); } this.needs = true;
      };
      const up = (ev) => {
        btn.removeEventListener('pointermove', move); btn.removeEventListener('pointerup', up); btn.removeEventListener('pointercancel', up);
        if (ev.type === 'pointercancel') { if (ghost) this.helpers.remove(ghost); this.canvas.style.cursor = ''; this.needs = true; return; } // the panel scrolled instead
        if (mat) { if (lastHit) { this.paintMat = mat; this.paintPart(lastHit.object, mat); this.commit(); } else if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 10) this.chooseMat(mat); this.setTool(this.tool); return; }
        if (ghost) { this.helpers.remove(ghost); if (over && ev.type === 'pointerup') { this.addObject(ghost, ghost.position.clone()); this.hint('Placed. Use Move, Rotate or the Edit tab to adjust it.'); } return; }
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 10 && this.easy) { if (this.armed?.spec === spec) return this.disarm(); return this.arm(spec); }
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 10) { const o = this.libObject(spec); if (!o) return; const r = this.canvas.getBoundingClientRect(); const c = this.dropPoint({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }, o) || new THREE.Vector3(); this.addObject(o, c); }
      };
      btn.addEventListener('pointermove', move); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up);
    });
  }
  libObject(spec) {
    if (spec === 'room') { this.makeRoom(); this.applySettings(); this.viewBtn('fit'); this.commit(); toast('Added a room. Tap anything to edit it.'); return null; }
    const [t, k] = spec.split(':');
    if (t === 'pre') return this.presetObject(k);
    return t === 'shape' ? this.shapeObject(k, SHAPES[k].p, 'c-white') : this.furnitureObject(k);
  }
  dropPoint(e, obj) {
    const h = this.hit(e, this.allParts().filter((m) => { let o = m; while (o) { if (o === obj) return false; o = o.parent; } return true; }));
    let p;
    if (h && h.face && h.face.normal.clone().transformDirection(h.object.matrixWorld).y > .7) p = h.point.clone(); else p = this.groundPoint(e);
    if (!p) return null; if (this.settings.snap) { const s = this.settings.step; p.x = Math.round(p.x / s) * s; p.z = Math.round(p.z / s) * s; }
    return p;
  }

  renderObjects(pane) {
    const open = (this.openRows ||= new Set());
    const row = (o, depth) => {
      const kids = this.objChildren(o), isOpen = open.has(o.userData.id), sel = this.sel.includes(o);
      return `<div class="s3-row${sel ? ' sel' : ''}${o.visible ? '' : ' off'}" data-id="${o.userData.id}" style="padding-left:${8 + depth * 14}px">
        ${kids.length ? `<button class="tw${isOpen ? ' open' : ''}" data-tw>${svg('chevron')}</button>` : '<i class="tw"></i>'}
        <span class="nm">${esc(o.name || 'Object')}</span>${kids.length ? `<small>${kids.length}</small>` : ''}
        <button class="ic" data-vis aria-label="Show or hide">${svg(o.visible ? 'eye' : 'eyeoff')}</button><button class="ic${o.userData.locked ? ' on' : ''}" data-lock aria-label="Lock">${svg('lock')}</button></div>
        ${isOpen ? kids.slice(0, 400).map((c) => row(c, depth + 1)).join('') + (kids.length > 400 ? `<div class="s3-more">${kids.length - 400} more…</div>` : '') : ''}`;
    };
    const top = this.objChildren(this.world);
    pane.innerHTML = top.length ? `<div class="s3-tree">${top.slice(0, 600).map((o) => row(o, 0)).join('')}</div><p class="s3-tip">Tap to select · double-tap a name to rename · double-tap a group in the scene to edit inside it.</p>`
      : '<p class="s3-empty">Nothing here yet. Add shapes or furniture from the <b>Add</b> tab, or import a SketchUp file.</p>';
    const byId = new Map(); this.world.traverse((o) => { if (o.userData.obj) byId.set(o.userData.id, o); });
    pane.querySelectorAll('.s3-row').forEach((r) => {
      const o = byId.get(r.dataset.id);
      r.addEventListener('click', (e) => {
        if (e.target.closest('[data-tw]')) { open.has(o.userData.id) ? open.delete(o.userData.id) : open.add(o.userData.id); return this.renderObjects(pane); }
        if (e.target.closest('[data-vis]')) { o.visible = !o.visible; this.commit(); return; }
        if (e.target.closest('[data-lock]')) { o.userData.locked = !o.userData.locked; this.attachGizmo(); this.commit(); return; }
        const parent = o.parent; this.ctx = parent === this.world ? null : parent; this.updateCrumb();
        this.select(e.shiftKey || e.metaKey ? [...this.sel, o] : [o], true); this.renderObjects(pane);
      });
      r.querySelector('.nm').addEventListener('dblclick', async () => { const { promptText } = await import('../editor.js'); const n = await promptText('Rename object', o.name); if (n) { o.name = n; this.commit(); } });
    });
  }

  renderEdit(pane) {
    const s = this.sel;
    if (!s.length) { pane.innerHTML = `<p class="s3-empty">Select an object to edit it.<br><br><b>Tips</b><br>• Tap an object to select it; Shift-tap (or the Multi switch below) adds more.<br>• Double-tap a group to edit inside it.<br>• Press F to focus, ⌘D to duplicate, ⌘G to group.</p><label class="s3-check"><input type="checkbox" ${this.multi ? 'checked' : ''} data-multi> Multi-select (tap adds to selection)</label>`; pane.querySelector('[data-multi]').onchange = (e) => { this.multi = e.target.checked; }; return; }
    const o = s[0], one = s.length === 1, box = this.worldBox(s), size = box.getSize(new THREE.Vector3());
    const num = (k, v, unit = 'm', step = .01) => `<label class="s3-num"><span>${k}</span><input type="number" step="${step}" value="${+v.toFixed(unit === '°' ? 1 : 3)}" data-f="${k}"><em>${unit}</em></label>`;
    const sh = one && o.userData.shape && (o.userData.kind === 'shape') ? SHAPES[o.userData.shape.type] : null;
    const pre = one && o.userData.kind === 'preset' && o.userData.shape?.preset ? PRESET.get(o.userData.shape.preset) : null;
    const mats = new Map(); s.forEach((x) => x.traverse((p) => { if (p.userData.part) mats.set(p.userData.mat, (mats.get(p.userData.mat) || 0) + 1); }));
    pane.innerHTML = `
      ${one ? `<label class="s3-name"><input type="text" value="${esc(o.name)}" data-name></label><p class="s3-sub">${{ shape: 'Shape', furniture: 'Furniture', preset: 'Preset', import: 'Imported model', group: 'Group', rect: 'Rectangle', solid: 'Solid' }[o.userData.kind] || 'Object'}${this.countLinked(o) > 1 ? ` · linked copy ×${this.countLinked(o)}` : ''}${o.userData.locked ? ' · locked' : ''}</p>` : `<p class="s3-sub"><b>${s.length} objects selected</b></p>`}
      <h4>Position</h4><div class="s3-row3">${one ? num('X', o.position.x) + num('Y', o.position.y) + num('Z', o.position.z) : num('X', box.min.x) + num('Y', box.min.y) + num('Z', box.min.z)}</div>
      ${one ? `<h4>Rotation</h4><div class="s3-row3">${num('RX', o.rotation.x / DEG, '°', 1)}${num('RY', o.rotation.y / DEG, '°', 1)}${num('RZ', o.rotation.z / DEG, '°', 1)}</div>` : ''}
      <h4>Size <small>(world)</small></h4><div class="s3-row3">${num('W', size.x)}${num('H', size.y)}${num('D', size.z)}</div>
      ${sh ? `<h4>${sh.name} settings</h4><div class="s3-row3">${Object.entries(o.userData.shape.p).map(([k, v]) => num(PARAM_LABELS[k] || k, v, k === 'n' ? '' : 'm', k === 'n' ? 1 : .01).replace(`data-f="${PARAM_LABELS[k] || k}"`, `data-p="${k}"`)).join('')}</div>` : ''}
      ${pre ? `<h4>Dimensions <small>rebuilds the model to size</small></h4><div class="s3-row3">${Object.entries(o.userData.shape.p).map(([k, v]) => { const L = { w: 'Width', h: 'Height', d: 'Depth', ...EXTRA_LABELS }[k] || PARAM_LABELS[k] || k; const deg = /^(al|ar|sa|el|ll|lr|kl|kr|ln|tw)$/.test(k); return num(L, v, k === 'n' ? '' : deg ? '°' : 'm', k === 'n' ? 1 : deg ? 5 : k === 't' ? .001 : .01).replace(`data-f="${L}"`, `data-pp="${k}"`); }).join('')}</div>` : ''}
      <h4>Material</h4><div class="s3-matlist">${[...mats.keys()].slice(0, 12).map((m) => `<span class="s3-chip"><i style="background:${this.mats.desc(m).color || '#ccc'}"></i>${esc(this.mats.desc(m).name || m)}</span>`).join('')}${mats.size > 12 ? `<span class="s3-chip">+${mats.size - 12} more</span>` : ''}</div>
      <p class="s3-tip">Change it from Add › Materials (tap a swatch) or with the Paint tool.</p>
      <h4>Arrange</h4><div class="s3-btns">
        <button data-e="dup">Duplicate</button><button data-e="del" class="danger">Delete</button><button data-e="group">Group</button><button data-e="ungroup">Ungroup</button>
        <button data-e="floor">Drop to floor</button><button data-e="unique">Make unique</button><button data-e="lock">${s.every((x) => x.userData.locked) ? 'Unlock' : 'Lock'}</button><button data-e="hide">Hide</button><button data-e="focus">Focus</button>
      </div>
      ${s.length > 1 ? `<h4>Align</h4><div class="s3-btns small"><button data-al="x:min">Left</button><button data-al="x:mid">Centre X</button><button data-al="x:max">Right</button><button data-al="z:min">Back</button><button data-al="z:mid">Centre Z</button><button data-al="z:max">Front</button><button data-al="y:min">Bottoms</button><button data-al="y:max">Tops</button><button data-dist="x">Distribute X</button><button data-dist="z">Distribute Z</button></div>` : ''}
      <label class="s3-check"><input type="checkbox" ${this.multi ? 'checked' : ''} data-multi> Multi-select (tap adds to selection)</label>`;
    pane.querySelector('[data-multi]').onchange = (e) => { this.multi = e.target.checked; };
    pane.querySelector('[data-name]')?.addEventListener('change', (e) => { o.name = e.target.value || o.name; this.commit(); });
    pane.querySelectorAll('[data-f]').forEach((inp) => inp.addEventListener('change', () => this.numEdit(inp.dataset.f, parseFloat(inp.value))));
    pane.querySelectorAll('[data-p]').forEach((inp) => inp.addEventListener('change', () => this.shapeEdit(o, inp.dataset.p, parseFloat(inp.value))));
    pane.querySelectorAll('[data-pp]').forEach((inp) => inp.addEventListener('change', () => this.presetEdit(o, inp.dataset.pp, parseFloat(inp.value))));
    pane.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => ({ dup: () => this.duplicate(), del: () => this.remove(), group: () => this.group(), ungroup: () => this.ungroup(), floor: () => this.dropToFloor(), unique: () => this.makeUnique(), lock: () => this.setLock(!s.every((x) => x.userData.locked)), hide: () => { s.forEach((x) => { x.visible = false; }); this.select([]); this.commit(); }, focus: () => this.focusSel() })[b.dataset.e]()));
    pane.querySelectorAll('[data-al]').forEach((b) => b.addEventListener('click', () => { const [a, w] = b.dataset.al.split(':'); this.align(a, w); }));
    pane.querySelectorAll('[data-dist]').forEach((b) => b.addEventListener('click', () => this.distribute(b.dataset.dist)));
  }
  countLinked(o) { let n = 0; this.world.traverse((x) => { if (x.userData.obj && x.userData.def === o.userData.def) n++; }); return n; }
  liveProps() { if (this.tab === 'edit' && !this.liveT) this.liveT = requestAnimationFrame(() => { this.liveT = 0; const a = document.activeElement; if (!a?.closest?.('.s3-pane input')) this.renderEdit(this.q('.s3-pane')); }); }
  numEdit(f, v) {
    if (!Number.isFinite(v) || !this.sel.length) return; const o = this.sel[0], one = this.sel.length === 1;
    if (['X', 'Y', 'Z'].includes(f)) {
      const k = f.toLowerCase();
      if (one) o.position[k] = v; else { const b = this.worldBox(this.sel), d = new THREE.Vector3(); d[k] = v - b.min[k]; this.sel.forEach((x) => x.position.add(this.toLocalDelta(x, d))); }
    } else if (['RX', 'RY', 'RZ'].includes(f)) o.rotation[f[1].toLowerCase()] = v * DEG;
    else if (['W', 'H', 'D'].includes(f) && v > 0) {
      const b = this.worldBox(this.sel), size = b.getSize(new THREE.Vector3()), k = { W: 'x', H: 'y', D: 'z' }[f]; if (!(size[k] > 1e-6)) return;
      const r = v / size[k], c = b.getCenter(new THREE.Vector3()), base = b.min.y;
      this.sel.forEach((x) => { const s = new THREE.Vector3(1, 1, 1); s[k] = r; // scale about the selection's centre (bottom stays put)
        const piv = new THREE.Vector3(c.x, base, c.z), m = new THREE.Matrix4().makeTranslation(piv.x, piv.y, piv.z).multiply(new THREE.Matrix4().makeScale(s.x, s.y, s.z)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
        x.updateMatrixWorld(); const w = m.multiply(x.matrixWorld), local = x.parent.matrixWorld.clone().invert().multiply(w); local.decompose(x.position, x.quaternion, x.scale); });
    }
    this.updateSelBoxes(); this.applySettings(); this.commit();
  }
  shapeEdit(o, k, v) {
    if (!Number.isFinite(v) || v <= 0) return; const sh = o.userData.shape; sh.p[k] = k === 'n' ? Math.round(v) : v;
    const g = SHAPES[sh.type].make(sh.p); g.userData.uvMetres = true; const gid = this.regGeo(g);
    this.parts(o).forEach((p) => { p.userData.gid = gid; p.geometry = g; }); o.userData.def = newGid(); this.updateSelBoxes(); this.applySettings(); this.commit();
  }

  renderScene(pane) {
    const s = this.settings; let tris = 0, objs = 0; this.world.traverse((o) => { if (o.userData.obj) objs++; if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
    pane.innerHTML = `
      <h4>Sun & light</h4>
      <label class="s3-range"><span>Time of day</span><input type="range" min="6" max="18" step=".25" value="${s.time}" data-s="time"><em>${fmtTime(s.time)}</em></label>
      <label class="s3-range"><span>Sun direction</span><input type="range" min="0" max="360" step="5" value="${s.north}" data-s="north"><em>${s.north}°</em></label>
      <label class="s3-check"><input type="checkbox" data-b="shadows" ${s.shadows ? 'checked' : ''}> Shadows</label>
      <label class="s3-check"><input type="checkbox" data-b="realistic" ${s.realistic ? 'checked' : ''}> Realistic preview (soft light, reflections)</label>
      <h4>View</h4>
      <div class="seg wide"><button data-bg="light" class="${s.bg === 'light' ? 'active' : ''}">Light</button><button data-bg="sky" class="${s.bg === 'sky' ? 'active' : ''}">Sky</button><button data-bg="dark" class="${s.bg === 'dark' ? 'active' : ''}">Dark</button></div>
      <label class="s3-check"><input type="checkbox" data-b="grid" ${s.grid ? 'checked' : ''}> Ground grid & axes</label>
      <h4>Units & snapping</h4>
      <div class="seg wide"><button data-u="metric" class="${s.units === 'metric' ? 'active' : ''}">Metric</button><button data-u="imperial" class="${s.units === 'imperial' ? 'active' : ''}">Imperial</button></div>
      <label class="s3-check"><input type="checkbox" data-b="snap" ${s.snap ? 'checked' : ''}> Snap to grid & 15° angles</label>
      <div class="seg wide">${[.01, .05, .1, .25, .5].map((v) => `<button data-step="${v}" class="${s.step === v ? 'active' : ''}">${this.fmt(v)}</button>`).join('')}</div>
      <h4>Measurements</h4><p class="s3-tip">${this.measures.length} saved. Use the Measure tool (T) to add more.</p><div class="s3-btns"><button data-clear-m>Clear measurements</button></div>
      <h4>Model</h4><p class="s3-tip">${objs} objects · ${Math.round(tris).toLocaleString()} triangles · ${this.geos.size} meshes</p>`;
    const apply = () => { this.applySettings(); this.dirty = true; this.queueSave(); };
    pane.querySelectorAll('[data-s]').forEach((i) => i.addEventListener('input', () => { s[i.dataset.s] = +i.value; i.nextElementSibling.textContent = i.dataset.s === 'time' ? fmtTime(+i.value) : `${i.value}°`; apply(); }));
    pane.querySelectorAll('[data-b]').forEach((i) => i.addEventListener('change', () => { s[i.dataset.b] = i.checked; apply(); }));
    pane.querySelectorAll('[data-bg]').forEach((b) => b.addEventListener('click', () => { s.bg = b.dataset.bg; apply(); this.renderScene(pane); }));
    pane.querySelectorAll('[data-u]').forEach((b) => b.addEventListener('click', () => { s.units = b.dataset.u; apply(); this.renderScene(pane); this.needs = true; }));
    pane.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => { s.step = +b.dataset.step; apply(); this.renderScene(pane); }));
    pane.querySelector('[data-clear-m]').onclick = () => { this.measures = []; this.drawMeasures(); this.commit(); this.renderScene(pane); };
  }

  async coach() {
    await modal(`<h2>Welcome to 3D Studio</h2>
      <p><b>1. Add</b>: drag shapes, furniture and materials from the Add tab into the scene.</p>
      <p><b>2. Shape</b>: draw a Rectangle on the ground, then Push/Pull it into a box, the way SketchUp works.</p>
      <p><b>3. Look around</b>: drag to orbit, pinch or scroll to zoom, two fingers (or right-drag) to pan.</p>
      <p><b>4. Share</b>: Export as SketchUp, GLB, OBJ, STL or a PNG image. Everything saves automatically and works offline.</p>
      <div class="actions"><button class="btn-primary" data-close>Start building</button></div>`);
    store.set('s3d-coached', true);
  }
}

const IDENT = new THREE.Matrix4();
function fmtTime(t) { const h = Math.floor(t), m = Math.round((t - h) * 60); return `${h}:${String(m).padStart(2, '0')}`; }
// signed distance along `dir` from `origin` to the point on that line closest to `ray`
function closestOnLine(ray, origin, dir) {
  const w0 = new THREE.Vector3().subVectors(origin, ray.origin), a = dir.dot(dir), b = dir.dot(ray.direction), c = ray.direction.dot(ray.direction), d = dir.dot(w0), e = ray.direction.dot(w0);
  const den = a * c - b * b; if (Math.abs(den) < 1e-9) return 0; return (b * e - c * d) / den;
}
installEasy(Studio3D);
installPlan(Studio3D);
installMatStudio(Studio3D);
installLineArt(Studio3D);
installCut(Studio3D);
