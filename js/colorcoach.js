// Color Coach: hue-shifted 7-tone palettes, material presets, an interactive lit-sphere reference,
// step-by-step colouring guidance with brush picks, palette-from-reference, boundary lock / clipping,
// shadow & highlight layers with adjustable intensity, and a grayscale value check. All local maths.
import { $, toast, esc } from './ui.js';
import { rgbToHex, hexToRgb } from './color.js';
import { extractPalette } from './colorstudio.js';
import { decodeImage } from './imageio.js';
import { getBrush } from './brushes.js';

// ---------- OKLab (perceptual) ----------
const toLin = (c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055);
export function rgbToOklch([r, g, b]) {
  r = toLin(r); g = toLin(g); b = toLin(b);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const L = .2104542553 * l + .793617785 * m - .0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
}
export function oklchToRgb([L, C, h]) {
  const A = C * Math.cos(h * Math.PI / 180), B = C * Math.sin(h * Math.PI / 180);
  const l = (L + .3963377774 * A + .2158037573 * B) ** 3, m = (L - .1055613458 * A - .0638541728 * B) ** 3, s = (L - .0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
  return rgb.map((v) => Math.max(0, Math.min(1, toSrgb(Math.max(0, v)))));
}
const hueToward = (h, target, t) => { let d = ((target - h + 540) % 360) - 180; return (h + d * t + 360) % 360; };

// 7 tones: 0 deepest shadow … 3 base … 6 brightest highlight. Shadows drift toward the shadow hue
// (cool blue by default, red for skin), highlights toward the light hue (warm yellow), chroma peaks mid-ramp.
export function sevenTones(base, { hueShift = .5, contrast = .6, shadowHue = 265, lightHue = 85, metal = false } = {}) {
  const [L, C, h] = rgbToOklch(base), out = [];
  const lo = Math.max(.08, L - (.18 + .32 * contrast) * (metal ? 1.3 : 1)), hi = Math.min(.985, L + (.12 + .3 * contrast) * (metal ? 1.2 : 1));
  for (let i = 0; i < 7; i++) {
    const t = (i - 3) / 3; // -1 … 1
    const Li = t < 0 ? L + (L - lo) * t : L + (hi - L) * t;
    const hue = t < 0 ? hueToward(h, shadowHue, -t * hueShift * .45) : hueToward(h, lightHue, t * hueShift * .35);
    const Ci = C * (t < 0 ? 1 + .12 * -t * hueShift : 1 - .55 * t * t) * (metal && t > .6 ? .4 : 1);
    out.push(i === 3 ? base.slice() : oklchToRgb([Li, Math.max(0, Ci), hue]));
  }
  return out;
}

// ---------- materials ----------
const MATERIALS = {
  skin: { name: 'Skin', bases: { Light: '#f2c9a8', Medium: '#d39a6e', Tan: '#b5774c', Deep: '#7a4a2e', Rich: '#4f2e1d' }, hueShift: .6, contrast: .45, shadowHue: 25, lightHue: 70, wrap: .45, spec: .18, gloss: 18,
    brushes: [['air', 'Soft airbrush for blush & form'], ['gouache', 'Flats'], ['blender', 'Soft blending'], ['pc-hb', 'Line touch-ups']],
    tips: ['Shadows on skin turn warmer and redder (light scatters under the skin), not grey.', 'Add a thin reddish band along the shadow edge (the terminator).', 'Keep highlights small and soft on cheeks, nose tip and forehead.'] },
  hair: { name: 'Hair', bases: { Black: '#2b2422', Brown: '#6b4128', Auburn: '#8e3b1f', Blonde: '#d9b26a', Silver: '#b9b8bf' }, hueShift: .5, contrast: .75, shadowHue: 260, lightHue: 60, spec: .7, gloss: 40, anis: true,
    brushes: [['brushpen', 'Strands with taper'], ['studio', 'Crisp clumps'], ['air', 'Soft base shading'], ['speedink', 'Fly-away hairs']],
    tips: ['Paint hair as big clumps first, strands last.', 'The shine is a ring (band) across the head, not a dot.', 'Darken the roots and where clumps overlap.'] },
  fabric: { name: 'Fabric', bases: { Cotton: '#4f7fc4', Denim: '#3a5a8f', Linen: '#d8cbb0', Silk: '#b0224a', Wool: '#7a8a5a' }, hueShift: .45, contrast: .6, shadowHue: 270, lightHue: 80, spec: .12, gloss: 8,
    brushes: [['gouache', 'Flat folds'], ['oilflat', 'Fold planes'], ['canvas', 'Weave texture'], ['blender', 'Soft folds']],
    tips: ['Folds radiate from tension points (shoulders, elbows, waist).', 'Each fold has a lit top, a core shadow and a soft reflected edge.', 'Silk: higher contrast and sharp highlights; wool: low contrast, soft edges.'] },
  metal: { name: 'Metal', bases: { Steel: '#9aa3ad', Gold: '#d4a640', Copper: '#c06a3a', Silver: '#c9ccd2', Bronze: '#8c6a3a' }, hueShift: .3, contrast: 1, shadowHue: 250, lightHue: 70, spec: 1, gloss: 120, metal: true,
    brushes: [['hardair', 'Smooth gradients'], ['studio', 'Sharp reflections'], ['glow', 'Specular bloom'], ['knife', 'Hard edges']],
    tips: ['Metal is mostly reflection: sky colours on top, ground colours below, a dark band at the horizon.', 'Use extreme contrast: near-black shadows next to near-white highlights.', 'Keep the base colour mainly in the mid-tones; highlights lose saturation.'] },
  glass: { name: 'Glass', bases: { Clear: '#cfe6f2', Green: '#7fbf9a', Amber: '#d99a4a', Blue: '#5f8fd6', Ruby: '#c23a5a' }, hueShift: .35, contrast: .7, shadowHue: 230, lightHue: 90, spec: 1, gloss: 160, glass: true,
    brushes: [['hardair', 'Body tint'], ['studio', 'Edge lines'], ['glow', 'Sharp glints'], ['wc-glaze', 'Transparent tint']],
    tips: ['Glass is darkest and most saturated at its edges, lightest in the middle.', 'Add one sharp highlight and a softer secondary one on the far side.', 'Show what is behind it, slightly bent, and a coloured caustic in the cast shadow.'] },
  wood: { name: 'Wood', bases: { Oak: '#b07a45', Walnut: '#5e3b24', Pine: '#d9b07a', Cherry: '#8e3f2a', Ebony: '#2e2420' }, hueShift: .4, contrast: .55, shadowHue: 20, lightHue: 75, spec: .3, gloss: 20,
    brushes: [['oilflat', 'Planks & planes'], ['canvas', 'Grain texture'], ['gouache', 'Flats'], ['pc-4b', 'Grain lines']],
    tips: ['Lay the flat colour, then grain lines that follow the shape.', 'Knots and end grain are darker and redder.', 'Varnished wood gets a sharp highlight; raw wood stays matte.'] },
  nature: { name: 'Nature', bases: { Leaf: '#5f9e3f', Moss: '#6f8a2e', Pine: '#2f6b45', Grass: '#8ac24a', Autumn: '#d9822b' }, hueShift: .85, contrast: .7, shadowHue: 200, lightHue: 95, spec: .15, gloss: 12, wrap: .2,
    brushes: [['wc-real', 'Loose foliage washes'], ['leaves', 'Leaf clusters'], ['grass', 'Grass blades'], ['gouache', 'Solid masses']],
    tips: ['Greens shift strongly: shadows toward teal/blue, light toward yellow.', 'Paint foliage as clumps with a lit side and a shadow side.', 'Back-lit leaves glow yellow-green at the edges.'] },
};

export class ColorCoach {
  constructor(ed) {
    this.ed = ed; this.e = ed.engine; this.tab = 'palette';
    this.mat = 'skin'; this.variant = 'Light'; this.base = hexToRgb(MATERIALS.skin.bases.Light); this.hueShift = .6; this.contrast = .45;
    this.light = { x: -.55, y: -.6 }; this.bands = true; this.labels = true; this.intensity = .6; this.coachLayer = null;
    this.build();
  }
  get M() { return MATERIALS[this.mat] || null; }
  get tones() { const M = this.M || {}; return sevenTones(this.base, { hueShift: this.hueShift, contrast: this.contrast, shadowHue: M.shadowHue ?? 265, lightHue: M.lightHue ?? 85, metal: !!M.metal }); }

  build() {
    const el = this.el = document.createElement('section'); el.id = 'color-coach'; el.className = 'panel ui'; el.hidden = true;
    el.innerHTML = `<div class="panel-head"><span>Color Coach</span><div><button class="icon-btn sm" id="cc-close" aria-label="Close">✕</button></div></div>
      <div class="cc-tabs">${['palette', 'light', 'guide', 'tools'].map((t) => `<button data-t="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
      <div id="cc-body" data-scroll></div>
      <input type="file" id="cc-file" accept="image/*,.heic,.heif" hidden>`;
    $('#screen-editor').append(el);
    el.querySelector('.cc-tabs').onclick = (ev) => { const t = ev.target.closest('[data-t]')?.dataset.t; if (t) { this.tab = t; this.render(); } };
    $('#cc-close').onclick = () => this.close();
    $('#cc-file').addEventListener('change', async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) await this.fromImage(f); });
  }
  open() { this.el.hidden = false; this.render(); this.ed.panels?.apply?.(); }
  close() { this.el.hidden = true; }
  toggle() { this.el.hidden ? this.open() : this.close(); }

  render() {
    if (this.el.hidden) return;
    this.el.querySelectorAll('.cc-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.t === this.tab));
    const body = $('#cc-body');
    body.innerHTML = this[`render_${this.tab}`]();
    this[`wire_${this.tab}`]?.(body);
  }

  // ----- Palette tab -----
  swatches(tones) {
    const names = ['Deep shadow', 'Shadow', 'Core', 'Base', 'Light', 'Highlight', 'Specular'];
    return `<div class="cc-tones">${tones.map((c, i) => { const L = Math.round(rgbToOklch(c)[0] * 100); return `<button class="cc-tone ${i === 3 ? 'base' : ''}" data-i="${i}" style="background:${rgbToHex(c)}" title="${names[i]} · value ${L}"><small>${L}</small></button>`; }).join('')}</div>
      <div class="cc-tone-names"><span>Shadow</span><span>Base</span><span>Light</span></div>`;
  }
  render_palette() {
    const M = this.M;
    return `<div class="cc-chips">${Object.entries(MATERIALS).map(([k, m]) => `<button data-m="${k}" class="${k === this.mat ? 'on' : ''}">${m.name}</button>`).join('')}<button data-m="custom" class="${this.mat === 'custom' ? 'on' : ''}">Custom</button></div>
      ${M ? `<div class="cc-chips sm">${Object.entries(M.bases).map(([n, h]) => `<button data-v="${esc(n)}" class="${n === this.variant ? 'on' : ''}"><i style="background:${h}"></i>${esc(n)}</button>`).join('')}</div>` : ''}
      ${this.swatches(this.tones)}
      <div id="cc-s1"></div><div id="cc-s2"></div>
      <div class="cc-actions"><button id="cc-cur">Use current color</button><button id="cc-save">Save to palettes</button><button id="cc-img">From reference…</button>${this.ed.tracing?.ref ? '<button id="cc-trace">From tracing ref</button>' : ''}</div>
      ${this.refColors ? `<h4>Reference palette</h4><div class="cc-ref">${this.refColors.map((h) => `<button data-h="${h}" style="background:${h}"></button>`).join('')}</div><p class="cc-note">Tap a colour to build a 7-tone ramp from it.</p>` : ''}`;
  }
  wire_palette(b) {
    b.querySelectorAll('[data-m]').forEach((x) => x.onclick = () => { this.mat = x.dataset.m; const M = this.M; if (M) { this.variant = Object.keys(M.bases)[0]; this.base = hexToRgb(M.bases[this.variant]); this.hueShift = M.hueShift; this.contrast = M.contrast; } this.render(); });
    b.querySelectorAll('[data-v]').forEach((x) => x.onclick = () => { this.variant = x.dataset.v; this.base = hexToRgb(this.M.bases[this.variant]); this.render(); });
    b.querySelectorAll('.cc-tone').forEach((x) => x.onclick = () => { this.ed.palette.set(this.tones[+x.dataset.i]); toast(x.title, 900); });
    b.querySelectorAll('[data-h]').forEach((x) => x.onclick = () => { this.mat = 'custom'; this.base = hexToRgb(x.dataset.h); this.render(); });
    this.slider('#cc-s1', 'Hue shift', this.hueShift, (v) => { this.hueShift = v; this.refreshTones(); });
    this.slider('#cc-s2', 'Contrast', this.contrast, (v) => { this.contrast = v; this.refreshTones(); });
    $('#cc-cur').onclick = () => { this.mat = 'custom'; this.base = this.ed.palette.rgb.slice(); this.render(); };
    $('#cc-save').onclick = () => { this.ed.studio?.addPalette?.(`${this.M?.name || 'Custom'} ${this.M ? this.variant : rgbToHex(this.base)}`, this.tones.map(rgbToHex)); toast('Saved to Color Studio palettes', 1200); };
    $('#cc-img').onclick = () => $('#cc-file').click();
    const tr = $('#cc-trace'); if (tr) tr.onclick = () => { const r = this.ed.tracing.ref; this.refColors = extractPalette(r.proc || r.src, 7); this.render(); };
  }
  refreshTones() {
    const t = this.tones;
    this.el.querySelectorAll('.cc-tone').forEach((x, i) => { x.style.background = rgbToHex(t[i]); const s = x.querySelector('small'); if (s) s.textContent = Math.round(rgbToOklch(t[i])[0] * 100); });
    if (this.tab === 'light') this.drawSphere();
  }
  slider(sel, label, value, oninput) {
    const host = this.el.querySelector(sel); if (!host) return;
    host.className = 'cc-slider'; host.innerHTML = `<label>${label}<b>${Math.round(value * 100)}%</b></label><input type="range" min="0" max="100" value="${Math.round(value * 100)}">`;
    const inp = host.querySelector('input'), out = host.querySelector('b');
    inp.oninput = () => { out.textContent = `${inp.value}%`; oninput(inp.value / 100); };
  }
  async fromImage(f) {
    try { const img = await decodeImage(f, { maxSide: 1024 }); this.refColors = extractPalette(img, 7); img.close?.(); this.tab = 'palette'; this.render(); toast('Palette extracted', 900); }
    catch (err) { toast(`Could not read that image: ${err.message}`, 2600); }
  }

  // ----- Light tab: interactive lit sphere -----
  render_light() {
    return `<canvas id="cc-ball" width="440" height="360"></canvas>
      <p class="cc-note">Drag on the ball to move the light. Bands show which of the 7 tones goes where.</p>
      <div class="cc-actions"><button id="cc-bands" class="${this.bands ? 'on' : ''}">Tone bands</button><button id="cc-lab" class="${this.labels ? 'on' : ''}">Labels</button></div>
      ${this.swatches(this.tones)}`;
  }
  wire_light(b) {
    const cv = $('#cc-ball'), set = (ev) => { const r = cv.getBoundingClientRect(); const x = ((ev.clientX - r.left) / r.width) * 440, y = ((ev.clientY - r.top) / r.height) * 360; this.light = { x: Math.max(-1, Math.min(1, (x - 200) / 120)), y: Math.max(-1, Math.min(1, (y - 160) / 120)) }; this.drawSphereSoon(); };
    let down = false;
    cv.onpointerdown = (ev) => { down = true; try { cv.setPointerCapture(ev.pointerId); } catch { /* */ } set(ev); };
    cv.onpointermove = (ev) => { if (down) set(ev); };
    cv.onpointerup = cv.onpointercancel = () => { down = false; };
    $('#cc-bands').onclick = () => { this.bands = !this.bands; this.render(); };
    $('#cc-lab').onclick = () => { this.labels = !this.labels; this.render(); };
    b.querySelectorAll('.cc-tone').forEach((x) => x.onclick = () => this.ed.palette.set(this.tones[+x.dataset.i]));
    this.drawSphere();
  }
  drawSphereSoon() { if (this._t) return; this._t = setTimeout(() => { this._t = 0; this.drawSphere(); }, 16); }
  drawSphere() {
    const cv = $('#cc-ball'); if (!cv) return;
    const W = cv.width, H = cv.height, x = cv.getContext('2d'), img = x.createImageData(W, H), d = img.data;
    const M = this.M || { spec: .3, gloss: 24 }, tones = this.tones, cx = 200, cy = 160, R = 120;
    let lx = this.light.x, ly = this.light.y; const lz = Math.sqrt(Math.max(.05, 1 - Math.min(.95, lx * lx + ly * ly))); const ln = Math.hypot(lx, ly, lz); const L = [lx / ln, ly / ln, lz / ln];
    const Hh = (() => { const h = [L[0], L[1], L[2] + 1], n = Math.hypot(...h); return h.map((v) => v / n); })();
    const pick = (s) => { s = Math.max(0, Math.min(1, s)); if (this.bands) return tones[Math.min(6, Math.floor(s * 7))]; const f = s * 6, i = Math.min(5, Math.floor(f)), t = f - i; return tones[i].map((v, k) => v + (tones[i + 1][k] - v) * t); };
    const groundY = cy + R + 26, shx = cx - L[0] * 70, shw = R * (1.1 + Math.abs(L[0]) * .6);
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const i = (py * W + px) * 4, nx = (px - cx) / R, ny = (py - cy) / R, r2 = nx * nx + ny * ny;
      let c;
      if (r2 <= 1) {
        const nz = Math.sqrt(1 - r2), N = [nx, ny, nz];
        const ndl = N[0] * L[0] + N[1] * L[1] + N[2] * L[2], wrap = M.wrap || 0;
        let s = Math.max(0, (ndl + wrap) / (1 + wrap)) * .82;
        s += Math.max(0, -N[1]) * 0 + Math.max(0, N[1] * .5 - ndl * .3) * .1; // reflected light from the ground
        let sp = 0;
        if (M.anis) { const band = Math.abs(ny - (-L[1] * .55)); sp = Math.exp(-band * band * 60) * Math.max(0, ndl) * M.spec; }
        else sp = Math.pow(Math.max(0, N[0] * Hh[0] + N[1] * Hh[1] + N[2] * Hh[2]), M.gloss) * M.spec;
        if (M.metal) { const ry = 2 * nz * N[1]; const env = ry < -.05 ? .95 - ry * -.2 : ry < .05 ? .08 : .45 - ry * .25; s = s * .35 + env * .65; }
        if (M.glass) { const fres = Math.pow(1 - nz, 2.2); s = .55 - fres * .45 + s * .25; }
        c = pick(s + sp * .9);
        if (sp > .55 && !this.bands) c = c.map((v) => v + (1 - v) * (sp - .55) * 1.6);
        const a = M.glass ? .55 + Math.pow(1 - nz, 2) * .45 : 1, edge = Math.min(1, (1 - Math.sqrt(r2)) * R / 1.2);
        d[i] = c[0] * 255; d[i + 1] = c[1] * 255; d[i + 2] = c[2] * 255; d[i + 3] = 255 * a * Math.max(0, Math.min(1, edge + .2));
      } else {
        // ground plane + cast shadow ellipse (opposite the light)
        const gy = (py - groundY) / 22, gx = (px - shx) / shw, sh = gx * gx + gy * gy;
        const bg = py > groundY - 22 ? [.86, .86, .88] : [.93, .93, .95];
        const k = sh < 1 ? (1 - sh) * .55 : 0;
        c = bg.map((v, n) => v * (1 - k) + tones[0][n] * k);
        d[i] = c[0] * 255; d[i + 1] = c[1] * 255; d[i + 2] = c[2] * 255; d[i + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0);
    // light marker
    x.beginPath(); x.arc(cx + L[0] * R * 1.25, cy + L[1] * R * 1.25, 9, 0, Math.PI * 2); x.fillStyle = '#ffd36b'; x.fill(); x.strokeStyle = '#7a5a10'; x.lineWidth = 2; x.stroke();
    if (this.labels) {
      x.font = '600 13px system-ui, -apple-system, sans-serif'; x.textAlign = 'center';
      const lab = (t, u, v) => { const px2 = cx + u * R, py2 = cy + v * R; x.lineWidth = 4; x.strokeStyle = 'rgba(0,0,0,.55)'; x.strokeText(t, px2, py2); x.fillStyle = '#fff'; x.fillText(t, px2, py2); };
      lab('Highlight', L[0] * .55, L[1] * .55 - .05); lab('Light', L[0] * .2, L[1] * .2 + .12); lab('Core shadow', -L[0] * .45, -L[1] * .45); lab('Reflected light', -L[0] * .78, -L[1] * .3 + .55);
      x.fillStyle = '#333'; x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 4; x.strokeText('Cast shadow', shx, groundY + 5); x.fillText('Cast shadow', shx, groundY + 5);
    }
  }

  // ----- Guide tab -----
  render_guide() {
    const M = this.M || { name: 'Custom', tips: ['Pick the base colour, then shade toward cool and light toward warm.'], brushes: [['gouache', 'Flats'], ['air', 'Soft shading'], ['blender', 'Blending']] };
    const t = this.tones, sw = (i) => `<i class="cc-dot" style="background:${rgbToHex(t[i])}"></i>`;
    const steps = [
      ['Flat colour', `Fill the shape with the base ${sw(3)} on its own layer.`, 'flat'],
      ['Shadows', `Clipped Multiply layer. Paint the core shadow with ${sw(1)} and the deepest creases with ${sw(0)}.`, 'shadow'],
      ['Light', `Clipped Add layer. Build light with ${sw(4)}, then ${sw(5)} on the planes facing the light.`, 'light'],
      ['Reflected light', `Soft ${sw(2)} along the shadow edge facing away from the light.`, 'reflect'],
      ['Specular & accents', `A few sharp touches of ${sw(6)}. Less is more.`, 'spec'],
      ['Check values', 'Turn on grayscale: the form should still read clearly.', 'value'],
    ];
    return `<h4>${esc(M.name)}: step by step</h4><ol class="cc-steps">${steps.map(([h, p, a], i) => `<li><div><b>${i + 1}. ${h}</b><p>${p}</p></div><button data-a="${a}">${a === 'value' ? 'Toggle' : 'Do it'}</button></li>`).join('')}</ol>
      <h4>Recommended brushes</h4><div class="cc-brushes">${M.brushes.filter(([id]) => getBrush(id)?.id === id).map(([id, why]) => `<button data-b="${id}"><b>${esc(getBrush(id).name)}</b><small>${esc(why)}</small></button>`).join('')}</div>
      <h4>Tips</h4><ul class="cc-tips">${M.tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  }
  wire_guide(b) {
    b.querySelectorAll('[data-a]').forEach((x) => x.onclick = () => this.step(x.dataset.a));
    b.querySelectorAll('[data-b]').forEach((x) => x.onclick = () => { this.ed.setTool('brush'); this.ed.selectBrush(x.dataset.b); toast(getBrush(x.dataset.b).name, 900); });
  }
  step(a) {
    const e = this.e, t = this.tones, brush = (id) => { this.ed.setTool('brush'); if (getBrush(id).id === id) this.ed.selectBrush(id); };
    if (a === 'value') { e.gray = !e.gray; e.render(); toast(e.gray ? 'Value check on' : 'Value check off', 900); return; }
    if (a === 'flat') { e.addLayer({ name: `${this.M?.name || 'Colour'} flats` }); this.ed.palette.set(t[3]); brush('gouache'); toast('Flat colour layer added: paint the shape', 1600); return; }
    const spec = { shadow: ['Shadows', 1, 1, 'air'], light: ['Light', 4, 4, 'air'], reflect: ['Reflected light', 0, 2, 'air'], spec: ['Specular', 0, 6, 'studio'] }[a];
    this.addShadeLayer(spec[0], spec[1], t[spec[2]], spec[3]);
  }
  // clipped layer above the current one (blend: 0 normal, 1 multiply, 4 add)
  addShadeLayer(name, blend, rgb, brushId) {
    const e = this.e; if (!e.layer) return;
    e.addLayer({ name, clip: true, blend, opacity: blend ? this.intensity : 1 });
    this.coachLayer = e.layer.id; this.ed.palette.set(rgb); this.ed.setTool('brush'); if (getBrush(brushId).id === brushId) this.ed.selectBrush(brushId);
    this.ed.renderLayers?.(); toast(`${name} layer (clipped${blend === 1 ? ', Multiply' : blend === 4 ? ', Add' : ''}): paint stays inside the shape below`, 2200);
  }

  // ----- Tools tab -----
  render_tools() {
    const l = this.e.layer;
    return `<h4>Stay inside the lines</h4>
      <div class="cc-actions col"><button id="cc-lock" class="${l?.alphaLock ? 'on' : ''}">Boundary lock (alpha lock) on “${esc(l?.name || '')}”</button><button id="cc-clip">New clipped layer above</button></div>
      <h4>Shadow &amp; highlight brushes</h4>
      <div class="cc-actions"><button id="cc-sh">Shadow brush</button><button id="cc-hi">Highlight brush</button></div>
      <div id="cc-int"></div>
      <p class="cc-note">Each creates a clipped Multiply / Add layer with a soft brush and a palette tone; Intensity sets that layer’s strength.</p>
      <h4>Values</h4>
      <div class="cc-actions"><button id="cc-gray" class="${this.e.gray ? 'on' : ''}">Grayscale value check</button></div>
      <div class="cc-values">${this.tones.map((c) => { const v = Math.round(rgbToOklch(c)[0] * 100); return `<span style="background:hsl(0 0% ${v}%)">${v}</span>`; }).join('')}</div>
      ${this.contrastNote()}`;
  }
  contrastNote() { const v = this.tones.map((c) => rgbToOklch(c)[0]); const span = v[6] - v[0]; return `<p class="cc-note">${span < .35 ? 'Low value range: shapes may look flat. Raise Contrast.' : span > .8 ? 'Very high value range: great for metal and dramatic light.' : 'Healthy value range for readable form.'}</p>`; }
  wire_tools() {
    $('#cc-lock').onclick = () => { const e = this.e, i = e.doc.active, l = e.layer; if (!l) return; e.setLayer(i, { alphaLock: !l.alphaLock }); this.ed.renderLayers?.(); toast(l.alphaLock ? 'Boundary lock on: paint only where pixels exist' : 'Boundary lock off', 1400); this.render(); };
    $('#cc-clip').onclick = () => { this.e.addLayer({ name: 'Clipped layer', clip: true }); this.ed.renderLayers?.(); toast('Clipped layer added', 1000); this.render(); };
    $('#cc-sh').onclick = () => this.addShadeLayer('Shadow', 1, this.tones[1], 'air');
    $('#cc-hi').onclick = () => this.addShadeLayer('Highlight', 4, this.tones[5], 'air');
    this.slider('#cc-int', 'Intensity', this.intensity, (v) => {
      this.intensity = v; const e = this.e, i = e.doc.layers.findIndex((l) => l.id === this.coachLayer);
      if (i >= 0) e.previewLayer(i, { opacity: v }); clearTimeout(this._it); this._it = setTimeout(() => { if (i >= 0) e.setLayer(i, { opacity: v }); }, 300);
    });
    $('#cc-gray').onclick = () => { this.e.gray = !this.e.gray; this.e.render(); this.render(); };
  }
}
