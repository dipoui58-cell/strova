// Strova 3D Studio — 3D to line art. Renders the current view as clean outlines (hidden lines removed) and opens it
// in the Drawing Studio as a new drawing: the lines are a Reference layer (Fill colours between them) above an empty
// layer to colour on. Works for any scene: rooms, furniture, imported SketchUp models and pose figures.
import * as THREE from '../../vendor/three/three.module.js';
import { toast } from '../ui.js';
import { store } from '../store.js';

export function installLineArt(C) {
  Object.assign(C.prototype, {
    // returns a canvas (transparent, dark lines) at `long` px on the long side, same framing as the screen
    renderLineArt(long = 2400, angle = 28, weight = 2) {
      const r = this.canvas.getBoundingClientRect(), asp = r.width / Math.max(1, r.height);
      const w = asp >= 1 ? long : Math.round(long * asp), h = asp >= 1 ? Math.round(long / asp) : long;
      const scene = new THREE.Scene(), occ = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
      const lm = new THREE.LineBasicMaterial({ color: 0x141414 }), edges = new Map();
      this.world.updateMatrixWorld(true);
      let tris = 0;
      this.world.traverseVisible((p) => {
        if (!p.userData.part) return;
        if (p.isLineSegments) { const l = new THREE.LineSegments(p.geometry, lm); l.matrixAutoUpdate = false; l.matrix.copy(p.matrixWorld); scene.add(l); return; }
        if (!p.isMesh) return;
        const m = new THREE.Mesh(p.geometry, occ); m.matrixAutoUpdate = false; m.matrix.copy(p.matrixWorld); scene.add(m);
        let e = edges.get(p.geometry); if (!e) { e = new THREE.EdgesGeometry(p.geometry, angle); edges.set(p.geometry, e); tris += p.geometry.attributes.position.count / 3; }
        const l = new THREE.LineSegments(e, lm); l.matrixAutoUpdate = false; l.matrix.copy(p.matrixWorld); scene.add(l);
      });
      const cam = this.camera.clone(); if (cam.isPerspectiveCamera) cam.aspect = w / h; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      const R = this.renderer, rt = new THREE.WebGLRenderTarget(w, h, { samples: 4 }), cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha();
      R.setRenderTarget(rt); R.setClearColor(0xffffff, 0); R.clear(); R.render(scene, cam);
      const px = new Uint8Array(w * h * 4); R.readRenderTargetPixels(rt, 0, 0, w, h, px);
      R.setRenderTarget(null); R.setClearColor(cc, ca); rt.dispose(); occ.dispose(); lm.dispose(); edges.forEach((e) => e.dispose());
      // flip rows (GL reads bottom-up) and turn coverage into dark ink on transparency
      const src = document.createElement('canvas'); src.width = w; src.height = h; const sx = src.getContext('2d'), id = sx.createImageData(w, h), d = id.data;
      for (let y = 0; y < h; y++) { const a = (h - 1 - y) * w * 4, b = y * w * 4; for (let x = 0; x < w * 4; x += 4) { const al = px[a + x + 3]; d[b + x] = d[b + x + 1] = d[b + x + 2] = 20; d[b + x + 3] = al; } }
      sx.putImageData(id, 0, 0);
      const out = document.createElement('canvas'); out.width = w; out.height = h; const ox = out.getContext('2d');
      const k = Math.max(0, weight - 1); for (let dx = -k; dx <= k; dx++) for (let dy = -k; dy <= k; dy++) if (dx * dx + dy * dy <= k * k + .5) ox.drawImage(src, dx * .6, dy * .6);
      return { canvas: out, tris };
    },
    async sendLineArt() {
      if (!this.project) return;
      if (!this.objChildren(this.world).length) return toast('Add something to the scene first');
      toast('Drawing the outlines…', 1500); await new Promise((r) => setTimeout(r, 30));
      const { canvas } = this.renderLineArt(); await this.save();
      const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
      const p = { id, name: `${this.project.name} – line art`, w: canvas.width, h: canvas.height, bg: [1, 1, 1, 1], created: Date.now(), updated: Date.now(), layers: [], preset: 'custom', dpi: 300 };
      await store.putProject(p);
      await this.app.openProject(id);
      const ed = await this.app.getEditor(); for (let i = 0; i < 100 && !ed.engine.doc; i++) await new Promise((r) => setTimeout(r, 50));
      const e = ed.engine; if (!e.doc) return toast('Could not open the new drawing');
      if (e.layer) e.layer.name = 'Colour';
      e.addImageLayer(canvas, 'Line art (3D)');
      e._structural('reference', () => e.doc.layers.forEach((x) => { x.reference = x.name === 'Line art (3D)'; }));
      e.doc.active = Math.max(0, e.doc.layers.findIndex((x) => x.name === 'Colour'));
      e.doc.layers.forEach((l) => ed.dirtyLayers?.add(l.id)); ed.renderLayers?.(); ed.scheduleSave?.(0);
      toast('Line art is ready: colour on the “Colour” layer (Fill uses the lines as reference)', 3600);
      return id;
    },
  });
}
