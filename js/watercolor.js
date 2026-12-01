// Watercolor engine (Watercolor Studio, v2.4): a GPU wet-media simulation of water and pigment on a paper height field.
//
// The v2.4 rework changes the pigment model itself, not just the presets:
//  - Pigment is stored as optical density (Beer–Lambert absorbance, per RGB channel) plus a concentration channel.
//    Density adds linearly, so diffusion, transport and lifting conserve paint exactly, and mixing is SUBTRACTIVE:
//    yellow + blue gives green and red + blue gives violet, not grey mud. Paint over paint multiplies the light
//    (true transparent glazing): the same colour glazed over itself gets deeper and richer, never chalky.
//  - Compose converts "paint on white paper" back to colour + alpha (colour-to-alpha), so a wash is transparent.
//    It shows what is under it, and layering builds value the way real washes do. There is no flat, opaque coverage.
//    A small per-pigment body (sedimentary or opaque pigments, white gouache) is the only coverage.
//  - Bleeding is controlled. Water spreads freely inside wet paper (the stroke's footprint and areas wetted earlier,
//    which is wet-on-wet). Water that creeps into DRY paper evaporates fast, so a wet-on-dry stroke only gets a soft
//    fringe, and the Bleeding slider decides how wide it is. No more runaway halos.
//  - Strokes are not flat. The brush runs dry along the stroke (load), flow mottling follows the paper, and pigment
//    granulates in the paper valleys. It also pools at the drying edge (edge darkening), and fresh water pushed into
//    damp paint makes blooms and backruns.
//  - Paper: four procedural papers (cold-press, hot-press, rough, cotton rag), each with its own tooth, absorbency
//    and granulation. Drying can be fast, slow or paused ("keep wet"), and a wetness overlay shows where the paper
//    is still wet.
//  - Beginner Assist: automatic water/pigment balance, smoother blending, and a boundary lock. The boundary lock
//    keeps water inside the region of the line art (other layers / the reference layer) where the stroke started.
// Paper and all textures are generated procedurally here (original, no third-party assets).

import { VS_QUAD, VS_DAB, MAX_DABS } from './gl.js';

export const WC_DEFAULTS = { wc: 0, wcWater: .6, wcPigment: .6, wcWet: .5, wcBlend: .35, wcDiffuse: .5, wcGran: .2, wcEdge: .4, wcAbsorb: .4, wcDry: 0, wcBloom: .2, wcGlaze: .25, wcLift: 0, wcRough: .2, wcBleed: .35, wcLoad: 0, wcOpaque: 0 };

// Papers: tooth / absorbency / granulation / bleed character (all procedural).
export const PAPERS = {
  cold: { name: 'Cold-press', desc: 'Medium tooth, the classic all-rounder.', absorb: 0, gran: 1, bleed: 1, edge: 1, dry: 1 },
  hot: { name: 'Hot-press', desc: 'Smooth: crisp details, water sits on top (more blooms).', absorb: -.18, gran: .5, bleed: 1.2, edge: 1.2, dry: .55 },
  rough: { name: 'Rough', desc: 'Deep tooth: sparkling dry-brush and strong granulation.', absorb: .08, gran: 1.55, bleed: .85, edge: .9, dry: 1.45 },
  cotton: { name: 'Cotton rag', desc: 'Soft, absorbent fibres: gentle, even washes.', absorb: .2, gran: 1.1, bleed: .7, edge: .8, dry: 1.1 },
};
let PAPER_KIND = 'cold';
export function setPaperKind(k) { if (PAPERS[k]) PAPER_KIND = k; }
export function paperKind() { return PAPER_KIND; }

const ODS = 6;
const P_WOW = (blend, diffuse) => Math.min(1, .25 + .5 * blend + .4 * diffuse); // wet-into-wet feathering strength // pigment RGB stores optical density / ODS (keeps 8-bit fallbacks in range)

const HEAD = `#version 300 es
precision highp float;
uniform sampler2D u_paper; uniform float u_pscale;
vec4 paperAt(vec2 d){ return texture(u_paper, d / (512. * u_pscale)); }
vec3 toLin(vec3 c){ return pow(max(c, 0.), vec3(2.2)); }
vec3 toSrgb(vec3 c){ return pow(max(c, 0.), vec3(1. / 2.2)); }
float hsh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float mn3(vec3 v){ return min(v.r, min(v.g, v.b)); }
`;

const FS_WCDAB = `${HEAD}
in vec2 v_local; in float v_alpha; in vec2 v_doc;
uniform vec2 u_res; uniform float u_hard; uniform sampler2D u_shape; uniform float u_useShape; uniform float u_shapeInv;
uniform int u_pass; uniform float u_amt; uniform float u_dry; uniform float u_rough;
uniform sampler2D u_reg; uniform float u_useReg;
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
  if (u_useReg > .5) a *= smoothstep(.35, .65, texture(u_reg, v_doc / u_res).r);
  // Water gets a defined wet boundary (paint pools at it); pigment coverage fills the inside more evenly.
  if (u_pass == 0) { o = vec4(smoothstep(.04, .22, a) * u_amt * sqrt(v_alpha)); return; }
  o = vec4(smoothstep(.02, .3, a) * u_amt * v_alpha);
}`;

// Water: R = water, G = this stroke's fresh water, B = water left from earlier strokes, A = this stroke's footprint.
const FS_WATER = `${HEAD}
in vec2 v_uv; uniform sampler2D u_w; uniform sampler2D u_m; uniform vec2 u_px; uniform vec2 u_d1; uniform vec2 u_d2;
uniform float u_spread; uniform float u_evap; uniform float u_absorb; uniform float u_fresh; uniform float u_snap; uniform float u_dither;
uniform float u_bleed; uniform sampler2D u_reg; uniform float u_useReg; uniform float u_hold;
out vec4 o;
void main(){
  vec4 W = texture(u_w, v_uv);
  if (u_snap > 2.5) { o = vec4(W.rgb, 0.); return; }
  if (u_snap > 1.5) { o = vec4(W.rgb, max(W.a, texture(u_m, v_uv).r)); return; }
  if (u_snap > .5) { o = vec4(W.r, 0., W.r, 0.); return; }
  float w = W.r, acc = 0., nb = 0.; vec2 doc = v_uv / u_px;
  float rg = u_useReg > .5 ? texture(u_reg, v_uv).r : 1.;
  for (int i = 0; i < 4; i++) {
    vec2 of = i == 0 ? u_d1 : i == 1 ? -u_d1 : i == 2 ? u_d2 : -u_d2;
    vec2 q = v_uv + of * u_px;
    float wn = texture(u_w, q).r; nb += wn;
    float fib = paperAt(doc + of * .5).r;
    float k = u_spread * (.35 + .9 * fib);
    // Into dry paper: only a little, from pooled water, scaled by Bleeding and absorbency.
    if (min(w, wn) < .02) k *= (.01 + .55 * u_bleed * (1. - .6 * u_absorb)) * smoothstep(.3, 1., max(w, wn));
    if (u_useReg > .5) k *= 1. - step(.5, abs(rg - texture(u_reg, q).r)); // boundary lock: no flow across the line
    acc += k * (wn - w);
  }
  w += acc * .25;
  // Water outside the stroke's footprint and outside earlier wet areas is a bleed fringe: it dries fast,
  // so the fringe width is set by Bleeding (wet-on-dry stays controlled; wet-on-wet spreads inside the wet area).
  float outside = (1. - step(.01, W.a)) * (1. - step(.02, W.b));
  float ev = u_evap * ((1. - u_hold) * (1. + .5 * min(1., max(0., nb * .25 - w) * 10.)) + outside * (1. + 16. * (1. - u_bleed) * (1. - u_bleed)));
  float r = (hsh(doc + u_d1 * 37.) - .5) * u_dither;
  w = max(0., w - ev + r);
  o = vec4(min(w, 1.), max(0., W.g * u_fresh + r), max(0., W.b - u_evap * (1. - u_hold) * 1.5 + r), W.a);
}`;

// Deposit the part of the stroke's coverage that is new since the last frame (A of water = coverage so far).
// Additive optical density = subtractive mixing; flow mottling keeps a wash from looking flat.
const FS_DEPOSIT = `${HEAD}
in vec2 v_uv; uniform sampler2D u_p; uniform sampler2D u_w; uniform sampler2D u_m; uniform vec3 u_od; uniform vec2 u_px; uniform float u_mottle;
out vec4 o;
void main(){
  vec4 P = texture(u_p, v_uv); float d = clamp(texture(u_m, v_uv).r - texture(u_w, v_uv).a, 0., 1.);
  vec2 doc = v_uv / u_px;
  float mot = 1. + u_mottle * ((texture(u_paper, doc / (512. * u_pscale * 6.)).g - .5) * .9 + (paperAt(doc * .5).b - .5) * .35);
  d *= max(mot, 0.);
  o = P + vec4(u_od * d, d);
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

// Pigment: optical density / ODS (RGB) + concentration (A). Moves only where the paper is wet.
const FS_PIG = `${HEAD}
in vec2 v_uv; uniform sampler2D u_p; uniform sampler2D u_w; uniform vec2 u_px; uniform vec2 u_d1; uniform vec2 u_d2;
uniform float u_diff; uniform float u_edge; uniform float u_bloom; uniform float u_take; uniform float u_dither;
uniform sampler2D u_reg; uniform float u_useReg; uniform float u_wide; uniform float u_wow;
out vec4 o;
// wet-into-wet zone: paper wetted before this stroke (or a very wet stroke with a wet-on-wet brush)
float wowAt(vec4 W){ return max(smoothstep(.04, .4, W.b), u_wow * smoothstep(.25, .7, W.r)) * smoothstep(.02, .2, W.r); }
void main(){
  vec4 P = texture(u_p, v_uv), W = texture(u_w, v_uv); float w = W.r; vec2 doc = v_uv / u_px;
  if (w < .004) { o = P; return; } // dry paper: pigment is fixed
  if (u_wide > .5) { // long-range, fibre-guided feathering inside wet paper (symmetric → conserves pigment)
    float z = wowAt(W); if (z < .01) { o = P; return; }
    float rg0 = u_useReg > .5 ? texture(u_reg, v_uv).r : 1.; vec4 dd = vec4(0.);
    for (int i = 0; i < 4; i++) {
      vec2 of = i == 0 ? u_d1 : i == 1 ? -u_d1 : i == 2 ? u_d2 : -u_d2; vec2 q = v_uv + of * u_px;
      float gate = u_useReg > .5 ? 1. - step(.5, abs(rg0 - texture(u_reg, q).r)) : 1.;
      float fib = paperAt(doc + of * .5).r;
      dd += gate * u_diff * min(z, wowAt(texture(u_w, q))) * (.25 + 1.1 * fib * fib) * (texture(u_p, q) - P);
    }
    o = max(P + dd * .25, 0.); return;
  }
  float mob = smoothstep(.01, .25, w); vec4 d = vec4(0.);
  float rg = u_useReg > .5 ? texture(u_reg, v_uv).r : 1.;
  for (int i = 0; i < 4; i++) {
    vec2 of = i == 0 ? u_d1 : i == 1 ? -u_d1 : i == 2 ? u_d2 : -u_d2;
    vec2 q = v_uv + of * u_px;
    vec4 Pn = texture(u_p, q), Wn = texture(u_w, q);
    float gate = u_useReg > .5 ? 1. - step(.5, abs(rg - texture(u_reg, q).r)) : 1.;
    float fib = paperAt(doc + of * .5).r;
    d += gate * u_diff * min(mob, smoothstep(.01, .25, Wn.r)) * (.4 + .8 * fib) * (Pn - P);
    if (Wn.r > .004) {
      // pigment rides the water flow: outward to drier paper (edge pooling), pushed by fresh water (blooms)
      float nz = texture(u_paper, doc / (512. * u_pscale * 2.5)).g; // cauliflower edges: blooms push unevenly
      float q2 = gate * clamp((.15 + u_edge * .5) * (w - Wn.r) * (1. + u_bloom * 12. * max(W.g, Wn.g) * fib * (.25 + 1.5 * nz * nz)), -.24, .24);
      d -= q2 > 0. ? q2 * P : q2 * Pn;
    }
  }
  P += d * .25;
  P *= 1. - u_take * W.g;
  P += (hsh(doc - u_d2 * 53.) - .5) * u_dither * step(.002, P.a);
  P = max(P, 0.); P.rgb = min(P.rgb, vec3(1.)); P.a = min(P.a, 4.);
  o = P;
}`;

// Re-dissolve paint from the base layer where fresh water lands (pass 0 → pigment, pass 1 → base).
const FS_LIFT = `${HEAD}
in vec2 v_uv; uniform sampler2D u_p; uniform sampler2D u_w; uniform sampler2D u_base; uniform float u_lift; uniform float u_react; uniform int u_pass;
out vec4 o;
void main(){
  vec4 W = texture(u_w, v_uv), B = texture(u_base, v_uv), P = texture(u_p, v_uv);
  float t = clamp(W.g * (u_lift + u_react * smoothstep(.02, .3, W.b)), 0., .35);
  if (t < 1e-4 || B.a < .002) { o = u_pass == 1 ? B : P; return; }
  vec3 bl = toLin(B.rgb / B.a), Tb = bl * B.a + (1. - B.a), odb = -log(max(Tb, vec3(.002)));
  if (u_pass == 1) {
    vec3 Tn = exp(-odb * (1. - t));
    float a = clamp(max(1. - mn3(Tn), B.a * (1. - t)), 0., 1.);
    vec3 c = a > 0. ? clamp((Tn - (1. - a)) / a, 0., 1.) : vec3(0.);
    o = vec4(toSrgb(c) * a, a); return;
  }
  o = P + vec4(odb * t / ${ODS}., B.a * t);
}`;

const FS_COMPOSE = `${HEAD}
in vec2 v_uv; uniform sampler2D u_base; uniform sampler2D u_p; uniform sampler2D u_sel; uniform float u_useSel; uniform vec2 u_px;
uniform float u_gran; uniform float u_glaze; uniform float u_lock; uniform sampler2D u_f; uniform float u_edge;
uniform float u_opq; uniform vec3 u_body;
out vec4 o;
void main(){
  vec4 B = texture(u_base, v_uv), P = texture(u_p, v_uv); vec2 doc = v_uv / u_px; vec4 pp = paperAt(doc);
  // granulation: pigment settles into the paper valleys, and colours separate a little (flocculation)
  float g = mix(1., clamp(.2 + 1.65 * (1. - pp.r), 0., 1.8), u_gran);
  vec3 sep = 1. + u_gran * .35 * (vec3(pp.g, 1. - pp.b, 1. - pp.g) - .5);
  vec2 F = texture(u_f, v_uv).rg;
  float rim = F.x * clamp((1. - F.y) * 2.4, 0., 1.);
  float e = 1. + u_edge * (1.5 * rim * rim - .12); // pigment collects at the dried edge
  float s = u_useSel > .5 ? texture(u_sel, v_uv).a : 1.;
  vec3 od = P.rgb * ${ODS}. * g * sep * e * s; float c = min(P.a * g * e * s, 1.);
  vec3 bl = B.a > 0. ? toLin(B.rgb / B.a) : vec3(1.), Tb = bl * B.a + (1. - B.a);
  vec3 Tp = exp(-od), Tn = Tb * Tp;                       // transparent glaze: light passes through both
  Tn = mix(Tn, Tp, (1. - u_glaze) * .22 * c * B.a);        // a touch of body (less with the Glaze setting)
  Tn = mix(Tn, u_body, u_opq * c);                         // sedimentary / opaque pigments cover
  float a = max(B.a, 1. - mn3(Tn));
  a = max(a, u_opq * c);
  if (u_lock > .5) a = B.a;
  a = clamp(a, 0., 1.);
  vec3 col = a > 0. ? clamp((Tn - (1. - a)) / a, 0., 1.) : vec3(0.);
  o = vec4(toSrgb(col) * a, a);
}`;

// Wetness overlay (premultiplied blue tint where the paper is wet).
const FS_WETVIS = `${HEAD}
in vec2 v_uv; uniform sampler2D u_w;
out vec4 o;
void main(){ float w = texture(u_w, v_uv).r; float k = smoothstep(.0, .06, w) * .16 + smoothstep(.05, .7, w) * .22; o = vec4(.2, .5, 1., 1.) * k; }`;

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
const PAPER_RECIPES = {
  cold: { H: [[8, .28], [16, .22], [32, .2], [64, .16], [128, .14]], fib: .25, fibStretch: 3, contrast: 1.9 },
  hot: { H: [[16, .15], [64, .3], [128, .3], [256, .25]], fib: .18, fibStretch: 4, contrast: .95 },
  rough: { H: [[4, .3], [8, .3], [16, .2], [32, .12], [128, .08]], fib: .15, fibStretch: 2, contrast: 2.5 },
  cotton: { H: [[8, .2], [16, .2], [32, .2], [64, .2], [128, .2]], fib: .45, fibStretch: 6, contrast: 1.7 },
};
const PAPER_CACHE = {};
function paperPixels(kind = 'cold', N = 512) {
  const R = PAPER_RECIPES[kind] || PAPER_RECIPES.cold, out = new Uint8Array(N * N * 4);
  const lattice = (period, seed) => { const a = new Float32Array(period * period); let s = seed; for (let i = 0; i < a.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; a[i] = s / 4294967296; } return a; };
  const octaves = (seed, list) => list.map(([per, amp], k) => ({ per, amp, L: lattice(per, seed + k * 977) }));
  const sample = (o, x, y) => {
    const fx = x / N * o.per, fy = y / N * o.per, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), P = o.per, L = o.L;
    const v = (i, j) => L[((j % P) + P) % P * P + ((i % P) + P) % P];
    return (v(ix, iy) * (1 - sx) + v(ix + 1, iy) * sx) * (1 - sy) + (v(ix, iy + 1) * (1 - sx) + v(ix + 1, iy + 1) * sx) * sy;
  };
  const H = octaves(11, R.H);
  const F = octaves(57, [[256, .5], [64, .3], [32, .2]]); // fibres (stretched below)
  const G = octaves(93, [[24, .45], [48, .35], [96, .2]]), T = octaves(131, [[128, .5], [256, .5]]);
  const hsum = R.H.reduce((s, [, a]) => s + a, 0);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let h = 0, f = 0, g = 0, t = 0;
    for (const o of H) h += o.amp * sample(o, x, y);
    for (const o of F) f += o.amp * sample(o, x, (y * R.fibStretch) % N);
    for (const o of G) g += o.amp * sample(o, x, y);
    for (const o of T) t += o.amp * sample(o, x, y);
    h = (h / hsum) * (1 - R.fib) + (1 - Math.abs(f * 2 - 1)) * R.fib;
    const i = (y * N + x) * 4, c = (v, k) => Math.max(0, Math.min(255, Math.round(((v - .5) * k + .5) * 255)));
    out[i] = c(h, R.contrast); out[i + 1] = c(g, 1.9); out[i + 2] = c(t, 1.9); out[i + 3] = 255;
  }
  return out;
}

export class WetMedia {
  constructor(engine) {
    this.e = engine; this.g = engine.g; this.T = null; this.active = false; this.pending = null; this.timer = 0; this.layerId = null;
    this.assist = { on: false, balance: true, smooth: true, boundary: false };
    this.keepWet = false; this.drySpeed = 1; this.showWet = false; this.pigment = null; this.regionInfo = null;
  }

  _init() {
    if (this.progs) return;
    const g = this.g, gl = g.gl;
    const dabLoc = (n) => gl.getAttribLocation(g.progs.dab.p, n), quadLoc = gl.getAttribLocation(g.progs.comp.p, 'a_pos');
    const dabAttrs = ['a_corner', 'i_pos', 'i_size', 'i_alpha', 'i_angle', 'i_round'].map((n) => [n, dabLoc(n)]);
    const Q = [['a_pos', quadLoc]];
    this.progs = {
      dab: link(gl, VS_DAB, FS_WCDAB, dabAttrs), water: link(gl, VS_QUAD, FS_WATER, Q), pig: link(gl, VS_QUAD, FS_PIG, Q),
      lift: link(gl, VS_QUAD, FS_LIFT, Q), dep: link(gl, VS_QUAD, FS_DEPOSIT, Q), front: link(gl, VS_QUAD, FS_FRONT, Q),
      comp: link(gl, VS_QUAD, FS_COMPOSE, Q), vis: link(gl, VS_QUAD, FS_WETVIS, Q),
    };
    this.paper = gl.createTexture();
    this._uploadPaper();
  }
  _uploadPaper() {
    const gl = this.g.gl, k = PAPER_KIND;
    PAPER_CACHE[k] ||= paperPixels(k);
    gl.bindTexture(gl.TEXTURE_2D, this.paper);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, PAPER_CACHE[k]);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this.paperOf = k;
  }

  // Simulation buffers sized to the document. Half-float when the GPU supports it and the canvas is
  // not huge (≤ ~6 MP); otherwise 8-bit with dithered updates.
  _ensure(w, h) {
    this._init();
    if (this.paperOf !== PAPER_KIND) this._uploadPaper();
    if (this.T && this.T.w === w && this.T.h === h) return;
    this.free();
    const g = this.g, f = g.floatOK && w * h <= 6.3e6;
    this.T = { w, h, f, base: g.target(w, h), base2: g.target(w, h), pig: g.target(w, h, f), pig2: g.target(w, h, f), wat: g.target(w, h, f), wat2: g.target(w, h, f), backup: g.target(w, h), front: g.target(w, h), front2: g.target(w, h) };
    this.rect = null;
  }
  free() {
    clearTimeout(this.timer); this.timer = 0;
    if (!this.T) return;
    for (const k of ['base', 'base2', 'pig', 'pig2', 'wat', 'wat2', 'backup', 'front', 'front2', 'vis', 'reg']) if (this.T[k]) this.g.free(this.T[k]);
    this.T = null; this.active = false; this.pending = null; this.layerId = null;
  }

  // Brush settings → simulation parameters, shaped by the paper, the chosen pigment and Beginner Assist.
  params(b, opacity = 1, rgb = null) {
    const v = (k) => b[k] ?? WC_DEFAULTS[k], pa = PAPERS[PAPER_KIND] || PAPERS.cold, A = this.assist;
    let water = v('wcWater'), pig = v('wcPigment'), bleed = Math.min(1, v('wcBleed') * pa.bleed), bloom = v('wcBloom') * pa.edge;
    let diffuse = v('wcDiffuse'), blend = v('wcBlend'), edge = v('wcEdge') * pa.edge, rough = v('wcRough'), wet = v('wcWet');
    let gran = Math.min(1, v('wcGran') * pa.gran), opq = v('wcOpaque');
    const pg = this.pigment;
    if (pg && rgb && Math.max(...pg.rgb.map((c, i) => Math.abs(c - rgb[i]))) < .01) { gran = Math.min(1, gran + pg.gran * .7 * pa.gran); opq = Math.max(opq, pg.opaque || 0); }
    const water0 = water;
    if (A.on && A.balance && (water > 0 || pig > 0)) {
      // Automatic water balance: enough water to flow, never so much that it floods; pigment matched to water.
      if (pig > 0) water = Math.min(.82, Math.max(.42, water));
      pig = Math.min(pig, .32 + .7 * water); if (pig > 0) pig = Math.max(pig, .22);
      bleed = Math.min(bleed, .32); bloom *= .25; wet = Math.max(wet, .35);
    }
    if (A.on && A.smooth) { blend = Math.max(blend, .55); diffuse = Math.max(diffuse, .5); edge *= .55; rough *= .5; }
    const dryMs = (500 + 4200 * wet) * this.drySpeed, absorb = Math.max(0, Math.min(1, v('wcAbsorb') + pa.absorb));
    return {
      water, pig: pig * opacity, dryMs, absorb, bleed, water0,
      spread: .2 + .7 * diffuse, diff: .08 + .85 * diffuse, edge: edge * 1.3, bloom,
      react: blend * .3, lift: v('wcLift') * .25, take: v('wcLift') * .06, gran, glaze: v('wcGlaze'), opq,
      wow: P_WOW(blend, diffuse), selfWow: Math.max(0, blend - .5) * 2,
      dry: Math.min(.95, v('wcDry') * (v('wcDry') > 0 ? pa.dry : 1)), rough, load: v('wcLoad'),
      evap: (1.1 + absorb) / (dryMs / 16 * 3),
    };
  }

  // ---- stroke lifecycle ----
  begin(s, layer, { sel = null } = {}) {
    const d = this.e.doc, g = this.g;
    this._ensure(d.w, d.h);
    const T = this.T, cont = this.active && this.layerId === layer.id;
    if (this.active && !cont) this.dryNow();
    this.commit();
    this.P = this.params(s.brush, s.opacity, s.rgb);
    if (!cont) { for (const k of ['wat', 'wat2']) g.clear(T[k]); this.rect = null; this.inked = null; }
    g.clear(T.front); g.clear(T.front2); this.rimRad = Math.max(3, Math.min(10, s.size * .06));
    g.copy(T.backup, layer.t); g.copy(T.base, layer.t); g.copy(T.base2, layer.t); g.clear(T.pig); g.clear(T.pig2);
    const r0 = this._irect(); if (r0) this._waterPass({ snap: 1 }, r0); else this.rect = null;
    this.layer = layer; this.layerId = layer.id; this.sel = sel;
    this.lock = !!layer.alphaLock; this.s = s; this.active = true; this.drawing = true; this.last = performance.now();
    const lin = s.rgb.map((c) => Math.pow(c, 2.2));
    this.lin = lin; this.od = lin.map((c) => -Math.log(Math.max(c, .012)) / ODS);
    if (.2126 * lin[0] + .7152 * lin[1] + .0722 * lin[2] > .82 && this.P.opq < .3 && this.P.pig > 0) this.onHint?.('white');
    this.rot = 0; this.stamped = false; this.loadLeft = 1; this.lastDab = null; this.useReg = false; this.regPending = !!(this.assist.on && this.assist.boundary && this.e.boundaryRegion);
    this._kick();
  }

  // Boundary lock: flood region (from the line art on other layers / the reference) under the first dab.
  _region(x, y) {
    this.regPending = false;
    let r = null;
    try { r = this.e.boundaryRegion(x, y); } catch (err) { console.warn('boundary region', err); }
    if (!r) { this.regionInfo = { ok: false }; return; }
    const g = this.g, T = this.T;
    if (!T.reg || T.reg.w !== r.w || T.reg.h !== r.h) { if (T.reg) g.free(T.reg); T.reg = g.target(r.w, r.h); const gl = g.gl; gl.bindTexture(gl.TEXTURE_2D, T.reg.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); }
    g.write(T.reg, r.px, 0, 0, r.w, r.h);
    this.useReg = true; this.regionInfo = { ok: true, share: r.share };
  }
  _bindReg(u, tex, gl) {
    if (u.u_useReg) gl.uniform1f(u.u_useReg, this.useReg ? 1 : 0);
    if (u.u_reg) tex('u_reg', this.useReg ? this.T.reg : this.g.blank);
  }

  dabs(data, count, brush) {
    if (!this.active || !count) return;
    if (this.regPending) this._region(data[0], data[1]);
    const g = this.g, gl = g.gl, T = this.T, P = this.P, { p, u } = this.progs.dab;
    // brush load: the brush runs dry along the stroke (graded strokes instead of flat ones)
    if (P.load > 0) {
      let dist = 0, prev = this.lastDab;
      for (let i = 0; i < count; i++) { const x = data[i * 6], y = data[i * 6 + 1]; if (prev) dist += Math.hypot(x - prev[0], y - prev[1]); prev = [x, y]; }
      this.lastDab = prev;
      const scale = Math.max(40, (this.s.size || 40) * 7) * (1.15 - P.load);
      this.loadLeft = Math.max(.12, this.loadLeft * Math.exp(-dist / scale));
    }
    const sh = g.brushTex(brush.shape, false);
    const draw = (t, pass, amt) => {
      g.bind(t); gl.useProgram(p); gl.bindVertexArray(g.dabVAO);
      gl.uniform2f(u.u_res, t.w, t.h); gl.uniform1f(u.u_hard, brush.hardness);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sh ? sh.tex : g.blank); gl.uniform1i(u.u_shape, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.paper); gl.uniform1i(u.u_paper, 1); gl.uniform1f(u.u_pscale, this.pscale());
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.useReg ? T.reg.tex : g.blank); gl.uniform1i(u.u_reg, 2); gl.uniform1f(u.u_useReg, this.useReg ? 1 : 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(u.u_useShape, sh ? 1 : 0); gl.uniform1f(u.u_shapeInv, brush.shapeInvert ? 1 : 0);
      gl.uniform1i(u.u_pass, pass); gl.uniform1f(u.u_dry, P.dry); gl.uniform1f(u.u_rough, P.rough);
      gl.uniform1f(u.u_amt, amt);
      gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
      if (pass === 0) gl.colorMask(true, true, false, false);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.dabBuf);
      for (let off = 0; off < count; off += MAX_DABS) {
        const n = Math.min(MAX_DABS, count - off);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, off * 6, n * 6);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
      }
      gl.colorMask(true, true, true, true); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    };
    const load = P.load > 0 ? this.loadLeft : 1;
    if (P.water > 0) draw(T.wat, 0, P.water * (P.load > 0 ? .55 + .45 * load : 1));
    // Coverage mask: pigment amount (or, for water-only brushes, just the footprint so its water stays put).
    draw(this.e.mask, 1, P.pig > 0 ? Math.min(1, P.pig * load) : (P.water > 0 ? .6 : 0));
    for (let i = 0; i < count; i++) {
      const o = i * 6, r = data[o + 2] * .5 + 4, b = [data[o] - r, data[o + 1] - r, data[o] + r, data[o + 1] + r];
      this._grow(...b); const k = this.inked; this.inked = k ? [Math.min(k[0], b[0]), Math.min(k[1], b[1]), Math.max(k[2], b[2]), Math.max(k[3], b[3])] : b;
    }
    this.last = performance.now(); this.stamped = true;
    const rect = this._irect(); if (!rect) return;
    if (P.pig > 0) {
      this._quad(this.progs.dep, T.pig2, rect, (u, tex, gl) => { tex('u_p', T.pig); tex('u_w', T.wat); tex('u_m', this.e.mask); gl.uniform3f(u.u_od, ...this.od); gl.uniform1f(u.u_mottle, .55 + .45 * Math.min(1, P.water)); });
      this._swapCopy('pig', 'pig2');
    }
    this._waterPass({ snap: 2 }, rect);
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
    this.loadLeft = 1; this.lastDab = null;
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
      this.e.dirty(); this.onState?.();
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

  setKeepWet(v) { this.keepWet = !!v; this.last = performance.now(); if (this.active) this._kick(); }

  // Seconds of wetness left (for the studio's wetness meter); 0 when dry.
  wetLeft() {
    if (!this.active) return 0;
    if (this.keepWet) return Infinity;
    return Math.max(0, (this.P.dryMs - (this.drawing ? 0 : performance.now() - this.last)) / 1000);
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
      tex('u_w', T.wat); tex('u_m', this.e.mask); this._bindReg(u, tex, gl);
      gl.uniform2f(u.u_d1, ...d1); gl.uniform2f(u.u_d2, ...d2);
      gl.uniform1f(u.u_spread, P.spread ?? 0); gl.uniform1f(u.u_evap, P.evap ?? 0); gl.uniform1f(u.u_hold, this.keepWet ? 1 : 0); gl.uniform1f(u.u_absorb, P.absorb ?? 0); gl.uniform1f(u.u_bleed, P.bleed ?? .35);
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
        this._swapCopy('pig', 'pig2'); this._swapCopy('base', 'base2');
      }
      if (P.edge > 0) { this._quad(this.progs.front, T.front2, rect, (u, tex, gl) => { tex('u_w', T.wat); tex('u_f', T.front); gl.uniform1f(u.u_rad, this.rimRad); }); this._swapCopy('front', 'front2'); }
      const [d1, d2] = this._dirs();
      this._quad(this.progs.pig, T.pig2, rect, (u, tex, gl) => {
        tex('u_p', T.pig); tex('u_w', T.wat); this._bindReg(u, tex, gl); gl.uniform2f(u.u_d1, ...d1); gl.uniform2f(u.u_d2, ...d2);
        gl.uniform1f(u.u_diff, P.diff); gl.uniform1f(u.u_edge, P.edge); gl.uniform1f(u.u_bloom, P.bloom); gl.uniform1f(u.u_take, P.take);
        gl.uniform1f(u.u_dither, T.f ? 0 : 1 / 255); gl.uniform1f(u.u_wide, 0); gl.uniform1f(u.u_wow, P.selfWow);
      });
      this._swapCopy('pig', 'pig2');
      if (P.wow > 0) { // wet-into-wet: a wider diffusion pass inside paper that was already wet
        const s2 = 3 + 2.5 * P.wow, w1 = d1.map((x) => x * s2 / 1.5), w2 = d2.map((x) => x * s2 / 1.5);
        this._quad(this.progs.pig, T.pig2, rect, (u, tex, gl) => {
          tex('u_p', T.pig); tex('u_w', T.wat); this._bindReg(u, tex, gl); gl.uniform2f(u.u_d1, ...w1); gl.uniform2f(u.u_d2, ...w2);
          gl.uniform1f(u.u_diff, Math.min(.9, P.diff * (.6 + P.wow))); gl.uniform1f(u.u_wide, 1); gl.uniform1f(u.u_wow, P.selfWow);
        });
        this._swapCopy('pig', 'pig2');
      }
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
      gl.uniform1f(u.u_opq, P.opq || 0); gl.uniform3f(u.u_body, ...this.lin);
    });
    if (this.showWet) this._vis(rect);
  }

  // Wetness overlay texture (drawn over the canvas by the engine, never baked into the layer).
  _vis(rect) {
    const T = this.T, g = this.g;
    if (!T.vis) { T.vis = g.target(T.w, T.h); g.clear(T.vis); }
    const r = this._visRect, gl = g.gl;
    if (r) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...r); g.clear(T.vis); gl.disable(gl.SCISSOR_TEST); }
    this._quad(this.progs.vis, T.vis, rect, (u, tex) => { tex('u_w', T.wat); });
    this._visRect = rect;
  }
  visTexture() {
    if (!this.showWet || !this.active || !this.T?.vis) return null;
    return this.T.vis;
  }

  _kick() { if (!this.timer) this.timer = setTimeout(() => this._tick(), 16); }
  _tick() {
    this.timer = 0;
    if (!this.active) return;
    if (!this.e.layerById(this.layerId)) { this.active = false; this.pending = null; return; }
    // Adaptive: fewer simulation steps per frame when the device is slow (keeps the pen responsive).
    const now = performance.now(), dt = now - (this.lastTick || now); this.lastTick = now;
    this.nSteps = Math.max(1, Math.min(3, (this.nSteps || 3) + (dt > 45 ? -1 : dt < 26 ? 1 : 0)));
    if (this.keepWet && !this.drawing && now - this.last > 1200) { this.timer = setTimeout(() => this._tick(), 250); return; } // Keep wet: paint is frozen wet until the next stroke
    this.step(this.nSteps); this.compose(); this.e.dirty();
    if (!this.drawing && !this.keepWet && now - this.last > this.P.dryMs) { this.dryNow(0); return; }
    this._kick();
  }
}
