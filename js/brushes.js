// Brush presets + stroke dynamics (points -> dabs).
//
// Extension points:
//  - INPUT_FILTERS: pipeline applied to raw points before dab generation.
//    StreamLine / stabilizers plug in here (see smoothingFilter).
//  - QuickShape: hold-detection can replace the point list of a finished stroke
//    and call StrokeBuilder.rebuild(points) — the engine re-renders the mask.

import { DAB_FLOATS } from './gl.js';
import { packBrushes, PACK_CATEGORIES } from './brushpacks.js';
import { WC_DEFAULTS } from './watercolor.js';

export const CATEGORIES = ['Sketch', 'Inking', 'Painting', 'Textures', 'Effects', 'Calligraphy', 'Airbrush', 'Charcoal', 'Nature'];
export const IMPORTED = 'Imported';

const base = {
  hardness: .8, grain: 0, grainScale: 4, roundness: 1, angle: 0, angleMode: 'fixed', // fixed | azimuth | direction
  spacing: .08, scatter: 0, sizeJitter: 0, opacityJitter: 0, angleJitter: 0, count: 1,
  pressureSize: .5, pressureOpacity: .3, tiltSize: 0, tiltOpacity: 0, taper: .2,
  minSize: 1, maxSize: 60, buildup: 'over', blend: 'normal', smoothing: .25, defaultSize: 25,
  shape: null, grainTex: null, shapeInvert: false, grainInvert: false, flowMul: 1, sizeScale: 1,
  pCurve: null, velocitySize: 0, velocityOpacity: 0, hueJitter: 0, satJitter: 0, briJitter: 0, wetMix: 0, paintLoad: 1,
  ...WC_DEFAULTS,
  tooth: 0, tiltRound: 0, lift: 0, graphite: 0, speckle: 0, // pencil engine (graphite = darkness ceiling of the lead, speckle = flakes): paper tooth fill, tilt → side-of-lead ellipse, graphite lifting
  dualShape: null, dualSize: .5, dualSpacing: .35, dualScatter: .6, dualCount: 1, dualRot: 1, dualMode: 'multiply', // dual brush
};

// Pencil collection — paper-tooth engine (gl.js FS_DAB u_tooth): pressure fills the paper grain, tilt lays the
// lead on its side (wider, lighter, grainier ellipse), graphite builds up stroke over stroke, plus blending
// stumps (wet mix = live smudge) and erasers that lift graphite from the paper's peaks first.
const PC = (id, name, p) => ({ id, name, cat: 'Pencils', shape: null, grainTex: 'g-tooth', grain: .55, grainScale: .8, tooth: .75, angleMode: 'azimuth', tiltRound: .55, spacing: .07, pressureSize: .25, pressureOpacity: .75, tiltSize: 1.6, tiltOpacity: .45, taper: .15, smoothing: .2, buildup: 'over', defaultSize: 22, ...p });
const PENCILS = [
  // Graded leads differ the way real ones do: hard leads (H) are pale, crisp, need pressure and ride the paper's peaks;
  // soft leads (B) go dark fast, crumble into flakes, sink into the tooth and widen when tilted. `graphite` is the
  // darkest tone the lead can reach however much it is layered.
  PC('pc-4h', 'Pencil 4H', { graphite: .38, speckle: .12, hardness: .9, maxSize: 9, flowMul: .4, tooth: .95, grainTex: 'g-smooth', grainScale: .5, grain: .45, pCurve: [.45, .2, .85, .7], pressureSize: .12, tiltSize: .7, tiltRound: .4, tiltOpacity: .5, velocityOpacity: .12, taper: .2 }),
  PC('pc-2h', 'Pencil 2H', { graphite: .5, speckle: .18, hardness: .84, maxSize: 11, flowMul: .52, tooth: .88, grainTex: 'g-smooth', grainScale: .56, grain: .5, pCurve: [.4, .25, .8, .75], pressureSize: .16, tiltSize: 1, tiltRound: .45, velocityOpacity: .14 }),
  PC('pc-hb', 'Pencil HB', { graphite: .68, speckle: .28, hardness: .72, maxSize: 14, flowMul: .58, tooth: .78, grainScale: .7, pressureSize: .22, tiltSize: 1.4, velocityOpacity: .15 }),
  PC('pc-2b', 'Pencil 2B', { graphite: .78, speckle: .38, hardness: .6, maxSize: 18, flowMul: .72, tooth: .68, grainScale: .8, pCurve: [.3, .38, .7, .85], pressureSize: .28, tiltSize: 1.7, tiltRound: .6, velocityOpacity: .15 }),
  PC('pc-4b', 'Pencil 4B', { graphite: .86, speckle: .5, hardness: .5, maxSize: 22, flowMul: .84, tooth: .6, grainScale: .92, grain: .6, pCurve: [.2, .42, .6, .9], pressureSize: .32, tiltSize: 2, tiltRound: .65, velocityOpacity: .15 }),
  PC('pc-6b', 'Pencil 6B', { graphite: .92, speckle: .6, hardness: .42, maxSize: 26, flowMul: .93, tooth: .52, grainScale: 1.02, grain: .65, pCurve: [.15, .46, .5, .95], pressureSize: .36, tiltSize: 2.3, tiltRound: .7, tiltOpacity: .4, velocityOpacity: .15 }),
  PC('pc-8b', 'Pencil 8B', { graphite: .96, speckle: .7, hardness: .36, maxSize: 32, flowMul: 1, tooth: .45, grainScale: 1.12, grain: .7, grainTex: 'g-paper', pCurve: [.12, .5, .45, 1], pressureSize: .4, tiltSize: 2.6, tiltRound: .72, tiltOpacity: .38, velocityOpacity: .15 }),
  PC('pc-mech3', 'Mechanical 0.3', { graphite: 0.7, speckle: 0.15, shape: null, hardness: .9, maxSize: 4, flowMul: .55, tooth: .8, grainTex: 'g-smooth', grainScale: 0.45, tiltSize: 0, tiltRound: 0, pressureSize: .1, taper: 0, smoothing: .35 }),
  PC('pc-mech5', 'Mechanical 0.5', { graphite: 0.7, speckle: 0.18, shape: null, hardness: .88, maxSize: 7, flowMul: .62, tooth: .75, grainTex: 'g-smooth', grainScale: 0.51, tiltSize: 0, tiltRound: 0, pressureSize: .1, taper: 0, smoothing: .3 }),
  PC('pc-mech7', 'Mechanical 0.7 2B', { graphite: 0.78, speckle: 0.3, shape: null, hardness: .82, maxSize: 10, flowMul: .78, tooth: .65, tiltSize: .2, tiltRound: .2, pressureSize: .12, taper: 0, smoothing: .3 }),
  PC('pc-clutch', 'Clutch Lead 2mm', { graphite: 0.8, speckle: 0.35, hardness: .6, maxSize: 20, flowMul: .8, tooth: .65, tiltSize: 2.6, tiltRound: .7, tiltOpacity: .55 }),
  PC('pc-sketch', 'Sketching Pencil', { graphite: 0.75, speckle: 0.3, hardness: .55, maxSize: 18, flowMul: .7, tooth: .7, angleJitter: .25, velocitySize: .35, velocityOpacity: .3, smoothing: .1, taper: .3 }),
  PC('pc-shade', 'Shading Pencil', { graphite: 0.85, speckle: 0.4, hardness: .3, maxSize: 60, defaultSize: 35, flowMul: .32, tooth: .85, grainScale: 0.96, tiltSize: 3, tiltRound: .8, tiltOpacity: .6, pressureOpacity: .85, spacing: .05 }),
  PC('pc-flat', 'Flat Sketch Pencil', { graphite: 0.75, speckle: 0.3, shape: 'square', roundness: .3, angleMode: 'direction', hardness: .7, maxSize: 26, flowMul: .75, tooth: .7, tiltRound: 0, tiltSize: .6 }),
  PC('pc-stick', 'Graphite Stick', { graphite: 0.9, speckle: 0.5, shape: 'chalk', hardness: .45, maxSize: 90, defaultSize: 40, flowMul: .7, tooth: .75, grainScale: 1.12, tiltSize: 2.2, tiltRound: .75, spacing: .05 }),
  PC('pc-woodless', 'Woodless Graphite', { graphite: 0.92, speckle: 0.55, hardness: .4, maxSize: 40, flowMul: .9, tooth: .58, grainTex: 'g-paper', grainScale: 1.12, grain: .7, tiltSize: 2.4, tiltRound: .7 }),
  PC('pc-powder', 'Graphite Powder', { graphite: 0.6, speckle: 0.15, shape: null, hardness: 0, maxSize: 260, defaultSize: 45, flowMul: .1, tooth: .5, grain: .45, grainTex: 'g-paper', grainScale: 1.6, angleMode: 'fixed', tiltRound: 0, tiltSize: .5, pressureOpacity: .9, spacing: .06, taper: 0 }),
  PC('pc-stump', 'Blending Stump', { shape: null, hardness: .25, maxSize: 70, defaultSize: 35, wetMix: 1, tooth: 0, grain: 0, angleMode: 'fixed', tiltRound: 0, tiltSize: 1, pressureOpacity: .8, spacing: .05, taper: 0 }),
  PC('pc-tortillon', 'Tortillon', { shape: null, hardness: .45, maxSize: 22, wetMix: 1, tooth: 0, grain: 0, angleMode: 'fixed', tiltRound: 0, tiltSize: .4, pressureOpacity: .85, spacing: .05, taper: .1 }),
  PC('pc-kneaded', 'Kneaded Eraser', { shape: null, lift: 1, hardness: .35, maxSize: 70, defaultSize: 35, flowMul: .35, tooth: .6, grainScale: 0.8, angleMode: 'fixed', tiltRound: 0, tiltSize: .5, pressureOpacity: .9, taper: 0 }),
  PC('pc-precise', 'Precision Eraser', { shape: null, lift: 1, hardness: .95, maxSize: 14, flowMul: 1, tooth: 0, grain: 0, angleMode: 'fixed', tiltRound: 0, tiltSize: 0, pressureOpacity: .2, pressureSize: .2, taper: 0, smoothing: .35 }),
  PC('pc-charcoal', 'Charcoal Pencil', { graphite: 0.98, speckle: 0.6, hardness: .4, maxSize: 26, flowMul: .95, tooth: .6, grainTex: 'g-charcoal', grainScale: 0.96, grain: .75, tiltRound: .6 }),
  PC('cp-wax', 'Colored Pencil Wax', { hardness: .55, maxSize: 20, flowMul: .8, tooth: .78, grainTex: 'g-tooth', grainScale: 0.7, grain: .6 }),
  PC('cp-oil', 'Colored Pencil Oil', { hardness: .7, maxSize: 18, flowMul: .75, tooth: .7, grainTex: 'g-fine', grainScale: 0.96, grain: .45 }),
  PC('cp-layer', 'Colored Pencil Layering', { hardness: .55, maxSize: 22, flowMul: .4, tooth: .85, pressureOpacity: .85 }),
  PC('cp-burnish', 'Colored Pencil Burnish', { hardness: .5, maxSize: 22, flowMul: 1, tooth: .35, grain: .25, pressureOpacity: .5, buildup: 'max' }),
  PC('cp-watercolor', 'Watercolor Pencil (dry)', { hardness: .5, maxSize: 20, flowMul: .7, tooth: .8, grainTex: 'g-paper', grainScale: 0.83, grain: .6 }),
  PC('cp-pastel', 'Pastel Pencil', { shape: 'chalk', hardness: .45, maxSize: 26, flowMul: .85, tooth: .72, grainTex: 'g-paper', grainScale: 1.02, grain: .7 }),
  PC('cp-grainy', 'Colored Pencil Grainy', { hardness: .5, maxSize: 22, flowMul: .8, tooth: .82, grainTex: 'g-laid', grainScale: 0.77, grain: .7 }),
  PC('cp-fine', 'Colored Pencil Fine', { shape: null, hardness: .85, maxSize: 8, flowMul: .75, tooth: .7, grainTex: 'g-fine', grainScale: 0.64, tiltRound: .3, tiltSize: .5, taper: .25, smoothing: .35 }),
];
// Old Pencils / Colored Pencils pack ids (p0-tip-char, p1-tip-char) open the closest new pencil.
const PENCIL_LEGACY = {};
['pc-2h', 'pc-hb', 'pc-4b', 'pc-8b'].forEach((tip, t) => ['', 'pc-sketch', 'pc-shade'].forEach((ch, c) => { PENCIL_LEGACY[`p0-${t}-${c}`] = ch || tip; }));
['cp-wax', 'cp-oil', 'cp-watercolor'].forEach((tip, t) => ['cp-fine', 'cp-layer', 'cp-burnish', 'cp-grainy'].forEach((ch, c) => { PENCIL_LEGACY[`p1-${t}-${c}`] = c === 0 && t > 0 ? tip : ch; }));

// Watercolor collection — wet-media engine (watercolor.js). Every brush differs in its simulation:
// water, pigment, drying time, diffusion, edge darkening, granulation, absorption, dry-brush, blooms, glaze, lift.
const W = (id, name, p) => ({ id, name, cat: 'Watercolor', wc: 1, flowMul: 1, buildup: 'over', spacing: .06, pressureSize: .4, pressureOpacity: .45, tiltSize: .6, taper: 0, smoothing: .3, defaultSize: 40, maxSize: 220, hardness: .35, ...p });
const WATERCOLOR = [
  W('wc-soft', 'Soft Watercolor', { wcBleed: 0.3, hardness: .2, wcWater: .55, wcPigment: .45, wcWet: .5, wcDiffuse: .45, wcEdge: .25, wcGran: .1 }),
  W('wc-wash', 'Wet Wash', { wcBleed: 0.55, hardness: .1, maxSize: 420, defaultSize: 55, spacing: .07, wcWater: 1, wcPigment: .35, wcWet: .9, wcDiffuse: .8, wcEdge: .35, wcBloom: .3, wcAbsorb: .15, pressureSize: .2 }),
  W('wc-flat', 'Flat Watercolor', { wcBleed: 0.2, shape: 'flat', angleMode: 'direction', hardness: .7, spacing: .04, wcWater: .6, wcPigment: .6, wcEdge: .5, wcDiffuse: .35, pressureSize: .25 }),
  W('wc-round', 'Round Watercolor', { wcBleed: 0.25, wcLoad: .35, hardness: .5, pressureSize: .75, taper: .3, wcWater: .6, wcPigment: .6, wcEdge: .45, wcDiffuse: .4 }),
  W('wc-real', 'Realistic Watercolor', { wcBleed: 0.4, wcLoad: .3, hardness: .3, wcWater: .7, wcPigment: .6, wcWet: .6, wcDiffuse: .55, wcEdge: .65, wcGran: .35, wcBloom: .25, wcRough: .35, wcBlend: .45 }),
  W('wc-dry', 'Dry Watercolor', { wcBleed: 0, shape: 'dry', angleMode: 'direction', spacing: .05, wcWater: .12, wcWet: .08, wcDiffuse: .05, wcDry: .62, wcPigment: .75, wcGran: .3, wcAbsorb: .85, wcEdge: .1, wcBlend: .05, pressureOpacity: .7 }),
  W('wc-blend', 'Watercolor Blender', { wcBleed: 0.3, hardness: .15, wcPigment: 0, wcWater: .75, wcBlend: 1, wcLift: .45, wcDiffuse: .85, wcEdge: .12, wcWet: .6 }),
  W('wc-wetedge', 'Wet Edge', { wcBleed: 0.15, hardness: .4, wcWater: .8, wcPigment: .5, wcDiffuse: .35, wcEdge: 1, wcAbsorb: .5, wcWet: .55 }),
  W('wc-bloom', 'Watercolor Bloom', { wcBleed: 0.6, hardness: .2, wcWater: 1, wcBloom: 1, wcEdge: .75, wcPigment: .4, wcWet: .85, wcRough: .55, wcBlend: .7, wcDiffuse: .6 }),
  W('wc-splatter', 'Watercolor Splatter', { wcBleed: 0.3, hardness: .6, count: 4, scatter: 2.2, sizeJitter: .8, spacing: 1.1, sizeScale: .25, wcWater: .85, wcPigment: .8, wcEdge: .6, wcDiffuse: .3, wcRough: .6, pressureSize: .3, maxSize: 260, defaultSize: 50 }),
  W('wc-gran', 'Granulation', { wcBleed: 0.3, hardness: .3, wcGran: 1, wcPigment: .7, wcWater: .6, wcDiffuse: .4, wcEdge: .35 }),
  W('wc-glaze', 'Watercolor Glaze', { wcBleed: 0.08, hardness: .3, wcPigment: .3, wcGlaze: .85, wcWater: .35, wcDiffuse: .2, wcEdge: .2, wcBlend: .05, wcGran: .05 }),
  W('wc-pigment', 'Pigment Brush', { wcBleed: 0.2, hardness: .45, wcPigment: 1, wcWater: .4, wcDiffuse: .3, wcGran: .25, wcEdge: .45, pressureOpacity: .6 }),
  W('wc-detail', 'Watercolor Detail', { wcBleed: 0.06, hardness: .7, maxSize: 24, defaultSize: 30, spacing: .05, wcWater: .3, wcPigment: .8, wcDiffuse: .15, wcEdge: .55, smoothing: .45, pressureSize: .7, taper: .2 }),
  W('wc-rough', 'Rough Paper Wash', { wcBleed: 0.25, hardness: .3, maxSize: 320, wcRough: 1, wcGran: .55, wcAbsorb: .7, wcDry: .25, wcWater: .7, wcPigment: .5, wcEdge: .4 }),
  W('wc-liner', 'Watercolor Liner', { wcBleed: 0.05, hardness: .8, maxSize: 18, defaultSize: 30, spacing: .04, pressureSize: .9, taper: .6, wcWater: .35, wcPigment: .85, wcEdge: .4, wcDiffuse: .2, smoothing: .5 }),
  W('wc-mop', 'Watercolor Mop', { wcBleed: 0.5, hardness: .05, maxSize: 500, defaultSize: 60, spacing: .08, wcWater: .95, wcPigment: .4, wcWet: .8, wcDiffuse: .9, wcEdge: .2, pressureSize: .2 }),
  W('wc-texture', 'Watercolor Texture', { wcBleed: 0.2, shape: 'sponge', angleJitter: 2, spacing: .15, wcGran: .6, wcRough: .6, wcWater: .5, wcPigment: .6, wcEdge: .5, wcDiffuse: .3 }),
  W('wc-lift', 'Watercolor Lift', { wcBleed: 0.15, hardness: .3, wcPigment: 0, wcWater: .6, wcLift: 1, wcBlend: .6, wcDiffuse: .5, wcEdge: .3, wcWet: .3 }),
  W('wc-bleed', 'Color Bleed', { wcBleed: 0.95, hardness: .25, wcWater: 1, wcDiffuse: 1, wcAbsorb: .05, wcEdge: .3, wcBlend: .85, wcWet: 1, wcPigment: .55, wcBloom: .4 }),
  W('wc-clear', 'Clear Water', { wcBleed: .35, hardness: .2, wcRough: .55, maxSize: 420, defaultSize: 60, wcPigment: 0, wcWater: .85, wcBlend: .1, wcDiffuse: .6, wcEdge: .1, wcWet: .85, pressureSize: .25 }),
  W('wc-wow', 'Wet-into-Wet', { wcBleed: .7, hardness: .15, wcWater: .7, wcPigment: .55, wcBlend: .8, wcDiffuse: .75, wcEdge: .25, wcBloom: .15, wcWet: .75, wcGran: .15 }),
  W('wc-graded', 'Graded Wash', { wcBleed: .35, hardness: .2, wcRough: .35, maxSize: 420, defaultSize: 60, spacing: .05, wcWater: .75, wcPigment: .6, wcLoad: .9, wcDiffuse: .55, wcEdge: .3, wcWet: .7, pressureSize: .2 }),
  W('wc-sponge', 'Sponge Lift', { wcBleed: .1, shape: 'sponge', angleJitter: 2, spacing: .12, wcPigment: 0, wcWater: .55, wcLift: 1, wcBlend: .4, wcDiffuse: .35, wcEdge: .2, wcWet: .25, wcGran: .3 }),
  W('wc-gouache', 'White Gouache', { wcBleed: .05, hardness: .6, wcWater: .3, wcPigment: .9, wcOpaque: .9, wcDiffuse: .15, wcEdge: .15, wcGran: 0, wcBlend: .1, pressureOpacity: .5 }),
];
// Old watercolor ids (Phase 1 'wash' and the former Watercolor pack p10-tip-char) open the new engine brushes.
const WC_LEGACY = { wash: 'wc-soft' };
['wc-round', 'wc-mop', 'wc-liner'].forEach((tip, t) => ['', 'wc-bleed', 'wc-wetedge', 'wc-gran'].forEach((ch, c) => { WC_LEGACY[`p10-${t}-${c}`] = ch || tip; }));

// Bundled library — original presets built from Strova's procedural shapes & grains (textures.js).
const BUNDLED = [
  // Sketch
  { id: 'hb', name: 'Graphite HB', cat: 'Sketch', hardness: .55, grain: .8, grainTex: 'g-fine', grainScale: 2, spacing: .12, pressureSize: .35, pressureOpacity: .85, tiltSize: 1.4, tiltOpacity: .6, maxSize: 30, defaultSize: 20, taper: .1 },
  { id: '6b', name: 'Soft 6B', cat: 'Sketch', hardness: .45, grain: .85, grainTex: 'g-paper', grainScale: 3, spacing: .1, pressureSize: .4, pressureOpacity: .9, tiltSize: 2, tiltOpacity: .5, maxSize: 40, defaultSize: 30, taper: .1 },
  { id: 'liner', name: 'Sketch Liner', cat: 'Sketch', hardness: .85, spacing: .06, pressureSize: .6, pressureOpacity: .4, maxSize: 12, defaultSize: 30, taper: .35 },
  { id: 'blueline', name: 'Blue Line', cat: 'Sketch', hardness: .7, spacing: .08, pressureSize: .3, pressureOpacity: .6, flowMul: .45, maxSize: 14, defaultSize: 30, taper: .2 },
  { id: 'mech', name: 'Mechanical 0.5', cat: 'Sketch', hardness: .9, grain: .5, grainTex: 'g-fine', spacing: .1, pressureSize: .1, pressureOpacity: .8, maxSize: 6, defaultSize: 40, taper: 0 },
  { id: 'rough', name: 'Rough Sketch', cat: 'Sketch', shape: 'chalk', grain: .5, grainTex: 'g-paper', angleMode: 'azimuth', spacing: .15, angleJitter: .4, pressureSize: .3, pressureOpacity: .8, tiltSize: 1.2, maxSize: 40, defaultSize: 30, taper: .1 },
  // Inking
  { id: 'studio', name: 'Studio Ink', cat: 'Inking', hardness: .96, spacing: .04, pressureSize: .9, pressureOpacity: 0, buildup: 'max', maxSize: 40, defaultSize: 22, taper: .6, smoothing: .5 },
  { id: 'tech', name: 'Technical Pen', cat: 'Inking', hardness: .98, spacing: .04, pressureSize: .08, pressureOpacity: 0, buildup: 'max', maxSize: 30, defaultSize: 15, taper: 0, smoothing: .45 },
  { id: 'brushpen', name: 'Brush Pen', cat: 'Inking', hardness: .9, roundness: .45, angle: .7, spacing: .04, pressureSize: 1, pressureOpacity: 0, tiltSize: .6, buildup: 'max', maxSize: 70, defaultSize: 30, taper: .8, smoothing: .55 },
  { id: 'dryink', name: 'Dry Ink', cat: 'Inking', shape: 'dry', angleMode: 'direction', grain: .4, grainTex: 'g-paper', spacing: .05, pressureSize: .8, pressureOpacity: .2, buildup: 'max', maxSize: 50, defaultSize: 28, taper: .5 },
  { id: 'felt', name: 'Felt Tip', cat: 'Inking', hardness: .75, grain: .35, grainTex: 'g-fine', spacing: .05, pressureSize: .2, pressureOpacity: .1, buildup: 'max', maxSize: 30, defaultSize: 30, taper: .1 },
  { id: 'inkblot', name: 'Ink Blot', cat: 'Inking', shape: 'blot', angleJitter: 2, sizeJitter: .3, spacing: .12, pressureSize: .8, pressureOpacity: 0, buildup: 'max', maxSize: 60, defaultSize: 30, taper: .3 },
  // Painting
  { id: 'round', name: 'Round Brush', cat: 'Painting', hardness: .55, spacing: .06, pressureSize: .5, pressureOpacity: .6, maxSize: 160, defaultSize: 35 },
  { id: 'gouache', name: 'Gouache', cat: 'Painting', hardness: .85, grain: .35, grainTex: 'g-canvas', grainScale: 6, roundness: .8, angleMode: 'direction', spacing: .05, pressureSize: .4, pressureOpacity: .3, buildup: 'max', maxSize: 160, defaultSize: 40 },
  { id: 'oilflat', name: 'Oil Flat', cat: 'Painting', shape: 'flat', angleMode: 'direction', grain: .3, grainTex: 'g-canvas', grainScale: 5, spacing: .03, pressureSize: .3, pressureOpacity: .5, maxSize: 180, defaultSize: 45, taper: .1 },
  { id: 'bristle', name: 'Bristle', cat: 'Painting', shape: 'bristle', angleMode: 'direction', spacing: .03, pressureSize: .4, pressureOpacity: .5, maxSize: 160, defaultSize: 45, taper: .2 },
  { id: 'wetoil', name: 'Wet Oil', cat: 'Painting', shape: 'bristle', angleMode: 'direction', spacing: .04, wetMix: .55, paintLoad: .6, pressureSize: .4, pressureOpacity: .4, maxSize: 160, defaultSize: 45, taper: .1 },
  { id: 'blender', name: 'Soft Blender', cat: 'Painting', hardness: .2, spacing: .05, wetMix: 1, pressureSize: .3, pressureOpacity: .8, maxSize: 220, defaultSize: 45, taper: 0 },
  { id: 'speedink', name: 'Speed Ink', cat: 'Inking', hardness: .92, spacing: .04, velocitySize: .65, pressureSize: .5, pressureOpacity: .05, maxSize: 30, defaultSize: 35, taper: .3, smoothing: .4 },
  { id: 'confetti', name: 'Confetti Marker', cat: 'Effects', hardness: .8, spacing: .07, hueJitter: .5, satJitter: .2, briJitter: .15, pressureSize: .4, pressureOpacity: .2, maxSize: 60, defaultSize: 35 },
  { id: 'knife', name: 'Palette Knife', cat: 'Painting', shape: 'square', roundness: .35, angleMode: 'direction', grain: .45, grainTex: 'g-canvas', spacing: .04, pressureSize: .2, pressureOpacity: .3, buildup: 'max', maxSize: 160, defaultSize: 40, taper: 0 },
  // Textures
  { id: 'spray', name: 'Grain Spray', cat: 'Textures', hardness: .9, spacing: .3, count: 6, scatter: 1.2, sizeJitter: .7, opacityJitter: .5, pressureSize: .2, pressureOpacity: .5, maxSize: 160, defaultSize: 30, taper: 0, sizeScale: .08 },
  { id: 'canvas', name: 'Dry Canvas', cat: 'Textures', hardness: .7, grain: .85, grainTex: 'g-canvas', grainScale: 7, spacing: .05, pressureSize: .3, pressureOpacity: .6, buildup: 'max', maxSize: 200, defaultSize: 40 },
  { id: 'sponge', name: 'Sea Sponge', cat: 'Textures', shape: 'sponge', angleJitter: 2, spacing: .25, pressureSize: .3, pressureOpacity: .6, maxSize: 200, defaultSize: 40, taper: 0 },
  { id: 'halftone', name: 'Halftone', cat: 'Textures', hardness: .8, grain: 1, grainTex: 'g-halftone', grainScale: 4, spacing: .06, pressureSize: .2, pressureOpacity: .3, buildup: 'max', maxSize: 240, defaultSize: 45, taper: 0 },
  { id: 'grunge', name: 'Grunge', cat: 'Textures', hardness: .6, grain: 1, grainTex: 'g-grunge', grainScale: 6, spacing: .06, pressureSize: .3, pressureOpacity: .5, buildup: 'max', maxSize: 240, defaultSize: 45, taper: 0 },
  { id: 'hatch', name: 'Crosshatch', cat: 'Textures', shape: 'hatch', spacing: .5, angleMode: 'fixed', pressureSize: .2, pressureOpacity: .6, maxSize: 120, defaultSize: 40, taper: 0 },
  // Effects
  { id: 'glow', name: 'Glow', cat: 'Effects', hardness: .1, spacing: .06, pressureSize: .4, pressureOpacity: .6, blend: 'add', maxSize: 200, defaultSize: 35, flowMul: .5 },
  { id: 'neon', name: 'Neon Tube', cat: 'Effects', hardness: .55, spacing: .04, pressureSize: .2, pressureOpacity: .2, blend: 'add', maxSize: 80, defaultSize: 30, flowMul: .35, smoothing: .5 },
  { id: 'sparkle', name: 'Sparkle', cat: 'Effects', hardness: .3, spacing: 1.2, scatter: 2.5, sizeJitter: .9, opacityJitter: .4, count: 2, blend: 'add', pressureSize: .3, pressureOpacity: .2, maxSize: 60, defaultSize: 35, taper: 0, sizeScale: .35 },
  { id: 'bokeh', name: 'Bokeh', cat: 'Effects', shape: 'bokeh', spacing: 1.5, scatter: 2, sizeJitter: .7, opacityJitter: .6, blend: 'add', pressureSize: .3, pressureOpacity: .2, flowMul: .5, maxSize: 200, defaultSize: 40, taper: 0 },
  { id: 'stardust', name: 'Star Dust', cat: 'Effects', shape: 'star', spacing: 1.4, scatter: 2.2, sizeJitter: .8, angleJitter: 2, count: 2, blend: 'add', pressureSize: .3, maxSize: 80, defaultSize: 35, taper: 0, sizeScale: .5 },
  { id: 'marker', name: 'Marker', cat: 'Effects', hardness: .9, roundness: .3, angleMode: 'direction', spacing: .04, pressureSize: .15, pressureOpacity: 0, buildup: 'max', maxSize: 80, defaultSize: 35, taper: 0 },
  // Calligraphy
  { id: 'chisel', name: 'Chisel Nib', cat: 'Calligraphy', hardness: .97, roundness: .15, angle: .78, spacing: .02, pressureSize: .25, pressureOpacity: 0, buildup: 'max', maxSize: 60, defaultSize: 35, taper: .2, smoothing: .5 },
  { id: 'monoline', name: 'Monoline', cat: 'Calligraphy', hardness: .97, spacing: .03, pressureSize: 0, pressureOpacity: 0, buildup: 'max', maxSize: 40, defaultSize: 25, taper: 0, smoothing: .6 },
  { id: 'script', name: 'Script Pen', cat: 'Calligraphy', hardness: .95, roundness: .6, angle: .5, spacing: .03, pressureSize: 1, pressureOpacity: 0, buildup: 'max', maxSize: 50, defaultSize: 30, taper: .9, smoothing: .65 },
  { id: 'matra', name: 'Matra Nib (বাংলা)', cat: 'Calligraphy', hardness: .97, roundness: .22, angle: 0, spacing: .02, pressureSize: .35, pressureOpacity: 0, buildup: 'max', maxSize: 60, defaultSize: 35, taper: .3, smoothing: .55 },
  // Airbrush
  { id: 'air', name: 'Soft Air', cat: 'Airbrush', hardness: 0, spacing: .05, pressureSize: .1, pressureOpacity: 1, maxSize: 400, defaultSize: 40, taper: 0, flowMul: .25 },
  { id: 'hardair', name: 'Hard Air', cat: 'Airbrush', hardness: .65, spacing: .05, pressureSize: .1, pressureOpacity: 1, maxSize: 300, defaultSize: 35, taper: 0, flowMul: .35 },
  { id: 'mist', name: 'Fine Mist', cat: 'Airbrush', hardness: .9, spacing: .2, count: 10, scatter: 1.4, sizeJitter: .8, opacityJitter: .6, pressureSize: .1, pressureOpacity: .8, maxSize: 300, defaultSize: 40, taper: 0, sizeScale: .03 },
  { id: 'gradient', name: 'Gradient Air', cat: 'Airbrush', hardness: 0, spacing: .08, pressureSize: 0, pressureOpacity: .6, maxSize: 900, defaultSize: 60, taper: 0, flowMul: .08 },
  // Charcoal
  { id: 'charcoal', name: 'Willow Charcoal', cat: 'Charcoal', hardness: .5, grain: .95, grainTex: 'g-charcoal', grainScale: 4, roundness: .5, angleMode: 'azimuth', spacing: .07, pressureSize: .3, pressureOpacity: .8, tiltSize: 1.5, maxSize: 90, defaultSize: 35, scatter: .05 },
  { id: 'compressed', name: 'Compressed Charcoal', cat: 'Charcoal', shape: 'chalk', grain: .7, grainTex: 'g-charcoal', grainScale: 3, angleMode: 'azimuth', spacing: .06, pressureSize: .3, pressureOpacity: .7, tiltSize: 1, buildup: 'max', maxSize: 90, defaultSize: 35 },
  { id: 'block', name: 'Charcoal Block', cat: 'Charcoal', shape: 'flat', grain: .9, grainTex: 'g-charcoal', grainScale: 5, angleMode: 'direction', spacing: .04, pressureSize: .2, pressureOpacity: .8, maxSize: 200, defaultSize: 40, taper: 0 },
  { id: 'smudge', name: 'Smudged Charcoal', cat: 'Charcoal', hardness: .1, grain: .8, grainTex: 'g-charcoal', grainScale: 6, spacing: .05, pressureSize: .3, pressureOpacity: .8, flowMul: .3, maxSize: 250, defaultSize: 45, taper: 0 },
  // Nature
  { id: 'grass', name: 'Grass', cat: 'Nature', shape: 'blade', angle: Math.PI / 2, angleJitter: .25, count: 3, scatter: .9, sizeJitter: .5, spacing: .25, pressureSize: .4, pressureOpacity: .3, maxSize: 160, defaultSize: 40, taper: 0 },
  { id: 'leaves', name: 'Leaves', cat: 'Nature', shape: 'leaf', angleJitter: 2, scatter: 1.4, sizeJitter: .5, opacityJitter: .3, spacing: .6, pressureSize: .4, maxSize: 140, defaultSize: 40, taper: 0, sizeScale: .6 },
  { id: 'clouds', name: 'Clouds', cat: 'Nature', shape: 'cloud', angleJitter: 2, scatter: .8, sizeJitter: .5, spacing: .2, pressureSize: .3, pressureOpacity: .6, flowMul: .5, maxSize: 500, defaultSize: 50, taper: 0 },
  { id: 'rain', name: 'Rain', cat: 'Nature', shape: 'blade', angle: Math.PI / 2 + .25, scatter: 2.5, count: 3, sizeJitter: .5, opacityJitter: .5, spacing: .5, pressureSize: .2, pressureOpacity: .4, maxSize: 120, defaultSize: 35, taper: 0, roundness: .5, sizeScale: .5 },
  { id: 'splatter', name: 'Splatter', cat: 'Nature', shape: 'splatter', angleJitter: 2, sizeJitter: .5, spacing: .9, scatter: .6, pressureSize: .5, pressureOpacity: .2, buildup: 'max', maxSize: 250, defaultSize: 45, taper: 0 },
  { id: 'foliage', name: 'Foliage', cat: 'Nature', shape: 'bristle', angleJitter: 2, scatter: 1, sizeJitter: .6, opacityJitter: .4, spacing: .3, pressureSize: .4, maxSize: 200, defaultSize: 45, taper: 0 },
];

// 3.0 Fine Art set: acrylic, oil, gouache, pastel, marker and charcoal tuned for pressure, tilt, grain and blending
const FINE_ART = [
  { id: 'fa-acrylic', name: 'Acrylic Heavy Body', cat: 'Fine Art', shape: 'bristle', angleMode: 'direction', grain: .35, grainTex: 'g-canvas', grainScale: 5, spacing: .03, wetMix: .18, paintLoad: .85, pressureSize: .45, pressureOpacity: .35, tiltSize: .8, buildup: 'max', maxSize: 160, defaultSize: 42, taper: .12 },
  { id: 'fa-acrylic-glaze', name: 'Acrylic Glaze', cat: 'Fine Art', hardness: .45, grain: .25, grainTex: 'g-canvas', grainScale: 5, spacing: .05, wetMix: .35, pressureSize: .35, pressureOpacity: .7, flowMul: .35, maxSize: 220, defaultSize: 60, taper: 0 },
  { id: 'fa-oil-impasto', name: 'Oil Impasto', cat: 'Fine Art', shape: 'bristle', angleMode: 'direction', grain: .2, grainTex: 'g-linen', grainScale: 4, spacing: .025, wetMix: .45, paintLoad: .9, pressureSize: .5, pressureOpacity: .3, tiltSize: 1, maxSize: 180, defaultSize: 48, taper: .08 },
  { id: 'fa-oil-filbert', name: 'Oil Filbert', cat: 'Fine Art', shape: 'flat', roundness: .55, angleMode: 'direction', grain: .25, grainTex: 'g-linen', grainScale: 4, spacing: .03, wetMix: .6, paintLoad: .55, pressureSize: .45, pressureOpacity: .45, tiltSize: .9, maxSize: 160, defaultSize: 40, taper: .15 },
  { id: 'fa-oil-blend', name: 'Oil Blender', cat: 'Fine Art', shape: 'bristle', angleMode: 'direction', spacing: .04, wetMix: .95, paintLoad: .05, pressureSize: .3, pressureOpacity: .85, maxSize: 200, defaultSize: 50, taper: 0 },
  { id: 'fa-drybrush', name: 'Dry Brush', cat: 'Fine Art', shape: 'dry', angleMode: 'direction', grain: .8, grainTex: 'g-canvas', grainScale: 4, spacing: .04, pressureSize: .35, pressureOpacity: .7, tiltOpacity: .5, maxSize: 160, defaultSize: 45, taper: .2 },
  { id: 'fa-gouache-flat', name: 'Gouache Flat', cat: 'Fine Art', shape: 'flat', angleMode: 'direction', hardness: .9, grain: .4, grainTex: 'g-paper', grainScale: 3, spacing: .03, pressureSize: .3, pressureOpacity: .2, buildup: 'max', maxSize: 140, defaultSize: 36, taper: .05 },
  { id: 'fa-soft-pastel', name: 'Soft Pastel', cat: 'Fine Art', shape: 'chalk', angleMode: 'azimuth', grain: .9, grainTex: 'g-tooth', grainScale: 3, spacing: .05, pressureSize: .25, pressureOpacity: .85, tiltSize: 1.6, tiltOpacity: .4, buildup: 'max', maxSize: 120, defaultSize: 38, scatter: .03 },
  { id: 'fa-oil-pastel', name: 'Oil Pastel', cat: 'Fine Art', shape: 'chalk', angleMode: 'direction', grain: .6, grainTex: 'g-tooth', grainScale: 2.5, spacing: .04, wetMix: .2, paintLoad: .9, pressureSize: .35, pressureOpacity: .55, tiltSize: 1, buildup: 'max', maxSize: 90, defaultSize: 30, taper: .05 },
  { id: 'fa-pastel-blend', name: 'Pastel Blending Stump', cat: 'Fine Art', hardness: .15, grain: .5, grainTex: 'g-tooth', grainScale: 3, spacing: .05, wetMix: 1, pressureSize: .3, pressureOpacity: .9, flowMul: .5, maxSize: 120, defaultSize: 30, taper: 0 },
  { id: 'fa-alcohol', name: 'Alcohol Marker', cat: 'Fine Art', hardness: .8, roundness: .85, spacing: .03, pressureSize: .1, pressureOpacity: .25, flowMul: .55, buildup: 'max', maxSize: 70, defaultSize: 28, taper: .02 },
  { id: 'fa-chisel', name: 'Chisel Marker', cat: 'Fine Art', shape: 'square', roundness: .3, angleMode: 'fixed', angle: .52, hardness: .9, spacing: .03, pressureSize: .1, pressureOpacity: .2, flowMul: .7, buildup: 'max', maxSize: 60, defaultSize: 26, taper: 0 },
  { id: 'fa-brushpen', name: 'Brush Pen', cat: 'Fine Art', hardness: .95, spacing: .03, pressureSize: .9, pressureOpacity: .1, velocitySize: .3, maxSize: 40, defaultSize: 18, taper: .5, smoothing: .35 },
  { id: 'fa-vine', name: 'Vine Charcoal', cat: 'Fine Art', shape: 'chalk', hardness: .4, grain: .95, grainTex: 'g-charcoal', grainScale: 3.5, angleMode: 'azimuth', spacing: .06, pressureSize: .3, pressureOpacity: .9, tiltSize: 1.8, tiltOpacity: .35, maxSize: 90, defaultSize: 28, scatter: .04 },
];
CATEGORIES.splice(CATEGORIES.indexOf('Painting') + 1, 0, 'Fine Art');
BUNDLED.push(...FINE_ART);
BUNDLED.push(...PENCILS, ...WATERCOLOR, ...packBrushes()); CATEGORIES.unshift(...PACK_CATEGORIES); // Phase 2 collections first
const DEFAULTS = new Map(BUNDLED.map((b) => [b.id, { ...base, ...b }]));
export const BRUSHES = [...DEFAULTS.values()].map((b) => ({ ...b }));
export const BRUSH_REV = { n: 0 }; // bumps whenever any brush changes (preview cache key)

export const ERASER_DEFAULT = 'round';

export function getBrush(id) { id = WC_LEGACY[id] || PENCIL_LEGACY[id] || id; return BRUSHES.find((b) => b.id === id) || BRUSHES[0]; }
export function brushesIn(cat) { return BRUSHES.filter((b) => b.cat === cat); }
export function allCategories() { return BRUSHES.some((b) => b.cat === IMPORTED) ? [...CATEGORIES, IMPORTED] : CATEGORIES; }

// Brush settings edits (persisted as a diff per brush id)
export function applyOverrides(map = {}) {
  for (const [id, patch] of Object.entries(map)) { const b = BRUSHES.find((x) => x.id === id); if (b) Object.assign(b, patch); }
  BRUSH_REV.n++;
}
export function setParam(id, key, value) { const b = getBrush(id); b[key] = value; BRUSH_REV.n++; }
export function overridesOf(id) {
  const b = getBrush(id), d = DEFAULTS.get(id); if (!d) return null;
  const diff = {}; for (const k of Object.keys(base)) if (b[k] !== d[k]) diff[k] = b[k]; return diff;
}
export function resetBrush(id) { const d = DEFAULTS.get(id), b = getBrush(id); if (d) Object.assign(b, d); BRUSH_REV.n++; }
export function isBundled(id) { return DEFAULTS.has(id); }

// Imported brushes
export function addCustomBrush(def) {
  const b = { ...base, ...def, cat: IMPORTED };
  const i = BRUSHES.findIndex((x) => x.id === b.id);
  if (i >= 0) BRUSHES[i] = b; else BRUSHES.push(b);
  BRUSH_REV.n++; return b;
}
export function removeCustomBrush(id) { const i = BRUSHES.findIndex((x) => x.id === id && x.cat === IMPORTED); if (i >= 0) BRUSHES.splice(i, 1); BRUSH_REV.n++; }
export const BRUSH_KEYS = Object.keys(base);

// Slider 1..100 -> pixel diameter, exponential so small sizes get resolution.
export function sliderToPx(brush, v) {
  const t = Math.max(0, Math.min(1, (v - 1) / 99));
  return brush.minSize + (brush.maxSize - brush.minSize) * Math.pow(t, 1.6);
}

// ---- pressure curve (calibrated on first run) ----
let gamma = 1, pMax = 1;
export function setPressureCalibration(c) { gamma = c?.gamma ?? 1; pMax = c?.max ?? 1; }
export function pressureCurve(p) { return Math.pow(Math.min(1, Math.max(0, p / pMax)), gamma); }
// Per-brush pressure curve: cubic Bézier from (0,0) to (1,1) with control points [x1, y1, x2, y2].
export function bezierY(c, x) {
  if (!c) return x;
  const [x1, y1, x2, y2] = c, B = (t, a, b) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 18; i++) { t = (lo + hi) / 2; if (B(t, x1, x2) < x) lo = t; else hi = t; }
  return Math.max(0, Math.min(1, B(t, y1, y2)));
}

// ---- input filters (StreamLine extension point) ----
export function smoothingFilter(amount) {
  let sx = null, sy = null;
  const k = 1 - Math.min(.92, amount * .9);
  return (pt) => {
    if (sx === null) { sx = pt.x; sy = pt.y; }
    sx += (pt.x - sx) * k; sy += (pt.y - sy) * k;
    return { ...pt, x: sx, y: sy };
  };
}
export const INPUT_FILTERS = [(brush, extra) => smoothingFilter(Math.max(brush.smoothing, extra || 0))];

// Seeded RNG so a stroke replays identically (timelapse / re-render).
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Converts points into dabs incrementally.
export class StrokeBuilder {
  constructor(brush, { size, flow, seed, streamline = 0 }) {
    this.b = brush; this.size = size; this.flow = flow * (brush.flowMul || 1);
    this.seed = seed; this.rand = rng(seed);
    this.filters = INPUT_FILTERS.map((f) => f(brush, streamline));
    this.last = null; this.residual = 0; this.travel = 0; this.vel = 0; this.speed = 0;
    this.out = new Float32Array(1024 * DAB_FLOATS); this.n = 0;
    this.bounds = [Infinity, Infinity, -Infinity, -Infinity];
  }

  // Returns {data, count} of new dabs since last call.
  add(raw) {
    let pt = raw;
    for (const f of this.filters) pt = f(pt);
    // Pencils: light pressure smoothing. Pencil hardware reports pressure in small steps; unsmoothed, those steps show
    // up as tone bands on long shading strokes.
    if (this.b.tooth > 0) { this.pS = this.pS == null ? pt.p : this.pS + (pt.p - this.pS) * .45; pt = { ...pt, p: this.pS }; }
    this.n = 0;
    if (!this.last) {
      this.last = pt; this.emit(pt, 0);
      this.residual = Math.max(.5, this.b.spacing * this.dabSize(pt.p, pt));
      return this.flush();
    }
    const a = this.last, dx = pt.x - a.x, dy = pt.y - a.y, dist = Math.hypot(dx, dy);
    if (dist < 1e-3) return this.flush();
    const dir = Math.atan2(dy, dx);
    const dt = Math.max(1, (pt.t ?? 0) - (a.t ?? -8)); this.vel = this.vel * .75 + (dist / dt) * .25; this.speed = Math.min(1, this.vel / 2.2);
    let t = this.residual;
    while (true) {
      const p = a.p + (pt.p - a.p) * Math.min(1, t / dist);
      const step = Math.max(.5, this.b.spacing * this.dabSize(p, pt));
      if (t + 0 > dist) { this.residual = t - dist; break; }
      const f = t / dist;
      this.emit({
        x: a.x + dx * f, y: a.y + dy * f, p,
        alt: a.alt + (pt.alt - a.alt) * f, az: pt.az,
      }, dir, this.travel + t);
      t += step;
    }
    this.travel += dist; this.last = pt;
    return this.flush();
  }

  dabSize(p, pt) {
    const b = this.b, pc = bezierY(b.pCurve, pressureCurve(p));
    let s = this.size * (1 - b.pressureSize * (1 - pc));
    if (b.velocitySize) s *= Math.max(.08, 1 - b.velocitySize * this.speed);
    const tilt = 1 - Math.min(1, (pt.alt ?? Math.PI / 2) / (Math.PI / 2));
    s *= 1 + b.tiltSize * tilt;
    if (b.taper > 0) {
      const len = this.size * 6 * b.taper;
      if (len > 0) s *= Math.min(1, .25 + .75 * (this.travel / len));
    }
    return Math.max(.5, s * (b.sizeScale || 1));
  }

  emit(pt, dir, along = 0) {
    const b = this.b, r = this.rand, pc = bezierY(b.pCurve, pressureCurve(pt.p));
    const tilt = 1 - Math.min(1, (pt.alt ?? Math.PI / 2) / (Math.PI / 2));
    const size0 = this.dabSize(pt.p, pt);
    let alpha = this.flow * (1 - b.pressureOpacity * (1 - pc)) * (1 - b.tiltOpacity * tilt * .7) * (1 - (b.velocityOpacity || 0) * this.speed);
    let angle = b.angle;
    if (b.angleMode === 'azimuth') angle = (pt.az ?? 0);
    else if (b.angleMode === 'direction') angle = dir;
    // Tilted pencil: the lead's flat side touches behind the tip, so the contact patch shifts toward the barrel.
    let ox = 0, oy = 0;
    if (b.tooth > 0 && b.tiltRound && tilt > .05 && b.angleMode === 'azimuth') { const k = size0 * .15 * tilt; ox = Math.cos(angle) * k; oy = Math.sin(angle) * k; }
    for (let i = 0; i < b.count; i++) {
      let x = pt.x + ox, y = pt.y + oy, s = size0, a = alpha, ang = angle;
      if (b.scatter) { const rr = r() * b.scatter * this.size * .5, th = r() * Math.PI * 2; x += Math.cos(th) * rr; y += Math.sin(th) * rr; }
      if (b.sizeJitter) s *= 1 - b.sizeJitter * r();
      if (b.opacityJitter) a *= 1 - b.opacityJitter * r();
      if (b.angleJitter) ang += (r() - .5) * b.angleJitter * Math.PI;
      if (this.n * DAB_FLOATS + DAB_FLOATS > this.out.length) {
        const bigger = new Float32Array(this.out.length * 2); bigger.set(this.out); this.out = bigger;
      }
      const o = this.n * DAB_FLOATS;
      this.out[o] = x; this.out[o + 1] = y; this.out[o + 2] = s; this.out[o + 3] = Math.min(1, a);
      this.out[o + 4] = ang; this.out[o + 5] = Math.max(.08, b.roundness * (1 - (b.tiltRound || 0) * tilt));
      this.n++;
      const rad = s * .5 + 2, bb = this.bounds;
      if (x - rad < bb[0]) bb[0] = x - rad; if (y - rad < bb[1]) bb[1] = y - rad;
      if (x + rad > bb[2]) bb[2] = x + rad; if (y + rad > bb[3]) bb[3] = y + rad;
    }
  }

  flush() { return { data: this.out, count: this.n }; }
}
