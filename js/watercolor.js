// Watercolor engine: a GPU wet-media simulation (water + pigment on a paper height field).
//
// Why the old watercolors looked wrong: they were a soft airbrush with paper grain cut out of the alpha
// (texture = holes, not pooled pigment), and the "wet" variants reused the smudge pipeline, which
// averages colours in gamma-encoded, 8-bit premultiplied RGB. That makes red + blue a dark, muddy
// purple, and the colour drifts and darkens a little with every dab. There was no water, so there was
// no diffusion, bleeding, edge darkening or blooms.
//
// How this engine works:
//  - Each dab adds water (MAX) and pigment (over, premultiplied, in LINEAR light) to two float buffers.
//  - Every simulation step: water spreads (slowly into dry paper, depending on absorption) and
//    evaporates (faster at thin edges). Pigment diffuses only between wet pixels, so wet-on-dry keeps
//    hard edges and wet-on-wet spreads. Pigment is also carried outward by the water flow, which piles it
//    up at the drying edge (edge darkening) and pushes fresh water into damp paint (blooms/backruns).
//    Both transfers are pairwise and symmetric, so pigment is conserved and nothing burns.
//  - New water re-dissolves paint that is still damp from earlier strokes (wet-on-wet blending), or
//    dry paint too with the Lift / Blender brushes.
//  - Compose: granulation (pigment settles in paper valleys, colours separate a little), transparent
//    over-compositing in linear light, and an optional glaze that mixes subtractively. The glaze uses
//    sqrt(a·b), so a colour glazed over itself stays the same colour and never turns black.
//  - The layer is updated live, and the stroke is committed to undo when the paint dries, or earlier if
//    another action needs the layer.
// Paper and all textures are generated procedurally here (original, no third-party assets).

import { VS_QUAD, VS_DAB, MAX_DABS } from './gl.js';

export const WC_DEFAULTS = { wc: 0, wcWater: .6, wcPigment: .6, wcWet: .5, wcBlend: .35, wcDiffuse: .5, wcGran: .2, wcEdge: .4, wcAbsorb: .4, wcDry: 0, wcBloom: .2, wcGlaze: .25, wcLift: 0, wcRough: .2 };

const HEAD = `#version 300 es
precision highp float;
uniform sampler2D u_paper; uniform float u_pscale;
vec4 paperAt(vec2 d){ return texture(u_paper, d / (512. * u_pscale)); }
vec3 toLin(vec3 c){ return pow(max(c, 0.), vec3(2.2)); }
vec3 toSrgb(vec3 c){ return pow(max(c, 0.), vec3(1. / 2.2)); }
float hsh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

const FS_WCDAB = `${HEAD}
in vec2 v_local; in float v_alpha; in vec2 v_doc;
uniform float u_hard; uniform sampler2D u_shape; uniform float u_useShape; uniform float u_shapeInv;
uniform int u_pass; uniform vec3 u_lin; uniform float u_amt; uniform float u_dry; uniform float u_rough;
out vec4 o;
void main(){
  vec4 pp = paperAt(v_doc);
  float a;
  if (u_useShape > .5) { a = texture(u_shape, v_local * .5 + .5).r; if (u_shapeInv > .5) a = 1. - a; }
  else {
    float d = length(v_local) + (pp.g - .5) * .5 * u_rough;
    if (d > 1.) discard;
    float edge = max(1. - u_hard, .03);
    a = 1. - smoothstep(1. - edge, 1., d);
  }
  if (u_dry > 0.) { float h = pp.r * .6 + pp.b * .4, th = u_dry * (1.02 - .55 * v_alpha); a *= smoothstep(th - .07, th + .07, h); }
  // Water gets a defined wet boundary (paint pools at it); pigment fills the inside more evenly.
  if (u_pass == 0) { o = vec4(smoothstep(.04, .22, a) * u_amt * sqrt(v_alpha)); return; }
  o = vec4(smoothstep(.02, .3, a) * u_amt * v_alpha); // stroke coverage (MAX) — deposited evenly below

}`;

// Water: R = water, G = this stroke's fresh water, B = water left from earlier strokes.
const FS_WATER = `${HEAD}
in vec2 v_uv; uniform sampler2D u_w; uniform sampler2D u_m; uniform vec2 u_px; uniform vec2 u_d1; uniform vec2 u_d2;
uniform float u_spread; uniform float u_evap; uniform float u_absorb; uniform float u_fresh; uniform float u_snap; uniform float u_dither;
out vec4 o;
void main(){
  vec4 W = texture(u_w, v_uv);
  if (u_snap > 2.5) { o = vec4(W.rgb, 0.); return; }
  if (u_snap > 1.5) { o = vec4(W.rgb, max(W.a, texture(u_m, v_uv).r)); return; }
  if (u_snap > .5) { o = vec4(W.r, 0., W.r, 0.); return; }
  float w = W.r, acc = 0., nb = 0.; vec2 doc = v_uv / u_px;
  for (int i = 0; i < 4; i++) {
    vec2 of = i == 0 ? u_d1 : i == 1 ? -u_d1 : i == 2 ? u_d2 : -u_d2;
    float wn = texture(u_w, v_uv + of * u_px).r; nb += wn;
    float fib = paperAt(doc + of * .5).r;
    float k = u_spread * (.35 + .9 * fib);
    // Water barely enters dry paper; only very wet paint bleeds out (more on less absorbent paper).
    if (min(w, wn) < .02) k *= (.015 + .5 * (1. - u_absorb) * (1. - u_absorb)) * smoothstep(.4, 1., max(w, wn));
    acc += k * (wn - w);
  }
  w += acc * .25;
  float ev = u_evap * (1. + .5 * min(1., max(0., nb * .25 - w) * 10.)); // pinned wet front
  float r = (hsh(doc + u_d1 * 37.) - .5) * u_dither;
  w = max(0., w - ev + r);
  o = vec4(min(w, 1.), max(0., W.g * u_fresh + r), max(0., W.b - u_evap * 1.5 + r), W.a);
}`;

// Deposit the part of the stroke's coverage that is new since the last frame (A of water = deposited).
const FS_DEPOSIT = `${HEAD}
in vec2 v_uv; uniform sampler2D u_p; uniform sampler2D u_w; uniform sampler2D u_m; uniform vec3 u_lin;
out vec4 o;
void main(){
  vec4 P = texture(u_p, v_uv); float d = clamp(texture(u_m, v_uv).r - texture(u_w, v_uv).a, 0., 1.);
  o = vec4(u_lin * d, d) + P * (1. - d);
}`;

// Wet-front field: share of wet paper around each pixel (1 deep inside a wash, lower near its edge).
const FS_FRONT = `${HEAD}
in vec2 v_uv; uniform sampler2D u_w; uniform sampler2D u_f; uniform vec2 u_px; uniform float u_rad;
out vec4 o;
float fp(vec2 uv){ return max(texture(u_f, uv).r, step(.02, texture(u_w, uv).r)); }
void main(){
  float c = fp(v_uv), s = c, n = 1.;
  for (int i = 0; i < 12; i++) {
    float an = float(i) * .5236 + (i > 5 ? .26 : 0.), rr = (i < 6 ? .4 : 1.) * u_rad;
    s += fp(v_uv + vec2(cos(an), sin(an)) * rr * u_px); n += 1.;
  }
  o = vec4(c, s / n, 0., 1.);
}`;

// Pigment: premultiplied linear colour + density.
const FS_PIG = `${HEAD}
in vec2 v_uv; uniform sampler2D u_p; uniform sampler2D u_w; uniform vec2 u_px; uniform vec2 u_d1; uniform vec2 u_d2;
uniform float u_diff; uniform float u_edge; uniform float u_bloom; uniform float u_take; uniform float u_dither;
out vec4 o;
void main(){
  vec4 P = texture(u_p, v_uv), W = texture(u_w, v_uv); float w = W.r; vec2 doc = v_uv / u_px;
  if (w < .004) { o = P; return; } // dry paper: pigment is fixed
  float mob = smoothstep(.01, .25, w); vec4 d = vec4(0.);
  for (int i = 0; i < 4; i++) {
    vec2 of = i == 0 ? u_d1 : i == 1 ? -u_d1 : i == 2 ? u_d2 : -u_d2;
    vec4 Pn = texture(u_p, v_uv + of * u_px), Wn = texture(u_w, v_uv + of * u_px);
    float fib = paperAt(doc + of * .5).r;
    d += u_diff * min(mob, smoothstep(.01, .25, Wn.r)) * (.4 + .8 * fib) * (Pn - P);
    if (w > .004 && Wn.r > .004) {
      // pigment rides the water flow: outward to drier paper, and pushed by fresh water (blooms/backruns)
      float q = clamp((.15 + u_edge * .5) * (w - Wn.r) * (1. + u_bloom * 10. * max(W.g, Wn.g) * fib), -.24, .24);
      d -= q > 0. ? q * P : q * Pn;
    }
  }
  P += d * .25;
  P *= 1. - u_take * W.g;
  P += (hsh(doc - u_d2 * 53.) - .5) * u_dither * step(.002, P.a);
  P = max(P, 0.); P.a = min(P.a, 1.); P.rgb = min(P.rgb, vec3(P.a));
  o = P;
}`;

// Re-dissolve paint from the base layer where fresh water lands (pass 0 → pigment, pass 1 → base).
const FS_LIFT = `${HEAD}
in vec2 v_uv; uniform sampler2D u_p; uniform sampler2D u_w; uniform sampler2D u_base; uniform float u_lift; uniform float u_react; uniform int u_pass;
out vec4 o;
void main(){
  vec4 W = texture(u_w, v_uv), B = texture(u_base, v_uv);
  float t = clamp(W.g * (u_lift + u_react * smoothstep(.02, .3, W.b)), 0., .35);
  if (u_pass == 1) { o = B * (1. - t); return; }
  vec3 bs = B.a > 0. ? B.rgb / B.a : vec3(0.);
  vec4 P = texture(u_p, v_uv) + vec4(toLin(bs) * B.a, B.a) * t;
  P.a = min(P.a, 1.); P.rgb = min(P.rgb, vec3(P.a));
  o = P;
}`;

const FS_COMPOSE = `${HEAD}
in vec2 v_uv; uniform sampler2D u_base; uniform sampler2D u_p; uniform sampler2D u_sel; uniform float u_useSel; uniform vec2 u_px;
uniform float u_gran; uniform float u_glaze; uniform float u_lock; uniform sampler2D u_f; uniform float u_edge;
out vec4 o;
void main(){
  vec4 B = texture(u_base, v_uv), P = texture(u_p, v_uv); vec2 doc = v_uv / u_px; vec4 pp = paperAt(doc);
  float g = mix(1., clamp(.2 + 1.65 * (1. - pp.r), 0., 1.8), u_gran);
  vec3 sep = 1. + u_gran * .35 * (vec3(pp.g, 1. - pp.b, 1. - pp.g) - .5);
  vec2 F = texture(u_f, v_uv).rg;
  float rim = F.x * clamp((1. - F.y) * 2.4, 0., 1.);
  float e = 1. + u_edge * (1.5 * rim * rim - .12); // pigment collects at the dried edge
  P.rgb *= g * sep * e; P.a *= g * e;
  if (u_useSel > .5) P *= texture(u_sel, v_uv).a;
  P.a = min(P.a, 1.); P.rgb = min(P.rgb, vec3(P.a));
  vec3 bs = B.a > 0. ? B.rgb / B.a : vec3(0.), bl = toLin(bs);
  float oa = P.a + B.a * (1. - P.a);
  vec3 os = oa > 0. ? (P.rgb + bl * B.a * (1. - P.a)) / oa : vec3(0.);
  if (P.a > 0. && B.a > 0.) os = mix(os, sqrt(P.rgb / P.a * bl), u_glaze * smoothstep(0., .35, P.a) * B.a);
  if (u_lock > .5) oa = B.a;
  o = vec4(toSrgb(os) * oa, oa);
}`;

function link(gl, vs, fs, attribs) {
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  for (const [n, l] of attribs) if (l >= 0) gl.bindAttribLocation(p, l, n);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}

// Tileable paper: R = fibrous height, G/B = independent noise (pigment separation, fine tooth).
function paperPixels(N = 512) {
  const out = new Uint8Array(N * N * 4);
  const lattice = (period, seed) => { const a = new Float32Array(period * period); let s = seed; for (let i = 0; i < a.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; a[i] = s / 4294967296; } return a; };
  const octaves = (seed, list) => list.map(([per, amp], k) => ({ per, amp, L: lattice(per, seed + k * 977) }));
  const sample = (o, x, y) => {
    const fx = x / N * o.per, fy = y / N * o.per, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), P = o.per, L = o.L;
    const v = (i, j) => L[((j % P) + P) % P * P + ((i % P) + P) % P];
    return (v(ix, iy) * (1 - sx) + v(ix + 1, iy) * sx) * (1 - sy) + (v(ix, iy + 1) * (1 - sx) + v(ix + 1, iy + 1) * sx) * sy;
  };
  const H = octaves(11, [[8, .28], [16, .22], [32, .2], [64, .16], [128, .14]]);
  const F = octaves(57, [[256, .5], [64, .3], [32, .2]]); // fibres (stretched below)
  const G = octaves(93, [[24, .45], [48, .35], [96, .2]]), T = octaves(131, [[128, .5], [256, .5]]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let h = 0, f = 0, g = 0, t = 0;
    for (const o of H) h += o.amp * sample(o, x, y);
    for (const o of F) f += o.amp * sample(o, x, (y * 3) % N);
    for (const o of G) g += o.amp * sample(o, x, y);
    for (const o of T) t += o.amp * sample(o, x, y);
    h = h * .75 + (1 - Math.abs(f * 2 - 1)) * .25;
    const i = (y * N + x) * 4, c = (v) => Math.max(0, Math.min(255, Math.round(((v - .5) * 1.9 + .5) * 255)));
    out[i] = c(h); out[i + 1] = c(g); out[i + 2] = c(t); out[i + 3] = 255;
  }
  return out;
}
let PAPER = null;

export class WetMedia {
  constructor(engine) { this.e = engine; this.g = engine.g; this.T = null; this.active = false; this.pending = null; this.timer = 0; this.layerId = null; }

  _init() {
    if (this.progs) return;
    const g = this.g, gl = g.gl;
    const dabLoc = (n) => gl.getAttribLocation(g.progs.dab.p, n), quadLoc = gl.getAttribLocation(g.progs.comp.p, 'a_pos');
    const dabAttrs = ['a_corner', 'i_pos', 'i_size', 'i_alpha', 'i_angle', 'i_round'].map((n) => [n, dabLoc(n)]);
    this.progs = {
      dab: link(gl, VS_DAB, FS_WCDAB, dabAttrs),
      water: link(gl, VS_QUAD, FS_WATER, [['a_pos', quadLoc]]),
      pig: link(gl, VS_QUAD, FS_PIG, [['a_pos', quadLoc]]),
      lift: link(gl, VS_QUAD, FS_LIFT, [['a_pos', quadLoc]]),
      dep: link(gl, VS_QUAD, FS_DEPOSIT, [['a_pos', quadLoc]]),
      front: link(gl, VS_QUAD, FS_FRONT, [['a_pos', quadLoc]]),
      comp: link(gl, VS_QUAD, FS_COMPOSE, [['a_pos', quadLoc]]),
    };
    PAPER ||= paperPixels();
    this.paper = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.paper);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, PAPER);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  }

  // Simulation buffers sized to the document. Half-float when the GPU supports it and the canvas is
  // not huge (≤ ~6 MP); otherwise 8-bit with dithered updates.
  _ensure(w, h) {
    this._init();
    if (this.T && this.T.w === w && this.T.h === h) return;
    this.free();
    const g = this.g, f = g.floatOK && w * h <= 6.3e6;
    this.T = { w, h, f, base: g.target(w, h), base2: g.target(w, h), pig: g.target(w, h, f), pig2: g.target(w, h, f), wat: g.target(w, h, f), wat2: g.target(w, h, f), backup: g.target(w, h), front: g.target(w, h), front2: g.target(w, h) };
    this.rect = null;
  }
  free() {
    clearTimeout(this.timer); this.timer = 0;
    if (!this.T) return;
    for (const k of ['base', 'base2', 'pig', 'pig2', 'wat', 'wat2', 'backup', 'front', 'front2']) this.g.free(this.T[k]);
    this.T = null; this.active = false; this.pending = null; this.layerId = null;
  }

  params(b, opacity = 1) {
    const v = (k) => b[k] ?? WC_DEFAULTS[k], dryMs = 500 + 4200 * v('wcWet');
    return {
      water: v('wcWater'), pig: v('wcPigment') * opacity, dryMs, absorb: v('wcAbsorb'),
      spread: .2 + .7 * v('wcDiffuse'), diff: .08 + .85 * v('wcDiffuse'), edge: v('wcEdge') * 1.3, bloom: v('wcBloom'),
      react: v('wcBlend') * .3, lift: v('wcLift') * .25, take: v('wcLift') * .06, gran: v('wcGran'), glaze: v('wcGlaze'),
      dry: v('wcDry'), rough: v('wcRough'),
      evap: (1.1 + v('wcAbsorb')) / (dryMs / 16 * 3),
    };
  }

  // ---- stroke lifecycle ----
  begin(s, layer, { sel = null } = {}) {
    const d = this.e.doc, g = this.g;
    this._ensure(d.w, d.h);
    const T = this.T, cont = this.active && this.layerId === layer.id;
    if (this.active && !cont) this.dryNow();
    this.commit();
    this.P = this.params(s.brush, s.opacity);
    if (!cont) { for (const k of ['wat', 'wat2']) g.clear(T[k]); this.rect = null; this.inked = null; }
    g.clear(T.front); g.clear(T.front2); this.rimRad = Math.max(3, Math.min(10, s.size * .06));
    g.copy(T.backup, layer.t); g.copy(T.base, layer.t); g.copy(T.base2, layer.t); g.clear(T.pig); g.clear(T.pig2);
    if (this.rect) this._waterPass({ snap: 1 }, this._irect());
    this.layer = layer; this.layerId = layer.id; this.sel = sel;
    this.lock = !!layer.alphaLock; this.s = s; this.active = true; this.drawing = true; this.last = performance.now();
    this.lin = s.rgb.map((c) => Math.pow(c, 2.2));
    this.rot = 0; this.stamped = false;
    this._kick();
  }

  dabs(data, count, brush) {
    if (!this.active || !count) return;
    const g = this.g, gl = g.gl, T = this.T, P = this.P, { p, u } = this.progs.dab;
    const sh = g.brushTex(brush.shape, false);
    const draw = (t, pass) => {
      g.bind(t); gl.useProgram(p); gl.bindVertexArray(g.dabVAO);
      gl.uniform2f(u.u_res, t.w, t.h); gl.uniform1f(u.u_hard, brush.hardness);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sh ? sh.tex : g.blank); gl.uniform1i(u.u_shape, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.paper); gl.uniform1i(u.u_paper, 1); gl.uniform1f(u.u_pscale, this.pscale());
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(u.u_useShape, sh ? 1 : 0); gl.uniform1f(u.u_shapeInv, brush.shapeInvert ? 1 : 0);
      gl.uniform1i(u.u_pass, pass); gl.uniform3f(u.u_lin, ...this.lin); gl.uniform1f(u.u_dry, P.dry); gl.uniform1f(u.u_rough, P.rough);
      gl.uniform1f(u.u_amt, pass ? Math.min(1, P.pig) : P.water);
      gl.enable(gl.BLEND);
      if (pass === 0) { gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); gl.colorMask(true, true, false, false); }
      else { gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); }
      gl.bindBuffer(gl.ARRAY_BUFFER, g.dabBuf);
      for (let off = 0; off < count; off += MAX_DABS) {
        const n = Math.min(MAX_DABS, count - off);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, off * 6, n * 6);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
      }
      gl.colorMask(true, true, true, true); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    };
    if (P.water > 0) draw(T.wat, 0);
    if (P.pig > 0) draw(this.e.mask, 1);
    for (let i = 0; i < count; i++) {
      const o = i * 6, r = data[o + 2] * .5 + 4, b = [data[o] - r, data[o + 1] - r, data[o] + r, data[o + 1] + r];
      this._grow(...b); const k = this.inked; this.inked = k ? [Math.min(k[0], b[0]), Math.min(k[1], b[1]), Math.max(k[2], b[2]), Math.max(k[3], b[3])] : b;
    }
    this.last = performance.now(); this.stamped = true;
    if (P.pig > 0) {
      const rect = this._irect(); if (!rect) return;
      this._quad(this.progs.dep, T.pig2, rect, (u, tex, gl) => { tex('u_p', T.pig); tex('u_w', T.wat); tex('u_m', this.e.mask); gl.uniform3f(u.u_lin, ...this.lin); });
      this._swapCopy('pig', 'pig2');
      this._waterPass({ snap: 2 }, rect);
    }
    this.compose();
  }

  end(s) {
    if (!this.active) return;
    this.drawing = false; this.last = performance.now();
    this.pending = { layerId: this.layerId, tool: s.tool };
    if (this.e.noHistory) this.dryNow();
  }

  cancel() {
    if (!this.active) return;
    const l = this.e.layerById(this.layerId); if (l) this.g.copy(l.t, this.T.backup);
    this.g.clear(this.T.pig); this.active = false; this.drawing = false; this.pending = null;
    clearTimeout(this.timer); this.timer = 0; this.e.dirty();
  }

  restart() { // QuickShape / shape restroke: back to the state at stroke start
    if (!this.active) return;
    const l = this.e.layerById(this.layerId); if (l) this.g.copy(l.t, this.T.backup);
    const T = this.T; this.g.copy(T.base, T.backup); this.g.copy(T.base2, T.backup); this.g.clear(T.pig); this.g.clear(T.pig2);
    const r = this._irect(); if (r) this._waterPass({ snap: 3 }, r);
  }

  // Finish drying now (fast-forwards a little so edges settle) and commit to undo.
  dryNow(extra = 24) {
    if (!this.active || this.busy) return;
    this.busy = true;
    try {
      if (this.e.layerById(this.layerId)) { for (let i = 0; i < extra; i += 3) this.step(3); this.compose(); }
      this.drawing = false; this.commit();
      this.g.clear(this.T.wat); this.g.clear(this.T.pig);
      this.active = false; this.rect = null; clearTimeout(this.timer); this.timer = 0;
      this.e.dirty();
    } finally { this.busy = false; }
  }

  commit() {
    const pd = this.pending; if (!pd) return;
    this.pending = null;
    const e = this.e, l = e.layerById(pd.layerId), r = this._irect();
    if (!l || !r) return;
    if (!e.noHistory) { this.committing = true; try { e._pushPixels(l.id, r, this.g.read(this.T.backup, ...r), this.g.read(l.t, ...r), 'watercolor'); } finally { this.committing = false; } }
    e.onChange([l.id]);
  }

  // ---- simulation ----
  pscale() { const d = this.e.doc; return d ? Math.max(.75, Math.max(d.w, d.h) / 2400) : 1; }
  _grow(x0, y0, x1, y1) { const r = this.rect; this.rect = r ? [Math.min(r[0], x0), Math.min(r[1], y0), Math.max(r[2], x1), Math.max(r[3], y1)] : [x0, y0, x1, y1]; }
  _irect(pad = 0) {
    const r = this.rect, d = this.e.doc; if (!r || !d) return null;
    const x0 = Math.max(0, Math.floor(r[0] - pad)), y0 = Math.max(0, Math.floor(r[1] - pad)), x1 = Math.min(d.w, Math.ceil(r[2] + pad)), y1 = Math.min(d.h, Math.ceil(r[3] + pad));
    return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
  }

  _quad(prog, dst, rect, setup) {
    const g = this.g, gl = g.gl, { p, u } = prog;
    g.bind(dst); gl.useProgram(p); gl.bindVertexArray(g.quadVAO);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(...rect);
    let unit = 0;
    const tex = (name, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex || t); gl.uniform1i(u[name], unit++); };
    tex('u_paper', this.paper); if (u.u_pscale) gl.uniform1f(u.u_pscale, this.pscale());
    if (u.u_px) gl.uniform2f(u.u_px, 1 / dst.w, 1 / dst.h);
    setup(u, tex, gl);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.SCISSOR_TEST); gl.activeTexture(gl.TEXTURE0);
  }
  _dirs() {
    this.rot = (this.rot + 2.39996) % (Math.PI * 2);
    const r = 1.5, c = Math.cos(this.rot) * r, s = Math.sin(this.rot) * r;
    return [[c, s], [-s, c]];
  }
  _waterPass({ snap = 0 } = {}, rect) {
    const T = this.T, P = this.P || {}, [d1, d2] = this._dirs();
    this._quad(this.progs.water, T.wat2, rect, (u, tex, gl) => {
      tex('u_w', T.wat); tex('u_m', this.e.mask); gl.uniform2f(u.u_d1, ...d1); gl.uniform2f(u.u_d2, ...d2);
      gl.uniform1f(u.u_spread, P.spread ?? 0); gl.uniform1f(u.u_evap, P.evap ?? 0); gl.uniform1f(u.u_absorb, P.absorb ?? 0);
      gl.uniform1f(u.u_fresh, this.drawing ? .985 : .93); gl.uniform1f(u.u_snap, snap); gl.uniform1f(u.u_dither, T.f ? 0 : 1 / 255);
    });
    this._swapCopy('wat', 'wat2');
  }

  step(n = 3) {
    if (!this.active || !this.e.layerById(this.layerId)) return;
    const T = this.T, P = this.P;
    for (let i = 0; i < n; i++) {
      const k = this.inked, pad = 70 * this.pscale(), r0 = this.rect;
      if (k && r0) this.rect = [Math.max(k[0] - pad, r0[0] - 1), Math.max(k[1] - pad, r0[1] - 1), Math.min(k[2] + pad, r0[2] + 1), Math.min(k[3] + pad, r0[3] + 1)];
      const rect = this._irect(); if (!rect) return;
      if (P.lift > 0 || P.react > 0) {
        this._quad(this.progs.lift, T.pig2, rect, (u, tex, gl) => { tex('u_p', T.pig); tex('u_w', T.wat); tex('u_base', T.base); gl.uniform1f(u.u_lift, P.lift); gl.uniform1f(u.u_react, P.react); gl.uniform1i(u.u_pass, 0); });
        this._quad(this.progs.lift, T.base2, rect, (u, tex, gl) => { tex('u_p', T.pig); tex('u_w', T.wat); tex('u_base', T.base); gl.uniform1f(u.u_lift, P.lift); gl.uniform1f(u.u_react, P.react); gl.uniform1i(u.u_pass, 1); });
        this._swapCopy('pig', 'pig2', rect); this._swapCopy('base', 'base2', rect);
      }
      if (P.edge > 0) { this._quad(this.progs.front, T.front2, rect, (u, tex, gl) => { tex('u_w', T.wat); tex('u_f', T.front); gl.uniform1f(u.u_rad, this.rimRad); }); this._swapCopy('front', 'front2'); }
      const [d1, d2] = this._dirs();
      this._quad(this.progs.pig, T.pig2, rect, (u, tex, gl) => {
        tex('u_p', T.pig); tex('u_w', T.wat); gl.uniform2f(u.u_d1, ...d1); gl.uniform2f(u.u_d2, ...d2);
        gl.uniform1f(u.u_diff, P.diff); gl.uniform1f(u.u_edge, P.edge); gl.uniform1f(u.u_bloom, P.bloom); gl.uniform1f(u.u_take, P.take);
        gl.uniform1f(u.u_dither, T.f ? 0 : 1 / 255);
      });
      this._swapCopy('pig', 'pig2', rect);
      this._waterPass({}, rect);
    }
  }
  // Swap ping-pong buffers, then copy the swept rect back so both stay identical (cheap: rect only).
  _swapCopy(a, b) { const T = this.T; [T[a], T[b]] = [T[b], T[a]]; this._sync(T[b], T[a]); }
  _sync(dst, src) { const g = this.g, gl = g.gl, r = this._irect(); if (!r) return; gl.enable(gl.SCISSOR_TEST); gl.scissor(...r); g.copy(dst, src); gl.disable(gl.SCISSOR_TEST); }

  compose() {
    const l = this.e.layerById(this.layerId), rect = this._irect(); if (!l || !rect) return;
    const T = this.T, P = this.P, sel = this.e.sel;
    this._quad(this.progs.comp, l.t, rect, (u, tex, gl) => {
      tex('u_base', T.base); tex('u_p', T.pig); tex('u_f', T.front); gl.uniform1f(u.u_edge, Math.min(1, P.edge / 1.3)); tex('u_sel', sel || this.g.blank); gl.uniform1f(u.u_useSel, sel ? 1 : 0);
      gl.uniform1f(u.u_gran, P.gran); gl.uniform1f(u.u_glaze, P.glaze); gl.uniform1f(u.u_lock, this.lock ? 1 : 0);
    });
  }

  _kick() { if (!this.timer) this.timer = setTimeout(() => this._tick(), 16); }
  _tick() {
    this.timer = 0;
    if (!this.active) return;
    if (!this.e.layerById(this.layerId)) { this.active = false; this.pending = null; return; }
    // Adaptive: fewer simulation steps per frame when the device is slow (keeps the pen responsive).
    const now = performance.now(), dt = now - (this.lastTick || now); this.lastTick = now;
    this.nSteps = Math.max(1, Math.min(3, (this.nSteps || 3) + (dt > 45 ? -1 : dt < 26 ? 1 : 0)));
    this.step(this.nSteps); this.compose(); this.e.dirty();
    if (!this.drawing && performance.now() - this.last > this.P.dryMs) { this.dryNow(0); return; }
    this._kick();
  }
}
