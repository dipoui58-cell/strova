// Stamp collections 1–8: Clouds, Water, Trees, Flowers, Fire, Smoke, Mountains, Galaxy.
// Each item: [name, params]. The collection's draw(ctx, p, r) renders one stamp in unit space.
import { TAU, lerp, rgba, mixc, glow, linGrad, radGrad, smoothPath, blobPts, blob, star, sparkle, poly, stroke, fill, taper, curvePts, branch, dot, noise } from './kit.js';

// ---------------- CLOUDS ----------------
function cloudPuffs(r, o) {
  const { cx = .5, base = .64, w = .8, h = .34, n = 9, peak = .8 } = o, out = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? .5 : i / (n - 1), c = 1 - Math.abs(t - .5) * 2 * peak;
    const rad = h * (.32 + .38 * c) * (.75 + r() * .5);
    out.push([cx + (t - .5) * w + (r() - .5) * .04, base - rad * (.45 + .45 * c * r()), rad]);
  }
  return out;
}
function drawCloud(ctx, r, o) {
  const puffs = cloudPuffs(r, o), base = o.base ?? .64, top = Math.min(...puffs.map(([, y, rr]) => y - rr));
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, 1, o.flat === false ? 1 : base + .015); ctx.clip();
  ctx.beginPath(); puffs.forEach(([x, y, rr]) => { ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, TAU); });
  if (o.flat === false) { /* rounded bottom */ }
  ctx.fillStyle = linGrad(ctx, 0, top, 0, base, [[0, o.top || '#ffffff', o.a ?? 1], [1, o.bot || '#c9d3e3', o.a ?? 1]]); ctx.fill();
  ctx.clip();
  puffs.forEach(([x, y, rr]) => glow(ctx, x - rr * .3, y - rr * .35, rr * .9, o.hi || '#ffffff', .55 * (o.a ?? 1)));
  ctx.fillStyle = linGrad(ctx, 0, base - (base - top) * .45, 0, base + .02, [[0, o.bot || '#c9d3e3', 0], [1, o.shade || '#8996ad', .55 * (o.a ?? 1)]]); ctx.fillRect(0, 0, 1, 1);
  if (o.rim) puffs.forEach(([x, y, rr]) => { ctx.beginPath(); ctx.arc(x, y, rr * .97, Math.PI * 1.05, Math.PI * 1.75); stroke(ctx, o.rim, rr * .08, .7); });
  ctx.restore();
  return { puffs, base, top };
}
const CLOUDS = {
  name: 'Clouds', icon: 'c-nature',
  draw(ctx, p, r) {
    if (p.k === 'wisp') { // cirrus / mares' tails
      for (let i = 0; i < p.n; i++) {
        const y = .25 + r() * .5, x0 = .08 + r() * .2, x1 = .7 + r() * .25, cy = y - .08 - r() * .15 * (p.curl || 1);
        taper(ctx, curvePts(x0, y, (x0 + x1) / 2, cy, x1, y - (p.tilt || .05) * r(), 24), .002, .012 + r() * .02, p.c || '#ffffff', .35 + r() * .45);
      }
      return;
    }
    if (p.k === 'band') { // stratus / fog bank
      for (let i = 0; i < p.n; i++) { const y = .35 + i * .1 + r() * .03; blob(ctx, .5, y, .46, .045 + r() * .03, r, .25, 30); ctx.fillStyle = linGrad(ctx, 0, y - .07, 0, y + .07, [[0, p.top || '#f4f6fa', .85], [1, p.bot || '#b9c3d4', .7]]); ctx.fill(); }
      return;
    }
    if (p.k === 'lens') { // lenticular stack
      for (let i = 0; i < p.n; i++) { const y = .58 - i * .085, w = .4 - i * .055; ctx.beginPath(); ctx.ellipse(.5, y, w, .05, 0, 0, TAU); ctx.fillStyle = linGrad(ctx, 0, y - .05, 0, y + .05, [[0, p.top || '#ffffff'], [1, p.bot || '#c5cfdf']]); ctx.fill(); }
      return;
    }
    if (p.k === 'mackerel') { for (let i = 0; i < 26; i++) { const x = .12 + (i % 6) * .15 + r() * .04, y = .25 + Math.floor(i / 6) * .12 + r() * .03; blob(ctx, x, y, .055, .03, r, .3, 14); ctx.fillStyle = linGrad(ctx, 0, y - .03, 0, y + .03, [[0, '#ffffff', .95], [1, p.bot || '#c8d0de', .8]]); ctx.fill(); } return; }
    const groups = p.groups || 1;
    for (let g = 0; g < groups; g++) {
      const s = groups === 1 ? 1 : .55 - g * .05, cx = groups === 1 ? .5 : .25 + (g / (groups - 1)) * .5 + (r() - .5) * .1;
      const res = drawCloud(ctx, r, { ...p, cx, w: (p.w || .8) * s, h: (p.h || .34) * s, base: (p.base || .64) - (groups > 1 ? (g % 2) * .2 : 0), n: p.n || 9 });
      if (p.anvil) { ctx.beginPath(); ctx.ellipse(.5, res.top + .03, .42, .07, 0, 0, TAU); ctx.fillStyle = linGrad(ctx, 0, res.top - .05, 0, res.top + .1, [[0, p.top || '#e9edf3'], [1, p.bot || '#9aa6ba']]); ctx.fill(); }
      if (p.mamma) for (let i = 0; i < 9; i++) { const x = .2 + i * .075; ctx.beginPath(); ctx.arc(x, res.base + .01, .04 + r() * .015, 0, Math.PI); ctx.fillStyle = rgba(p.shade || '#7d889c', .85); ctx.fill(); }
      if (p.rain) for (let i = 0; i < 46; i++) { const x = .18 + r() * .64, y = res.base + .02 + r() * .2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - .02, y + .06 + r() * .05); stroke(ctx, p.rainC || '#7fa7d6', .005, .7); }
      if (p.bolt) { const pts = [[.52, res.base]]; let x = .52, y = res.base; while (y < .97) { x += (r() - .5) * .08; y += .05 + r() * .04; pts.push([x, y]); } poly(ctx, pts, false); stroke(ctx, '#fff6b0', .012); poly(ctx, pts, false); stroke(ctx, '#ffffff', .004); }
      if (p.sun) { glow(ctx, .7, res.top + .08, .3, '#ffd36b', .7); }
    }
  },
  items: [
    ['Cumulus', { n: 9 }], ['Fair-weather Puff', { n: 5, w: .5, h: .26, base: .62 }], ['Towering Cumulus', { n: 14, w: .5, h: .42, base: .86, peak: .55, groups: 1 }],
    ['Storm Anvil', { n: 10, h: .5, base: .86, anvil: true, top: '#cfd5df', bot: '#5f6b80', shade: '#3c4558' }],
    ['Rain Cloud', { n: 10, top: '#d8dde6', bot: '#7d899e', shade: '#4d576b', rain: true, base: .5 }],
    ['Thunderhead', { n: 11, h: .42, top: '#a8b1c2', bot: '#3e475a', shade: '#222a38', bolt: true, base: .52 }],
    ['Cirrus Wisps', { k: 'wisp', n: 9 }], ["Mares' Tails", { k: 'wisp', n: 14, curl: 1.8, tilt: .2 }],
    ['Stratus Band', { k: 'band', n: 3 }], ['Fog Bank', { k: 'band', n: 5, top: '#eef0f3', bot: '#d3d8e0' }],
    ['Lenticular', { k: 'lens', n: 4 }], ['Mackerel Sky', { k: 'mackerel' }],
    ['Mammatus', { n: 10, mamma: true, top: '#e4d9d2', bot: '#9e8c86', shade: '#6f5f5b', base: .45 }],
    ['Sunset Cloud', { n: 9, top: '#ffd2a1', bot: '#e06d6d', shade: '#7b3c63', hi: '#fff0c9' }],
    ['Golden Hour Cloud', { n: 8, top: '#fff1c4', bot: '#f2a65a', shade: '#a7635b', rim: '#ffe7a3' }],
    ['Night Cloud', { n: 9, top: '#5e6f9a', bot: '#243154', shade: '#121a33', hi: '#9fb3e6', rim: '#c9d6ff' }],
    ['Pink Cotton', { n: 7, w: .6, top: '#fff1f6', bot: '#f2a9c4', shade: '#c47599' }],
    ['Cloud Cluster', { n: 6, groups: 3 }], ['Twin Clouds', { n: 7, groups: 2, top: '#ffffff', bot: '#d5dcea' }],
    ['Sunlit Cloud', { n: 9, sun: true, rim: '#fff3c8' }], ['Dark Overcast', { n: 12, w: .9, h: .3, top: '#9aa3b2', bot: '#555f70', shade: '#2f3744' }],
    ['Cartoon Cloud', { n: 5, w: .6, h: .32, peak: .3, top: '#ffffff', bot: '#e6ecf5', shade: '#aebbd0', rim: '#ffffff' }],
    ['Tiny Cloudlets', { n: 4, groups: 4, w: .4, h: .2 }], ['Dusk Violet', { n: 9, top: '#d9c9ff', bot: '#7d6bb8', shade: '#3f3470' }],
    ['Smoky Cumulus', { n: 10, top: '#e2e2e2', bot: '#8d8d8d', shade: '#505050', a: .9 }],
  ],
};

// ---------------- WATER ----------------
const WATER = {
  name: 'Water', icon: 'c-paint',
  draw(ctx, p, r) {
    const c1 = p.c1 || '#7cc7ff', c2 = p.c2 || '#1f6fd1';
    const drop = (x, y, s, a = 1) => { ctx.beginPath(); ctx.moveTo(x, y - s); ctx.bezierCurveTo(x + s * .55, y - s * .25, x + s * .62, y + s * .55, x, y + s * .62); ctx.bezierCurveTo(x - s * .62, y + s * .55, x - s * .55, y - s * .25, x, y - s); ctx.fillStyle = radGrad(ctx, x, y + s * .2, 0, s, [[0, c1, a], [1, c2, a]], x - s * .2, y); ctx.fill(); dot(ctx, x - s * .2, y + s * .05, s * .12, rgba('#ffffff', .8 * a)); };
    switch (p.k) {
      case 'drop': drop(.5, .48, .36); break;
      case 'drops': for (let i = 0; i < p.n; i++) drop(.15 + r() * .7, .15 + r() * .7, .04 + r() * .09, .9); break;
      case 'splash': {
        ctx.beginPath(); ctx.ellipse(.5, .78, .32, .07, 0, 0, TAU); fill(ctx, c2, .55);
        for (let i = 0; i < p.n; i++) { const a = Math.PI + (i + .5) / p.n * Math.PI, len = .2 + r() * .22; taper(ctx, curvePts(.5 + Math.cos(a) * .2, .76, .5 + Math.cos(a) * .3, .76 - len, .5 + Math.cos(a) * (.32 + r() * .1), .7 - len * .6, 12), .05, .01, c1, .9); }
        for (let i = 0; i < p.n * 1.5; i++) drop(.15 + r() * .7, .12 + r() * .45, .015 + r() * .03);
        break;
      }
      case 'ripple': for (let i = 0; i < p.n; i++) { ctx.beginPath(); ctx.ellipse(.5, .5, .06 + i * .4 / p.n, (.06 + i * .4 / p.n) * (p.squash || .45), 0, 0, TAU); stroke(ctx, i % 2 ? c1 : c2, .012 * (1 - i / p.n) + .003, .9 - i / p.n * .6); } break;
      case 'wave': {
        const curl = p.curl ?? .6; ctx.beginPath(); ctx.moveTo(0, .78);
        ctx.bezierCurveTo(.25, .78, .35, .3 + (1 - curl) * .2, .62, .3); ctx.bezierCurveTo(.82, .3, .88, .45, .78, .5); ctx.bezierCurveTo(.7, .42, .58, .48, .6, .6);
        ctx.bezierCurveTo(.64, .74, .85, .76, 1, .78); ctx.lineTo(1, .9); ctx.lineTo(0, .9); ctx.closePath();
        ctx.fillStyle = linGrad(ctx, 0, .3, 0, .9, [[0, c1], [1, c2]]); ctx.fill();
        for (let i = 0; i < 40; i++) { const t = r(); dot(ctx, lerp(.45, .85, t) + (r() - .5) * .05, .3 + Math.sin(t * 3) * .03 + r() * .06, .006 + r() * .012, rgba('#ffffff', .85)); }
        break;
      }
      case 'bubbles': for (let i = 0; i < p.n; i++) { const x = .15 + r() * .7, y = .1 + r() * .8, s = .02 + r() * r() * .1; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fillStyle = radGrad(ctx, x, y, s * .2, s, [[0, c1, .05], [.85, c1, .25], [1, c2, .8]]); ctx.fill(); dot(ctx, x - s * .35, y - s * .35, s * .22, rgba('#ffffff', .85)); } break;
      case 'puddle': blob(ctx, .5, .6, .4, .14, r, .3, 26); ctx.fillStyle = linGrad(ctx, 0, .46, 0, .74, [[0, c1, .9], [1, c2, .95]]); ctx.fill(); for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(.42 + i * .07, .57, .1 - i * .02, .015, 0, 0, TAU); fill(ctx, '#ffffff', .35); } break;
      case 'fall': for (let i = 0; i < 26; i++) { const x = .3 + i / 26 * .4 + (r() - .5) * .02; taper(ctx, curvePts(x, .05, x + .02, .4, x + (r() - .5) * .03, .82, 16), .02, .006, i % 3 ? c1 : '#ffffff', .55 + r() * .3); } for (let i = 0; i < 30; i++) glow(ctx, .3 + r() * .4, .82 + r() * .08, .04 + r() * .05, '#ffffff', .5); break;
      case 'spiral': for (let k = 0; k < 3; k++) { ctx.beginPath(); for (let i = 0; i < 160; i++) { const t = i / 160, a = t * TAU * 3 + k * TAU / 3, rr = .02 + t * .4; i ? ctx.lineTo(.5 + Math.cos(a) * rr, .5 + Math.sin(a) * rr * .7) : ctx.moveTo(.5, .5); } stroke(ctx, k ? c1 : c2, .02, .8); } glow(ctx, .5, .5, .1, c2, .8); break;
      case 'rays': for (let i = 0; i < p.n; i++) { const x = .15 + i / p.n * .7 + (r() - .5) * .05; poly(ctx, [[x - .02, 0], [x + .02, 0], [x + .1 + r() * .06, 1], [x - .02 + r() * .04, 1]]); ctx.fillStyle = linGrad(ctx, 0, 0, 0, 1, [[0, c1, .55], [1, c1, 0]]); ctx.fill(); } break;
      case 'caustic': { const n = noise(p.seed || 7); for (let i = 0; i < 70; i++) { const x = r(), y = r(); ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + n(x * 4, y * 4) * 3, rr = .03 + n(x * 9, y * 9 + k) * .05; k ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); stroke(ctx, c1, .006, .7); } break; }
      case 'jet': taper(ctx, curvePts(.5, .95, .5, .3, .5, .12, 20), .07, .02, c1, .85); for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; taper(ctx, curvePts(.5, .14, .5 + s * .25, .02, .5 + s * .35, .5, 18), .03, .008, c1, .7); } for (let i = 0; i < 40; i++) drop(.15 + r() * .7, .1 + r() * .7, .01 + r() * .02); break;
      case 'foam': for (let i = 0; i < 90; i++) { const x = r(), y = .4 + (r() - .5) * .25 * (1 - Math.abs(x - .5)), s = .01 + r() * .04; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); stroke(ctx, '#ffffff', .004, .8); fill(ctx, c1, .15); } break;
      case 'drip': ctx.beginPath(); ctx.moveTo(.2, 0); ctx.lineTo(.8, 0); ctx.lineTo(.8, .08); for (let i = 0; i <= 6; i++) { const x = .8 - i * .1, len = .08 + r() * (i % 2 ? .1 : .45); ctx.lineTo(x + .03, .08); ctx.lineTo(x + .03, len); ctx.arc(x, len, .03, 0, Math.PI); ctx.lineTo(x - .03, .08); } ctx.lineTo(.2, .08); ctx.closePath(); ctx.fillStyle = linGrad(ctx, 0, 0, 0, .6, [[0, c2], [1, c1]]); ctx.fill(); break;
      case 'river': for (let i = 0; i < 5; i++) taper(ctx, curvePts(.05, .9 - i * .02, .5 + (r() - .5) * .2, .5, .95, .1 + i * .02, 30), .14 - i * .025, .05 - i * .008, i ? c1 : c2, .5 + i * .1); break;
      case 'mist': for (let i = 0; i < 60; i++) glow(ctx, .1 + r() * .8, .3 + r() * .5, .03 + r() * .08, c1, .35); for (let i = 0; i < 80; i++) dot(ctx, r(), .2 + r() * .6, .003 + r() * .006, rgba('#ffffff', .9)); break;
      case 'ice': for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; poly(ctx, [[.5, .5], [.5 + Math.cos(a - .18) * .25, .5 + Math.sin(a - .18) * .25], [.5 + Math.cos(a) * .42, .5 + Math.sin(a) * .42], [.5 + Math.cos(a + .18) * .25, .5 + Math.sin(a + .18) * .25]]); ctx.fillStyle = linGrad(ctx, .5, .5, .5 + Math.cos(a) * .42, .5 + Math.sin(a) * .42, [[0, '#ffffff', .9], [1, c1, .75]]); ctx.fill(); stroke(ctx, '#ffffff', .004, .9); } break;
      case 'glass': for (let i = 0; i < p.n; i++) { const x = .1 + r() * .8, y = .1 + r() * .8, s = .015 + r() * .05; drop(x, y, s, .85); if (r() < .5) taper(ctx, [[x, y + s * .5], [x + (r() - .5) * .02, y + s + .1 * r()]], s * .8, s * .2, c1, .5); } break;
      case 'sparkle': for (let i = 0; i < p.n; i++) { const x = r(), y = .3 + r() * .4; ctx.beginPath(); ctx.ellipse(x, y, .03 + r() * .06, .006, 0, 0, TAU); fill(ctx, i % 4 ? c1 : '#ffffff', .7); } for (let i = 0; i < 10; i++) sparkle(ctx, r(), .3 + r() * .4, .02 + r() * .03, '#ffffff'); break;
      case 'tear': drop(.5, .5, .28, .9); ctx.beginPath(); ctx.arc(.5, .53, .2, .2, Math.PI - .2); stroke(ctx, '#ffffff', .01, .5); break;
      case 'reflect': for (let i = 0; i < p.n; i++) { const y = .2 + i * .6 / p.n, w = .1 + r() * .35; ctx.beginPath(); ctx.moveTo(.5 - w, y); ctx.lineTo(.5 + w, y); stroke(ctx, i % 3 ? c1 : '#ffffff', .012 + r() * .01, .7); } break;
      case 'crown': ctx.beginPath(); ctx.ellipse(.5, .7, .28, .07, 0, 0, TAU); stroke(ctx, c1, .025, .9); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, x = .5 + Math.cos(a) * .27, y = .7 + Math.sin(a) * .065; taper(ctx, [[x, y], [x + Math.cos(a) * .04, y - .18 - r() * .1]], .03, .012, c1, .85); drop(x + Math.cos(a) * .05, y - .27 - r() * .08, .025); } break;
      default: drop(.5, .5, .3);
    }
  },
  items: [
    ['Water Drop', { k: 'drop' }], ['Rain Drops', { k: 'drops', n: 14 }], ['Splash', { k: 'splash', n: 9 }], ['Big Splash', { k: 'splash', n: 15, c1: '#a6e3ff', c2: '#0b4f9c' }],
    ['Ripples', { k: 'ripple', n: 6 }], ['Pond Rings', { k: 'ripple', n: 10, squash: .3, c1: '#9fe0d0', c2: '#2f8f83' }], ['Wave Crest', { k: 'wave', curl: .5 }], ['Curling Wave', { k: 'wave', curl: 1, c1: '#5fd3e6', c2: '#0a3d7a' }],
    ['Bubbles', { k: 'bubbles', n: 26 }], ['Puddle', { k: 'puddle' }], ['Waterfall', { k: 'fall' }], ['Whirlpool', { k: 'spiral' }],
    ['Underwater Rays', { k: 'rays', n: 7, c1: '#bdf0ff' }], ['Caustics', { k: 'caustic', c1: '#d9f6ff', seed: 9 }], ['Fountain Jet', { k: 'jet' }], ['Sea Foam', { k: 'foam', c1: '#cfefff' }],
    ['Paint Drip Water', { k: 'drip' }], ['River', { k: 'river', c1: '#6fc3f0', c2: '#2a6db0' }], ['Mist Spray', { k: 'mist', c1: '#d6ecff' }], ['Ice Crystal', { k: 'ice', c1: '#a9dcff' }],
    ['Drops on Glass', { k: 'glass', n: 22, c1: '#cfe9ff', c2: '#6aa4d8' }], ['Sun Glitter', { k: 'sparkle', n: 40, c1: '#ffe9a8' }], ['Teardrop', { k: 'tear', c1: '#b6e1ff', c2: '#3a7fd1' }],
    ['Reflection Streaks', { k: 'reflect', n: 14, c1: '#89c4ff' }], ['Milk Crown', { k: 'crown', c1: '#f4f8ff', c2: '#c6d3e6' }],
  ],
};

// ---------------- TREES ----------------
function canopy(ctx, r, x, y, rx, ry, cTop, cBot, wob = .3, puffs = 7) {
  for (let i = 0; i < puffs; i++) {
    const a = r() * TAU, d = r() * .55, px = x + Math.cos(a) * rx * d, py = y + Math.sin(a) * ry * d, s = .45 + r() * .4;
    blob(ctx, px, py, rx * s, ry * s, r, wob, 18); ctx.fillStyle = radGrad(ctx, px, py, 0, rx * s * 1.1, [[0, cTop], [1, cBot]], px - rx * s * .3, py - ry * s * .4); ctx.fill();
  }
}
const TREES = {
  name: 'Trees', icon: 'c-nature',
  draw(ctx, p, r) {
    const trunk = p.trunk || '#5b3b24', g1 = p.g1 || '#7cc35a', g2 = p.g2 || '#2f6b33';
    const ground = () => { ctx.beginPath(); ctx.ellipse(.5, .95, .26, .025, 0, 0, TAU); fill(ctx, '#000000', .18); };
    switch (p.k) {
      case 'conifer': { ground(); taper(ctx, [[.5, .96], [.5, .75]], .05, .04, trunk); const tiers = p.tiers || 5;
        for (let i = 0; i < tiers; i++) { const t = i / tiers, y = .82 - t * .7, w = (p.w || .34) * (1 - t * .8); poly(ctx, [[.5 - w, y], [.5, y - .78 / tiers - .06], [.5 + w, y]]); ctx.fillStyle = linGrad(ctx, .5 - w, 0, .5 + w, 0, [[0, g2], [.5, g1], [1, g2]]); ctx.fill(); }
        if (p.snow) for (let i = 0; i < tiers; i++) { const t = i / tiers, y = .82 - t * .7, w = (p.w || .34) * (1 - t * .8); ctx.beginPath(); ctx.moveTo(.5 - w * .9, y); ctx.quadraticCurveTo(.5, y - .05, .5 + w * .9, y); stroke(ctx, '#ffffff', .018, .95); }
        break; }
      case 'round': { ground(); taper(ctx, curvePts(.5, .96, .49, .75, .5, .55, 10), .08, .045, trunk); canopy(ctx, r, .5, p.cy || .38, p.rx || .3, p.ry || .27, g1, g2, .3, p.puffs || 8); break; }
      case 'branchy': { ground(); ctx.lineCap = 'round';
        branch(ctx, .5, .96, -Math.PI / 2, p.len || .26, p.depth || 7, r, { color: trunk, thick: p.thick || .16, decay: .74, spread: p.spread || .55, kids: 2,
          leaf: p.leaves ? (x, y, d) => { if (d <= 2) { blob(ctx, x, y, .03 + r() * .03, .025 + r() * .02, r, .4, 10); ctx.fillStyle = rgba(r() < .5 ? g1 : g2, .9); ctx.fill(); if (p.bloom && r() < .5) dot(ctx, x, y, .012, rgba(p.bloom, .95)); } } : null });
        break; }
      case 'palm': { ground(); const top = [.55 + (p.lean || .08), .22]; taper(ctx, curvePts(.5, .96, .44, .5, top[0], top[1], 20), .06, .03, trunk);
        for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (i / 8 - .5) * 3.2 + (r() - .5) * .2, len = .3 + r() * .08, ex = top[0] + Math.cos(a) * len, ey = top[1] + Math.sin(a) * len * .7 + .12;
          const pts = curvePts(top[0], top[1], top[0] + Math.cos(a) * len * .6, top[1] + Math.sin(a) * len * .5 - .06, ex, ey, 16); taper(ctx, pts, .05, .006, i % 2 ? g1 : g2, .95);
          pts.forEach(([x, y], k) => { if (k % 2 || k < 3) return; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + .03, y + .05); stroke(ctx, g2, .006, .9); }); }
        if (p.coco) for (let i = 0; i < 3; i++) dot(ctx, top[0] - .02 + i * .025, top[1] + .03, .022, '#6b4a2b');
        break; }
      case 'willow': { ground(); taper(ctx, curvePts(.5, .96, .47, .6, .5, .32, 12), .09, .05, trunk); canopy(ctx, r, .5, .3, .3, .16, g1, g2, .2, 5);
        for (let i = 0; i < 46; i++) { const x = .22 + r() * .56, y = .28 + r() * .1; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + (r() - .5) * .05, y + .2, x + (r() - .5) * .06, y + .3 + r() * .25); stroke(ctx, r() < .5 ? g1 : g2, .006, .85); }
        break; }
      case 'tall': { ground(); taper(ctx, [[.5, .96], [.5, .7]], .04, .03, trunk); blob(ctx, .5, .45, p.rx || .1, .4, r, .15, 24); ctx.fillStyle = linGrad(ctx, .38, 0, .62, 0, [[0, g2], [.45, g1], [1, g2]]); ctx.fill(); break; }
      case 'birch': { ground(); for (let i = 0; i < 3; i++) { const x = .38 + i * .12, top = .15 + r() * .1; taper(ctx, [[x, .96], [x + (r() - .5) * .04, top]], .05 - i * .008, .02, '#f2efe6'); for (let k = 0; k < 9; k++) { const y = top + .08 + r() * (.86 - top); ctx.beginPath(); ctx.moveTo(x - .015, y); ctx.lineTo(x + .01, y + .005); stroke(ctx, '#2c2c2c', .008, .85); } } canopy(ctx, r, .5, .22, .28, .17, g1, g2, .35, 9); break; }
      case 'baobab': { ground(); poly(ctx, [[.36, .96], [.4, .45], [.6, .45], [.64, .96]]); ctx.fillStyle = linGrad(ctx, .36, 0, .64, 0, [[0, '#6d4b33'], [.5, '#a07656'], [1, '#5a3c28']]); ctx.fill(); ctx.lineCap = 'round';
        for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i / 6 - .5) * 2.2; branch(ctx, .5 + (i / 6 - .5) * .16, .46, a, .09, 3, r, { color: '#7a5539', thick: .2, decay: .7, spread: .6 }); }
        canopy(ctx, r, .5, .25, .34, .08, g1, g2, .4, 7); break; }
      case 'cactus': { const arm = (x, y, dir, h) => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dir * .1, y); ctx.lineTo(x + dir * .1, y - h); stroke(ctx, g2, .075); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dir * .1, y); ctx.lineTo(x + dir * .1, y - h); stroke(ctx, g1, .045); };
        ground(); arm(.5, .55, -1, .2); arm(.5, .45, 1, .18); ctx.beginPath(); ctx.moveTo(.5, .95); ctx.lineTo(.5, .2); stroke(ctx, g2, .13); ctx.beginPath(); ctx.moveTo(.5, .95); ctx.lineTo(.5, .2); stroke(ctx, g1, .08);
        for (let i = 0; i < 30; i++) dot(ctx, .45 + r() * .1, .22 + r() * .7, .003, '#fff8d8'); if (p.bloom) dot(ctx, .5, .17, .03, p.bloom); break; }
      case 'bush': canopy(ctx, r, .5, .66, .38, .24, g1, g2, .3, p.puffs || 11); if (p.berries) for (let i = 0; i < 20; i++) dot(ctx, .2 + r() * .6, .5 + r() * .3, .012, p.berries); break;
      case 'fern': for (let f = 0; f < 7; f++) { const a = -Math.PI / 2 + (f / 6 - .5) * 2.2, len = .38 + r() * .08, ex = .5 + Math.cos(a) * len, ey = .9 + Math.sin(a) * len;
          const pts = curvePts(.5, .9, .5 + Math.cos(a) * len * .6, .9 + Math.sin(a) * len * .4, ex, ey + .1, 18); taper(ctx, pts, .012, .003, g2);
          pts.forEach(([x, y], k) => { if (!k) return; const w = .055 * (1 - k / pts.length); for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + s * w * .6, y - .005, w * .6, .009, a + s * .9, 0, TAU); fill(ctx, g1, .95); } }); } break;
      case 'lolly': { taper(ctx, [[.5, .96], [.5, .5]], .04, .035, trunk); ctx.beginPath(); ctx.arc(.5, .34, .24, 0, TAU); ctx.fillStyle = radGrad(ctx, .5, .34, 0, .25, [[0, g1], [1, g2]], .42, .26); ctx.fill(); ctx.beginPath(); ctx.arc(.44, .27, .07, Math.PI, Math.PI * 1.6); stroke(ctx, '#ffffff', .02, .5); break; }
      case 'dead': { ground(); ctx.lineCap = 'round'; branch(ctx, .5, .96, -Math.PI / 2, .22, 6, r, { color: p.trunk || '#4a3a30', thick: .18, decay: .7, spread: .7, kids: 2, jitter: .6 }); break; }
      case 'bonsai': { poly(ctx, [[.3, .86], [.7, .86], [.64, .97], [.36, .97]]); fill(ctx, '#3d4a63'); taper(ctx, curvePts(.5, .86, .3, .6, .55, .45, 18), .07, .03, trunk); taper(ctx, curvePts(.45, .6, .65, .55, .76, .5, 10), .03, .012, trunk);
        canopy(ctx, r, .55, .38, .16, .07, g1, g2, .3, 5); canopy(ctx, r, .76, .46, .1, .05, g1, g2, .3, 4); canopy(ctx, r, .33, .5, .1, .05, g1, g2, .3, 4); break; }
      case 'sapling': { ctx.beginPath(); ctx.ellipse(.5, .9, .14, .03, 0, 0, TAU); fill(ctx, '#6b4a2b'); taper(ctx, curvePts(.5, .9, .52, .7, .5, .45, 10), .015, .008, '#4c8c3a');
        for (let i = 0; i < 5; i++) { const y = .72 - i * .06, s = i % 2 ? 1 : -1; ctx.beginPath(); ctx.ellipse(.5 + s * .06, y, .065, .025, s * .5, 0, TAU); fill(ctx, i % 2 ? g1 : g2); } break; }
      default: canopy(ctx, r, .5, .4, .3, .3, g1, g2);
    }
  },
  items: [
    ['Pine', { k: 'conifer', tiers: 6 }], ['Fir', { k: 'conifer', tiers: 4, w: .4, g1: '#4f9e6b', g2: '#1d4c34' }], ['Snowy Spruce', { k: 'conifer', tiers: 5, snow: true, g1: '#3f7f63', g2: '#173c2d' }],
    ['Oak', { k: 'round', puffs: 10 }], ['Maple Autumn', { k: 'round', g1: '#f4a43a', g2: '#b4381f', puffs: 9 }], ['Golden Birch', { k: 'birch', g1: '#ffe07a', g2: '#d39b2a' }],
    ['Birch Grove', { k: 'birch' }], ['Palm', { k: 'palm' }], ['Coconut Palm', { k: 'palm', lean: .16, coco: true, g1: '#8fd16a', g2: '#3e8a3a' }],
    ['Willow', { k: 'willow', g1: '#a8d672', g2: '#5e9a3e' }], ['Cypress', { k: 'tall', rx: .09, g1: '#4e8a52', g2: '#20452a' }], ['Poplar', { k: 'tall', rx: .13, g1: '#8bc760', g2: '#3e7a35' }],
    ['Baobab', { k: 'baobab', g1: '#86b45a', g2: '#4b7a33' }], ['Cherry Blossom Tree', { k: 'branchy', leaves: true, depth: 7, g1: '#ffc7dc', g2: '#f392b6', bloom: '#ffffff', trunk: '#5a3a35' }],
    ['Winter Tree', { k: 'branchy', depth: 8, trunk: '#3c3430' }], ['Leafy Branching Tree', { k: 'branchy', leaves: true, depth: 7, spread: .45 }],
    ['Cactus', { k: 'cactus', g1: '#7cc46a', g2: '#3c7d42' }], ['Flowering Cactus', { k: 'cactus', bloom: '#ff6f91', g1: '#91cf73', g2: '#4b8a49' }],
    ['Round Bush', { k: 'bush' }], ['Berry Bush', { k: 'bush', berries: '#d23a4a', g1: '#5f9e4e', g2: '#2b5a2d' }], ['Fern', { k: 'fern', g1: '#7fc96a', g2: '#3d7a3a' }],
    ['Lollipop Tree', { k: 'lolly', g1: '#9be15d', g2: '#3fa34d' }], ['Dead Tree', { k: 'dead' }], ['Bonsai', { k: 'bonsai' }], ['Sapling', { k: 'sapling', g1: '#93d36c', g2: '#5ba046' }],
  ],
};

// ---------------- FLOWERS ----------------
function petal(ctx, x, y, a, len, w, shape, c1, c2) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath();
  if (shape === 'round') ctx.ellipse(len / 2, 0, len / 2, w / 2, 0, 0, TAU);
  else if (shape === 'pointed') { ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * .5, -w, len, 0); ctx.quadraticCurveTo(len * .5, w, 0, 0); }
  else if (shape === 'heart') { ctx.moveTo(0, 0); ctx.bezierCurveTo(len * .3, -w, len * 1.1, -w * .9, len, -w * .1); ctx.lineTo(len * .85, 0); ctx.lineTo(len, w * .1); ctx.bezierCurveTo(len * 1.1, w * .9, len * .3, w, 0, 0); }
  else if (shape === 'fringe') { ctx.moveTo(0, 0); ctx.lineTo(len * .2, -w * .4); for (let i = 0; i <= 4; i++) ctx.lineTo(len * (.75 + (i % 2) * .25), -w * .5 + i * w / 4); ctx.lineTo(len * .2, w * .4); }
  else { ctx.moveTo(0, 0); ctx.bezierCurveTo(len * .4, -w * .7, len, -w * .5, len, 0); ctx.bezierCurveTo(len, w * .5, len * .4, w * .7, 0, 0); }
  ctx.fillStyle = linGrad(ctx, 0, 0, len, 0, [[0, c2], [1, c1]]); ctx.fill(); ctx.restore();
}
function flowerHead(ctx, r, x, y, o) {
  const layers = o.layers || 1;
  for (let L = 0; L < layers; L++) {
    const n = o.n || 8, s = 1 - L * .22, off = L * Math.PI / n;
    for (let i = 0; i < n; i++) petal(ctx, x, y, off + i / n * TAU + (r() - .5) * .08, o.len * s, o.w * s, o.shape, o.c1, o.c2 || o.c1);
  }
  if (o.center) { ctx.beginPath(); ctx.arc(x, y, o.cr || .06, 0, TAU); ctx.fillStyle = radGrad(ctx, x, y, 0, o.cr || .06, [[0, o.center], [1, o.center2 || o.center]]); ctx.fill();
    if (o.seeds) for (let i = 0; i < 60; i++) { const a = i * 2.39996, rr = Math.sqrt(i / 60) * (o.cr || .06) * .9; dot(ctx, x + Math.cos(a) * rr, y + Math.sin(a) * rr, .004, rgba('#3a2412', .8)); } }
}
const FLOWERS = {
  name: 'Flowers', icon: 'c-nature',
  draw(ctx, p, r) {
    const stem = (x0, y0, x1, y1, leaf = true) => { taper(ctx, curvePts(x0, y0, x0 + (r() - .5) * .1, (y0 + y1) / 2, x1, y1, 16), .02, .012, p.stem || '#4c8c3a'); if (leaf) { ctx.beginPath(); ctx.ellipse(x0 + .06, (y0 + y1) / 2 + .05, .07, .025, -.6, 0, TAU); fill(ctx, p.stem || '#5c9e45'); } };
    switch (p.k) {
      case 'head': flowerHead(ctx, r, .5, .5, p); break;
      case 'stem': stem(.5, .96, .5, .36); flowerHead(ctx, r, .5, .34, p); break;
      case 'tulip': stem(.5, .96, .5, .42); for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.ellipse(.5 + i * .07, .32, .085, .16, i * .25, 0, TAU); ctx.fillStyle = linGrad(ctx, 0, .16, 0, .48, [[0, p.c1], [1, p.c2]]); ctx.fill(); } break;
      case 'rose': { stem(.5, .96, .5, .45); for (let i = 18; i > 0; i--) { const a = i * 2.4, rr = .015 + i * .012; ctx.beginPath(); ctx.arc(.5 + Math.cos(a) * rr * .3, .38 + Math.sin(a) * rr * .3, rr, a, a + 2.6); stroke(ctx, mixc(p.c2, p.c1, i / 18), .03, 1); } break; }
      case 'bell': { taper(ctx, curvePts(.3, .95, .35, .2, .75, .2, 20), .015, .01, p.stem || '#4c8c3a'); for (let i = 0; i < 5; i++) { const t = .25 + i * .15, [x, y] = curvePts(.3, .95, .35, .2, .75, .2, 20)[Math.round(t * 20)]; ctx.beginPath(); ctx.moveTo(x - .04, y + .02); ctx.quadraticCurveTo(x, y - .05, x + .04, y + .02); ctx.lineTo(x + .05, y + .09); ctx.quadraticCurveTo(x, y + .06, x - .05, y + .09); ctx.closePath(); ctx.fillStyle = linGrad(ctx, 0, y - .04, 0, y + .09, [[0, p.c2], [1, p.c1]]); ctx.fill(); } break; }
      case 'spike': { stem(.5, .96, .5, .2, false); for (let i = 0; i < 26; i++) { const t = i / 26, y = .2 + t * .5, s = i % 2 ? 1 : -1; ctx.beginPath(); ctx.ellipse(.5 + s * .025, y, .028 * (1 - t * .3), .018, s * .5, 0, TAU); fill(ctx, mixc(p.c1, p.c2, t)); } break; }
      case 'puff': { stem(.5, .96, .5, .45, false); for (let i = 0; i < 70; i++) { const a = r() * TAU, len = .2 + r() * .04; ctx.beginPath(); ctx.moveTo(.5, .42); ctx.lineTo(.5 + Math.cos(a) * len, .42 + Math.sin(a) * len); stroke(ctx, '#ffffff', .003, .7); dot(ctx, .5 + Math.cos(a) * len, .42 + Math.sin(a) * len, .008, rgba('#ffffff', .9)); } dot(ctx, .5, .42, .025, '#c9b98a'); break; }
      case 'cluster': for (let i = 0; i < (p.count || 7); i++) flowerHead(ctx, r, .2 + r() * .6, .2 + r() * .6, { ...p, len: p.len * (.7 + r() * .5), w: p.w * (.7 + r() * .5) }); break;
      case 'lotus': { ctx.beginPath(); ctx.ellipse(.5, .78, .38, .07, 0, 0, TAU); fill(ctx, '#3f8f5a', .9); for (let L = 0; L < 3; L++) for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i / 4 - .5) * (1.8 - L * .4); petal(ctx, .5, .72, a, .3 - L * .06, .13, 'pointed', L ? p.c1 : p.c2, '#ffffff'); } break; }
      case 'bud': stem(.5, .96, .5, .45); ctx.beginPath(); ctx.ellipse(.5, .36, .06, .11, 0, 0, TAU); ctx.fillStyle = linGrad(ctx, 0, .25, 0, .47, [[0, p.c1], [1, p.c2]]); ctx.fill(); for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(.5 + s * .035, .42, .03, .07, s * .4, 0, TAU); fill(ctx, '#5c9e45'); } break;
      case 'sprig': { taper(ctx, curvePts(.4, .96, .45, .5, .6, .1, 20), .012, .006, p.stem || '#4c8c3a'); curvePts(.4, .96, .45, .5, .6, .1, 20).forEach(([x, y], i) => { if (i % 3) return; flowerHead(ctx, r, x + (i % 2 ? .05 : -.05), y, { n: 5, len: .035, w: .03, shape: 'round', c1: p.c1, c2: p.c2, center: '#ffe27a', cr: .01 }); }); break; }
      default: flowerHead(ctx, r, .5, .5, p);
    }
  },
  items: [
    ['Daisy', { k: 'head', n: 18, len: .33, w: .07, shape: 'round', c1: '#ffffff', c2: '#e7e7f0', center: '#ffcc33', center2: '#e08a1e', cr: .08 }],
    ['Sunflower', { k: 'head', n: 22, layers: 2, len: .26, w: .08, shape: 'pointed', c1: '#ffd23a', c2: '#e98b14', center: '#6b3d17', center2: '#2f1a0b', cr: .16, seeds: true }],
    ['Rose', { k: 'rose', c1: '#ff5c7a', c2: '#8f1631' }], ['Tulip', { k: 'tulip', c1: '#ff7a59', c2: '#d4243c' }],
    ['Lotus', { k: 'lotus', c1: '#ffc4dc', c2: '#ef7fb0' }], ['Cherry Blossom', { k: 'head', n: 5, len: .3, w: .26, shape: 'heart', c1: '#ffd9e6', c2: '#ff9fc0', center: '#d65a85', cr: .05 }],
    ['Hibiscus', { k: 'head', n: 5, len: .36, w: .3, shape: 'wide', c1: '#ff4d6d', c2: '#a3123a', center: '#ffe066', cr: .03 }],
    ['Lavender', { k: 'spike', c1: '#b9a3ff', c2: '#6e4fc9' }], ['Poppy', { k: 'stem', n: 4, len: .22, w: .24, shape: 'wide', c1: '#ff3b2f', c2: '#a8120f', center: '#1d1d1d', cr: .045 }],
    ['Orchid', { k: 'head', n: 5, len: .3, w: .2, shape: 'wide', c1: '#f3d0ff', c2: '#b056d6', center: '#ffef9a', cr: .05 }], ['Dandelion Puff', { k: 'puff' }],
    ['Marigold', { k: 'head', n: 14, layers: 3, len: .28, w: .1, shape: 'fringe', c1: '#ffb12b', c2: '#e2560f', center: '#b04a0b', cr: .05 }],
    ['Forget-me-nots', { k: 'cluster', count: 9, n: 5, len: .06, w: .06, shape: 'round', c1: '#8ec5ff', c2: '#4c86e0', center: '#ffe066', cr: .015 }],
    ['Carnation', { k: 'head', n: 16, layers: 3, len: .27, w: .12, shape: 'fringe', c1: '#ff9ec4', c2: '#e04986', center: '#c22f6d', cr: .03 }],
    ['Iris', { k: 'head', n: 6, len: .34, w: .14, shape: 'pointed', c1: '#a58bff', c2: '#3f2a9e', center: '#ffd23a', cr: .03 }],
    ['Bluebells', { k: 'bell', c1: '#7d8cff', c2: '#3e48b8' }], ['Jasmine', { k: 'cluster', count: 6, n: 5, len: .1, w: .06, shape: 'pointed', c1: '#ffffff', c2: '#f4f0d8', center: '#f7e27a', cr: .015 }],
    ['Chrysanthemum', { k: 'head', n: 26, layers: 3, len: .33, w: .045, shape: 'pointed', c1: '#ffe7a8', c2: '#f2a93b', center: '#c97a1b', cr: .04 }],
    ['Star Flower', { k: 'head', n: 5, len: .34, w: .12, shape: 'pointed', c1: '#ffffff', c2: '#7fd1ff', center: '#2f7fd1', cr: .05 }],
    ['Wildflower Sprig', { k: 'sprig', c1: '#ffd0f0', c2: '#d66fc1' }], ['Cosmos', { k: 'stem', n: 8, len: .22, w: .11, shape: 'fringe', c1: '#ff9ad5', c2: '#d13d97', center: '#ffcc33', cr: .04 }],
    ['Peony', { k: 'head', n: 12, layers: 4, len: .34, w: .22, shape: 'round', c1: '#ffd1dc', c2: '#e86f93', center: '#ffe3a3', cr: .03 }],
    ['Morning Glory', { k: 'head', n: 5, len: .34, w: .36, shape: 'wide', c1: '#7fa8ff', c2: '#ffffff', center: '#ffffff', center2: '#ffe48a', cr: .07 }],
    ['Rose Bud', { k: 'bud', c1: '#ff8fa8', c2: '#c4204a' }], ['Violet Trio', { k: 'cluster', count: 3, n: 5, len: .16, w: .14, shape: 'heart', c1: '#b48cff', c2: '#5c2fb0', center: '#ffe066', cr: .02 }],
  ],
};

// ---------------- FIRE ----------------
function flame(ctx, r, x, y, w, h, cols, lean = 0, a = 1) {
  const lick = (r() - .5) * .3;
  ctx.beginPath(); ctx.moveTo(x - w, y);
  ctx.bezierCurveTo(x - w * 1.1, y - h * .45, x - w * .2 + lean * h, y - h * .6, x + lean * h + lick * w, y - h);
  ctx.bezierCurveTo(x + w * .5 + lean * h, y - h * .55, x + w * 1.15, y - h * .4, x + w, y);
  ctx.quadraticCurveTo(x, y + w * .55, x - w, y); ctx.closePath();
  ctx.fillStyle = linGrad(ctx, 0, y - h, 0, y + w * .4, cols.map((c, i) => [i / (cols.length - 1), c, a])); ctx.fill();
}
const FIRE = {
  name: 'Fire', icon: 'c-effect',
  draw(ctx, p, r) {
    const pal = p.pal || ['#fff3b0', '#ffb43b', '#ff5a1f', '#b3150b'];
    const embers = (n, y0 = .2, spread = .6) => { for (let i = 0; i < n; i++) { const x = .5 + (r() - .5) * spread, y = y0 + r() * .45; glow(ctx, x, y, .015 + r() * .02, pal[1], .8); dot(ctx, x, y, .004 + r() * .004, rgba(pal[0], 1)); } };
    switch (p.k) {
      case 'flame': glow(ctx, .5, .6, .42, pal[2], .25); for (let i = 0; i < (p.tongues || 3); i++) flame(ctx, r, .5 + (i - (p.tongues || 3) / 2 + .5) * .08, .88, .2 - i * .03, .72 - i * .1, pal, (r() - .5) * .3); flame(ctx, r, .5, .88, .09, .38, ['#ffffff', pal[0], pal[1]]); break;
      case 'campfire': { glow(ctx, .5, .65, .45, pal[1], .3); for (const s of [-1, 1]) { ctx.save(); ctx.translate(.5, .86); ctx.rotate(s * .35); ctx.beginPath(); ctx.roundRect?.(-.3, -.035, .6, .07, .03); if (!ctx.roundRect) ctx.rect(-.3, -.035, .6, .07); ctx.fillStyle = linGrad(ctx, 0, -.04, 0, .04, [[0, '#8a5a3a'], [1, '#3e2414']]); ctx.fill(); ctx.restore(); }
        for (let i = 0; i < 5; i++) flame(ctx, r, .5 + (i - 2) * .06, .84, .12, .45 + r() * .2, pal, (r() - .5) * .4); flame(ctx, r, .5, .84, .07, .25, ['#ffffff', pal[0], pal[1]]); embers(18, .15); break; }
      case 'torch': { poly(ctx, [[.46, .95], [.54, .95], [.57, .55], [.43, .55]]); fill(ctx, '#5a3a24'); ctx.fillRect(.41, .52, .18, .05); ctx.fillStyle = '#7d7d86'; ctx.fillRect(.41, .52, .18, .05); flame(ctx, r, .5, .53, .1, .42, pal, .05); flame(ctx, r, .5, .53, .05, .22, ['#ffffff', pal[0], pal[1]]); glow(ctx, .5, .35, .3, pal[1], .3); break; }
      case 'candle': { ctx.fillStyle = linGrad(ctx, .4, 0, .6, 0, [[0, '#e8dcc8'], [.5, '#fffaf0'], [1, '#d8c8ae']]); ctx.fillRect(.42, .5, .16, .45); ctx.beginPath(); ctx.moveTo(.5, .5); ctx.lineTo(.5, .45); stroke(ctx, '#222222', .008); glow(ctx, .5, .36, .26, '#ffcf6b', .35); flame(ctx, r, .5, .46, .035, .17, ['#ffffff', '#fff1a8', '#ff9b2e']); break; }
      case 'ball': glow(ctx, .5, .5, .45, pal[2], .5); for (let i = 0; i < 14; i++) { const a = r() * TAU; flame(ctx, r, .5 + Math.cos(a) * .1, .5 + Math.sin(a) * .1, .08, .28, pal, Math.cos(a) * .4); } glow(ctx, .5, .5, .18, '#ffffff', .9, .3); break;
      case 'embers': embers(p.n || 40, .1, .8); break;
      case 'wall': for (let i = 0; i < 14; i++) flame(ctx, r, .05 + i * .07, .92, .07, .35 + r() * .45, pal, (r() - .5) * .3, .9); break;
      case 'ring': for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, x = .5 + Math.cos(a) * .32, y = .5 + Math.sin(a) * .32; ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2); flame(ctx, r, 0, 0, .05, .16 + r() * .08, pal, 0); ctx.restore(); } break;
      case 'burst': { for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; ctx.save(); ctx.translate(.5, .5); ctx.rotate(a); flame(ctx, r, 0, 0, .08, .35 + r() * .1, pal, 0); ctx.restore(); } glow(ctx, .5, .5, .2, '#ffffff', .95, .2); break; }
      case 'tornado': for (let i = 0; i < 24; i++) { const t = i / 24, y = .92 - t * .82, w = .04 + t * .28; ctx.beginPath(); ctx.ellipse(.5 + Math.sin(t * 7) * .05, y, w, .03 + t * .02, 0, 0, TAU); stroke(ctx, pal[Math.min(3, Math.floor(r() * 4))], .02, .75); } break;
      case 'log': { ctx.save(); ctx.translate(.5, .8); ctx.rotate(-.08); ctx.fillStyle = linGrad(ctx, 0, -.06, 0, .06, [[0, '#6e4428'], [1, '#2a170c']]); ctx.fillRect(-.36, -.06, .72, .12); ctx.beginPath(); ctx.ellipse(.36, 0, .03, .06, 0, 0, TAU); fill(ctx, '#c9a074'); ctx.restore(); for (let i = 0; i < 7; i++) flame(ctx, r, .2 + i * .1, .76, .06, .2 + r() * .25, pal, (r() - .5) * .3); embers(10, .3); break; }
      case 'lava': blob(ctx, .5, .55, .36, .3, r, .3, 24); ctx.fillStyle = radGrad(ctx, .5, .55, 0, .42, [[0, '#fff1a1'], [.4, '#ff8a1f'], [.8, '#c0260f'], [1, '#3a0d06']]); ctx.fill(); for (let i = 0; i < 9; i++) { blob(ctx, .3 + r() * .4, .35 + r() * .4, .04, .03, r, .4, 12); fill(ctx, '#3a0d06', .7); } break;
      case 'sparks': for (let i = 0; i < 60; i++) { const a = -Math.PI / 2 + (r() - .5) * 2.4, len = .05 + r() * .12, x = .5 + Math.cos(a) * r() * .4, y = .85 + Math.sin(a) * r() * .7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(a) * len, y - Math.sin(a) * len); stroke(ctx, pal[r() < .5 ? 0 : 1], .006, .9); } break;
      case 'match': { ctx.beginPath(); ctx.moveTo(.3, .92); ctx.lineTo(.48, .55); stroke(ctx, '#e8c88e', .03); dot(ctx, .49, .53, .03, '#9c2a1c'); flame(ctx, r, .5, .53, .05, .22, ['#ffffff', '#ffe082', '#ff8c1a'], .1); break; }
      case 'stream': for (let i = 0; i < 30; i++) { const t = i / 30, x = .08 + t * .84, y = .7 - Math.sin(t * Math.PI) * .25 + (r() - .5) * .04; glow(ctx, x, y, .04 + t * .1, pal[Math.min(3, Math.floor(t * 4))], .55); } break;
      case 'coal': for (let i = 0; i < 9; i++) { const x = .2 + r() * .6, y = .6 + r() * .25, s = .06 + r() * .05; blob(ctx, x, y, s, s * .7, r, .3, 12); ctx.fillStyle = radGrad(ctx, x, y, 0, s, [[0, '#ff6a1f'], [.6, '#5a1a0c'], [1, '#1a0b07']]); ctx.fill(); } glow(ctx, .5, .7, .35, '#ff4a12', .25); break;
      case 'feather': { ctx.save(); ctx.translate(.5, .5); ctx.rotate(-.5); taper(ctx, curvePts(0, .4, .05, 0, 0, -.42, 18), .015, .004, pal[0]); for (let i = 0; i < 26; i++) { const t = i / 26, y = .38 - t * .78, len = .22 * Math.sin(t * Math.PI) + .03; for (const s of [-1, 1]) flame(ctx, r, s * .01, y, .015, len, pal, s * .9); } ctx.restore(); break; }
      default: flame(ctx, r, .5, .9, .2, .7, pal);
    }
  },
  items: [
    ['Flame', { k: 'flame', tongues: 3 }], ['Tall Flame', { k: 'flame', tongues: 2, pal: ['#fff7cc', '#ffcf4a', '#ff7b1c', '#c8270e'] }], ['Campfire', { k: 'campfire' }], ['Torch', { k: 'torch' }],
    ['Candle', { k: 'candle' }], ['Fireball', { k: 'ball' }], ['Embers', { k: 'embers', n: 46 }], ['Fire Wall', { k: 'wall' }],
    ['Blue Gas Flame', { k: 'flame', tongues: 3, pal: ['#e8fbff', '#7fd8ff', '#2f6dff', '#1c1fa8'] }], ['Magic Fire', { k: 'flame', tongues: 4, pal: ['#ffe8ff', '#e48bff', '#9b3bff', '#3e1196'] }],
    ['Green Witchfire', { k: 'flame', tongues: 3, pal: ['#f2ffe0', '#a8ff6b', '#33c24a', '#0b5a2a'] }], ['Fire Ring', { k: 'ring' }], ['Explosion Flare', { k: 'burst' }], ['Fire Tornado', { k: 'tornado' }],
    ['Burning Log', { k: 'log' }], ['Lava Blob', { k: 'lava' }], ['Spark Shower', { k: 'sparks' }], ['Match', { k: 'match' }], ['Dragon Breath', { k: 'stream' }],
    ['Smoldering Coals', { k: 'coal' }], ['Phoenix Feather', { k: 'feather', pal: ['#fff2b8', '#ffb43b', '#ff4b1f', '#9e0f2a'] }], ['Cold Ember Field', { k: 'embers', n: 30, pal: ['#e6f6ff', '#8fc8ff', '#3d7fe0', '#1a3a8f'] }],
    ['Inferno', { k: 'wall', pal: ['#fffbe0', '#ffc23b', '#ff4b12', '#7a0606'] }], ['Golden Fireball', { k: 'ball', pal: ['#fffbe8', '#ffe27a', '#ffb12b', '#c26a0b'] }], ['Spirit Flame', { k: 'flame', tongues: 5, pal: ['#ffffff', '#c9f4ff', '#71b8ff', '#3346c9'] }],
  ],
};

// ---------------- SMOKE ----------------
const SMOKE = {
  name: 'Smoke', icon: 'c-effect',
  draw(ctx, p, r) {
    const c = p.c || '#9ea3ab', c2 = p.c2 || '#5b6068';
    const puff = (x, y, s, a = .5) => { const g = ctx.createRadialGradient(x - s * .2, y - s * .25, 0, x, y, s); g.addColorStop(0, rgba(mixc(c, '#ffffff', .4), a)); g.addColorStop(.6, rgba(c, a * .8)); g.addColorStop(1, rgba(c2, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill(); };
    switch (p.k) {
      case 'puff': for (let i = 0; i < (p.n || 14); i++) puff(.5 + (r() - .5) * .35, .5 + (r() - .5) * .3, .12 + r() * .12, p.a || .5); break;
      case 'plume': for (let i = 0; i < 34; i++) { const t = i / 34, x = .5 + Math.sin(t * (p.wave || 5)) * .1 * t + (r() - .5) * .04 * t + (p.drift || 0) * t, y = .95 - t * .85; puff(x, y, .04 + t * .16, (p.a || .55) * (1 - t * .6)); } break;
      case 'wisp': for (let k = 0; k < (p.n || 4); k++) { const pts = []; let x = .3 + r() * .4, y = .95; for (let i = 0; i < 24; i++) { x += Math.sin(i * .5 + k) * .02 + (r() - .5) * .01; y -= .035; pts.push([x, y]); } taper(ctx, pts, .01, .05, c, .35); } break;
      case 'ring': for (let i = 0; i < 60; i++) { const a = i / 60 * TAU; puff(.5 + Math.cos(a) * .27, .5 + Math.sin(a) * .12, .07 + r() * .03, .4); } break;
      case 'chimney': { ctx.fillStyle = '#8a4a3a'; ctx.fillRect(.18, .72, .14, .26); ctx.fillStyle = '#6a382c'; ctx.fillRect(.16, .7, .18, .04); for (let i = 0; i < 26; i++) { const t = i / 26; puff(.25 + t * .5 + Math.sin(t * 6) * .04, .68 - t * .5, .03 + t * .13, .55 * (1 - t * .5)); } break; }
      case 'dust': for (let i = 0; i < 40; i++) { const x = .1 + r() * .8, y = .6 + r() * .3 - Math.abs(x - .5) * .2; puff(x, y, .05 + r() * .1, .45); } for (let i = 0; i < 40; i++) dot(ctx, r(), .5 + r() * .45, .004 + r() * .006, rgba(c2, .8)); break;
      case 'steam': for (let k = 0; k < 3; k++) { ctx.beginPath(); const x0 = .35 + k * .15; for (let i = 0; i <= 30; i++) { const t = i / 30, x = x0 + Math.sin(t * 10 + k) * .04 * (1 - t * .3), y = .9 - t * .75; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } stroke(ctx, c, .03, .35); } break;
      case 'trail': for (let i = 0; i < 40; i++) { const t = i / 40, x = .08 + t * .84, y = .7 - t * .4 + Math.sin(t * 8) * .03; puff(x, y, .02 + t * .1, .5 * (1 - t * .5)); } break;
      case 'column': for (let i = 0; i < 40; i++) { const t = i / 40, x = .5 + (r() - .5) * .12 * (1 + t * 2), y = .97 - t * .9; puff(x, y, .08 + t * .1, .7); } break;
      case 'swirl': for (let i = 0; i < 80; i++) { const t = i / 80, a = t * TAU * 2.5, rr = .05 + t * .32; puff(.5 + Math.cos(a) * rr, .5 + Math.sin(a) * rr * .7, .03 + t * .05, .35); } break;
      case 'layer': for (let i = 0; i < 30; i++) puff(r(), .5 + (r() - .5) * .18, .1 + r() * .1, .3); break;
      case 'bomb': { for (let i = 0; i < 22; i++) { const a = r() * TAU, d = r() * .3; puff(.5 + Math.cos(a) * d, .55 + Math.sin(a) * d * .8, .1 + r() * .12, .6); } break; }
      case 'mushroom': { for (let i = 0; i < 20; i++) puff(.5 + (r() - .5) * .08, .95 - i * .025, .07, .6); for (let i = 0; i < 26; i++) { const a = r() * TAU; puff(.5 + Math.cos(a) * .2 * r(), .32 + Math.sin(a) * .12 * r(), .12 + r() * .08, .65); } break; }
      case 'sand': for (let i = 0; i < 50; i++) puff(.05 + r() * .9, .3 + r() * .5, .08 + r() * .12, .35); for (let i = 0; i < 160; i++) dot(ctx, r(), .2 + r() * .7, .002 + r() * .004, rgba(c2, .7)); break;
      case 'cauldron': { ctx.beginPath(); ctx.ellipse(.5, .78, .26, .18, 0, 0, Math.PI); ctx.lineTo(.24, .7); ctx.ellipse(.5, .7, .26, .05, 0, Math.PI, 0); fill(ctx, '#2a2a33'); ctx.beginPath(); ctx.ellipse(.5, .7, .24, .045, 0, 0, TAU); fill(ctx, '#7dff8f', .9); for (let i = 0; i < 20; i++) puff(.5 + (r() - .5) * .2, .62 - i * .03, .05 + i * .006, .4); break; }
      default: puff(.5, .5, .3);
    }
  },
  items: [
    ['Smoke Puff', { k: 'puff' }], ['Smoke Plume', { k: 'plume' }], ['Drifting Plume', { k: 'plume', drift: .25, wave: 3 }], ['Wisps', { k: 'wisp', n: 4 }],
    ['Smoke Ring', { k: 'ring' }], ['Chimney Smoke', { k: 'chimney', c: '#c4c7cc' }], ['Dust Cloud', { k: 'dust', c: '#cdb48d', c2: '#8a7150' }], ['Steam', { k: 'steam', c: '#ffffff' }],
    ['Smoke Trail', { k: 'trail' }], ['Black Smoke Column', { k: 'column', c: '#55585e', c2: '#1d1e22' }], ['Smoke Swirl', { k: 'swirl' }], ['Ground Mist', { k: 'layer', c: '#e6ebf2' }],
    ['Smoke Bomb', { k: 'bomb', c: '#b8bcc4' }], ['Pink Smoke', { k: 'bomb', c: '#ff9ccf', c2: '#c4447f' }], ['Teal Smoke', { k: 'plume', c: '#7ee6d9', c2: '#1f7f7a' }], ['Mushroom Cloud', { k: 'mushroom', c: '#c9b9a6', c2: '#6f5e4c' }],
    ['Sandstorm', { k: 'sand', c: '#e0bf8a', c2: '#9a7442' }], ['Cauldron Steam', { k: 'cauldron', c: '#c8ffd0', c2: '#4fae63' }], ['Incense Wisps', { k: 'wisp', n: 2, c: '#d8d8e8' }], ['Ash Cloud', { k: 'puff', n: 20, c: '#7b7b80', c2: '#2c2c30', a: .7 }],
    ['Soft Haze', { k: 'puff', n: 8, a: .25, c: '#dfe4ec' }], ['Violet Smoke', { k: 'swirl', c: '#c8a6ff', c2: '#5b2fa8' }], ['Golden Dust', { k: 'dust', c: '#ffe2a0', c2: '#c48a2a' }], ['Vapor Curl', { k: 'steam', c: '#cfe9ff' }],
    ['Volcanic Smoke', { k: 'column', c: '#8d7a70', c2: '#3a2c26' }],
  ],
};

// ---------------- MOUNTAINS ----------------
function ridge(r, x0, x1, y, amp, n = 9, sharp = .5) { const pts = [[x0, 1]]; for (let i = 0; i <= n; i++) { const t = i / n; pts.push([lerp(x0, x1, t), y - Math.sin(t * Math.PI) * amp * (.6 + r() * .4) - (i % 2 ? amp * sharp * r() : 0)]); } pts.push([x1, 1]); return pts; }
const MOUNTAINS = {
  name: 'Mountains', icon: 'c-nature',
  draw(ctx, p, r) {
    const c1 = p.c1 || '#8a97ad', c2 = p.c2 || '#45506a', snow = p.snow;
    const peak = (x, y, w, h, a = 1, cA = c1, cB = c2) => {
      poly(ctx, [[x - w, y], [x - w * .3, y - h * .55], [x, y - h], [x + w * .25, y - h * .6], [x + w, y]]); ctx.fillStyle = linGrad(ctx, x - w, 0, x + w, 0, [[0, cA, a], [.5, cA, a], [.52, cB, a], [1, cB, a]]); ctx.fill();
      if (snow) { poly(ctx, [[x - w * .3, y - h * .58], [x, y - h], [x + w * .25, y - h * .62], [x + w * .1, y - h * .54], [x - w * .05, y - h * .62], [x - w * .15, y - h * .53]]); fill(ctx, snow, a); }
    };
    switch (p.k) {
      case 'peak': peak(.5, .92, .42, .78); break;
      case 'range': peak(.28, .92, .28, .5); peak(.72, .92, .3, .62); peak(.5, .92, .3, .78); break;
      case 'layers': for (let i = 0; i < (p.n || 4); i++) { poly(ctx, ridge(r, 0, 1, .45 + i * .14, .25 - i * .03, 10, .4)); fill(ctx, mixc(p.far || '#c8d3e6', p.near || '#2e3a52', i / ((p.n || 4) - 1))); } break;
      case 'volcano': { poly(ctx, [[.05, .95], [.4, .32], [.6, .32], [.95, .95]]); ctx.fillStyle = linGrad(ctx, 0, .3, 0, .95, [[0, '#6b5a52'], [1, '#2e2420']]); ctx.fill(); ctx.beginPath(); ctx.ellipse(.5, .32, .1, .025, 0, 0, TAU); fill(ctx, '#ff6a1f');
        for (let i = 0; i < 4; i++) taper(ctx, curvePts(.47 + i * .02, .33, .45 + (r() - .5) * .2, .6, .4 + r() * .2, .8, 12), .025, .008, '#ff7b22', .9);
        for (let i = 0; i < 14; i++) glow(ctx, .5 + (r() - .5) * .25, .25 - r() * .2, .06 + r() * .05, '#7a7470', .6); break; }
      case 'mesa': poly(ctx, [[.08, .92], [.2, .45], [.8, .45], [.92, .92]]); ctx.fillStyle = linGrad(ctx, 0, .45, 0, .92, [[0, '#e0915a'], [.3, '#c46a3a'], [.6, '#d98a52'], [1, '#8e4426']]); ctx.fill(); for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(.18, .55 + i * .09); ctx.lineTo(.82, .55 + i * .09); stroke(ctx, '#8e4426', .006, .5); } break;
      case 'hills': for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(0, 1); ctx.bezierCurveTo(.2, .5 + i * .12, .5, .45 + i * .12, 1, .65 + i * .1); ctx.lineTo(1, 1); ctx.closePath(); fill(ctx, mixc(p.c1 || '#a8d67a', p.c2 || '#3c7a3a', i / 2)); } break;
      case 'alps': for (let i = 0; i < 5; i++) peak(.12 + i * .19, .92, .14, .5 + r() * .35); break;
      case 'cliff': poly(ctx, [[.2, 1], [.25, .2], [.4, .1], [.5, .25], [.55, .15], [.75, .3], [.8, 1]]); ctx.fillStyle = linGrad(ctx, .2, 0, .8, 0, [[0, c2], [.4, c1], [1, c2]]); ctx.fill(); for (let i = 0; i < 12; i++) { ctx.beginPath(); const x = .3 + r() * .4, y = .3 + r() * .6; ctx.moveTo(x, y); ctx.lineTo(x + (r() - .5) * .06, y + .08); stroke(ctx, c2, .006, .8); } break;
      case 'iceberg': { ctx.fillStyle = linGrad(ctx, 0, .2, 0, .6, [[0, '#ffffff'], [1, '#bfe6ff']]); poly(ctx, [[.2, .6], [.35, .3], [.45, .38], [.55, .18], [.72, .4], [.82, .6]]); ctx.fill(); poly(ctx, [[.2, .6], [.82, .6], [.7, .92], [.3, .95]]); fill(ctx, '#5fb6e6', .55); ctx.beginPath(); ctx.moveTo(0, .6); ctx.lineTo(1, .6); stroke(ctx, '#2f7fd1', .006, .6); break; }
      case 'dunes': for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, 1); ctx.bezierCurveTo(.3, .55 + i * .1, .55, .52 + i * .1, 1, .72 + i * .07); ctx.lineTo(1, 1); ctx.closePath(); fill(ctx, mixc('#f6d79a', '#c78a45', i / 3)); } break;
      case 'crag': for (let i = 0; i < 6; i++) { const x = .2 + r() * .6, s = .08 + r() * .14; poly(ctx, [[x - s, .92], [x - s * .4, .92 - s * 1.6], [x + s * .3, .92 - s * 2], [x + s, .92]]); ctx.fillStyle = linGrad(ctx, x - s, 0, x + s, 0, [[0, c1], [1, c2]]); ctx.fill(); } break;
      case 'twin': peak(.33, .92, .3, .7); peak(.67, .92, .3, .7); break;
      case 'forest': { peak(.5, .82, .42, .65); for (let i = 0; i < 22; i++) { const x = .08 + i * .04, y = .9 - Math.abs(x - .5) * .1 + r() * .03; poly(ctx, [[x - .025, y], [x, y - .09 - r() * .04], [x + .025, y]]); fill(ctx, i % 2 ? '#2f6b45' : '#1e4d33'); } break; }
      case 'canyon': poly(ctx, [[0, .2], [.25, .25], [.35, 1], [0, 1]]); fill(ctx, '#c4673a'); poly(ctx, [[1, .25], [.72, .3], [.62, 1], [1, 1]]); fill(ctx, '#9e4a2a'); taper(ctx, curvePts(.5, .5, .45, .75, .5, 1, 12), .01, .12, '#5fb0e6', .9); break;
      case 'boulder': for (let i = 0; i < (p.n || 4); i++) { const x = .25 + i * .5 / (p.n || 4) + r() * .1, s = .12 + r() * .12; blob(ctx, x, .9 - s * .6, s, s * .75, r, .2, 16); ctx.fillStyle = radGrad(ctx, x, .9 - s * .6, 0, s, [[0, c1], [1, c2]], x - s * .3, .9 - s); ctx.fill(); } break;
      case 'arch': { ctx.beginPath(); ctx.moveTo(.1, .95); ctx.lineTo(.18, .3); ctx.quadraticCurveTo(.5, .05, .82, .3); ctx.lineTo(.9, .95); ctx.lineTo(.7, .95); ctx.lineTo(.68, .5); ctx.quadraticCurveTo(.5, .3, .32, .5); ctx.lineTo(.3, .95); ctx.closePath(); ctx.fillStyle = linGrad(ctx, 0, .1, 0, .95, [[0, '#e3965f'], [1, '#9c4a28']]); ctx.fill(); break; }
      case 'reflect': peak(.5, .55, .42, .45); ctx.save(); ctx.translate(0, 1.1); ctx.scale(1, -1); peak(.5, .55, .42, .45, .4); ctx.restore(); ctx.beginPath(); ctx.moveTo(0, .55); ctx.lineTo(1, .55); stroke(ctx, '#ffffff', .004, .6); break;
      case 'misty': for (let i = 0; i < 4; i++) { poly(ctx, ridge(r, 0, 1, .5 + i * .13, .3 - i * .05, 8, .6)); fill(ctx, mixc('#dfe6ef', '#5d6f86', i / 3)); ctx.fillStyle = linGrad(ctx, 0, .45 + i * .13, 0, .6 + i * .13, [[0, '#ffffff', 0], [1, '#ffffff', .6]]); ctx.fillRect(0, .4 + i * .13, 1, .2); } break;
      case 'hoodoo': for (let i = 0; i < 5; i++) { const x = .15 + i * .17, h = .4 + r() * .35; ctx.fillStyle = linGrad(ctx, 0, .95 - h, 0, .95, [[0, '#e0915a'], [1, '#a5532f']]); ctx.beginPath(); ctx.moveTo(x - .05, .95); ctx.quadraticCurveTo(x - .02, .95 - h * .5, x - .035, .95 - h); ctx.lineTo(x + .035, .95 - h); ctx.quadraticCurveTo(x + .02, .95 - h * .5, x + .05, .95); ctx.fill(); dot(ctx, x, .95 - h, .045, '#6b4a3a'); } break;
      case 'glacier': poly(ctx, [[0, .3], [.3, .35], [.55, .5], [.75, .75], [1, .85], [1, 1], [0, 1]]); ctx.fillStyle = linGrad(ctx, 0, .3, 0, 1, [[0, '#ffffff'], [1, '#9fd2f0']]); ctx.fill(); for (let i = 0; i < 10; i++) { ctx.beginPath(); const x = r(), y = .45 + r() * .5; ctx.moveTo(x, y); ctx.lineTo(x + .08, y + .04); stroke(ctx, '#6fb3e0', .005, .8); } break;
      default: peak(.5, .92, .4, .7);
    }
  },
  items: [
    ['Snowy Peak', { k: 'peak', snow: '#ffffff' }], ['Rocky Peak', { k: 'peak', c1: '#9a8f86', c2: '#5a514b' }], ['Mountain Range', { k: 'range', snow: '#f4f8ff' }], ['Layered Ridges', { k: 'layers', n: 4 }],
    ['Sunset Ridges', { k: 'layers', n: 5, far: '#ffd0a6', near: '#4a2a4f' }], ['Volcano', { k: 'volcano' }], ['Mesa', { k: 'mesa' }], ['Rolling Hills', { k: 'hills' }], ['Alpine Spikes', { k: 'alps', snow: '#ffffff', c1: '#8796b0', c2: '#3c4862' }],
    ['Cliff Face', { k: 'cliff' }], ['Iceberg', { k: 'iceberg' }], ['Sand Dunes', { k: 'dunes' }], ['Rocky Crag', { k: 'crag', c1: '#8b8f98', c2: '#4b4f58' }], ['Twin Peaks', { k: 'twin', snow: '#ffffff', c1: '#7f8fb0', c2: '#3a466a' }],
    ['Forested Mountain', { k: 'forest', c1: '#6f8a7a', c2: '#3c5246' }], ['Canyon', { k: 'canyon' }], ['Boulders', { k: 'boulder', n: 4, c1: '#a7a39c', c2: '#5c5852' }], ['Stone Arch', { k: 'arch' }],
    ['Mountain Reflection', { k: 'reflect', snow: '#ffffff' }], ['Misty Mountains', { k: 'misty' }], ['Hoodoos', { k: 'hoodoo' }], ['Glacier', { k: 'glacier' }],
    ['Blue Distant Range', { k: 'layers', n: 3, far: '#d8e6ff', near: '#5f7fb0' }], ['Night Peaks', { k: 'range', c1: '#3a4670', c2: '#1a2140', snow: '#c8d6ff' }], ['Green Hills', { k: 'hills', c1: '#c8e89a', c2: '#2f6b33' }],
  ],
};

// ---------------- GALAXY ----------------
const GALAXY = {
  name: 'Galaxy', icon: 'c-effect',
  draw(ctx, p, r) {
    const c1 = p.c1 || '#9fb7ff', c2 = p.c2 || '#ff7ad9';
    const stars = (n, rad = .5) => { for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * rad; dot(ctx, .5 + Math.cos(a) * d, .5 + Math.sin(a) * d, .002 + r() * r() * .006, rgba('#ffffff', .5 + r() * .5)); } };
    switch (p.k) {
      case 'spiral': { glow(ctx, .5, .5, .45, c1, .2); for (let arm = 0; arm < (p.arms || 2); arm++) for (let i = 0; i < 260; i++) { const t = i / 260, a = t * TAU * 1.6 + arm * TAU / (p.arms || 2), d = t * .44, s = (r() - .5) * .06 * t;
          const x = .5 + Math.cos(a) * d + s, y = .5 + Math.sin(a) * d * (p.tilt || .55) + s; glow(ctx, x, y, .02 + (1 - t) * .02, r() < .3 ? c2 : c1, .25); if (r() < .3) dot(ctx, x, y, .003, rgba('#ffffff', .9)); }
        glow(ctx, .5, .5, .1, '#fff3d6', .95, .2); break; }
      case 'nebula': { for (let i = 0; i < 40; i++) { const x = .5 + (r() - .5) * .7, y = .5 + (r() - .5) * .6; glow(ctx, x, y, .08 + r() * .15, r() < .5 ? c1 : c2, .22); } stars(70, .45); for (let i = 0; i < 5; i++) sparkle(ctx, .2 + r() * .6, .2 + r() * .6, .025 + r() * .02, '#ffffff'); break; }
      case 'cluster': glow(ctx, .5, .5, .35, c1, .25); stars(220, .32); for (let i = 0; i < 8; i++) sparkle(ctx, .5 + (r() - .5) * .4, .5 + (r() - .5) * .4, .02 + r() * .02, '#ffffff'); break;
      case 'star': sparkle(ctx, .5, .5, .42, p.c1 || '#ffffff', 1, .08); glow(ctx, .5, .5, .2, c1, .6); break;
      case 'planet': { const R = .26; if (p.ring) { ctx.beginPath(); ctx.ellipse(.5, .5, .46, .1, -.3, Math.PI, TAU); stroke(ctx, p.ringC || '#e8d3a8', .03, .9); }
        ctx.beginPath(); ctx.arc(.5, .5, R, 0, TAU); ctx.fillStyle = radGrad(ctx, .5, .5, 0, R, [[0, c1], [1, c2]], .42, .42); ctx.fill();
        if (p.bands) { ctx.save(); ctx.beginPath(); ctx.arc(.5, .5, R, 0, TAU); ctx.clip(); for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.ellipse(.5, .3 + i * .05, .3, .012 + r() * .01, -.1, 0, TAU); fill(ctx, i % 2 ? c2 : '#ffffff', .25); } ctx.restore(); }
        ctx.beginPath(); ctx.arc(.5, .5, R, 0, TAU); ctx.fillStyle = radGrad(ctx, .6, .6, R * .5, R * 1.1, [[0, '#000000', 0], [1, '#000000', .55]]); ctx.fill();
        if (p.ring) { ctx.beginPath(); ctx.ellipse(.5, .5, .46, .1, -.3, 0, Math.PI); stroke(ctx, p.ringC || '#e8d3a8', .03, .9); } break; }
      case 'moon': { ctx.beginPath(); ctx.arc(.5, .5, .3, 0, TAU); ctx.fillStyle = radGrad(ctx, .5, .5, 0, .3, [[0, '#f4f1e6'], [1, '#bdb8aa']], .45, .42); ctx.fill(); glow(ctx, .5, .5, .42, '#fff8dc', .2);
        for (let i = 0; i < 12; i++) { const a = r() * TAU, d = r() * .24, s = .015 + r() * .04; ctx.beginPath(); ctx.arc(.5 + Math.cos(a) * d, .5 + Math.sin(a) * d, s, 0, TAU); fill(ctx, '#9d978a', .45); }
        if (p.crescent) { ctx.beginPath(); ctx.arc(.62, .44, .29, 0, TAU); ctx.globalCompositeOperation = 'destination-out'; fill(ctx, '#000000'); ctx.globalCompositeOperation = 'source-over'; } break; }
      case 'comet': { for (let i = 0; i < 30; i++) { const t = i / 30; glow(ctx, .25 + t * .55, .7 - t * .45, .02 + t * .1, c1, .3 * (1 - t * .7)); } glow(ctx, .25, .7, .08, '#ffffff', .95, .3); break; }
      case 'shooting': taper(ctx, [[.85, .15], [.2, .75]], .002, .025, '#ffffff', .9); glow(ctx, .2, .75, .06, '#fff4c2', .9); sparkle(ctx, .2, .75, .08, '#ffffff'); break;
      case 'blackhole': { for (let i = 0; i < 120; i++) { const a = r() * TAU, d = .16 + r() * .2; glow(ctx, .5 + Math.cos(a) * d, .5 + Math.sin(a) * d * .35, .03, r() < .5 ? '#ffb347' : '#ff6a1f', .3); } ctx.beginPath(); ctx.arc(.5, .5, .14, 0, TAU); fill(ctx, '#000000'); ctx.beginPath(); ctx.arc(.5, .5, .15, 0, TAU); stroke(ctx, '#ffd38a', .01, .9); break; }
      case 'supernova': for (let i = 0; i < 40; i++) { const a = r() * TAU, len = .2 + r() * .25; taper(ctx, [[.5, .5], [.5 + Math.cos(a) * len, .5 + Math.sin(a) * len]], .02, .002, r() < .5 ? c1 : c2, .7); } glow(ctx, .5, .5, .3, c2, .5); glow(ctx, .5, .5, .12, '#ffffff', 1, .3); break;
      case 'constellation': { const pts = Array.from({ length: p.n || 7 }, () => [.12 + r() * .76, .12 + r() * .76]); pts.sort((a, b) => a[0] - b[0]); poly(ctx, pts, false); stroke(ctx, c1, .005, .6); pts.forEach(([x, y]) => sparkle(ctx, x, y, .03 + r() * .02, '#ffffff')); break; }
      case 'milky': { ctx.save(); ctx.translate(.5, .5); ctx.rotate(-.5); for (let i = 0; i < 60; i++) glow(ctx, (r() - .5) * .9, (r() - .5) * .12, .06 + r() * .08, r() < .5 ? c1 : c2, .18); for (let i = 0; i < 300; i++) dot(ctx, (r() - .5) * 1, (r() - .5) * .25 * (1 + r()), .002 + r() * .003, rgba('#ffffff', .4 + r() * .6)); ctx.restore(); break; }
      case 'asteroid': { blob(ctx, .5, .5, .3, .22, r, .25, 18); ctx.fillStyle = radGrad(ctx, .5, .5, 0, .32, [[0, '#9a8f84'], [1, '#4a423c']], .4, .4); ctx.fill(); for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.arc(.35 + r() * .3, .38 + r() * .24, .02 + r() * .03, 0, TAU); fill(ctx, '#3a332e', .5); } break; }
      case 'sun': { for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; taper(ctx, [[.5 + Math.cos(a) * .2, .5 + Math.sin(a) * .2], [.5 + Math.cos(a) * (.38 + r() * .08), .5 + Math.sin(a) * (.38 + r() * .08)]], .03, .002, '#ffb12b', .8); } ctx.beginPath(); ctx.arc(.5, .5, .22, 0, TAU); ctx.fillStyle = radGrad(ctx, .5, .5, 0, .22, [[0, '#fff7c8'], [.7, '#ffcf3a'], [1, '#ff8a1f']]); ctx.fill(); glow(ctx, .5, .5, .45, '#ffb12b', .3); break; }
      case 'aurora': for (let k = 0; k < 3; k++) { for (let i = 0; i < 70; i++) { const t = i / 70, x = .05 + t * .9, y = .5 + Math.sin(t * 5 + k) * .12 - k * .08; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - .25 - r() * .1); ctx.strokeStyle = linGrad(ctx, 0, y, 0, y - .35, [[0, k % 2 ? c1 : c2, .55], [1, k % 2 ? c1 : c2, 0]]); ctx.lineWidth = .016; ctx.stroke(); } } break;
      case 'stars': stars(p.n || 160, .5); for (let i = 0; i < 6; i++) sparkle(ctx, r(), r(), .015 + r() * .02, '#ffffff'); break;
      case 'wormhole': for (let i = 0; i < 18; i++) { ctx.beginPath(); ctx.ellipse(.5, .5, .44 * (1 - i / 18), .44 * (1 - i / 18) * .6, i * .15, 0, TAU); stroke(ctx, mixc(c1, c2, i / 18), .008, .7); } glow(ctx, .5, .5, .08, '#ffffff', .95); break;
      case 'pulsar': for (const s of [-1, 1]) { poly(ctx, [[.5, .5], [.5 + s * .1, .5 - .48], [.5 - s * .1, .5 - .48]]); ctx.fillStyle = linGrad(ctx, 0, .5, 0, .02, [[0, c1, .8], [1, c1, 0]]); ctx.save(); ctx.translate(.5, .5); ctx.rotate(s > 0 ? .3 : .3 + Math.PI); ctx.translate(-.5, -.5); ctx.fill(); ctx.restore(); } glow(ctx, .5, .5, .1, '#ffffff', 1, .3); break;
      case 'elliptical': glow(ctx, .5, .5, .4, c1, .5); ctx.save(); ctx.translate(.5, .5); ctx.scale(1, .6); glow(ctx, 0, 0, .3, '#fff1d6', .8, .1); ctx.restore(); stars(50, .4); break;
      case 'binary': glow(ctx, .38, .5, .2, c1, .6); glow(ctx, .62, .5, .16, c2, .6); dot(ctx, .38, .5, .06, '#ffffff'); dot(ctx, .62, .5, .045, '#ffffff'); ctx.beginPath(); ctx.ellipse(.5, .5, .2, .08, 0, 0, TAU); stroke(ctx, '#ffffff', .003, .4); break;
      case 'eclipse': glow(ctx, .5, .5, .45, '#ffd38a', .5); ctx.beginPath(); ctx.arc(.5, .5, .22, 0, TAU); fill(ctx, '#0a0a12'); ctx.beginPath(); ctx.arc(.5, .5, .225, 0, TAU); stroke(ctx, '#fff3cf', .008, .9); sparkle(ctx, .67, .38, .05, '#ffffff'); break;
      case 'dust': for (let i = 0; i < 90; i++) glow(ctx, r(), r(), .03 + r() * .06, r() < .5 ? c1 : c2, .12); stars(90); break;
      default: stars(100);
    }
  },
  items: [
    ['Spiral Galaxy', { k: 'spiral', arms: 2 }], ['Four-arm Galaxy', { k: 'spiral', arms: 4, c1: '#ffd29a', c2: '#ff7a59', tilt: .4 }], ['Nebula', { k: 'nebula' }], ['Emerald Nebula', { k: 'nebula', c1: '#6bffc8', c2: '#3a7bff' }],
    ['Star Cluster', { k: 'cluster' }], ['Bright Star', { k: 'star', c1: '#bcd4ff' }], ['Ringed Planet', { k: 'planet', ring: true, c1: '#f0d39a', c2: '#a86b3a', bands: true }], ['Blue Planet', { k: 'planet', c1: '#7fd0ff', c2: '#1d4fa8', bands: true }],
    ['Red Planet', { k: 'planet', c1: '#ff9f6b', c2: '#8a2f1a' }], ['Full Moon', { k: 'moon' }], ['Crescent Moon', { k: 'moon', crescent: true }], ['Comet', { k: 'comet', c1: '#bfe6ff' }], ['Shooting Star', { k: 'shooting' }],
    ['Black Hole', { k: 'blackhole' }], ['Supernova', { k: 'supernova', c1: '#ffe48a', c2: '#ff5a8a' }], ['Constellation', { k: 'constellation', n: 7 }], ['Milky Way', { k: 'milky', c1: '#a8b8ff', c2: '#ffc4e8' }],
    ['Asteroid', { k: 'asteroid' }], ['Sun', { k: 'sun' }], ['Aurora', { k: 'aurora', c1: '#6bffb0', c2: '#a46bff' }], ['Star Field', { k: 'stars', n: 200 }], ['Wormhole', { k: 'wormhole', c1: '#7f5bff', c2: '#3fe6ff' }],
    ['Pulsar', { k: 'pulsar', c1: '#9fd8ff' }], ['Binary Stars', { k: 'binary', c1: '#ffb36b', c2: '#7fb0ff' }], ['Eclipse', { k: 'eclipse' }],
  ],
};

export const NATURAL = [CLOUDS, WATER, TREES, FLOWERS, FIRE, SMOKE, MOUNTAINS, GALAXY];
