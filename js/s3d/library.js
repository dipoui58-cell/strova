// Strova 3D Studio: the Add panel — searchable, categorised preset library with rendered thumbnails, room templates
// and the material library. Thumbnails are rendered once on a small offscreen WebGL canvas, then kept in IndexedDB.
import * as THREE from '../../vendor/three/three.module.js';
import { RoomEnvironment } from '../../vendor/three/addons/environments/RoomEnvironment.js';
import { SHAPES, FURNITURE } from './geom.js';
import { CATALOG, CATEGORIES, ROOMS as ALL_ROOMS, presetParts } from './presets.js';
const ROOMS = [...ALL_ROOMS.filter((r) => r.shop), ...ALL_ROOMS.filter((r) => !r.shop)];
import { MaterialStore, LIBRARY, swatchURL, matGroup, MAT_GROUPS } from './materials.js';
import { store } from '../store.js';
import { esc } from '../ui.js';

const THUMB_V = 'v1', TS = 144;

// parts ({geo, mat, name}) of any catalogue item, for thumbnails
export function partsOf(spec) {
  const [t, k] = spec.split(':');
  if (t === 'pre') return presetParts(k);
  if (t === 'furn') return FURNITURE.find((f) => f.id === k).make();
  const s = SHAPES[k]; return [{ geo: s.make(s.p), mat: 'c-white', name: s.name }];
}

class Thumbs {
  constructor() { this.mem = new Map(); this.queue = []; this.waiting = new Map(); this.pending = []; }
  async want(spec, img) {
    if (this.mem.has(spec)) { img.src = this.mem.get(spec); return; }
    (this.waiting.get(spec) || this.waiting.set(spec, new Set()).get(spec)).add(img);
    if (this.waiting.get(spec).size > 1) return;
    const saved = await store.get(`s3thumb:${THUMB_V}:${spec}`, null);
    if (saved) return this.done(spec, saved);
    this.queue.push(spec); this.kick();
  }
  done(spec, url) { this.mem.set(spec, url); for (const img of this.waiting.get(spec) || []) img.src = url; this.waiting.delete(spec); }
  kick() { if (!this.timer) this.timer = setTimeout(() => this.run(), 30); }
  setup() {
    const c = document.createElement('canvas'); c.width = c.height = TS;
    const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true, alpha: false });
    r.setPixelRatio(1); r.setSize(TS, TS, false); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#ecebe7');
    const pm = new THREE.PMREMGenerator(r); this.env = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); scene.environment = this.env; scene.environmentIntensity = .7;
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(3, 5, 4); scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x9a968c, .6));
    this.r = r; this.scene = scene; this.cam = new THREE.PerspectiveCamera(30, 1, .01, 200); this.mats = new MaterialStore();
  }
  run() {
    this.timer = null;
    if (!this.queue.length) { this.flush(); this.idle = setTimeout(() => this.teardown(), 4000); return; }
    clearTimeout(this.idle); if (!this.r) this.setup();
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < 24) { const spec = this.queue.shift(); try { this.done(spec, this.render(spec)); } catch (e) { console.warn('thumbnail', spec, e); } }
    this.timer = setTimeout(() => this.run(), 16);
  }
  render(spec) {
    const g = new THREE.Group();
    for (const p of partsOf(spec)) g.add(new THREE.Mesh(p.geo, this.mats.get(p.mat)));
    this.scene.add(g);
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const R = Math.max(.05, box.getBoundingSphere(new THREE.Sphere()).radius), flat = sz.y < Math.max(sz.x, sz.z) * .06;
    const dir = new THREE.Vector3(1, flat ? 2.2 : .75, 1.35).normalize();
    this.cam.position.copy(c).addScaledVector(dir, (R / Math.sin((this.cam.fov * Math.PI) / 360)) * 1.02); this.cam.near = R / 50; this.cam.far = R * 50; this.cam.updateProjectionMatrix(); this.cam.lookAt(c);
    this.r.render(this.scene, this.cam);
    const url = this.r.domElement.toDataURL('image/jpeg', .86);
    this.scene.remove(g); g.traverse((o) => o.geometry?.dispose());
    this.pending.push([`s3thumb:${THUMB_V}:${spec}`, url]); if (this.pending.length >= 12) this.flush();
    return url;
  }
  flush() { if (this.pending.length) { store.setMany(this.pending).catch(() => {}); this.pending = []; } }
  teardown() { if (!this.r) return; this.mats.dispose?.(); this.env?.dispose(); this.r.dispose(); this.r.forceContextLoss?.(); this.r = null; }
}
export const thumbs = new Thumbs();

// ---------------------------------------------------------------- the Add panel
const CHIPS = ['All', 'Rooms', ...CATEGORIES];
export function renderLibrary(st, pane) {
  const ui = (st.libUI ||= { cat: 'All', q: '' });
  pane.innerHTML = `<div class="s3-lib-top"><input type="search" class="s3-search" placeholder="Search ${CATALOG.length} presets & ${LIBRARY.length} materials" value="${esc(ui.q)}" enterkeyhint="search" autocomplete="off"></div>
    <div class="s3-chips" role="tablist">${CHIPS.map((c) => `<button role="tab" data-chip="${c}" class="${c === ui.cat ? 'on' : ''}">${c}</button>`).join('')}</div><div class="s3-libbody"></div>`;
  const body = pane.querySelector('.s3-libbody'), search = pane.querySelector('.s3-search');
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); thumbs.want(e.target.dataset.th, e.target); } }), { root: pane, rootMargin: '200px' });
  const tile = (x) => `<button class="s3-item" data-add="${x.spec}" title="${esc(x.name)}"><img class="th" data-th="${x.spec}" alt=""><span>${esc(x.name)}</span></button>`;
  const groups = (list) => { const subs = new Map(); list.forEach((x) => (subs.get(x.sub) || subs.set(x.sub, []).get(x.sub)).push(x)); return [...subs].map(([s, xs]) => `<h4>${esc(s)} <small>${xs.length}</small></h4><div class="s3-grid">${xs.map(tile).join('')}</div>`).join(''); };
  const matTile = (m) => `<button class="s3-sw${m.id === st.paintMat ? ' on' : ''}" data-mat="${m.id}" title="${esc(m.name)}"><img src="${swatchURL(m.id)}" alt=""><span>${esc(m.name)}</span></button>`;
  const materials = (list, custom = true) => MAT_GROUPS.map((gname) => { const ms = list.filter((m) => matGroup(m) === gname); return ms.length ? `<h4>${gname} <small>${ms.length}</small></h4><div class="s3-swatches">${ms.map(matTile).join('')}</div>` : ''; }).join('')
    + (custom ? '<h4>Custom</h4><div class="s3-swatches"><label class="s3-sw custom" title="Custom colour"><input type="color" value="#7aa2ff"><span>Pick a colour</span></label></div>' : '');
  const rooms = (list) => `<div class="s3-rooms">${list.map((r) => `<button class="s3-room r-${r.id}" data-room="${r.id}"><i></i><b>${esc(r.name)}</b><small>${esc(r.desc)}</small></button>`).join('')}</div>`;
  const draw = () => {
    const q = ui.q.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean), hit = (s) => words.every((w) => s.includes(w));
    let html = '';
    if (words.length) {
      const items = CATALOG.filter((x) => hit(x.search)), ms = LIBRARY.filter((m) => hit(`${m.name} ${matGroup(m)} material`.toLowerCase())), rs = ROOMS.filter((r) => hit(`${r.name} ${r.desc} room template`.toLowerCase()));
      html = (rs.length ? `<h4>Rooms</h4>${rooms(rs)}` : '') + (items.length ? groups(items.map((x) => ({ ...x, sub: `${x.cat} · ${x.sub}` }))) : '') + (ms.length ? materials(ms, false) : '')
        || `<p class="s3-empty">Nothing matches “${esc(ui.q)}”. Try chair, lamp, window, plant, marble…</p>`;
    } else if (ui.cat === 'All') {
      const rec = (st.recent || []).map((sp) => CATALOG.find((x) => x.spec === sp)).filter(Boolean);
      html = (rec.length ? `<h4>Recent <small>${rec.length}</small></h4><div class="s3-grid">${rec.map(tile).join('')}</div>` : '') + `<h4>Room templates</h4>${rooms(ROOMS)}<p class="s3-tip">Drag any item into the scene: it lands on the floor or on the surface under your finger. ${st.easy ? 'Or tap it, then tap the floor where it should go.' : 'Tap to drop it in the middle.'}</p>`
        + CATEGORIES.filter((c) => c !== 'Materials').map((c) => { const xs = CATALOG.filter((x) => x.cat === c); return `<h3 class="s3-cat">${c} <small>${xs.length}</small></h3>${groups(xs)}`; }).join('') + `<h3 class="s3-cat">Materials <small>${LIBRARY.length}</small></h3>${materials(LIBRARY)}`;
    } else if (ui.cat === 'Rooms') html = `${rooms(ROOMS)}<p class="s3-tip">A template fills an empty scene, or is placed beside what’s already there. Everything in it stays editable.</p>`;
    else if (ui.cat === 'Materials') html = `<p class="s3-tip">Tap a swatch to paint the selection (or pick it for the Paint tool), or drag it onto any part.</p>${materials(LIBRARY)}`;
    else html = groups(CATALOG.filter((x) => x.cat === ui.cat));
    body.innerHTML = html;
    body.querySelectorAll('img[data-th]').forEach((img) => io.observe(img));
    body.querySelectorAll('[data-add],[data-mat]').forEach((b) => st.bindLibDrag(b));
    body.querySelectorAll('[data-room]').forEach((b) => b.addEventListener('click', () => st.addRoom(b.dataset.room)));
    body.querySelector('input[type=color]')?.addEventListener('change', (e) => {
      const id = `col:${e.target.value}`; if (!st.mats.custom.has(id)) st.mats.add({ id, name: `Colour ${e.target.value}`, color: e.target.value, rough: .7 }); st.chooseMat(id);
    });
  };
  pane.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => {
    ui.cat = b.dataset.chip; ui.q = ''; search.value = '';
    pane.querySelectorAll('[data-chip]').forEach((x) => x.classList.toggle('on', x === b)); draw(); pane.scrollTop = 0;
  }));
  let tm; search.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { ui.q = search.value; draw(); }, 120); });
  search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { search.value = ''; ui.q = ''; draw(); search.blur(); } });
  draw();
}
