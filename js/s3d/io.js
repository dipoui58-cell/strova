// Strova 3D Studio: import/export. SketchUp files go through OpenSKP in a worker (skp.worker.js); glTF/OBJ/STL use the
// vendored three.js loaders and exporters. Nothing leaves the device.
import * as THREE from '../../vendor/three/three.module.js';
import { newGid, soup } from './geom.js';

let worker = null, seq = 0; const pending = new Map();
function call(msg, transfer = [], onProgress) {
  if (!worker) {
    worker = new Worker(new URL('./skp.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { const p = pending.get(e.data.id); if (!p) return;
      if (e.data.progress) return p.onProgress?.(e.data.progress);
      if (e.data.stats) { p.stats = e.data.stats; return; }
      pending.delete(e.data.id); e.data.ok ? p.res({ result: e.data.result, stats: p.stats }) : p.rej(new Error(e.data.error)); };
    worker.onerror = (e) => { pending.forEach((p) => p.rej(new Error(e.message || 'The SketchUp engine crashed (the file may be too large for this device).'))); pending.clear(); worker.terminate(); worker = null; };
  }
  const id = ++seq; return new Promise((res, rej) => { pending.set(id, { res, rej, onProgress }); worker.postMessage({ ...msg, id }, transfer); });
}
export function releaseWorker() { worker?.terminate(); worker = null; }
const hex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const baseName = (n) => n.replace(/\.[^.]+$/, '');

// ---------------------------------------------------------------- import
export async function importModel(st, file, ext, progress) {
  if (ext === 'skp') return importSkp(st, file, progress);
  const buf = await file.arrayBuffer();
  let root, note = '', gltfUV = false;
  if (ext === 'glb' || ext === 'gltf') {
    const { GLTFLoader } = await import('../../vendor/three/addons/loaders/GLTFLoader.js');
    try { root = (await new GLTFLoader().parseAsync(ext === 'gltf' ? new TextDecoder().decode(buf) : buf, '')).scene; }
    catch (e) { throw new Error(ext === 'gltf' ? 'This .gltf refers to separate files. Export it as a single .glb and try again.' : e.message); }
    gltfUV = true;
  } else if (ext === 'obj') {
    const { OBJLoader } = await import('../../vendor/three/addons/loaders/OBJLoader.js'); root = new OBJLoader().parse(new TextDecoder().decode(buf));
    note = `Imported ${file.name}. A lone .obj has no colours: to keep materials and textures, import a .zip with the .obj, .mtl and images.`;
  } else if (ext === 'zip') {
    root = await objZip(buf); if (!root) throw new Error('This .zip has no .obj model inside.');
  } else {
    const { STLLoader } = await import('../../vendor/three/addons/loaders/STLLoader.js'); const g = new STLLoader().parse(buf); root = new THREE.Group(); root.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xcccccc })));
  }
  root.updateMatrixWorld(true);
  const matIds = new Map();
  const mats = []; root.traverse((o) => { if (o.isMesh) [].concat(o.material).forEach((m) => mats.push(m)); });
  for (const m of mats) if (!matIds.has(m.uuid)) matIds.set(m.uuid, await importMaterial(st, m, gltfUV));
  const toObj = (n) => {
    const parts = [], children = [];
    const addMesh = (mesh, m) => {
      let g = mesh.geometry; const ms = [].concat(mesh.material);
      const pieces = Array.isArray(mesh.material) && g.groups.length ? splitGroups(g) : [[g, 0]];
      for (const [pg, mi] of pieces) { const c = pg === g ? g.clone() : pg; for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k); if (!c.attributes.normal) c.computeVertexNormals();
        const rep = ms[mi]?.map?.repeat; if (rep && c.attributes.uv && (rep.x !== 1 || rep.y !== 1)) { const a = c.attributes.uv.array; for (let i = 0; i < a.length; i += 2) { a[i] *= rep.x; a[i + 1] *= rep.y; } } // bake MTL texture scale
        parts.push({ gid: st.regGeo(c), mat: matIds.get(ms[mi]?.uuid) || 'c-white', name: mesh.name, m }); }
    };
    if (n.isMesh) addMesh(n, null);
    for (const c of n.children) {
      if (c.isMesh && !c.children.length) { c.updateMatrix(); addMesh(c, c.matrix.equals(new THREE.Matrix4()) ? null : c.matrix.toArray()); }
      else children.push(toObj(c));
    }
    const o = st.makeObject({ name: n.name || (n.isMesh ? 'Part' : 'Group'), kind: 'import', parts, children });
    n.updateMatrix(); n.matrix.decompose(o.position, o.quaternion, o.scale); o.visible = n.visible !== false;
    return o;
  };
  const obj = toObj(root); obj.name = baseName(file.name); obj.position.set(0, 0, 0); obj.quaternion.identity(); obj.scale.set(1, 1, 1);
  // OBJ/STL carry no units: a model hundreds of units across is almost certainly millimetres
  obj.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(obj), size = b.getSize(new THREE.Vector3()).length();
  if (ext === 'obj' || ext === 'stl' || ext === 'zip') {
    if (size > 200) { obj.scale.setScalar(.001); note = `Imported ${file.name} (converted from millimetres)`; }
    obj.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(obj), c = b2.getCenter(new THREE.Vector3());
    obj.position.set(-c.x, -b2.min.y, -c.z);
  }
  return { object: obj, note };
}
// .zip with .obj + .mtl + texture images (what Strova's OBJ export writes, and how most sites ship OBJ models)
async function objZip(buf) {
  const { unzipSync, strFromU8 } = await import('../../vendor/openskp/fflate.js');
  const z = unzipSync(new Uint8Array(buf)), names = Object.keys(z).filter((n) => !n.startsWith('__MACOSX') && z[n].length);
  const objName = names.find((n) => /\.obj$/i.test(n)); if (!objName) return null;
  const urls = new Map(); for (const n of names) if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(n)) urls.set(n.split('/').pop().toLowerCase(), URL.createObjectURL(new Blob([z[n]])));
  const mgr = new THREE.LoadingManager(); let started = false; const loaded = new Promise((r) => { mgr.onLoad = r; mgr.onError = () => {}; });
  mgr.onStart = () => { started = true; };
  mgr.setURLModifier((u) => urls.get(decodeURIComponent(u).split(/[\\/]/).pop().toLowerCase()) || u);
  const { OBJLoader } = await import('../../vendor/three/addons/loaders/OBJLoader.js'), loader = new OBJLoader(mgr);
  const mtlName = names.find((n) => /\.mtl$/i.test(n));
  if (mtlName) { const { MTLLoader } = await import('../../vendor/three/addons/loaders/MTLLoader.js'); const mc = new MTLLoader(mgr).parse(strFromU8(z[mtlName]), ''); mc.preload(); loader.setMaterials(mc); }
  const root = loader.parse(strFromU8(z[objName]));
  if (started) await Promise.race([loaded, new Promise((r) => setTimeout(r, 15000))]);
  urls.forEach((u) => URL.revokeObjectURL(u));
  return root;
}
function splitGroups(g) {
  const s = g.index ? g.toNonIndexed() : g, out = [];
  for (const gr of g.groups) {
    const piece = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) { const a = s.attributes[k]; if (a) piece.setAttribute(k, new THREE.BufferAttribute(a.array.slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize)); }
    out.push([piece, gr.materialIndex || 0]);
  }
  return out;
}
async function importMaterial(st, m, gltfUV) {
  const id = `imp:${newGid()}`, d = { id, name: m.name || 'Material', color: '#' + (m.color?.getHexString?.() || 'cccccc'), rough: m.roughness ?? .7, metal: m.metalness ?? 0 };
  if (m.opacity < 1 && m.transparent) d.opacity = m.opacity;
  if (m.side === THREE.DoubleSide) d.double = true;
  const img = m.map?.image;
  if (img && (img.width || img.videoWidth)) {
    try {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const tid = newGid(); st.mats.blobs.set(tid, blob);
      d.blob = tid; d.uv = gltfUV ? 'gltf' : 'skp'; // OBJ, like SketchUp, has v pointing up d.color = '#' + (m.color?.getHexString?.() || 'ffffff');
      if (m.alphaTest) d.alphaTest = m.alphaTest;
    } catch { /* tainted or unreadable texture: keep the colour */ }
  }
  st.mats.add(d); return id;
}

async function importSkp(st, file, progress) {
  progress(`Reading ${file.name} with OpenSKP…`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const head = new TextDecoder('utf-16le').decode(bytes.subarray(0, 64));
  if (!head.includes('SketchUp')) throw new Error('This doesn’t look like a SketchUp (.skp) file.');
  const version = (head.match(/\{([\d.]+)\}/) || [])[1];
  const { result: r } = await call({ op: 'import', bytes }, [bytes.buffer], progress);
  progress('Building the scene…');
  // materials (+ textures, stored as images so they are saved with the project)
  const tids = [];
  r.textures.forEach((t, i) => { const tid = newGid(); st.mats.blobs.set(tid, new Blob([t.data], { type: t.mime })); tids[i] = tid; });
  const def = 'skp-default'; if (!st.mats.custom.has(def)) st.mats.add({ id: def, name: 'Default', color: '#e8e6e1', rough: .85, double: true });
  // OpenSKP marks a material double-sided when both sides of its faces look the same; otherwise the back side comes as
  // its own triangles, so the material must stay front-side only (single) to avoid z-fighting.
  const mids = r.materials.map((m) => {
    const id = `skp:${newGid()}`, tid = m.tex !== null ? tids[m.tex] : null;
    st.mats.add({ id, name: m.name, color: tid ? '#ffffff' : hex(m.rgb), blob: tid || undefined, uv: 'skp', rough: .8, metal: 0, opacity: m.opacity < 1 ? m.opacity : undefined, alphaTest: m.mask && tid ? .5 : undefined, double: m.double, single: !m.double });
    return id;
  });
  // geometry: one per unique mesh primitive, shared by every placement (components stay instanced)
  const parts = new Map(); let tris = 0, segs = 0;
  for (const res of r.resources) {
    parts.set(res.id, res.prims.map((p) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
      if (p.normal?.length) g.setAttribute('normal', new THREE.BufferAttribute(p.normal, 3)); if (p.uv?.length) g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2));
      if (p.index?.length) g.setIndex(new THREE.BufferAttribute(p.index, 1)); if (!p.normal?.length) g.computeVertexNormals();
      if (p.back?.length) g.userData.back = p.back; // back sides of faces whose two sides differ
      tris += (p.index?.length || p.position.length / 3) / 3;
      return { gid: st.regGeo(g), mat: mids[p.mat] ?? def, name: res.name, tag: p.layer && p.layer !== 'Layer0' ? p.layer : '' };
    }));
  }
  // loose edges (lines without faces) become line parts
  const lines = new Map();
  for (const c of r.curves || []) {
    if (c.position.length < 6) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(c.position, 3)); g.userData.lines = true;
    segs += c.position.length / 6; lines.set(c.id, { gid: st.regGeo(g), mat: 'line', name: 'Edges' });
  }
  const partsOf = (n) => [...(n.mesh != null ? parts.get(n.mesh) || [] : []), ...(n.curve != null && lines.has(n.curve) ? [lines.get(n.curve)] : [])];
  let count = 0, hiddenN = 0; const tags = new Set(), hiddenTags = new Set();
  // faces can carry their own tag (layer): split mixed parts into one child object per tag, so tagged walls and floors
  // get their own row in Objects and can be hidden by tag. Edges go with the untagged faces.
  const tagHidden = r.layerHidden || {};
  // Loose faces that share a group with other groups (typical: walls and floors drawn straight into a building group)
  // are split by direction into Walls / Floor / Ceiling / Other faces, so each gets its own row and can be selected.
  const ORDER = ['Walls', 'Floor', 'Ceiling', 'Other faces'];
  const splitCache = new Map(); // gid -> { bucket: gid } (instances share the split geometry)
  const splitGeo = (gid) => {
    if (splitCache.has(gid)) return splitCache.get(gid);
    const g = st.geos.get(gid), pos = g.attributes.position, idx = g.index ? g.index.array : null, nt = (idx ? idx.length : pos.count) / 3;
    const back = g.userData.back ? new Set(g.userData.back) : null;
    g.computeBoundingBox(); const mid = (g.boundingBox.min.y + g.boundingBox.max.y) / 2;
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
    const tris = new Map();
    for (let t = 0; t < nt; t++) {
      const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      va.fromBufferAttribute(pos, i0); vb.fromBufferAttribute(pos, i1); vc.fromBufferAttribute(pos, i2);
      n.subVectors(vb, va).cross(e.subVectors(vc, va)); const l = n.length(); if (l > 0) n.divideScalar(l);
      const ay = Math.abs(n.y), cy = (va.y + vb.y + vc.y) / 3;
      const k = ay < .35 ? 'Walls' : ay > .9 ? (cy < mid ? 'Floor' : 'Ceiling') : 'Other faces';
      (tris.get(k) || tris.set(k, []).get(k)).push(t);
    }
    let res = null;
    if (tris.size === 1) res = { [[...tris.keys()][0]]: gid };
    else if (tris.size > 1) {
      res = {};
      for (const [k, list] of tris) {
        const map = new Map(), out = new THREE.BufferGeometry(), names = Object.keys(g.attributes), data = Object.fromEntries(names.map((a) => [a, []])), index = [], bk = [];
        list.forEach((t, j) => {
          for (let c = 0; c < 3; c++) {
            const vi = idx ? idx[t * 3 + c] : t * 3 + c; let ni = map.get(vi);
            if (ni === undefined) { ni = map.size; map.set(vi, ni); for (const a of names) { const at = g.attributes[a]; for (let q = 0; q < at.itemSize; q++) data[a].push(at.array[vi * at.itemSize + q]); } }
            index.push(ni);
          }
          if (back?.has(t)) bk.push(j);
        });
        for (const a of names) out.setAttribute(a, new THREE.BufferAttribute(new Float32Array(data[a]), g.attributes[a].itemSize));
        out.setIndex(index); if (bk.length) out.userData.back = new Uint32Array(bk);
        res[k] = st.regGeo(out);
      }
      st.geos.delete(gid); g.dispose(); // replaced by its pieces
    }
    splitCache.set(gid, res); return res;
  };
  const byDirection = (ps, baseName) => {
    const buckets = new Map(); let split = false;
    for (const p of ps) {
      if (st.geos.get(p.gid)?.userData.lines) { (buckets.get(baseName) || buckets.set(baseName, []).get(baseName)).push(p); continue; }
      const sp = splitCache.has(p.gid) ? splitCache.get(p.gid) : splitGeo(p.gid);
      if (!sp) { (buckets.get(baseName) || buckets.set(baseName, []).get(baseName)).push(p); continue; }
      split = true; for (const [k, gid] of Object.entries(sp)) (buckets.get(k) || buckets.set(k, []).get(k)).push({ ...p, gid });
    }
    return { buckets, split };
  };
  const tagKids = (ps, force, baseName) => {
    const m = new Map(); for (const p of ps) { const t = p.tag || ''; (m.get(t) || m.set(t, []).get(t)).push(p); }
    if (!ps.length || (!force && m.size < 2)) return { own: ps, kids: [], only: m.size === 1 ? [...m.keys()][0] : '' };
    const groupsOut = [];
    for (const [t, list] of [...m].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || a[0].localeCompare(b[0]))) {
      if (t) { groupsOut.push([t, t, list]); continue; }
      const { buckets } = byDirection(list, baseName);
      [...buckets].sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0])).forEach(([k, ps2]) => groupsOut.push(['', k, ps2]));
    }
    const kids = groupsOut.map(([t, name, list]) => {
      count++; const o = st.makeObject({ name, kind: 'import', parts: list.map(({ tag, ...p }) => p) });
      if (t) { o.userData.tag = t; tags.add(t); if (tagHidden[t]) { o.visible = false; hiddenN++; hiddenTags.add(t); } }
      return o;
    });
    return { own: [], kids, only: '' };
  };
  const build = (n) => {
    count++;
    if (n.hidden) { hiddenN++; if (n.layer && n.layer !== 'Layer0' && n.tagHidden) hiddenTags.add(n.layer); }
    // a building-sized group that also holds other groups: its own faces (walls, floors…) get their own rows
    const own = partsOf(n), big = n.children.length > 0 && own.some((p) => (st.geos.get(p.gid)?.boundingSphere?.radius || 0) >= 1.2);
    const tk = tagKids(own, big, 'Loose geometry');
    const o = st.makeObject({ name: n.generated ? n.def : (n.name || n.def), kind: 'import', def: `skp:${n.def}:${n.mesh ?? ''}:${n.curve ?? ''}`, parts: tk.own.map(({ tag, ...p }) => p), children: [...tk.kids, ...n.children.map(build)] });
    if (tk.only && (!n.layer || n.layer === 'Layer0')) n.layer = tk.only; // every face of this group sits on one tag
    if (n.guid) o.userData.guid = n.guid;
    if (n.layer && n.layer !== 'Layer0') { o.userData.tag = n.layer; tags.add(n.layer); }
    new THREE.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale); o.visible = !n.hidden;
    return o;
  };
  // the model root holds the faces and edges drawn directly in the model (often the walls and floors)
  const rootKids = tagKids(partsOf(r.root), true, 'Loose geometry').kids;
  const top = st.makeObject({ name: baseName(file.name), kind: 'import', parts: [], children: [...rootKids, ...r.root.children.map(build)] });
  releaseWorker(); // give the parser's memory back
  const W = r.warnings || {}, warnings = [];
  const n = (v, one, many) => `${v.toLocaleString()} ${v === 1 ? one : many}`;
  if (W.hiddenFaces) warnings.push(`${n(W.hiddenFaces, 'hidden face', 'hidden faces')} (hidden in SketchUp too) were not imported`);
  if (W.texts) warnings.push(`${n(W.texts, 'text label', 'text labels')} not imported`);
  if (W.dimensions) warnings.push(`${n(W.dimensions, 'dimension', 'dimensions')} not imported (use the Measure tool)`);
  if (W.sections) warnings.push(`${n(W.sections, 'section plane', 'section planes')} not imported`);
  if (W.guides) warnings.push(`${n(W.guides, 'guide line or point', 'guide lines and points')} not imported`);
  if (W.scenes) warnings.push(`${n(W.scenes, 'saved scene', 'saved scenes')} (camera views) not imported`);
  if (hiddenN) warnings.push(`${n(hiddenN, 'object is', 'objects are')} hidden in the SketchUp file${hiddenTags.size ? ` (hidden tags: ${[...hiddenTags].slice(0, 6).join(', ')}${hiddenTags.size > 6 ? '…' : ''})` : ''}: imported but hidden — tap “Show hidden objects” or use the eye in Objects`);
  if (W.unread) warnings.push(`${n(W.unread, 'top-level entity', 'top-level entities')} OpenSKP could not read`);
  return { object: top, warnings, tags: [...tags], hiddenCount: hiddenN,
    note: `Opened ${file.name}${version ? ` (SketchUp ${version.split('.')[0]})` : ''}: ${count.toLocaleString()} objects, ${Math.round(tris).toLocaleString()} triangles${segs ? `, ${Math.round(segs).toLocaleString()} edges` : ''}, ${r.materials.length} materials, ${r.textures.length} textures` };
}

// ---------------------------------------------------------------- export
function visibleClone(st) {
  const c = st.world.clone(true);
  const strip = (o) => { for (const ch of [...o.children]) { if (!ch.visible) o.remove(ch); else strip(ch); } }; strip(c);
  c.updateMatrixWorld(true); return c;
}
export async function exportModel(st, kind, progress) {
  const name = (st.project.name || 'Strova model').replace(/[\\/:*?"<>|]+/g, '-');
  if (kind === 'png') return { blob: await snapshotPNG(st), name: `${name}.png` };
  if (kind === 'skp') return exportSkp(st, name, progress);
  const scene = visibleClone(st);
  if (kind === 'glb') {
    const { GLTFExporter } = await import('../../vendor/three/addons/exporters/GLTFExporter.js');
    const glb = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true });
    return { blob: new Blob([glb], { type: 'model/gltf-binary' }), name: `${name}.glb` };
  }
  if (kind === 'stl') {
    const { STLExporter } = await import('../../vendor/three/addons/exporters/STLExporter.js');
    const dv = new STLExporter().parse(scene, { binary: true });
    return { blob: new Blob([dv], { type: 'model/stl' }), name: `${name}.stl`, note: 'STL holds shape only (no colours). Units: metres.' };
  }
  if (kind === 'obj') {
    const { OBJExporter } = await import('../../vendor/three/addons/exporters/OBJExporter.js');
    const { zipSync, strToU8 } = await import('../../vendor/openskp/fflate.js');
    // unique material names for the .mtl, restored afterwards
    const used = new Map(), names = new Map(); scene.traverse((o) => { if (o.isMesh) used.set(o.material.userData.mid, o.material); });
    const files = {}; let mtl = '# Strova 3D Studio\n'; const taken = new Set();
    for (const [mid, m] of used) {
      let n = (st.mats.desc(mid).name || 'material').replace(/\s+/g, '_'), k = 2; while (taken.has(n)) n = `${n}_${k++}`; taken.add(n); names.set(m, m.name); m.name = n;
      const c = {}; m.color.getRGB(c, THREE.SRGBColorSpace); mtl += `\nnewmtl ${n}\nKd ${c.r.toFixed(4)} ${c.g.toFixed(4)} ${c.b.toFixed(4)}\nNs ${Math.round((1 - m.roughness) * 200)}\nd ${m.opacity}\nillum 2\n`;
      const t = await st.mats.textureBytes(mid);
      if (t) { const f = `${n}.${t.mime === 'image/jpeg' ? 'jpg' : 'png'}`; files[f] = t.bytes; mtl += t.size ? `map_Kd -s ${(1 / t.size[0]).toFixed(5)} ${(1 / t.size[1]).toFixed(5)} 1 ${f}\n` : `map_Kd ${f}\n`; }
    }
    const obj = `# Strova 3D Studio — units: metres\nmtllib ${name}.mtl\n` + new OBJExporter().parse(scene);
    names.forEach((n, m) => { m.name = n; });
    files[`${name}.obj`] = strToU8(obj); files[`${name}.mtl`] = strToU8(mtl);
    return { blob: new Blob([zipSync(files)], { type: 'application/zip' }), name: `${name}-obj.zip` };
  }
}

async function snapshotPNG(st) {
  const r = st.renderer, pr = r.getPixelRatio(), hid = [st.helpers, st.tc.getHelper(), st.grid, st.axes].map((o) => [o, o.visible]);
  hid.forEach(([o]) => { o.visible = false; });
  r.setPixelRatio(Math.min(3, Math.max(2, devicePixelRatio) * 1.5)); r.setSize(st.canvas.clientWidth, st.canvas.clientHeight, false);
  r.render(st.scene, st.camera);
  const blob = await new Promise((res) => st.canvas.toBlob(res, 'image/png'));
  r.setPixelRatio(pr); r.setSize(st.canvas.clientWidth, st.canvas.clientHeight, false); hid.forEach(([o, v]) => { o.visible = v; }); st.needs = true;
  return blob;
}

async function exportSkp(st, name, progress) {
  progress('Preparing the SketchUp model…');
  const geos = {}, mats = {}, tags = new Set();
  // structural fingerprint of an object's contents (its parts and child placements, recursively). Objects with the
  // same fingerprint are identical, so they become one shared SketchUp component instead of repeated copies.
  const intern = new Map(), keyOf = new Map(), uses = new Map();
  const r6 = (v) => Math.round(v * 1e6);
  const fp = (o) => {
    const ps = st.parts(o).map((p) => { p.updateMatrix(); return `${p.userData.gid}/${p.userData.mat}/${p.matrix.elements.map(r6).join(',')}`; }).sort();
    const cs = st.objChildren(o).map((c) => { c.updateMatrix(); return `${fp(c)}@${c.matrix.elements.map(r6).join(',')}${c.visible ? '' : 'h'}`; }).sort();
    const sig = ps.join(';') + '|' + cs.join(';') + '|' + (o.userData.tag || '');
    let k = intern.get(sig); if (k === undefined) intern.set(sig, k = intern.size);
    keyOf.set(o, k); uses.set(k, (uses.get(k) || 0) + 1); return k;
  };
  st.objChildren(st.world).forEach(fp);
  const tree = (o) => {
    const k = keyOf.get(o), comp = uses.get(k) > 1;
    o.updateMatrix();
    const parts = st.parts(o).map((p) => { p.updateMatrix(); const g = p.geometry, gid = p.userData.gid;
      if (!geos[gid]) geos[gid] = { position: g.attributes.position.array, normal: g.attributes.normal?.array || null, uv: g.attributes.uv?.array || null, index: g.index?.array || null, back: g.userData.back || null, lines: !!g.userData.lines };
      if (!g.userData.lines) mats[p.userData.mat] ||= true;
      return { gid, mat: p.userData.mat, m: p.matrix.equals(new THREE.Matrix4()) ? null : p.matrix.toArray() }; });
    if (o.userData.tag) tags.add(o.userData.tag);
    return { name: o.name, m: o.matrix.toArray(), hidden: !o.visible, comp, def: comp ? `k${k}` : null, defName: o.name, tag: o.userData.tag || null, parts, children: st.objChildren(o).map(tree) };
  };
  const roots = st.objChildren(st.world).map(tree);
  if (!roots.length) throw new Error('The scene is empty: add something before exporting.');
  for (const mid of Object.keys(mats)) {
    const d = st.mats.desc(mid), c = new THREE.Color().setStyle(d.color || '#cccccc'), t = await st.mats.textureBytes(mid);
    const srgb = {}; c.getRGB(srgb, THREE.SRGBColorSpace); // three.js colours are linear; SketchUp stores sRGB
    mats[mid] = { name: d.name || mid, rgb: [srgb.r, srgb.g, srgb.b], opacity: d.opacity ?? 1,
      tex: t ? { bytes: t.bytes, size: t.size || [1, 1], uv: d.tex ? 'metres' : d.uv === 'skp' ? 'skp' : 'gltf' } : null };
  }
  progress('Writing SketchUp file…');
  const { result: bytes, stats } = await call({ op: 'export', tree: roots, geos, mats, tags: [...tags] }, [], progress);
  // verify: read the file we just wrote back with OpenSKP
  progress('Checking the file…');
  const check = await call({ op: 'import', bytes: bytes.slice() }, [], () => {}).catch((e) => ({ error: e }));
  releaseWorker();
  if (check.error) throw new Error(`The written .skp did not read back: ${check.error.message}`);
  const n = (function count(x) { return x.children.reduce((a, c) => a + 1 + count(c), 0); })(check.result.root);
  return { blob: new Blob([bytes], { type: 'application/vnd.sketchup.skp' }), name: `${name}.skp`,
    stats, check: check.result,
    note: `Saved ${name}.skp (SketchUp 2017 format): ${stats?.faces ?? '?'} faces${stats?.edges ? `, ${stats.edges} edges` : ''}, ${n} objects${stats?.skipped ? `, ${stats.skipped} faces SketchUp would reject were skipped` : ''}${stats?.empty ? `, ${stats.empty} empty objects left out` : ''}. Verified by reading it back.` };
}
