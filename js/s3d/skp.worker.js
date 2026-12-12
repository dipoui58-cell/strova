// Strova 3D Studio: SketchUp .skp import/export, off the main thread, using OpenSKP (MIT, vendored).
//   import: one OpenSKP parse → plain hierarchy (incl. the model root's own faces and loose edges), unique meshes shared
//           by every placement, back-side triangles, tags, materials, textures, plus counts of what can't be imported.
//   export: the Strova scene → a real SketchUp 2017 classic .skp (readable by SketchUp 2017 and newer): groups,
//           components (shared definitions), tags, colour/texture materials with positioning, a separate back material
//           where the original face had one, soft/smooth curved faces and loose edges.
import * as S from '../../vendor/openskp/openskp.js';
import * as THREE from '../../vendor/three/three.module.js';
import { extractFaces } from './geom.js';

const IN = 39.37007874015748; // inches per metre

self.onmessage = async (e) => {
  const { id, op } = e.data;
  try {
    if (op === 'import') { const r = importSkp(id, e.data.bytes); self.postMessage({ id, ok: true, result: r.result }, r.transfer); }
    else if (op === 'export') { const bytes = exportSkp(e.data); self.postMessage({ id, ok: true, result: bytes }, [bytes.buffer]); }
  } catch (err) { self.postMessage({ id, ok: false, error: String(err?.message || err) }); }
};
const progress = (id, msg) => self.postMessage({ id, progress: msg });

// ---------- import ----------
// What OpenSKP reads but Strova can't show yet: counted so the user gets a clear warning instead of silent loss.
function scanWarnings(raw) {
  const w = { hiddenFaces: 0, texts: 0, dimensions: raw.dimensions?.length || 0, sections: 0, guides: 0, scenes: 0 };
  for (const d of raw.defsDict?.values() || []) {
    const b = d.builder; if (!b) continue;
    for (const f of b.faces?.values() || []) if (f.hidden) w.hiddenFaces++;
    w.texts += b.texts?.length || 0; w.dimensions += b.dimensions?.length || 0; w.sections += b.sectionPlanes?.length || 0;
    w.guides += (b.constructionLines?.length || 0) + (b.constructionPoints?.length || 0);
  }
  try { w.scenes = S.buildPagesFromRaw(raw)?.length || 0; } catch { /* scenes are optional */ }
  return w;
}

function importSkp(id, bytes) {
  progress(id, 'Reading the SketchUp file…');
  const raw = S._parseToRaw(bytes);
  const warnings = scanWarnings(raw);
  progress(id, 'Building geometry…');
  const sc = S._buildInstancedSceneFromParsed(raw);
  warnings.unread = sc.unreadRootEntities || 0;
  const transfer = new Set(), add = (a) => { if (a?.buffer) transfer.add(a.buffer); return a; };
  const resources = sc.meshResources.map((r) => ({
    id: r.id, name: r.definitionName,
    prims: r.primitives.map((p) => ({ position: add(p.positions), normal: add(p.normals), uv: add(p.uvs), index: add(p.indices), mat: p.materialIndex, layer: p.layerId != null ? (raw.layerIdToName?.get(p.layerId) ?? '') : '', back: p.backTriangles?.length ? add(p.backTriangles) : null })),
  }));
  // loose edges (lines without faces) as line segments, metres, same axes as the meshes
  const curves = (sc.curveResources || []).map((r) => {
    const segs = [];
    for (const c of r.curves) {
      const p = c.pointsM || []; for (let i = 0; i + 1 < p.length; i++) segs.push(...p[i], ...p[i + 1]);
      if (c.closed && p.length > 2) segs.push(...p[p.length - 1], ...p[0]);
    }
    return { id: r.id, name: r.definitionName, position: add(new Float32Array(segs)) };
  });
  const materials = sc.gltfMaterials.map((m, i) => {
    const pbr = m.pbrMetallicRoughness || {}, f = pbr.baseColorFactor || [.8, .8, .8, 1];
    return { name: m.name || `Material ${i + 1}`, rgb: f.slice(0, 3), opacity: m.alphaMode === 'BLEND' ? f[3] : 1, tex: pbr.baseColorTexture?.index ?? null, mask: m.alphaMode === 'MASK', double: !!m.doubleSided };
  });
  const textures = sc.textures.map((t) => { add(t.data); return { data: t.data, mime: t.mimeType, name: t.filename || '' }; });
  const layerHidden = sc.layerHidden || {};
  const strip = (n) => ({ name: n.name, def: n.definitionName, generated: n.nameIsGenerated, matrix: n.matrix, layer: n.layer || '',
    hidden: !!n.hidden || !!layerHidden[n.layer], tagHidden: !!layerHidden[n.layer], mesh: n.meshResourceId ?? null, curve: n.curveResourceId ?? null, guid: n.guid, children: n.children.map(strip) });
  return { result: { root: strip(sc.sceneHierarchy), resources, curves, materials, textures, bounds: sc.bounds, warnings, layers: Object.keys(layerHidden), layerHidden }, transfer: [...transfer] };
}

// ---------- export ----------
// three.js (Y-up, metres) → SketchUp (Z-up, inches): (x, y, z) → (x, -z, y)
const P = (x, y, z) => [x * IN, -z * IN, y * IN];
function placement(m /* column-major 4x4, local */) {
  const e = m, R = (r, c) => e[c * 4 + r]; // three.js basis
  // C·R·Cᵀ with C = [[1,0,0],[0,0,-1],[0,1,0]]
  const C = [[1, 0, 0], [0, 0, -1], [0, 1, 0]], out = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) for (let l = 0; l < 3; l++) s += C[i][k] * R(k, l) * C[j][l]; out.push(Math.abs(s) < 1e-12 ? 0 : s); }
  return { translation: P(e[12], e[13], e[14]), matrix3x3: out };
}
const rk = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`; // 0.001″ keys
const triKey = (pts) => pts.map(rk).sort().join('|');

function exportSkp({ id, tree, geos, mats, tags = [] }) {
  const b = S.create();
  try { b.setDocumentOptions({ lengthUnit: 4 }); } catch { /* units are display-only; geometry is always inches */ } // 4 = metres
  const matH = new Map(), usedNames = new Set();
  const uniq = (n) => { let s = (n || 'Material').slice(0, 60), k = 2; while (usedNames.has(s)) s = `${n} ${k++}`; usedNames.add(s); return s; };
  for (const [mid, m] of Object.entries(mats)) {
    const name = uniq(m.name);
    if (m.tex?.bytes) {
      const [w, h] = m.tex.size || [1, 1];
      matH.set(mid, b.addTextureMaterialBytes(name, m.tex.bytes, { appliedWidth: w * IN, appliedHeight: h * IN, opacity: m.opacity ?? 1 }));
    } else matH.set(mid, b.addMaterial(name, m.rgb.map((v) => Math.round(v * 255)), m.opacity ?? 1));
  }
  // tags (SketchUp layers): after the materials, before any geometry
  const tagH = new Map();
  for (const t of tags) { try { tagH.set(t, b.addLayer(t)); } catch { /* a name SketchUp can't store: object stays untagged */ } }
  const uvOf = (mat, uv) => { const [w, h] = mat.tex.size || [1, 1]; const [u, v] = uv; return mat.tex.uv === 'metres' ? [u / w, v / h] : mat.tex.uv === 'gltf' ? [u, 1 - v] : [u, v]; };
  // faces per geometry, extracted once and shared by every part that uses it; back-side triangles are left out (their
  // material becomes the back material of the matching front face)
  const faceCache = new Map(), backSets = new Map();
  const backSet = (gid) => { if (!backSets.has(gid)) backSets.set(gid, geos[gid].back?.length ? new Set(geos[gid].back) : null); return backSets.get(gid); };
  const facesOf = (gid) => {
    if (!faceCache.has(gid)) {
      const a = geos[gid];
      if (a.lines) { faceCache.set(gid, []); return []; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(a.position, 3));
      if (a.normal) g.setAttribute('normal', new THREE.BufferAttribute(a.normal, 3));
      if (a.uv) g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2));
      if (a.index) g.setIndex(new THREE.BufferAttribute(a.index, 1));
      faceCache.set(gid, extractFaces(g, backSet(gid))); g.dispose();
    }
    return faceCache.get(gid);
  };
  const hasContent = (p) => (geos[p.gid].lines ? geos[p.gid].position.length >= 6 : facesOf(p.gid).length > 0);
  let skipped = 0, faceCount = 0, edgeCount = 0, defSeq = 0, backFaces = 0;
  const defNames = new Set(), defName = (n) => { let s = (n || 'Component').slice(0, 60), k = 2; while (defNames.has(s)) s = `${n}#${k++}`; defNames.add(s); return s; };
  const v3 = new THREE.Vector3();
  const writeParts = (d, node) => {
    const txOf = (part) => { const M = part.m ? new THREE.Matrix4().fromArray(part.m) : null; return [(pt) => { v3.set(pt[0], pt[1], pt[2]); if (M) v3.applyMatrix4(M); return P(v3.x, v3.y, v3.z); }, M && M.determinant() < 0]; };
    // back sides of this node's faces, by triangle position → { material, uv pins }
    const backs = new Map();
    for (const part of node.parts) {
      const a = geos[part.gid], bs = backSet(part.gid); if (!bs || a.lines) continue;
      const [tx] = txOf(part), mat = mats[part.mat], ix = a.index, pa = a.position, ua = a.uv;
      for (const t of bs) {
        const vi = [0, 1, 2].map((k) => (ix ? ix[t * 3 + k] : t * 3 + k)), pts = vi.map((i) => tx([pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]]));
        backs.set(triKey(pts), { mh: matH.get(part.mat), uv: mat?.tex?.bytes && ua ? vi.map((i, k) => [pts[k], uvOf(mat, [ua[i * 2], ua[i * 2 + 1]])]) : null });
      }
    }
    for (const part of node.parts) {
      const [tx, flip] = txOf(part), mh = matH.get(part.mat), mat = mats[part.mat], a = geos[part.gid];
      if (a.lines) { // loose edges
        const p = a.position;
        for (let i = 0; i + 5 < p.length; i += 6) {
          const s = tx([p[i], p[i + 1], p[i + 2]]), e = tx([p[i + 3], p[i + 4], p[i + 5]]);
          if (Math.hypot(s[0] - e[0], s[1] - e[1], s[2] - e[2]) < 1e-4) continue;
          try { d.addPolyline([s, e]); edgeCount++; } catch { skipped++; }
        }
        continue;
      }
      for (const f of facesOf(part.gid)) {
        let outer = f.outer.map(tx), holes = f.holes.map((h) => h.map(tx));
        if (flip) { outer = outer.reverse(); holes = holes.map((h) => h.reverse()); }
        const bk = backs.size ? backs.get(triKey(f.tri0.map(tx))) : null; if (bk) backFaces++;
        const opt = { material: mh, backMaterial: bk ? bk.mh : mh }; // without its own back, both sides take the face's material
        if (holes.length) opt.holes = holes;
        if (f.smooth) { opt.softEdges = true; opt.smoothEdges = true; }
        if (mat?.tex?.bytes && f.uvTri) opt.frontUv = f.uvTri.map(([pt, uv]) => [tx(pt), uvOf(mat, uv)]);
        if (bk ? bk.uv : opt.frontUv) opt.backUv = bk ? bk.uv : opt.frontUv;
        try { d.addFace(outer, opt); faceCount++; continue; } catch { /* fall back to triangles below */ }
        // the merged polygon was rejected (not flat enough for SketchUp, or self-touching): write its triangles with
        // soft, smooth shared edges so SketchUp shows them as one surface
        const tris = f.triangles(); if (!tris.length) { skipped++; continue; }
        for (const t of tris) {
          let pts = t.pts.map(tx); if (flip) pts = pts.reverse();
          const o = { material: mh, backMaterial: bk ? bk.mh : mh, softEdges: true, smoothEdges: true };
          if (mat?.tex?.bytes && t.uv) o.frontUv = t.uv.map(([pt, uv]) => [tx(pt), uvOf(mat, uv)]);
          if (!bk && o.frontUv) o.backUv = o.frontUv;
          try { d.addFace(pts, o); faceCount++; } catch { skipped++; } // degenerate sliver: reported to the user
        }
      }
    }
  };
  const comps = new Map();
  const defs = new Map();
  // SketchUp has no empty definitions: nodes with nothing storable (and no non-empty children) are left out and counted
  let empty = 0, built = 0;
  const build = (node) => {
    // an identical component was already written: reuse it (and don't write its contents again)
    if (node.comp && comps.has(node.def)) { if (comps.get(node.def)) defs.set(node, comps.get(node.def)); else empty++; return; }
    node.children.forEach(build);
    const kids = node.children.filter((c) => defs.has(c));
    if (!kids.length && !node.parts.some(hasContent)) { empty++; if (node.comp) comps.set(node.def, null); return; }
    const fn = (d) => {
      writeParts(d, node); for (const c of kids) place(d, c);
      // OpenSKP can't abandon an open definition: if every face was a degenerate sliver, leave a hidden note instead
      if (d.newEntityCount === 0) { d.addText('Strova: this object only had degenerate faces SketchUp cannot store', [0, 0, 0], undefined, { hidden: true }); empty++; }
    };
    const def = node.comp ? b.addComponentDefinition(defName(node.defName || node.name), fn) : b.addComponentDefinition(defName(`Group#${++defSeq}`), fn, { isGroup: true });
    if (node.comp) comps.set(node.def, def);
    if (def) defs.set(node, def);
    if (++built % 50 === 0) progress(id, `Writing objects… ${built}`);
  };
  const place = (target, node) => {
    const opts = { name: node.name || '', ...placement(node.m), hidden: !!node.hidden };
    if (node.tag && tagH.has(node.tag)) opts.layer = tagH.get(node.tag);
    if (node.comp) target.addInstance(defs.get(node), opts); else target.addGroupInstance(defs.get(node), opts);
  };
  tree.forEach(build);
  const roots = tree.filter((n) => defs.has(n));
  if (!roots.length) throw new Error('Nothing in this scene has faces or edges SketchUp can store.');
  roots.forEach((n) => place(b, n));
  const bytes = b.toBytes();
  self.postMessage({ id, stats: { faces: faceCount, edges: edgeCount, backFaces, skipped, empty, tags: tagH.size, definitions: new Set(defs.values()).size } });
  return bytes;
}
