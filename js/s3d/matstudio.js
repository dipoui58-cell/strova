// Strova 3D Studio — Material Studio: one-click materials, custom textures (image files or your own drawings),
// face-level painting, tile size / rotation / roughness / reflection / tint, and lighting presets.
// Editing a material makes a project-only copy ("… (edited)"), so the shared library stays untouched.
import * as THREE from '../../vendor/three/three.module.js';
import { toast, modal, esc } from '../ui.js';
import { store } from '../store.js';
import { LIBRARY, swatchURL, matGroup, MAT_GROUPS } from './materials.js';
import { planarRegion, withoutTris, soup, newGid } from './geom.js';

const LIGHTS = [
  ['Daylight', { time: 13, realistic: true, shadows: true, bg: 'light' }],
  ['Morning', { time: 8.5, realistic: true, shadows: true, bg: 'sky' }],
  ['Golden hour', { time: 17.6, realistic: true, shadows: true, bg: 'sky' }],
  ['Overcast', { time: 12, realistic: true, shadows: false, bg: 'light' }],
  ['Evening', { time: 19.2, realistic: true, shadows: true, bg: 'dark' }],
  ['Studio', { time: 11, realistic: true, shadows: true, bg: 'light', grid: false }],
];

export function installMatStudio(C) {
  const P = C.prototype, wrap = (name, fn) => { const orig = P[name]; P[name] = function (...a) { return fn.call(this, orig, ...a); }; };
  Object.assign(P, {
    // the material of the first selected part (what the sliders edit)
    selMaterial() { let id = null; this.sel.forEach((o) => o.traverse((p) => { if (!id && p.userData.part && !p.userData.line) id = p.userData.mat; })); return id; },
    refreshMat(id) { this.world.traverse((p) => { if (p.userData.part && p.userData.mat === id && p.isMesh) p.material = this.mats.get(id, !!p.geometry.userData.back); }); this.needs = true; },
    // an editable, project-only copy of a material, used by the selection
    editableCopy(id) {
      const d = this.mats.desc(id); if (d.edited) return id;
      const nid = `cm:${newGid()}`, copy = { ...d, id: nid, name: `${(d.name || 'Material').replace(/ \(edited\)$/, '')} (edited)`, edited: true };
      if (d.tex) { copy.libTex = d.id; } // library procedural texture
      this.mats.add(copy);
      this.sel.forEach((o) => o.traverse((p) => { if (p.userData.part && p.userData.mat === id && !p.userData.line) this.paintPart(p, nid); }));
      return nid;
    },
    setMatProp(id, k, v) { const d = this.mats.desc(id); this.mats.add({ ...d, [k]: v }); this.refreshMat(id); },

    async materialStudio() {
      if (!this.project) return;
      const hasSel = this.sel.length > 0, cur = hasSel ? this.selMaterial() : null, d = cur ? this.mats.desc(cur) : null;
      const custom = [...this.mats.custom.values()].filter((m) => m.blob && (m.metres || m.edited) || m.edited).slice(-24);
      const urls = [], thumb = (m) => { if (m.blob && this.mats.blobs.get(m.blob)) { const u = URL.createObjectURL(this.mats.blobs.get(m.blob)); urls.push(u); return u; } if (m.libTex) return swatchURL(m.libTex); if (m.tex || !m.color) return swatchURL(m.id); const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d'); x.fillStyle = m.color; x.fillRect(0, 0, 8, 8); return c.toDataURL(); };
      const sw = (m) => `<button class="s3-sw" data-m="${m.id}" title="${esc(m.name)}"><img src="${thumb(m)}" alt=""><span>${esc(m.name)}</span></button>`;
      const grid = MAT_GROUPS.map((gname) => { const ms = LIBRARY.filter((m) => matGroup(m) === gname); return ms.length ? `<h4 class="s3-mh">${gname}</h4><div class="s3-swatches">${ms.map(sw).join('')}</div>` : ''; }).join('');
      const pct = (v) => Math.round(v * 100);
      const box = await modal(`<div class="s3-ms"><h2>Material Studio</h2>
        <p class="s3-sub">${hasSel ? `${this.sel.length > 1 ? `${this.sel.length} objects` : esc(this.sel[0].name || 'Object')} · material: <b>${esc(d?.name || '—')}</b>` : 'Select an object to change its material, or pick a lighting preset.'}</p>
        <div class="s3-ms-row"><b>Apply to</b><div class="seg"><button data-to="obj" class="active">Whole object</button><button data-to="face">One face (tap it)</button></div></div>
        <div class="s3-ms-row"><button class="btn-secondary" data-act="import">Import texture image…</button><button class="btn-secondary" data-act="drawing">Use one of my drawings…</button></div>
        ${custom.length ? `<h4 class="s3-mh">In this project</h4><div class="s3-swatches">${custom.map(sw).join('')}</div>` : ''}
        ${hasSel && d ? `<h4 class="s3-mh">Adjust “${esc(d.name)}”</h4><div class="s3-ms-adj">
          <label>Tile size <input type="range" min="0.1" max="4" step="0.05" value="${d.scale ?? 1}" data-p="scale"><em>${(d.scale ?? 1).toFixed(2)}×</em></label>
          <label>Rotation <input type="range" min="0" max="180" step="5" value="${d.rot ?? 0}" data-p="rot"><em>${d.rot ?? 0}°</em></label>
          <label>Roughness <input type="range" min="0" max="1" step="0.02" value="${d.rough ?? .8}" data-p="rough"><em>${pct(d.rough ?? .8)}%</em></label>
          <label>Reflection <input type="range" min="0" max="1" step="0.02" value="${d.metal ?? 0}" data-p="metal"><em>${pct(d.metal ?? 0)}%</em></label>
          <label>Colour / tint <input type="color" value="${d.color && d.color.startsWith('#') ? d.color : '#ffffff'}" data-p="color"></label>
          <label>Opacity <input type="range" min="0.1" max="1" step="0.05" value="${d.opacity ?? 1}" data-p="opacity"><em>${pct(d.opacity ?? 1)}%</em></label></div>` : ''}
        <h4 class="s3-mh">Lighting presets</h4><div class="s3-ms-row s3-ms-light">${LIGHTS.map(([n]) => `<button class="btn-secondary" data-light="${n}">${n}</button>`).join('')}</div>
        <h4 class="s3-mh">One-click materials</h4>${grid}
        <input type="file" accept="image/*" hidden data-file></div>
        <div class="actions"><button class="btn-primary" data-close>Done</button></div>`, (root, close) => this.bindMatStudio(root, close, urls));
      urls.forEach((u) => URL.revokeObjectURL(u));
      return box;
    },
    bindMatStudio(root, close) {
      let to = 'obj', cur = this.sel.length ? this.selMaterial() : null;
      root.querySelectorAll('[data-to]').forEach((b) => b.onclick = () => { to = b.dataset.to; root.querySelectorAll('[data-to]').forEach((x) => x.classList.toggle('active', x === b)); });
      const apply = (mid) => {
        if (to === 'face') { this.facePaint = mid; close(); this.hint('Tap the face to paint · Esc to stop'); return toast('Tap a face in the scene to paint it'); }
        if (!this.sel.length) return toast('Select an object first');
        this.sel.forEach((o) => o.traverse((p) => { if (p.userData.part && !p.userData.line) this.paintPart(p, mid); }));
        this.commit(); cur = mid; toast(`Applied ${this.mats.desc(mid).name}`);
      };
      root.addEventListener('click', (e) => { const m = e.target.closest('[data-m]')?.dataset.m; if (m) apply(m); });
      root.querySelectorAll('[data-light]').forEach((b) => b.onclick = () => { Object.assign(this.settings, LIGHTS.find((l) => l[0] === b.dataset.light)[1]); this.applySettings(); this.commit(); toast(`Lighting: ${b.dataset.light}`); });
      const file = root.querySelector('[data-file]');
      root.querySelector('[data-act="import"]').onclick = () => file.click();
      file.onchange = async () => { const f = file.files[0]; file.value = ''; if (f) apply(await this.textureMaterial(f, f.name.replace(/\.[^.]+$/, ''))); };
      root.querySelector('[data-act="drawing"]').onclick = async () => { const mid = await this.drawingMaterial(); if (mid) apply(mid); };
      root.querySelectorAll('[data-p]').forEach((inp) => inp.addEventListener('input', () => {
        if (!cur) return; cur = this.editableCopy(cur);
        const k = inp.dataset.p, v = k === 'color' ? inp.value : parseFloat(inp.value);
        this.setMatProp(cur, k, v);
        const em = inp.nextElementSibling; if (em?.tagName === 'EM') em.textContent = k === 'scale' ? `${v.toFixed(2)}×` : k === 'rot' ? `${v}°` : `${Math.round(v * 100)}%`;
        clearTimeout(this.matT); this.matT = setTimeout(() => this.commit(), 400);
      }));
    },
    // a material from an image (tile = 1 m by default; keeps the picture's aspect)
    async textureMaterial(blob, name = 'Texture') {
      let w = 1, h = 1; try { const bm = await createImageBitmap(blob); h = bm.height / bm.width; bm.close?.(); } catch { return toast('That image could not be read'); }
      const tid = newGid(); this.mats.blobs.set(tid, blob);
      const id = `tx:${newGid()}`; this.mats.add({ id, name, color: '#ffffff', blob: tid, size: [w, h], metres: true, rough: .75, metal: 0, double: true });
      return id;
    },
    async drawingMaterial() {
      const list = (await store.listProjects()).filter((p) => p.kind !== '3d' && p.thumb).slice(0, 30);
      if (!list.length) return toast('No drawings yet. Paint a texture in the Drawing Studio first.'), null;
      const urls = list.map((p) => URL.createObjectURL(p.thumb));
      const id = await modal(`<h2>Use a drawing as texture</h2><p class="s3-sub">Paint a texture in the Drawing Studio, then pick it here.</p><div class="s3-drawpick">${list.map((p, i) => `<button data-close="${p.id}"><img src="${urls[i]}" alt=""><span>${esc(p.name)}</span></button>`).join('')}</div><div class="actions"><button class="btn-secondary" data-close>Cancel</button></div>`);
      urls.forEach((u) => URL.revokeObjectURL(u));
      const p = list.find((x) => x.id === id); if (!p) return null;
      return this.textureMaterial(p.thumb, p.name);
    },
    // paint only the flat face under the pointer: the part is split into that face and the rest
    faceTap(e) {
      const mid = this.facePaint, h = this.hit(e, this.allParts().filter((p) => p.isMesh)); if (!h) return;
      const mesh = h.object, owner = this.ownerOf(mesh); if (owner?.userData.locked) return toast('That object is locked');
      const src = soup(mesh.geometry.clone()), R = planarRegion(src, h.faceIndex);
      const n = src.attributes.position.count / 3;
      if (!R || R.tris.length >= n) { src.dispose(); this.paintPart(mesh, mid); return this.commit(); }
      const drop = new Set(R.tris), back = mesh.geometry.userData.back ? new Set(mesh.geometry.userData.back) : null;
      const rest = withoutTris(src, drop).g, face = withoutTris(src, new Set([...Array(n).keys()].filter((t) => !drop.has(t)))).g;
      if (back) { const remap = (keepSet) => { const out = []; let j = 0; for (let t = 0; t < n; t++) if (keepSet(t)) { if (back.has(t)) out.push(j); j++; } return out.length ? new Uint32Array(out) : null; }; const rb = remap((t) => !drop.has(t)), fb = remap((t) => drop.has(t)); if (rb) rest.userData.back = rb; if (fb) face.userData.back = fb; }
      for (const g of [rest, face]) if (mesh.geometry.userData.uvMetres) g.userData.uvMetres = true;
      const restId = this.regGeo(rest); mesh.geometry = rest; mesh.userData.gid = restId; mesh.material = this.mats.get(mesh.userData.mat, !!rest.userData.back);
      const part = this.makePart(this.regGeo(face), mesh.userData.mat, `${mesh.name || 'Part'} face`); part.matrix.copy(mesh.matrix); part.matrix.decompose(part.position, part.quaternion, part.scale);
      mesh.parent.add(part); this.paintPart(part, mid);
      if (owner) { owner.userData.def = newGid(); if (['shape', 'preset', 'furniture', 'rect'].includes(owner.userData.kind)) { owner.userData.kind = 'solid'; owner.userData.shape = null; } }
      this.commit(); toast('Face painted. Tap another face, or Esc to stop.');
    },
  });
  wrap('tap', function (orig, e) { if (this.facePaint && !this.walking) return this.faceTap(e); return orig.call(this, e); });
  wrap('onKey', function (orig, e) { if (this.facePaint && e.key === 'Escape') { this.facePaint = null; this.hint(''); return toast('Face painting off'); } return orig.call(this, e); });
  wrap('setTool', function (orig, t) { if (this.facePaint) this.facePaint = null; return orig.call(this, t); });
  wrap('close', function (orig, ...a) { this.facePaint = null; return orig.apply(this, a); });
}
export { THREE };
