// WebGL2 helpers + shaders.
// Coordinate convention: document pixel (0,0) is top-left and maps to texture row 0,
// so gl.readPixels returns rows top-first (normal image order) without flipping.

import { textureSource } from './textures.js';

export const BLEND_MODES =['normal', 'multiply', 'screen', 'overlay', 'add', 'darken', 'lighten'];

export const VS_QUAD = `#version 300 es
in vec2 a_pos; out vec2 v_uv;
void main(){ v_uv = a_pos * .5 + .5; gl_Position = vec4(a_pos, 0., 1.); }`;

// Instanced brush dabs. Each instance = one dab stamped into the stroke mask.
export const VS_DAB = `#version 300 es
in vec2 a_corner;
in vec2 i_pos; in float i_size; in float i_alpha; in float i_angle; in float i_round;
uniform vec2 u_res;
out vec2 v_local; out float v_alpha; out vec2 v_doc; out float v_round; out float v_size;
void main(){
  float c = cos(i_angle), s = sin(i_angle);
  vec2 l = a_corner * vec2(1., i_round);
  vec2 p = i_pos + mat2(c, s, -s, c) * (l * i_size * .5);
  v_local = a_corner; v_alpha = i_alpha; v_doc = p; v_round = i_round; v_size = i_size;
  gl_Position = vec4(p / u_res * 2. - 1., 0., 1.);
}`;

const FS_DAB = `#version 300 es
precision highp float;
in vec2 v_local; in float v_alpha; in vec2 v_doc; in float v_round; in float v_size;
uniform float u_hard; uniform float u_grain; uniform float u_grainScale; uniform float u_seed;
uniform sampler2D u_shape; uniform float u_useShape; uniform float u_shapeInv;
uniform sampler2D u_grainTex; uniform float u_useGrainTex; uniform float u_grainInv; uniform vec2 u_grainSize;
uniform float u_tooth; uniform float u_flowRef;
uniform int u_proc; uniform float u_speckle; uniform float u_accum; uniform float u_spacing; uniform float u_tiltSoft;
out vec4 o;
// Integer hash noise: no texture tiling, no sin() precision artefacts on large canvases.
uint ih(uvec2 v){ v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v.x ^ v.y; }
float hn(vec2 p, uint s){ return float(ih(uvec2(ivec2(floor(p)) + 65536) + uvec2(s, s * 7919u)) & 0xffffffu) / 16777215.; }
float vn(vec2 p, uint s){ vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hn(i, s), hn(i + vec2(1, 0), s), u.x), mix(hn(i + vec2(0, 1), s), hn(i + vec2(1, 1), s), u.x), u.y); }
// Procedural drawing paper (height 0 = valley … 1 = peak), fixed in document space so strokes build up on the same
// tooth. Three octaves on rotated lattices plus two crossing fibre directions: irregular and never repeating.
float paperTooth(vec2 d, float sc, int kind){
  vec2 p = d / (sc * 2.4);
  mat2 r1 = mat2(.8, .6, -.6, .8), r2 = mat2(.28, .96, -.96, .28);
  float t;
  if (kind == 1) t = vn(p * 1.7, 11u) * .5 + vn(r1 * p * 3.6, 12u) * .32 + vn(r2 * p * 7.5, 13u) * .18;      // smooth bristol
  else if (kind == 3) t = vn(p * .42, 21u) * .46 + vn(r1 * p * 1.05, 22u) * .32 + vn(r2 * p * 2.7, 23u) * .22; // rough
  else t = vn(p * .8, 31u) * .5 + vn(r1 * p * 1.9, 32u) * .3 + vn(r2 * p * 4.4, 33u) * .2;                     // cold-press
  vec2 q = r1 * p;
  float fib = vn(vec2(q.x * .28, q.y * 2.4), 41u) * .55 + vn(vec2(q.x * 2.4, q.y * .28) + 17., 42u) * .45;
  t = mix(t, fib, kind == 1 ? .12 : .2);
  return smoothstep(.24, .76, t);
}
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + u_seed) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
void main(){
  float a;
  if (u_useShape > .5) {
    a = texture(u_shape, v_local * .5 + .5).r;
    if (u_shapeInv > .5) a = 1. - a;
  } else {
    float d = length(v_local);
    if (d > 1.) discard;
    // tilted pencil: the side of the lead gives a softer edge
    float edge = min(1., max(1. - u_hard, .02) + u_tiltSoft * (1. - v_round) * .75);
    a = 1. - smoothstep(1. - edge, 1., d);
  }
  float n = -1.;
  if (u_proc > 0) n = paperTooth(v_doc, u_grainScale, u_proc);
  else if (u_useGrainTex > .5) {
    n = texture(u_grainTex, v_doc / (u_grainSize * u_grainScale * .25)).r;
    if (u_grainInv > .5) n = 1. - n;
  } else if (u_grain > 0. || u_tooth > 0.) {
    vec2 q = v_doc / u_grainScale;
    n = smoothstep(.25, .75, vnoise(q) * .6 + vnoise(q * 2.7) * .4);
  }
  if (n >= 0.) {
    if (u_tooth > 0.) {
      // Paper tooth (pencils): light pressure / tilt only touches the paper's peaks; pressing harder
      // fills the valleys. Stationary in document space, so layered strokes build up like graphite.
      float pr = clamp(v_alpha / max(u_flowRef, 1e-3), 0., 1.);
      float th = mix(u_tooth * .32, u_tooth * 1.1, 1. - pow(pr, .85)) - .08; // hard leads keep tooth even when pressed
      a *= smoothstep(th - .24, th + .2, n) * mix(1., .35 + .65 * n, u_grain);
    } else a *= mix(1., n, u_grain);
  }
  if (u_speckle > 0.) {
    // graphite flakes: soft leads crumble into irregular specks and clumps; seeded per stroke, so layered strokes
    // fill different specks (smooth buildup instead of a repeating stamp)
    uint sd = uint(u_seed * 131.) + 7u;
    float fl = hn(v_doc * 1.15, sd), cl = vn(v_doc / 3.2, sd + 3u);
    a *= mix(1., clamp(.35 + 1.1 * fl * (.55 + .9 * cl), 0., 1.25), u_speckle);
  }
  a *= v_alpha;
  // Pressure-true deposit: normalise overlapping dabs so one pass gives the pressure's tone however dense the
  // spacing (dabs no longer stack to solid black); crossing an area again still darkens it.
  if (u_accum > 0.) a = 1. - pow(1. - clamp(a, 0., .995), u_accum * max(u_spacing, .5 / max(v_size, 1.)));
  o = vec4(a);
}`;

// Apply a stroke mask to a target with GL blending (paint = over, erase = dest-out).
const FS_STROKE = `#version 300 es
precision highp float;
in vec2 v_uv; uniform sampler2D u_mask; uniform sampler2D u_sel; uniform float u_useSel; uniform vec3 u_color; uniform float u_opacity;
uniform sampler2D u_mask2; uniform float u_useMask2; uniform int u_dualMode;
out vec4 o;
void main(){
  float m = clamp(texture(u_mask, v_uv).r, 0., 1.) * u_opacity;
  if (u_useMask2 > .5) { // dual brush: the secondary tip's stroke masks the primary
    float m2 = clamp(texture(u_mask2, v_uv).r, 0., 1.);
    m = u_dualMode == 1 ? min(m, m2 * u_opacity) : u_dualMode == 2 ? m * clamp(m2 * 2. - .25, 0., 1.) : m * m2;
  }
  if (u_useSel > .5) m *= texture(u_sel, v_uv).a;
  o = vec4(u_color * m, m);
}`;

// Graphite: stroke onto a layer with a per-grade darkness ceiling. Graphite can't get blacker than its grade
// allows (a 2H stays silvery grey however much you layer it; 8B goes near-black). Repeated strokes approach the
// ceiling smoothly, and a lighter grade never lightens darker graphite underneath.
const FS_GRAPHITE = `#version 300 es
precision highp float;
in vec2 v_uv; uniform sampler2D u_mask; uniform sampler2D u_sel; uniform float u_useSel; uniform vec3 u_color; uniform float u_opacity;
uniform sampler2D u_base; uniform float u_useBase; uniform float u_cap; uniform float u_lock;
out vec4 o;
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
void main(){
  vec4 b = u_useBase > .5 ? texture(u_base, v_uv) : vec4(0.);
  float m = clamp(texture(u_mask, v_uv).r, 0., 1.) * u_opacity;
  if (u_useSel > .5) m *= texture(u_sel, v_uv).a;
  vec3 bs = b.a > 0. ? b.rgb / b.a : u_color;
  float sim = 1. - clamp(length(bs - u_color) * 1.6, 0., 1.);
  float lc = lum(u_color), lw = lum(b.rgb + (1. - b.a)), dark = lc < .5 ? clamp((1. - lw) / max(1. - lc, .05), 0., 1.) : 0.;
  float t0 = max(b.a * sim, dark);                               // how far this pixel already is toward the graphite tone
  float k = m * max(0., u_cap - t0) / max(1. - t0, .02);
  if (u_lock > .5) { o = vec4(mix(b.rgb, u_color * b.a, k), b.a); return; }
  o = vec4(u_color, 1.) * k + b * (1. - k);
}`;

// Layer-over-base compositing with blend modes (premultiplied alpha in & out).
const FS_COMPOSITE = `#version 300 es
precision highp float;
in vec2 v_uv; uniform sampler2D u_src; uniform sampler2D u_base; uniform sampler2D u_clip; uniform float u_useClip; uniform sampler2D u_lmask; uniform float u_useLMask; uniform float u_opacity; uniform int u_mode; uniform vec4 u_tint;
out vec4 o;
vec3 blend(vec3 b, vec3 s, int m){
  if (m == 1) return b * s;
  if (m == 2) return b + s - b * s;
  if (m == 3) return mix(2.*b*s, 1. - 2.*(1.-b)*(1.-s), step(.5, b));
  if (m == 4) return min(b + s, 1.);
  if (m == 5) return min(b, s);
  if (m == 6) return max(b, s);
  return s;
}
void main(){
  vec4 s = texture(u_src, v_uv) * u_opacity;
  if (u_useClip > .5) s *= texture(u_clip, v_uv).a;
  if (u_useLMask > .5) s *= texture(u_lmask, v_uv).a;
  if (u_tint.a > 0.) s.rgb = mix(s.rgb, u_tint.rgb * s.a, u_tint.a);
  vec4 b = texture(u_base, v_uv);
  if (u_mode == 0) { o = s + b * (1. - s.a); return; }
  vec3 cs = s.a > 0. ? s.rgb / s.a : vec3(0); vec3 cb = b.a > 0. ? b.rgb / b.a : vec3(0);
  vec3 rgb = (1. - s.a) * b.rgb + (1. - b.a) * s.rgb + s.a * b.a * blend(cb, cs, u_mode);
  o = vec4(rgb, s.a + b.a * (1. - s.a));
}`;

// Textured quad with a 3x3 transform (doc px -> clip). Used for the screen and copies.
const VS_VIEW = `#version 300 es
in vec2 a_pos; uniform mat3 u_mat; uniform vec2 u_size; out vec2 v_uv;
void main(){ v_uv = a_pos * .5 + .5; vec3 p = u_mat * vec3(v_uv * u_size, 1.); gl_Position = vec4(p.xy, 0., p.z); }`;

const FS_VIEW = `#version 300 es
precision highp float;
in vec2 v_uv; uniform sampler2D u_tex; uniform float u_gray; uniform vec4 u_bg; uniform float u_screen; uniform float u_opacity;
out vec4 o;
vec4 tap(vec2 uv){ return texture(u_tex, uv); }
void main(){
  vec4 c;
  if (u_screen > .5) {
    vec2 ts = vec2(textureSize(u_tex, 0));
    vec2 dx = dFdx(v_uv), dy = dFdy(v_uv);
    float fp = max(length(dx * ts), length(dy * ts)); // texels per screen pixel
    if (fp > 1.25) { // zoomed out: box filter over the pixel footprint (no shimmer)
      float n = clamp(ceil(fp), 2., 6.); c = vec4(0);
      for (float i = 0.; i < 6.; i++) for (float j = 0.; j < 6.; j++) {
        if (i >= n || j >= n) continue;
        vec2 o2 = (vec2(i, j) + .5) / n - .5; c += tap(v_uv + dx * o2.x + dy * o2.y);
      }
      c /= n * n;
    } else if (fp < .5) { // zoomed in: crisp pixels with anti-aliased edges
      vec2 t = v_uv * ts, f = fract(t), w = clamp(.5 / max(fwidth(t), vec2(1e-4)), 0., 1e4);
      vec2 e = clamp((f - .5) * w + .5, 0., 1.);
      c = tap((floor(t) + e) / ts);
    } else c = tap(v_uv);
  } else c = tap(v_uv);
  if (u_screen > .5 && u_bg.a < .5) { vec2 q = floor(gl_FragCoord.xy / 12.); float k = mod(q.x + q.y, 2.) < 1. ? .94 : .80; c = c + vec4(vec3(k), 1.) * (1. - c.a); }
  c = c + u_bg * (1. - c.a);
  if (u_gray > .5) { float l = dot(c.rgb, vec3(.2126, .7152, .0722)); c.rgb = vec3(l); }
  o = c * u_opacity;
}`;

// Smudge / wet-paint deposit: pickup buffer masked by the brush tip.
const FS_SMUDGE = `#version 300 es
precision highp float;
in vec2 v_uv; uniform sampler2D u_tex; uniform sampler2D u_shape; uniform float u_useShape; uniform float u_shapeInv; uniform float u_hard; uniform float u_alpha;
out vec4 o;
void main(){
  float m;
  if (u_useShape > .5) { m = texture(u_shape, v_uv).r; if (u_shapeInv > .5) m = 1. - m; }
  else { float r = length(v_uv * 2. - 1.); m = 1. - smoothstep(min(u_hard, .98), 1., r); }
  o = texture(u_tex, v_uv) * clamp(m, 0., 1.) * u_alpha;
}`;

const FS_CLEAR = `#version 300 es
precision highp float; uniform vec4 u_color; out vec4 o; void main(){ o = u_color; }`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}

export const MAX_DABS = 4096;
const DAB_STRIDE = 6; // x, y, size, alpha, angle, roundness

export class GL {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false, desynchronized: true });
    if (!gl) throw new Error('WebGL2 not available');
    this.gl = gl;
    this.floatOK = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);

    this.progs = {
      dab: program(gl, VS_DAB, FS_DAB),
      stroke: program(gl, VS_QUAD, FS_STROKE),
      graphite: program(gl, VS_QUAD, FS_GRAPHITE),
      comp: program(gl, VS_QUAD, FS_COMPOSITE),
      view: program(gl, VS_VIEW, FS_VIEW),
      clear: program(gl, VS_VIEW, FS_CLEAR),
      smudge: program(gl, VS_VIEW, FS_SMUDGE),
    };

    // Fullscreen quad (two triangles in -1..1)
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
    this.quadVAO = gl.createVertexArray(); gl.bindVertexArray(this.quadVAO);
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    for (const k of ['stroke', 'comp', 'view', 'clear']) {
      const loc = gl.getAttribLocation(this.progs[k].p, 'a_pos');
      if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); }
    }

    // Dab VAO: corner quad + instance buffer
    const dp = this.progs.dab.p;
    this.dabVAO = gl.createVertexArray(); gl.bindVertexArray(this.dabVAO);
    const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    const cl = gl.getAttribLocation(dp, 'a_corner'); gl.enableVertexAttribArray(cl); gl.vertexAttribPointer(cl, 2, gl.FLOAT, false, 0, 0);
    this.dabData = new Float32Array(MAX_DABS * DAB_STRIDE);
    this.dabBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.dabBuf); gl.bufferData(gl.ARRAY_BUFFER, this.dabData.byteLength, gl.DYNAMIC_DRAW);
    const attrs = [['i_pos', 2, 0], ['i_size', 1, 2], ['i_alpha', 1, 3], ['i_angle', 1, 4], ['i_round', 1, 5]];
    for (const [name, size, off] of attrs) {
      const l = gl.getAttribLocation(dp, name); gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, DAB_STRIDE * 4, off * 4); gl.vertexAttribDivisor(l, 1);
    }
    gl.bindVertexArray(null);

    // brush texture cache (shape + grain), plus a 1x1 placeholder so samplers are always bound
    this.texCache = new Map();
    this.blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
  }

  // Lazily upload a brush texture by id (see textures.js). Returns {tex,w,h} or null.
  brushTex(id, repeat) {
    if (!id) return null;
    const key = `${id}|${repeat ? 1 : 0}`;
    if (this.texCache.has(key)) return this.texCache.get(key);
    const src = textureSource(id);
    if (!src) return null;
    const gl = this.gl, tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const t = { tex, w: src.width, h: src.height };
    this.texCache.set(key, t);
    return t;
  }

  dropBrushTex(id) {
    for (const k of [`${id}|0`, `${id}|1`]) { const t = this.texCache.get(k); if (t) { this.gl.deleteTexture(t.tex); this.texCache.delete(k); } }
  }

  target(w, h, float = false) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const useF = float && this.floatOK;
    gl.texStorage2D(gl.TEXTURE_2D, 1, useF ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const t = { tex, fbo, w, h };
    this.clear(t);
    return t;
  }

  free(t) { if (!t) return; this.gl.deleteTexture(t.tex); this.gl.deleteFramebuffer(t.fbo); }

  bind(t) {
    const gl = this.gl;
    if (t) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, t.w, t.h); }
    else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); }
  }

  clear(t, r = 0, g = 0, b = 0, a = 0) {
    const gl = this.gl; this.bind(t); gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(r, g, b, a); gl.clear(gl.COLOR_BUFFER_BIT);
  }

  // Stamp dabs (array of numbers, DAB_STRIDE each) into target mask.
  dabs(t, data, count, brush, seed, flowRef = 1) {
    const gl = this.gl; const { p, u } = this.progs.dab;
    this.bind(t); gl.useProgram(p); gl.bindVertexArray(this.dabVAO);
    gl.uniform2f(u.u_res, t.w, t.h);
    gl.uniform1f(u.u_hard, brush.hardness);
    gl.uniform1f(u.u_grain, brush.grain || 0);
    gl.uniform1f(u.u_grainScale, brush.grainScale || 4);
    gl.uniform1f(u.u_seed, seed || 0);
    gl.uniform1f(u.u_tooth, brush.tooth || 0); gl.uniform1f(u.u_flowRef, flowRef || 1);
    // Pencil engine: procedural paper instead of the tiled grain texture, graphite flakes, pressure-true deposit.
    const proc = brush.tooth > 0 ? ({ 'g-smooth': 1, 'g-fine': 1, 'g-tooth': 2, 'g-paper': 3, 'g-charcoal': 3 }[brush.grainTex] || 0) : 0;
    gl.uniform1i(u.u_proc, proc); gl.uniform1f(u.u_speckle, brush.speckle || 0);
    gl.uniform1f(u.u_accum, brush.tooth > 0 && brush.buildup !== 'max' ? (brush.accum ?? 1.6) : 0); gl.uniform1f(u.u_spacing, brush.spacing || .1);
    gl.uniform1f(u.u_tiltSoft, brush.tooth > 0 ? (brush.tiltRound || 0) : 0);
    const sh = this.brushTex(brush.shape, false), gr = proc ? null : this.brushTex(brush.grainTex, true);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sh ? sh.tex : this.blank); gl.uniform1i(u.u_shape, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gr ? gr.tex : this.blank); gl.uniform1i(u.u_grainTex, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(u.u_useShape, sh ? 1 : 0); gl.uniform1f(u.u_shapeInv, brush.shapeInvert ? 1 : 0);
    gl.uniform1f(u.u_useGrainTex, gr ? 1 : 0); gl.uniform1f(u.u_grainInv, brush.grainInvert ? 1 : 0);
    gl.uniform2f(u.u_grainSize, gr ? gr.w : 1, gr ? gr.h : 1);
    gl.enable(gl.BLEND);
    if (brush.buildup === 'max') { gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); }
    else { gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dabBuf);
    for (let off = 0; off < count; off += MAX_DABS) {
      const n = Math.min(MAX_DABS, count - off);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, off * DAB_STRIDE, n * DAB_STRIDE);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
    }
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }

  // Apply stroke mask onto target. mode: 'paint' | 'erase'
  applyStroke(t, mask, rgb, opacity, mode, alphaLock = false, sel = null, dual = null, graphite = null) {
    if (graphite && mode === 'paint' && !dual) return this._graphite(t, mask, rgb, opacity, alphaLock, sel, graphite);
    const gl = this.gl; const { p, u } = this.progs.stroke;
    this.bind(t); gl.useProgram(p); gl.bindVertexArray(this.quadVAO);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, dual ? dual.tex.tex : this.blank); gl.uniform1i(u.u_mask2, 2);
    gl.uniform1f(u.u_useMask2, dual ? 1 : 0); gl.uniform1i(u.u_dualMode, dual ? ({ darken: 1, contrast: 2 }[dual.mode] || 0) : 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sel ? sel.tex : this.blank); gl.uniform1i(u.u_sel, 1);
    gl.uniform1f(u.u_useSel, sel ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, mask.tex); gl.uniform1i(u.u_mask, 0);
    gl.uniform3f(u.u_color, rgb[0], rgb[1], rgb[2]); gl.uniform1f(u.u_opacity, opacity);
    gl.enable(gl.BLEND);
    if (mode === 'erase') gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    else if (mode === 'add') gl.blendFunc(gl.ONE, gl.ONE);
    else if (alphaLock) gl.blendFuncSeparate(gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
  }

  // graphite = { cap, base } — base is a copy of the target's current pixels (or null = transparent)
  _graphite(t, mask, rgb, opacity, alphaLock, sel, { cap, base }) {
    const gl = this.gl; const { p, u } = this.progs.graphite;
    this.bind(t); gl.useProgram(p); gl.bindVertexArray(this.quadVAO);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, base ? base.tex : this.blank); gl.uniform1i(u.u_base, 2); gl.uniform1f(u.u_useBase, base ? 1 : 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sel ? sel.tex : this.blank); gl.uniform1i(u.u_sel, 1); gl.uniform1f(u.u_useSel, sel ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, mask.tex); gl.uniform1i(u.u_mask, 0);
    gl.uniform3f(u.u_color, rgb[0], rgb[1], rgb[2]); gl.uniform1f(u.u_opacity, opacity); gl.uniform1f(u.u_cap, cap); gl.uniform1f(u.u_lock, alphaLock ? 1 : 0);
    gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  composite(dst, src, base, opacity, mode = 0, clip = null, lmask = null, tint = null) {
    const gl = this.gl; const { p, u } = this.progs.comp;
    this.bind(dst); gl.useProgram(p); gl.bindVertexArray(this.quadVAO);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform1i(u.u_src, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, base.tex); gl.uniform1i(u.u_base, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, clip ? clip.tex : this.blank); gl.uniform1i(u.u_clip, 2);
    gl.uniform1f(u.u_useClip, clip ? 1 : 0);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, lmask ? lmask.tex : this.blank); gl.uniform1i(u.u_lmask, 3);
    gl.uniform1f(u.u_useLMask, lmask ? 1 : 0);
    gl.uniform1f(u.u_opacity, opacity); gl.uniform1i(u.u_mode, mode);
    gl.uniform4f(u.u_tint, ...(tint || [0, 0, 0, 0]));
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.activeTexture(gl.TEXTURE0);
  }

  // One smudge / wet-paint dab: refresh the pickup from the canvas under the previous dab (k),
  // load it with paint colour (charge), then deposit it at the current dab through the brush tip.
  mixDab(layer, pick, { x, y, size, alpha, px, py, k, charge, rgb, brush, src = layer }) {
    const gl = this.gl, W = layer.w, H = layer.h, P = pick.w, s = Math.max(2, size);
    gl.bindVertexArray(this.quadVAO);
    if (k > 0) {
      const { p, u } = this.progs.view; this.bind(pick); gl.useProgram(p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform1i(u.u_tex, 0);
      const a = 2 / s;
      gl.uniformMatrix3fv(u.u_mat, false, new Float32Array([a, 0, 0, 0, a, 0, -(px - s / 2) * a - 1, -(py - s / 2) * a - 1, 1]));
      gl.uniform2f(u.u_size, W, H); gl.uniform1f(u.u_gray, 0); gl.uniform4f(u.u_bg, 0, 0, 0, 0); gl.uniform1f(u.u_screen, 0); gl.uniform1f(u.u_opacity, 1);
      gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, Math.min(1, k)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disable(gl.BLEND);
    }
    if (charge > 0) {
      const { p, u } = this.progs.clear; this.bind(pick); gl.useProgram(p);
      gl.uniformMatrix3fv(u.u_mat, false, fitMat(P, P, P, P)); gl.uniform2f(u.u_size, P, P); gl.uniform4f(u.u_color, rgb[0], rgb[1], rgb[2], 1);
      gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, Math.min(1, charge)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disable(gl.BLEND);
    }
    const { p, u } = this.progs.smudge; this.bind(layer); gl.useProgram(p);
    const sh = this.brushTex(brush.shape, false);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sh ? sh.tex : this.blank); gl.uniform1i(u.u_shape, 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pick.tex); gl.uniform1i(u.u_tex, 0);
    gl.uniform1f(u.u_useShape, sh ? 1 : 0); gl.uniform1f(u.u_shapeInv, brush.shapeInvert ? 1 : 0); gl.uniform1f(u.u_hard, brush.hardness ?? .5); gl.uniform1f(u.u_alpha, Math.min(1, alpha));
    const sx = 2 / W, sy = 2 / H, kk = s / P;
    gl.uniformMatrix3fv(u.u_mat, false, new Float32Array([kk * sx, 0, 0, 0, kk * sy, 0, (x - s / 2) * sx - 1, (y - s / 2) * sy - 1, 1]));
    gl.uniform2f(u.u_size, P, P);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disable(gl.BLEND);
  }

  // Draw texture `src` (size sw x sh in doc px) through matrix `mat` (doc px -> clip of dst).
  draw(dst, src, mat, { gray = 0, bg = [0, 0, 0, 0], blend = false, screen = 0, opacity = 1 } = {}) {
    const gl = this.gl; const { p, u } = this.progs.view;
    this.bind(dst); gl.useProgram(p); gl.bindVertexArray(this.quadVAO);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform1i(u.u_tex, 0);
    gl.uniformMatrix3fv(u.u_mat, false, mat); gl.uniform2f(u.u_size, src.w, src.h);
    gl.uniform1f(u.u_gray, gray); gl.uniform4fv(u.u_bg, bg); gl.uniform1f(u.u_screen, screen); gl.uniform1f(u.u_opacity, opacity);
    if (blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
  }

  // Copy src into dst 1:1 (same size).
  copy(dst, src) { this.draw(dst, src, fitMat(src.w, src.h, dst.w, dst.h)); }

  read(t, x = 0, y = 0, w = t.w, h = t.h) {
    const gl = this.gl; this.bind(t);
    const out = new Uint8Array(w * h * 4);
    gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out;
  }

  write(t, pixels, x = 0, y = 0, w = t.w, h = t.h) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  }

  // Upload an HTMLImageElement / ImageBitmap / canvas (straight alpha) as premultiplied.
  writeImage(t, img) {
    const gl = this.gl;
    // WebGL ignores UNPACK_PREMULTIPLY_ALPHA for ImageBitmap sources, so a straight-alpha bitmap would be
    // stored unpremultiplied (glowing fringes on soft edges after reopening a project). Go through a 2D canvas,
    // whose upload honours the flag.
    if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); img = c; }
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
}

// Matrix mapping src px (0..sw, 0..sh) onto dst clip so it fills dst exactly (dst row 0 = doc top).
export function fitMat(sw, sh, dw, dh) {
  const sx = dw / sw, sy = dh / sh;
  return new Float32Array([2 * sx / dw, 0, 0, 0, 2 * sy / dh, 0, -1, -1, 1]);
}

export const DAB_FLOATS = DAB_STRIDE;
