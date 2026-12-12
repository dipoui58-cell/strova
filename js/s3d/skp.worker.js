// Strova 3D Studio: SketchUp .skp import/export, off the main thread, using OpenSKP (MIT, vendored).
//   import: OpenSKP buildInstancedScene → plain hierarchy, unique meshes (shared by every placement), materials, textures
//   export: the Strova scene → a real SketchUp 2017 classic .skp (readable by SketchUp 2017 and newer), with groups,
//           components (shared definitions), colour/texture materials, texture positioning, soft/smooth curved faces.
import * as S from '../../vendor/openskp/openskp.js';
import * as THREE from '../../vendor/three/three.module.js';
import { extractFaces } from './geom.js';

const IN = 39.37007874015748; // inches per metre

self.onmessage = async (e) => {
  const { id, op } = e.data;
  try {
    if (op === 'import') { const r = importSkp(e.data.bytes); self.postMessage({ id, ok: true, result: r.result }, r.transfer); }
    else if (op === 'export') { const bytes = exportSkp(e.data); self.postMessage({ id, ok: true, result: bytes }, [bytes.buffer]); }
  } catch (err) { self.postMessage({ id, ok: false, error: String(err?.message || err) }); }
};
const progress = (id, msg) => self.postMessage({ id, progress: msg });

function importSkp(bytes) {
  const sc = S.buildInstancedScene(bytes);
  const transfer = new Set();
  const resources = sc.meshResources.map((r) => ({
    id: r.id, name: r.definitionName,
    prims: r.primitives.map((p) => { [p.positions, p.normals, p.uvs, p.indices].forEach((a) => a && transfer.add(a.buffer)); return { position: p.positions, normal: p.normals, uv: p.uvs, index: p.indices, mat: p.materialIndex }; }),
  }));
  const materials = sc.gltfMaterials.map((m, i) => {
    const pbr = m.pbrMetallicRoughness || {}, f = pbr.baseColorFactor || [.8, .8, .8, 1];
    return { name: m.name || `Material ${i + 1}`, rgb: f.slice(0, 3), opacity: m.alphaMode === 'BLEND' ? f[3] : 1, tex: pbr.baseColorTexture?.index ?? null, mask: m.alphaMode === 'MASK', double: !!m.doubleSided };
  });
  const textures = sc.textures.map((t) => { transfer.add(t.data.buffer); return { data: t.data, mime: t.mimeType, name: t.filename || '' }; });
  const strip = (n) => ({ name: n.name, def: n.definitionName, generated: n.nameIsGenerated, matrix: n.matrix, hidden: !!n.hidden || !!sc.layerHidden?.[n.layer], mesh: n.meshResourceId || null, guid: n.guid, children: n.children.map(strip) });
  return { result: { root: strip(sc.sceneHierarchy), resources, materials, textures, bounds: sc.bounds }, transfer: [...transfer] };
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

function exportSkp({ id, tree, geos, mats }) {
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
  // faces per geometry, extracted once and shared by every part that uses it
  const faceCache = new Map();
  const facesOf = (gid) => {
    if (!faceCache.has(gid)) {
      const a = geos[gid], g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(a.position, 3));
      if (a.normal) g.setAttribute('normal', new THREE.BufferAttribute(a.normal, 3));
      if (a.uv) g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2));
      if (a.index) g.setIndex(new THREE.BufferAttribute(a.index, 1));
      faceCache.set(gid, extractFaces(g)); g.dispose();
    }
    return faceCache.get(gid);
  };
  let skipped = 0, faceCount = 0, defSeq = 0;
  const defNames = new Set(), defName = (n) => { let s = (n || 'Component').slice(0, 60), k = 2; while (defNames.has(s)) s = `${n}#${k++}`; defNames.add(s); return s; };
  const v3 = new THREE.Vector3();
  const writeParts = (d, node) => {
    for (const part of node.parts) {
      const M = part.m ? new THREE.Matrix4().fromArray(part.m) : null, flip = M && M.determinant() < 0, mh = matH.get(part.mat), mat = mats[part.mat];
      const tx = (pt) => { v3.set(pt[0], pt[1], pt[2]); if (M) v3.applyMatrix4(M); return P(v3.x, v3.y, v3.z); };
      for (const f of facesOf(part.gid)) {
        let outer = f.outer.map(tx), holes = f.holes.map((h) => h.map(tx));
        if (flip) { outer = outer.reverse(); holes = holes.map((h) => h.reverse()); }
        const opt = { material: mh, backMaterial: mh }; // both sides painted, like painting a group in SketchUp
        if (holes.length) opt.holes = holes;
        if (f.smooth) { opt.softEdges = true; opt.smoothEdges = true; }
        if (mat?.tex?.bytes && f.uvTri) {
          const [w, h] = mat.tex.size || [1, 1];
          opt.frontUv = opt.backUv = f.uvTri.map(([pt, [u, v]]) => [tx(pt), mat.tex.uv === 'metres' ? [u / w, v / h] : mat.tex.uv === 'gltf' ? [u, 1 - v] : [u, v]]);
        }
        try { d.addFace(outer, opt); faceCount++; continue; } catch { /* fall back to triangles below */ }
        // the merged polygon was rejected (not flat enough for SketchUp, or self-touching): write its triangles with
        // soft, smooth shared edges so SketchUp shows them as one surface
        const tris = f.triangles(); if (!tris.length) { skipped++; continue; }
        for (const t of tris) {
          let pts = t.pts.map(tx); if (flip) pts = pts.reverse();
          const o = { material: mh, backMaterial: mh, softEdges: true, smoothEdges: true };
          if (mat?.tex?.bytes && t.uv) { const [w, h] = mat.tex.size || [1, 1]; o.frontUv = o.backUv = t.uv.map(([pt, [u, v]]) => [tx(pt), mat.tex.uv === 'metres' ? [u / w, v / h] : mat.tex.uv === 'gltf' ? [u, 1 - v] : [u, v]]); }
          try { d.addFace(pts, o); faceCount++; } catch { skipped++; } // degenerate sliver: reported to the user
        }
      }
    }
  };
  const comps = new Map();
  const defs = new Map();
  // SketchUp has no empty definitions: nodes without faces (and without non-empty children) are left out and counted
  let empty = 0, built = 0;
  const build = (node) => {
    // an identical component was already written: reuse it (and don't write its contents again)
    if (node.comp && comps.has(node.def)) { if (comps.get(node.def)) defs.set(node, comps.get(node.def)); else empty++; return; }
    node.children.forEach(build);
    const kids = node.children.filter((c) => defs.has(c));
    if (!kids.length && !node.parts.some((p) => facesOf(p.gid).length)) { empty++; if (node.comp) comps.set(node.def, null); return; }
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
    if (node.comp) target.addInstance(defs.get(node), opts); else target.addGroupInstance(defs.get(node), opts);
  };
  tree.forEach(build);
  const roots = tree.filter((n) => defs.has(n));
  if (!roots.length) throw new Error('Nothing in this scene has faces SketchUp can store.');
  roots.forEach((n) => place(b, n));
  const bytes = b.toBytes();
  self.postMessage({ id, stats: { faces: faceCount, skipped, empty, definitions: new Set(defs.values()).size } });
  return bytes;
}
