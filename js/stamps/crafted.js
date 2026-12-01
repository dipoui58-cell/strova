// Stamp collections 9–16: Weather, Magic, Animals, Architecture, Character Builder, Light & Shadow,
// Materials, Cinematic Effects. Procedural, unit-space drawing (see kit.js).
import { TAU, lerp, rgba, mixc, glow, linGrad, radGrad, smoothPath, blob, star, sparkle, poly, stroke, fill, taper, curvePts, branch, dot, noise, pixelPatch, clamp, smooth } from './kit.js';

// ---------------- WEATHER ----------------
function snowflake(ctx, r, x, y, R, o) {
  const arms = o.arms || 6, c = o.c || '#dff3ff';
  for (let k = 0; k < arms; k++) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(k / arms * TAU);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -R); stroke(ctx, c, R * (o.w || .07));
    (o.branches || [.35, .6, .82]).forEach((t, i) => { const l = R * (o.bl || .28) * (1 - t * .5) * (o.var?.[i] ?? 1); for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -R * t); ctx.lineTo(s * l * Math.sin(o.ang || .9), -R * t - l * Math.cos(o.ang || .9)); stroke(ctx, c, R * (o.w || .07) * .75); } });
    if (o.tip === 'dot') dot(ctx, 0, -R, R * .07, rgba(c)); else if (o.tip === 'plate') { star(ctx, 0, -R * .9, 6, R * .1, R * .1); fill(ctx, c); }
    ctx.restore();
  }
  if (o.hex) { star(ctx, x, y, 6, R * o.hex, R * o.hex, 0); fill(ctx, c, .85); }
  dot(ctx, x, y, R * .06, rgba('#ffffff'));
}
const WEATHER = {
  name: 'Weather', icon: 'c-nature',
  draw(ctx, p, r) {
    switch (p.k) {
      case 'flake': snowflake(ctx, r, .5, .5, .44, p); break;
      case 'snow': for (let i = 0; i < 30; i++) { const s = .015 + r() * .05; if (s > .045) snowflake(ctx, r, r(), r(), s, { w: .12 }); else glow(ctx, r(), r(), s, '#ffffff', .9, .4); } break;
      case 'rain': for (let i = 0; i < (p.n || 60); i++) { const x = r() * 1.2 - .1, y = r(), l = .05 + r() * .08; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - (p.slant || .02), y + l); stroke(ctx, p.c || '#8ab8e6', .005, .5 + r() * .4); } break;
      case 'bolt': { const pts = [[.55, .03]]; let x = .55, y = .03; while (y < .95) { x += (r() - .5) * .18; y += .07 + r() * .06; pts.push([x, y]); } glow(ctx, .5, .5, .45, '#c9b8ff', .25); poly(ctx, pts, false); stroke(ctx, p.c || '#d9ccff', .035, .5); poly(ctx, pts, false); stroke(ctx, '#ffffff', .012);
        if (p.forks) for (let i = 2; i < pts.length - 1; i += 2) { let [fx, fy] = pts[i]; ctx.beginPath(); ctx.moveTo(fx, fy); for (let k = 0; k < 3; k++) { fx += (r() - .3) * .1; fy += .06; ctx.lineTo(fx, fy); } stroke(ctx, '#ffffff', .006, .8); } break; }
      case 'rainbow': ['#ff4b4b', '#ff9f3b', '#ffe14b', '#5fd35f', '#4ba3ff', '#6b5bff', '#b25bff'].forEach((c, i) => { ctx.beginPath(); ctx.arc(.5, .85, .42 - i * .03, Math.PI, TAU); stroke(ctx, c, .03, .85, 'butt'); }); break;
      case 'tornado': for (let i = 0; i < 30; i++) { const t = i / 30, y = .95 - t * .85, w = .02 + t * t * .35; ctx.beginPath(); ctx.ellipse(.5 + Math.sin(t * 6) * .04, y, w, .02 + t * .025, 0, 0, TAU); stroke(ctx, '#7d8796', .016, .7); } break;
      case 'wind': for (let i = 0; i < (p.n || 5); i++) { const y = .25 + i * .12, x0 = .1 + r() * .1, x1 = .6 + r() * .3; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.arc(x1, y - .04, .04, Math.PI / 2, -Math.PI * .9, true); stroke(ctx, p.c || '#b9d7f0', .014, .9); } break;
      case 'sun': { for (let i = 0; i < (p.n || 12); i++) { const a = i / (p.n || 12) * TAU; ctx.beginPath(); ctx.moveTo(.5 + Math.cos(a) * .25, .5 + Math.sin(a) * .25); ctx.lineTo(.5 + Math.cos(a) * .42, .5 + Math.sin(a) * .42); stroke(ctx, '#ffc23b', .035); } ctx.beginPath(); ctx.arc(.5, .5, .2, 0, TAU); ctx.fillStyle = radGrad(ctx, .5, .5, 0, .2, [[0, '#fff2a8'], [1, '#ffb32b']]); ctx.fill(); break; }
      case 'partly': { for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; ctx.beginPath(); ctx.moveTo(.38 + Math.cos(a) * .17, .38 + Math.sin(a) * .17); ctx.lineTo(.38 + Math.cos(a) * .27, .38 + Math.sin(a) * .27); stroke(ctx, '#ffc23b', .025); } ctx.beginPath(); ctx.arc(.38, .38, .14, 0, TAU); fill(ctx, '#ffcf3a');
        ctx.beginPath(); [[.45, .65, .12], [.6, .55, .15], [.75, .65, .11]].forEach(([x, y, s]) => { ctx.moveTo(x + s, y); ctx.arc(x, y, s, 0, TAU); }); ctx.rect(.45, .62, .3, .14); ctx.fillStyle = linGrad(ctx, 0, .4, 0, .76, [[0, '#ffffff'], [1, '#cfd8e6']]); ctx.fill(); break; }
      case 'hail': for (let i = 0; i < 30; i++) { const x = r(), y = r(), s = .015 + r() * .025; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fillStyle = radGrad(ctx, x, y, 0, s, [[0, '#ffffff'], [1, '#a9c9e6']], x - s * .3, y - s * .3); ctx.fill(); } break;
      case 'frost': for (let k = 0; k < 7; k++) { ctx.lineCap = 'round'; branch(ctx, 0, 0, .2 + k * .2, .25, 5, r, { color: '#dff3ff', thick: .05, decay: .62, spread: .9, kids: 2, alpha: .9 }); } break;
      case 'hurricane': for (let arm = 0; arm < 3; arm++) { ctx.beginPath(); for (let i = 0; i < 120; i++) { const t = i / 120, a = arm * TAU / 3 + t * TAU * 1.3, d = .06 + t * .38; i ? ctx.lineTo(.5 + Math.cos(a) * d, .5 + Math.sin(a) * d) : ctx.moveTo(.5 + Math.cos(a) * d, .5 + Math.sin(a) * d); } stroke(ctx, '#e8eef6', .06, .6); } ctx.beginPath(); ctx.arc(.5, .5, .04, 0, TAU); fill(ctx, '#3a4a66'); break;
      case 'halo': { ctx.beginPath(); ctx.arc(.5, .5, .36, 0, TAU); stroke(ctx, '#ffe9b0', .03, .5); ctx.beginPath(); ctx.arc(.5, .5, .38, 0, TAU); stroke(ctx, '#bfe2ff', .01, .5); glow(ctx, .5, .5, .12, '#fff6d8', 1, .3); for (const a of [0, Math.PI]) sparkle(ctx, .5 + Math.cos(a) * .37, .5, .06, '#ffffff'); break; }
      case 'dew': for (let i = 0; i < 18; i++) { const x = .1 + r() * .8, y = .1 + r() * .8, s = .02 + r() * .04; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fillStyle = radGrad(ctx, x, y + s * .3, 0, s, [[0, '#ffffff', .2], [1, '#7fb7e6', .7]]); ctx.fill(); dot(ctx, x - s * .3, y - s * .3, s * .25, rgba('#ffffff', .95)); } break;
      case 'drift': ctx.beginPath(); ctx.moveTo(0, 1); ctx.bezierCurveTo(.2, .55, .45, .6, .6, .7); ctx.bezierCurveTo(.75, .6, .9, .62, 1, .75); ctx.lineTo(1, 1); ctx.closePath(); ctx.fillStyle = linGrad(ctx, 0, .55, 0, 1, [[0, '#ffffff'], [1, '#b8d4ee']]); ctx.fill(); break;
      case 'leaves': for (let i = 0; i < 14; i++) { const t = i / 14, x = .1 + t * .8, y = .5 + Math.sin(t * 7) * .2; ctx.save(); ctx.translate(x, y); ctx.rotate(r() * TAU); ctx.beginPath(); ctx.ellipse(0, 0, .035, .015, 0, 0, TAU); fill(ctx, ['#e8892f', '#c7442a', '#f2b33d'][i % 3]); ctx.restore(); } for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(.05, .45 + i * .08); ctx.bezierCurveTo(.35, .3 + i * .08, .6, .7 + i * .05, .95, .5 + i * .08); stroke(ctx, '#cfe3f5', .006, .7); } break;
      case 'moonnight': { glow(ctx, .5, .5, .4, '#9fb3ff', .25); ctx.beginPath(); ctx.arc(.48, .5, .22, 0, TAU); fill(ctx, '#fff3c9'); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(.58, .44, .2, 0, TAU); fill(ctx, '#000'); ctx.globalCompositeOperation = 'source-over'; for (let i = 0; i < 5; i++) sparkle(ctx, .6 + r() * .3, .2 + r() * .6, .02 + r() * .02, '#ffffff'); break; }
      case 'heat': for (let i = 0; i < 7; i++) { ctx.beginPath(); for (let k = 0; k <= 40; k++) { const t = k / 40, x = .15 + i * .12 + Math.sin(t * 12 + i) * .02, y = .9 - t * .8; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } stroke(ctx, '#ffb36b', .008, .5); } break;
      default: snowflake(ctx, r, .5, .5, .4, {});
    }
  },
  items: [
    ['Snowflake Fern', { k: 'flake', branches: [.3, .5, .7, .86], bl: .32 }], ['Snowflake Star', { k: 'flake', branches: [.55], bl: .45, hex: .14, tip: 'plate' }], ['Snowflake Needle', { k: 'flake', branches: [.7], bl: .18, w: .05, tip: 'dot' }],
    ['Snowflake Plate', { k: 'flake', branches: [.4, .75], bl: .22, hex: .3, c: '#cbe9ff' }], ['Snowflake Dendrite', { k: 'flake', branches: [.25, .45, .65, .82], bl: .38, ang: .7, var: [1, .7, 1.1, .6] }],
    ['Snowfall', { k: 'snow' }], ['Rain', { k: 'rain', n: 70 }], ['Driving Rain', { k: 'rain', n: 110, slant: .07, c: '#9fc3e8' }], ['Lightning Bolt', { k: 'bolt' }], ['Forked Lightning', { k: 'bolt', forks: true, c: '#b9d6ff' }],
    ['Rainbow', { k: 'rainbow' }], ['Tornado', { k: 'tornado' }], ['Wind Gusts', { k: 'wind', n: 5 }], ['Sunshine', { k: 'sun', n: 12 }], ['Partly Cloudy', { k: 'partly' }],
    ['Hail', { k: 'hail' }], ['Frost Corner', { k: 'frost' }], ['Hurricane', { k: 'hurricane' }], ['Sun Halo', { k: 'halo' }], ['Dew Drops', { k: 'dew' }],
    ['Snow Drift', { k: 'drift' }], ['Autumn Wind', { k: 'leaves' }], ['Clear Night', { k: 'moonnight' }], ['Heat Shimmer', { k: 'heat' }], ['Sun Rays Burst', { k: 'sun', n: 24 }],
  ],
};

// ---------------- MAGIC ----------------
function rune(ctx, r, x, y, s, c) { const pts = []; for (let i = 0; i < 4 + Math.floor(r() * 3); i++) pts.push([x + (Math.round(r() * 2) - 1) * s * .5, y + (Math.round(r() * 4) - 2) * s * .25]); poly(ctx, pts, false); stroke(ctx, c, s * .12, .95); }
const MAGIC = {
  name: 'Magic', icon: 'c-effect',
  draw(ctx, p, r) {
    const c1 = p.c1 || '#c7a6ff', c2 = p.c2 || '#6be4ff';
    switch (p.k) {
      case 'sparkle': sparkle(ctx, .5, .5, .42, c1, 1, .1); for (let i = 0; i < 5; i++) sparkle(ctx, .2 + r() * .6, .2 + r() * .6, .04 + r() * .04, c2); break;
      case 'glitter': for (let i = 0; i < 60; i++) { const a = r() * TAU, d = Math.sqrt(r()) * .42; sparkle(ctx, .5 + Math.cos(a) * d, .5 + Math.sin(a) * d, .008 + r() * .03, r() < .5 ? c1 : c2, .9); } break;
      case 'circle': { glow(ctx, .5, .5, .46, c1, .2); for (const R of [.44, .36, .2]) { ctx.beginPath(); ctx.arc(.5, .5, R, 0, TAU); stroke(ctx, c1, .008, .95); }
        for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; rune(ctx, r, .5 + Math.cos(a) * .4, .5 + Math.sin(a) * .4, .045, c2); }
        star(ctx, .5, .5, p.points || 6, .36, .36 * Math.cos(Math.PI / (p.points || 6)) * .55); stroke(ctx, c1, .006, .9); break; }
      case 'trail': { const pts = curvePts(.08, .85, .45, .1, .92, .3, 40); pts.forEach(([x, y], i) => { glow(ctx, x, y, .015 + i * .001, c1, .4); if (i % 3 === 0) sparkle(ctx, x + (r() - .5) * .06, y + (r() - .5) * .06, .015 + r() * .02, c2); }); sparkle(ctx, .92, .3, .08, '#ffffff'); break; }
      case 'rune': { ctx.beginPath(); ctx.arc(.5, .5, .4, 0, TAU); stroke(ctx, c1, .02, .8); glow(ctx, .5, .5, .4, c1, .25); for (let i = 0; i < 3; i++) rune(ctx, r, .5 + (i - 1) * .16, .5, .2, c2); break; }
      case 'crystal': { const n = p.n || 1; for (let i = 0; i < n; i++) { const x = n === 1 ? .5 : .3 + i * .4 / (n - 1), h = (n === 1 ? .7 : .35 + r() * .3), w = n === 1 ? .16 : .07, tilt = n === 1 ? 0 : (i - (n - 1) / 2) * .25;
          ctx.save(); ctx.translate(x, .92); ctx.rotate(tilt); poly(ctx, [[-w, 0], [-w, -h * .75], [0, -h], [w, -h * .75], [w, 0]]); ctx.fillStyle = linGrad(ctx, -w, 0, w, 0, [[0, c2], [.5, '#ffffff'], [.52, c1], [1, mixc(c1, '#000000', .3)]]); ctx.fill(); ctx.restore(); } glow(ctx, .5, .55, .35, c2, .25); break; }
      case 'potion': { ctx.beginPath(); ctx.arc(.5, .62, .24, 0, TAU); ctx.rect(.44, .2, .12, .25); ctx.fillStyle = 'rgba(220,235,255,.35)'; ctx.fill(); ctx.save(); ctx.beginPath(); ctx.arc(.5, .62, .23, 0, TAU); ctx.clip(); ctx.fillStyle = linGrad(ctx, 0, .5, 0, .86, [[0, c1], [1, c2]]); ctx.fillRect(0, .55, 1, .5); ctx.restore(); ctx.fillStyle = '#8a5a3a'; ctx.fillRect(.43, .15, .14, .07);
        for (let i = 0; i < 8; i++) { const x = .4 + r() * .2, y = .55 + r() * .25; ctx.beginPath(); ctx.arc(x, y, .01 + r() * .02, 0, TAU); stroke(ctx, '#ffffff', .004, .8); } glow(ctx, .5, .65, .35, c1, .25); break; }
      case 'dust': for (let i = 0; i < 90; i++) { const t = r(), x = .1 + t * .8, y = .7 - t * .4 + (r() - .5) * .25 * (1 - t); dot(ctx, x, y, .003 + r() * .008, rgba(r() < .5 ? c1 : '#ffffff', .9)); if (r() < .1) sparkle(ctx, x, y, .02, c2); } break;
      case 'portal': for (let i = 0; i < 22; i++) { ctx.beginPath(); ctx.ellipse(.5, .5, .4 - i * .012, .46 - i * .014, i * .3, 0, TAU); stroke(ctx, mixc(c1, c2, i / 22), .012, .6); } glow(ctx, .5, .5, .22, '#ffffff', .6); break;
      case 'orb': glow(ctx, .5, .5, .46, c1, .45); ctx.beginPath(); ctx.arc(.5, .5, .22, 0, TAU); ctx.fillStyle = radGrad(ctx, .5, .5, 0, .22, [[0, '#ffffff'], [.5, c2], [1, c1]], .44, .42); ctx.fill(); for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse(.5, .5, .32, .1, i * .52, 0, TAU); stroke(ctx, '#ffffff', .003, .5); } break;
      case 'sigil': { const n = p.n || 5, pts = Array.from({ length: n }, (_, i) => [.5 + Math.cos(-Math.PI / 2 + i / n * TAU) * .38, .5 + Math.sin(-Math.PI / 2 + i / n * TAU) * .38]); ctx.beginPath(); for (let i = 0; i <= n; i++) { const q = pts[(i * (p.step || 2)) % n]; i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); } stroke(ctx, c1, .012, .95); ctx.beginPath(); ctx.arc(.5, .5, .42, 0, TAU); stroke(ctx, c1, .01, .9); pts.forEach(([x, y]) => dot(ctx, x, y, .02, rgba(c2))); glow(ctx, .5, .5, .45, c1, .2); break; }
      case 'hex': for (let i = 0; i < 3; i++) { star(ctx, .5, .5, 6, .42 - i * .12, .42 - i * .12, i * .26); stroke(ctx, i % 2 ? c2 : c1, .01, .9); } glow(ctx, .5, .5, .2, c2, .5); break;
      case 'arc': for (let k = 0; k < 3; k++) { const pts = [[.1, .5]]; let x = .1, y = .5; while (x < .9) { x += .05 + r() * .04; y = .5 + (r() - .5) * .25; pts.push([x, y]); } poly(ctx, pts, false); stroke(ctx, c2, .02, .35); poly(ctx, pts, false); stroke(ctx, '#ffffff', .006, .9); } glow(ctx, .1, .5, .07, c2, .9); glow(ctx, .9, .5, .07, c2, .9); break;
      case 'aura': for (let i = 0; i < 8; i++) glow(ctx, .5, .5, .45 - i * .04, i % 2 ? c1 : c2, .12); for (let i = 0; i < 24; i++) { const a = r() * TAU; dot(ctx, .5 + Math.cos(a) * .35, .5 + Math.sin(a) * .35, .006, rgba('#ffffff', .9)); } break;
      case 'swirl': for (let k = 0; k < 3; k++) { const pts = []; for (let i = 0; i < 60; i++) { const t = i / 60, a = t * TAU * 1.5 + k * TAU / 3; pts.push([.5 + Math.cos(a) * t * .42, .5 + Math.sin(a) * t * .42]); } taper(ctx, pts, .002, .03, k % 2 ? c1 : c2, .8); } sparkle(ctx, .5, .5, .1, '#ffffff'); break;
      case 'heart': { ctx.beginPath(); ctx.moveTo(.5, .82); ctx.bezierCurveTo(.1, .55, .2, .18, .5, .36); ctx.bezierCurveTo(.8, .18, .9, .55, .5, .82); ctx.fillStyle = radGrad(ctx, .5, .5, 0, .4, [[0, '#ffd1e8'], [1, c1]], .4, .4); ctx.fill(); glow(ctx, .5, .5, .45, c1, .25); for (let i = 0; i < 6; i++) sparkle(ctx, .15 + r() * .7, .1 + r() * .8, .02 + r() * .03, '#ffffff'); break; }
      case 'charm': { ctx.beginPath(); ctx.arc(.45, .5, .25, 0, TAU); fill(ctx, c1); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(.56, .44, .22, 0, TAU); fill(ctx, '#000'); ctx.globalCompositeOperation = 'source-over'; star(ctx, .66, .5, 5, .1, .04); fill(ctx, c2); glow(ctx, .5, .5, .45, c1, .2); break; }
      case 'orbit': { glow(ctx, .5, .5, .1, '#ffffff', .95); for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(.5, .5, .4, .14, i * 1.05, 0, TAU); stroke(ctx, c1, .004, .7); const a = r() * TAU; ctx.save(); ctx.translate(.5, .5); ctx.rotate(i * 1.05); dot(ctx, Math.cos(a) * .4, Math.sin(a) * .14, .025, rgba(c2)); ctx.restore(); } break; }
      case 'burst': for (let i = 0; i < 28; i++) { const a = i / 28 * TAU, l = .25 + r() * .2; taper(ctx, [[.5, .5], [.5 + Math.cos(a) * l, .5 + Math.sin(a) * l]], .03, .002, i % 2 ? c1 : c2, .8); } sparkle(ctx, .5, .5, .18, '#ffffff'); break;
      case 'stars': for (let i = 0; i < 9; i++) { const t = i / 9, a = t * TAU * 1.2, d = .1 + t * .32; star(ctx, .5 + Math.cos(a) * d, .5 + Math.sin(a) * d, 5, .03 + t * .04, .012 + t * .016, a); fill(ctx, i % 2 ? c1 : c2); } break;
      case 'eye': { ctx.beginPath(); ctx.moveTo(.1, .5); ctx.quadraticCurveTo(.5, .15, .9, .5); ctx.quadraticCurveTo(.5, .85, .1, .5); stroke(ctx, c1, .015); ctx.beginPath(); ctx.arc(.5, .5, .14, 0, TAU); ctx.fillStyle = radGrad(ctx, .5, .5, 0, .14, [[0, c2], [1, c1]]); ctx.fill(); dot(ctx, .5, .5, .05, '#120a24'); dot(ctx, .46, .46, .02, '#ffffff'); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; ctx.beginPath(); ctx.moveTo(.5 + Math.cos(a) * .3, .5 + Math.sin(a) * .3); ctx.lineTo(.5 + Math.cos(a) * .4, .5 + Math.sin(a) * .4); stroke(ctx, c1, .006, .7); } break; }
      case 'triangle': { for (let i = 0; i < 3; i++) { star(ctx, .5, .55, 3, .42 - i * .1, (.42 - i * .1) / 2, -Math.PI / 2 + i * Math.PI); stroke(ctx, i % 2 ? c2 : c1, .01, .9); } dot(ctx, .5, .55, .03, rgba('#ffffff')); break; }
      default: sparkle(ctx, .5, .5, .4, c1);
    }
  },
  items: [
    ['Sparkle Star', { k: 'sparkle' }], ['Glitter Burst', { k: 'glitter', c1: '#ffd36b', c2: '#ffffff' }], ['Magic Circle', { k: 'circle', points: 6 }], ['Arcane Circle', { k: 'circle', points: 8, c1: '#6be4ff', c2: '#c7a6ff' }],
    ['Wand Trail', { k: 'trail' }], ['Rune Stone', { k: 'rune', c1: '#7fffd4', c2: '#c8fff0' }], ['Crystal', { k: 'crystal', n: 1 }], ['Crystal Cluster', { k: 'crystal', n: 5, c1: '#ff8fe3', c2: '#a8e6ff' }],
    ['Potion', { k: 'potion', c1: '#ff6bd6', c2: '#7d3cff' }], ['Fairy Dust', { k: 'dust', c1: '#ffe9a8', c2: '#ffb3e6' }], ['Portal', { k: 'portal' }], ['Energy Orb', { k: 'orb', c1: '#3fa9ff', c2: '#bdf3ff' }],
    ['Star Sigil', { k: 'sigil', n: 5, step: 2 }], ['Seven Sigil', { k: 'sigil', n: 7, step: 3, c1: '#ffcf6b', c2: '#ff7a59' }], ['Hex Ward', { k: 'hex' }], ['Arc Lightning', { k: 'arc', c2: '#9fd8ff' }],
    ['Aura', { k: 'aura', c1: '#ffe48a', c2: '#ff9ad5' }], ['Enchanted Swirl', { k: 'swirl' }], ['Love Spell', { k: 'heart', c1: '#ff6fae' }], ['Moon Charm', { k: 'charm', c1: '#ffe6a3', c2: '#ffffff' }],
    ['Orbiting Sparks', { k: 'orbit' }], ['Spell Burst', { k: 'burst', c1: '#ffcf6b', c2: '#ff6bd6' }], ['Star Spiral', { k: 'stars', c1: '#ffe48a', c2: '#a7c7ff' }], ['Mystic Eye', { k: 'eye' }], ['Arcane Triangle', { k: 'triangle' }],
  ],
};

// ---------------- ANIMALS (silhouettes & stylised) ----------------
const ANIMALS = {
  name: 'Animals', icon: 'c-nature',
  draw(ctx, p, r) {
    const c = p.c || '#2b2b33', c2 = p.c2 || '#f2a33a';
    const bird = (x, y, s, a = 1) => { ctx.beginPath(); ctx.moveTo(x - s, y - s * .2); ctx.quadraticCurveTo(x - s * .5, y - s * .55, x, y); ctx.quadraticCurveTo(x + s * .5, y - s * .55, x + s, y - s * .2); ctx.quadraticCurveTo(x + s * .5, y - s * .3, x, y + s * .12); ctx.quadraticCurveTo(x - s * .5, y - s * .3, x - s, y - s * .2); fill(ctx, c, a); };
    const wing = (sx, top, cA, cB, shape) => { ctx.save(); ctx.scale(sx, 1); ctx.beginPath();
      if (top) { ctx.moveTo(0, -.02); ctx.bezierCurveTo(.12, -.38, shape === 'swallow' ? .5 : .42, -.32, .4, -.08); ctx.quadraticCurveTo(.25, -.02, 0, .02); }
      else { ctx.moveTo(0, .02); ctx.bezierCurveTo(.22, .05, .32, .3, shape === 'swallow' ? .2 : .2, .32); if (shape === 'swallow') ctx.lineTo(.12, .45); ctx.quadraticCurveTo(.05, .2, 0, .06); }
      ctx.fillStyle = radGrad(ctx, .15, 0, 0, .45, [[0, cA], [1, cB]]); ctx.fill(); ctx.restore(); };
    switch (p.k) {
      case 'gull': bird(.5, .5, .38); break;
      case 'flock': for (let i = 0; i < 9; i++) bird(.2 + r() * .6, .2 + r() * .6, .04 + r() * .06, .9); break;
      case 'swallow': { ctx.save(); ctx.translate(.5, .5); ctx.beginPath(); ctx.moveTo(0, -.12); ctx.quadraticCurveTo(.06, 0, 0, .14); ctx.lineTo(.06, .36); ctx.lineTo(0, .2); ctx.lineTo(-.06, .36); ctx.lineTo(0, .14); ctx.quadraticCurveTo(-.06, 0, 0, -.12); fill(ctx, c); for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -.02); ctx.quadraticCurveTo(s * .25, -.2, s * .46, -.05); ctx.quadraticCurveTo(s * .25, -.06, 0, .05); fill(ctx, c); } ctx.restore(); break; }
      case 'bat': { ctx.beginPath(); ctx.moveTo(.5, .4); for (const s of [1, -1]) { } ctx.moveTo(.5, .38); ctx.quadraticCurveTo(.62, .3, .92, .35); ctx.quadraticCurveTo(.85, .45, .88, .55); ctx.quadraticCurveTo(.78, .5, .74, .6); ctx.quadraticCurveTo(.66, .52, .6, .62); ctx.quadraticCurveTo(.55, .55, .5, .62); ctx.quadraticCurveTo(.45, .55, .4, .62); ctx.quadraticCurveTo(.34, .52, .26, .6); ctx.quadraticCurveTo(.22, .5, .12, .55); ctx.quadraticCurveTo(.15, .45, .08, .35); ctx.quadraticCurveTo(.38, .3, .5, .38); fill(ctx, c); poly(ctx, [[.46, .38], [.47, .3], [.49, .37], [.51, .37], [.53, .3], [.54, .38]]); fill(ctx, c); break; }
      case 'butterfly': case 'moth': { ctx.save(); ctx.translate(.5, .5); const sh = p.k === 'moth' ? 'moth' : p.shape;
        for (const s of [-1, 1]) { wing(s, true, p.w1 || '#ffb347', p.w2 || '#c2410c', sh); wing(s, false, p.w3 || p.w1 || '#ffc773', p.w2 || '#b4400c', sh); }
        if (p.spots) for (const s of [-1, 1]) for (let i = 0; i < 5; i++) dot(ctx, s * (.12 + r() * .22), -.2 + r() * .3, .012 + r() * .015, rgba(p.spots, .95));
        if (p.veins) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * (.2 + i * .06), -.28 + i * .08); stroke(ctx, '#1a1a1a', .006, .7); }
        ctx.beginPath(); ctx.ellipse(0, .02, .025, .16, 0, 0, TAU); fill(ctx, '#1d1d22'); for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -.12); ctx.quadraticCurveTo(s * .05, -.25, s * .1, -.3); stroke(ctx, '#1d1d22', .006); } ctx.restore(); break; }
      case 'dragonfly': { ctx.save(); ctx.translate(.5, .45); for (const [y, l] of [[-.04, .4], [.04, .36]]) for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * l / 2, y, l / 2, .045, s * (y < 0 ? -.12 : .12), 0, TAU); fill(ctx, '#bfe9ff', .55); stroke(ctx, '#5aa9d6', .004); }
        taper(ctx, [[0, -.08], [0, .45]], .04, .012, p.c || '#2f8f83'); dot(ctx, 0, -.1, .035, '#2f8f83'); ctx.restore(); break; }
      case 'bee': { ctx.save(); ctx.translate(.5, .52); for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * .12, -.16, .14, .09, s * -.5, 0, TAU); fill(ctx, '#e9f6ff', .7); stroke(ctx, '#9bb8cc', .005); } ctx.beginPath(); ctx.ellipse(0, 0, .26, .17, 0, 0, TAU); fill(ctx, '#ffcc2e'); ctx.save(); ctx.clip(); for (const x of [-.08, .06]) ctx.fillStyle = '#1d1d22', ctx.fillRect(x, -.2, .06, .4); ctx.restore(); dot(ctx, -.26, 0, .09, '#1d1d22'); poly(ctx, [[.25, -.02], [.36, 0], [.25, .02]]); fill(ctx, '#1d1d22'); ctx.restore(); break; }
      case 'ladybug': { ctx.save(); ctx.translate(.5, .52); ctx.beginPath(); ctx.arc(0, -.24, .1, 0, TAU); fill(ctx, '#1d1d22'); ctx.beginPath(); ctx.ellipse(0, .02, .25, .27, 0, 0, TAU); ctx.fillStyle = radGrad(ctx, -.06, -.08, 0, .3, [[0, '#ff6b5b'], [1, '#c41d12']]); ctx.fill(); ctx.beginPath(); ctx.moveTo(0, -.24); ctx.lineTo(0, .29); stroke(ctx, '#1d1d22', .012); for (const [x, y] of [[-.12, -.08], [.12, -.08], [-.15, .1], [.15, .1], [-.06, .2], [.06, .2]]) dot(ctx, x, y, .045, '#1d1d22'); ctx.restore(); break; }
      case 'snail': { ctx.beginPath(); ctx.moveTo(.15, .78); ctx.quadraticCurveTo(.2, .62, .35, .66); ctx.lineTo(.82, .7); ctx.quadraticCurveTo(.9, .76, .82, .8); ctx.closePath(); fill(ctx, '#c9a47a'); ctx.beginPath(); for (let i = 0; i < 120; i++) { const t = i / 120, a = t * TAU * 2.6, rr = .22 * (1 - t); i ? ctx.lineTo(.55 + Math.cos(a) * rr, .5 + Math.sin(a) * rr) : ctx.moveTo(.55 + rr, .5); } ctx.closePath(); ctx.fillStyle = radGrad(ctx, .55, .5, 0, .24, [[0, '#f4d6a6'], [1, '#a5642f']]); ctx.fill(); ctx.beginPath(); for (let i = 0; i < 120; i++) { const t = i / 120, a = t * TAU * 2.6, rr = .22 * (1 - t); i ? ctx.lineTo(.55 + Math.cos(a) * rr, .5 + Math.sin(a) * rr) : ctx.moveTo(.55 + rr, .5); } stroke(ctx, '#6b3a1a', .008); for (const x of [.17, .22]) { ctx.beginPath(); ctx.moveTo(x, .68); ctx.lineTo(x - .03, .55); stroke(ctx, '#c9a47a', .008); dot(ctx, x - .03, .55, .012, '#3a2a1a'); } break; }
      case 'fish': { ctx.save(); ctx.translate(.5, .5); ctx.beginPath(); ctx.moveTo(-.35, 0); ctx.quadraticCurveTo(-.1, -.28, .22, -.04); ctx.lineTo(.4, -.18); ctx.lineTo(.36, 0); ctx.lineTo(.4, .18); ctx.lineTo(.22, .04); ctx.quadraticCurveTo(-.1, .28, -.35, 0); ctx.fillStyle = linGrad(ctx, 0, -.2, 0, .2, [[0, p.c1 || '#ff8a3d'], [1, p.c2 || '#ffd27a']]); ctx.fill();
        if (p.stripes) { ctx.save(); ctx.clip(); for (const x of [-.18, .02]) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x, -.3, .06, .6); } ctx.restore(); }
        if (p.spots) for (let i = 0; i < 6; i++) dot(ctx, -.15 + r() * .3, (r() - .5) * .14, .025 + r() * .02, rgba(p.spots, .9));
        dot(ctx, -.24, -.03, .025, '#ffffff'); dot(ctx, -.24, -.03, .012, '#111111'); ctx.restore(); break; }
      case 'jelly': { ctx.beginPath(); ctx.arc(.5, .38, .24, Math.PI, TAU); ctx.quadraticCurveTo(.5, .46, .26, .38); ctx.fillStyle = radGrad(ctx, .5, .3, 0, .26, [[0, '#ffe0ff', .9], [1, '#c064ff', .7]]); ctx.fill();
        for (let i = 0; i < 9; i++) { const x = .3 + i * .05; ctx.beginPath(); ctx.moveTo(x, .4); ctx.bezierCurveTo(x - .04, .55, x + .04, .7, x + (r() - .5) * .06, .9); stroke(ctx, '#d79bff', .008, .75); } glow(ctx, .5, .4, .35, '#e6a8ff', .2); break; }
      case 'starfish': star(ctx, .5, .5, 5, .42, .17); ctx.fillStyle = radGrad(ctx, .5, .5, 0, .42, [[0, '#ffb07a'], [1, '#e8582a']]); ctx.fill(); for (let i = 0; i < 30; i++) { const a = Math.floor(r() * 5) / 5 * TAU - Math.PI / 2, d = r() * .3; dot(ctx, .5 + Math.cos(a) * d, .5 + Math.sin(a) * d, .01, rgba('#fff0dc', .9)); } break;
      case 'shell': { for (let i = 0; i < 9; i++) { const a = Math.PI + .2 + i / 8 * (Math.PI - .4); ctx.beginPath(); ctx.moveTo(.5, .8); ctx.lineTo(.5 + Math.cos(a) * .4, .7 + Math.sin(a) * .5); ctx.lineTo(.5 + Math.cos(a + .17) * .4, .7 + Math.sin(a + .17) * .5); ctx.closePath(); fill(ctx, i % 2 ? '#ffd9c2' : '#f4b997'); } ctx.beginPath(); ctx.ellipse(.5, .8, .08, .04, 0, 0, TAU); fill(ctx, '#e89a76'); break; }
      case 'whale': ctx.beginPath(); ctx.moveTo(.5, .9); ctx.quadraticCurveTo(.48, .55, .45, .45); ctx.quadraticCurveTo(.2, .38, .08, .2); ctx.quadraticCurveTo(.3, .28, .5, .36); ctx.quadraticCurveTo(.7, .28, .92, .2); ctx.quadraticCurveTo(.8, .38, .55, .45); ctx.quadraticCurveTo(.52, .55, .5, .9); fill(ctx, p.c || '#33415c'); for (let i = 0; i < 20; i++) dot(ctx, .1 + r() * .8, .88 + r() * .06, .008, rgba('#bfe6ff', .9)); break;
      case 'paw': dot(ctx, .5, .62, .17, rgba(c)); for (const [x, y] of [[.3, .4], [.43, .3], [.57, .3], [.7, .4]]) { ctx.beginPath(); ctx.ellipse(x, y, .065, .085, 0, 0, TAU); fill(ctx, c); } break;
      case 'tracks': for (let i = 0; i < 4; i++) { const x = .3 + (i % 2) * .3, y = .85 - i * .22; ctx.save(); ctx.translate(x, y); for (const a of [-.5, 0, .5]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(a) * .09, -Math.cos(a) * .09); stroke(ctx, c, .014); } ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, .05); stroke(ctx, c, .014); ctx.restore(); } break;
      case 'feather': { ctx.save(); ctx.translate(.5, .5); ctx.rotate(-.6); ctx.beginPath(); ctx.moveTo(0, .45); ctx.quadraticCurveTo(.2, .05, 0, -.45); ctx.quadraticCurveTo(-.18, .05, 0, .45); ctx.fillStyle = linGrad(ctx, 0, -.45, 0, .45, [[0, p.c1 || '#6fb7ff'], [1, p.c2 || '#2b4a8a']]); ctx.fill(); ctx.beginPath(); ctx.moveTo(0, .48); ctx.quadraticCurveTo(.03, 0, 0, -.45); stroke(ctx, '#f4f4f4', .008); for (let i = 0; i < 6; i++) { const y = -.3 + i * .12; ctx.beginPath(); ctx.moveTo(.01, y); ctx.lineTo(.12, y - .02); stroke(ctx, '#ffffff', .004, .35); } ctx.restore(); break; }
      case 'web': { for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; ctx.beginPath(); ctx.moveTo(.5, .5); ctx.lineTo(.5 + Math.cos(a) * .46, .5 + Math.sin(a) * .46); stroke(ctx, '#d8d8e0', .004, .9); } for (let k = 1; k <= 8; k++) { ctx.beginPath(); for (let i = 0; i <= 12; i++) { const a = i / 12 * TAU, rr = k * .055; const x = .5 + Math.cos(a) * rr, y = .5 + Math.sin(a) * rr; i ? ctx.quadraticCurveTo(.5 + Math.cos(a - Math.PI / 12) * rr * .92, .5 + Math.sin(a - Math.PI / 12) * rr * .92, x, y) : ctx.moveTo(x, y); } stroke(ctx, '#d8d8e0', .003, .85); } break; }
      case 'owl': { ctx.beginPath(); ctx.ellipse(.5, .55, .3, .36, 0, 0, TAU); fill(ctx, '#8a6a4a'); poly(ctx, [[.22, .3], [.3, .12], [.38, .26]]); fill(ctx, '#8a6a4a'); poly(ctx, [[.78, .3], [.7, .12], [.62, .26]]); fill(ctx, '#8a6a4a'); for (const x of [.38, .62]) { dot(ctx, x, .42, .11, '#f4e4c8'); dot(ctx, x, .42, .06, '#f2a33a'); dot(ctx, x, .42, .03, '#111111'); } poly(ctx, [[.47, .5], [.53, .5], [.5, .58]]); fill(ctx, '#f2a33a'); for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.arc(.38 + (i % 4) * .08, .66 + Math.floor(i / 4) * .07, .03, 0, Math.PI); stroke(ctx, '#5a4430', .006); } break; }
      case 'cat': { ctx.beginPath(); ctx.ellipse(.5, .56, .3, .27, 0, 0, TAU); fill(ctx, p.c || '#3a3a44'); for (const s of [-1, 1]) { poly(ctx, [[.5 + s * .28, .45], [.5 + s * .26, .16], [.5 + s * .1, .33]]); fill(ctx, p.c || '#3a3a44'); } for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(.5 + s * .11, .5, .05, .06, 0, 0, TAU); fill(ctx, '#bde36a'); ctx.beginPath(); ctx.ellipse(.5 + s * .11, .5, .012, .05, 0, 0, TAU); fill(ctx, '#111'); } poly(ctx, [[.47, .6], [.53, .6], [.5, .63]]); fill(ctx, '#ff9fb0'); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(.5 + s * .08, .64); ctx.lineTo(.5 + s * .32, .6 + i * .04); stroke(ctx, '#e8e8e8', .004, .8); } break; }
      case 'fox': { poly(ctx, [[.2, .3], [.5, .85], [.8, .3], [.66, .38], [.62, .12], [.5, .3], [.38, .12], [.34, .38]]); fill(ctx, '#e8742a'); poly(ctx, [[.3, .5], [.5, .85], [.7, .5], [.5, .6]]); fill(ctx, '#ffffff'); dot(ctx, .5, .84, .03, '#1d1d22'); for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(.5 + s * .1, .45, .03, .02, s * .4, 0, TAU); fill(ctx, '#1d1d22'); } break; }
      default: bird(.5, .5, .3);
    }
  },
  items: [
    ['Seagull', { k: 'gull' }], ['Bird Flock', { k: 'flock' }], ['Swallow', { k: 'swallow' }], ['Bat', { k: 'bat' }],
    ['Monarch Butterfly', { k: 'butterfly', w1: '#ff9a2e', w2: '#8a2c0a', spots: '#ffffff', veins: true }], ['Morpho Butterfly', { k: 'butterfly', w1: '#5fd0ff', w2: '#1c3f9e', spots: '#d9f4ff' }],
    ['Swallowtail', { k: 'butterfly', shape: 'swallow', w1: '#ffe27a', w2: '#2b2b2b', veins: true }], ['Luna Moth', { k: 'moth', w1: '#c9f2b0', w2: '#6fa85a', spots: '#f2d36b' }],
    ['Dragonfly', { k: 'dragonfly' }], ['Bumblebee', { k: 'bee' }], ['Ladybug', { k: 'ladybug' }], ['Snail', { k: 'snail' }],
    ['Clownfish', { k: 'fish', c1: '#ff7a1f', c2: '#ffb36b', stripes: true }], ['Koi', { k: 'fish', c1: '#ffffff', c2: '#ffe9e0', spots: '#ff4b2a' }], ['Jellyfish', { k: 'jelly' }], ['Starfish', { k: 'starfish' }],
    ['Seashell', { k: 'shell' }], ['Whale Tail', { k: 'whale' }], ['Paw Print', { k: 'paw' }], ['Bird Tracks', { k: 'tracks' }],
    ['Feather', { k: 'feather' }], ['Spider Web', { k: 'web' }], ['Owl Face', { k: 'owl' }], ['Cat Face', { k: 'cat' }], ['Fox Face', { k: 'fox' }],
  ],
};

// ---------------- ARCHITECTURE ----------------
const ARCH = {
  name: 'Architecture', icon: 'c-texture',
  draw(ctx, p, r) {
    const wall = p.wall || '#e9dcc8', roof = p.roof || '#b5533c', dark = p.dark || '#3a3a46', win = p.win || '#8fd0ff';
    const windows = (x0, y0, x1, y1, cols, rows, lit = 0) => { const w = (x1 - x0) / cols, h = (y1 - y0) / rows; for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { ctx.fillStyle = r() < lit ? '#ffe39a' : win; ctx.fillRect(x0 + i * w + w * .2, y0 + j * h + h * .2, w * .6, h * .6); } };
    switch (p.k) {
      case 'house': ctx.fillStyle = wall; ctx.fillRect(.22, .5, .56, .42); poly(ctx, [[.16, .52], [.5, .2], [.84, .52]]); fill(ctx, roof); ctx.fillStyle = '#7a4a2e'; ctx.fillRect(.45, .7, .1, .22); windows(.26, .56, .44, .7, 1, 1); windows(.56, .56, .74, .7, 1, 1); if (p.chimney) { ctx.fillStyle = '#8a4a3a'; ctx.fillRect(.66, .26, .06, .14); } break;
      case 'tower': ctx.fillStyle = linGrad(ctx, .38, 0, .62, 0, [[0, mixc(wall, '#000', .2)], [.5, wall], [1, mixc(wall, '#000', .25)]]); ctx.fillRect(.38, .3, .24, .62); poly(ctx, [[.34, .32], [.5, .06], [.66, .32]]); fill(ctx, roof); for (let i = 0; i < 4; i++) { ctx.fillStyle = dark; ctx.fillRect(.47, .38 + i * .13, .06, .07); } break;
      case 'castle': { ctx.fillStyle = wall; ctx.fillRect(.18, .45, .64, .47); for (let i = 0; i < 8; i++) ctx.fillRect(.18 + i * .085, .41, .045, .05); for (const x of [.12, .76]) { ctx.fillRect(x, .3, .12, .62); for (let i = 0; i < 3; i++) ctx.fillRect(x + i * .045, .26, .03, .05); } ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(.42, .92); ctx.lineTo(.42, .72); ctx.arc(.5, .72, .08, Math.PI, TAU); ctx.lineTo(.58, .92); ctx.fill(); poly(ctx, [[.76, .3], [.82, .14], [.88, .3]]); fill(ctx, roof); poly(ctx, [[.12, .3], [.18, .14], [.24, .3]]); fill(ctx, roof); break; }
      case 'tower2': { ctx.fillStyle = linGrad(ctx, .3, 0, .7, 0, [[0, '#4a5a78'], [.5, '#8aa0c4'], [1, '#3a4866']]); ctx.fillRect(.32, .08, .36, .86); windows(.34, .12, .66, .92, 5, 14, p.lit || .25); break; }
      case 'skyline': { for (let i = 0; i < 9; i++) { const x = i * .11, w = .09 + r() * .03, h = .25 + r() * .5; ctx.fillStyle = rgba(mixc('#2a3350', '#5d6c96', r())); ctx.fillRect(x, .95 - h, w, h); windows(x, .95 - h + .02, x + w, .93, 3, Math.round(h * 20), .35); } break; }
      case 'arch': { ctx.fillStyle = wall; ctx.beginPath(); ctx.moveTo(.15, .95); ctx.lineTo(.15, .45); ctx.arc(.5, .45, .35, Math.PI, TAU); ctx.lineTo(.85, .95); ctx.lineTo(.68, .95); ctx.lineTo(.68, .45); ctx.arc(.5, .45, .18, 0, Math.PI, true); ctx.lineTo(.32, .95); ctx.closePath(); ctx.fill(); for (let i = 0; i < 11; i++) { const a = Math.PI + i / 10 * Math.PI; ctx.beginPath(); ctx.moveTo(.5 + Math.cos(a) * .18, .45 + Math.sin(a) * .18); ctx.lineTo(.5 + Math.cos(a) * .35, .45 + Math.sin(a) * .35); stroke(ctx, mixc(wall, '#000', .3), .005); } break; }
      case 'column': { ctx.fillStyle = linGrad(ctx, .38, 0, .62, 0, [[0, '#cfc6b6'], [.5, '#f6f0e4'], [1, '#bdb3a2']]); ctx.fillRect(.4, .18, .2, .68); for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(.42 + i * .04, .2); ctx.lineTo(.42 + i * .04, .84); stroke(ctx, '#a89e8c', .004, .7); } ctx.fillStyle = '#e8e0d0'; ctx.fillRect(.32, .1, .36, .08); ctx.fillRect(.34, .86, .32, .07); break; }
      case 'bridge': { ctx.fillStyle = wall; ctx.fillRect(.02, .4, .96, .08); for (let i = 0; i < 3; i++) { const x = .18 + i * .32; ctx.beginPath(); ctx.moveTo(x - .16, .48); ctx.lineTo(x - .16, .95); ctx.lineTo(x - .12, .95); ctx.arc(x, .95, .12, Math.PI, TAU); ctx.lineTo(x + .16, .95); ctx.lineTo(x + .16, .48); ctx.fill(); } break; }
      case 'pagoda': for (let i = 0; i < 4; i++) { const y = .85 - i * .18, w = .34 - i * .06; ctx.fillStyle = wall; ctx.fillRect(.5 - w * .6, y - .1, w * 1.2, .1); ctx.beginPath(); ctx.moveTo(.5 - w - .06, y - .08); ctx.quadraticCurveTo(.5, y - .2, .5 + w + .06, y - .08); ctx.lineTo(.5 + w, y - .12); ctx.lineTo(.5 - w, y - .12); fill(ctx, roof); } break;
      case 'dome': { ctx.fillStyle = wall; ctx.fillRect(.2, .55, .6, .38); ctx.beginPath(); ctx.arc(.5, .55, .26, Math.PI, TAU); ctx.fillStyle = radGrad(ctx, .45, .4, 0, .3, [[0, '#f4e2a8'], [1, roof]]); ctx.fill(); ctx.beginPath(); ctx.moveTo(.5, .29); ctx.lineTo(.5, .18); stroke(ctx, roof, .01); for (let i = 0; i < 5; i++) { ctx.fillStyle = dark; ctx.beginPath(); const x = .27 + i * .115; ctx.moveTo(x, .9); ctx.lineTo(x, .7); ctx.arc(x + .03, .7, .03, Math.PI, TAU); ctx.lineTo(x + .06, .9); ctx.fill(); } break; }
      case 'lighthouse': { poly(ctx, [[.4, .92], [.44, .3], [.56, .3], [.6, .92]]); ctx.save(); ctx.clip(); for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : '#d23a3a'; ctx.fillRect(0, .3 + i * .11, 1, .11); } ctx.restore(); ctx.fillStyle = '#2a2a33'; ctx.fillRect(.42, .2, .16, .1); glow(ctx, .5, .25, .2, '#ffe48a', .6); poly(ctx, [[.4, .2], [.5, .1], [.6, .2]]); fill(ctx, '#2a2a33'); break; }
      case 'windmill': { poly(ctx, [[.38, .92], [.43, .4], [.57, .4], [.62, .92]]); fill(ctx, wall); poly(ctx, [[.4, .42], [.5, .3], [.6, .42]]); fill(ctx, roof); for (let i = 0; i < 4; i++) { ctx.save(); ctx.translate(.5, .38); ctx.rotate(i * Math.PI / 2 + .3); ctx.fillStyle = '#7a5a3a'; ctx.fillRect(-.008, 0, .016, .34); ctx.fillStyle = 'rgba(240,232,214,.9)'; ctx.fillRect(.008, .08, .07, .25); ctx.restore(); } dot(ctx, .5, .38, .02, '#3a2a1a'); break; }
      case 'barn': ctx.fillStyle = '#b8322a'; poly(ctx, [[.15, .92], [.15, .45], [.3, .3], [.7, .3], [.85, .45], [.85, .92]]); ctx.fill(); poly(ctx, [[.12, .46], [.3, .27], [.7, .27], [.88, .46], [.85, .48], [.7, .32], [.3, .32], [.15, .48]]); fill(ctx, '#ffffff'); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = .012; ctx.strokeRect(.38, .6, .24, .32); ctx.beginPath(); ctx.moveTo(.38, .6); ctx.lineTo(.62, .92); ctx.moveTo(.62, .6); ctx.lineTo(.38, .92); ctx.stroke(); break;
      case 'bricks': for (let j = 0; j < 9; j++) for (let i = -1; i < 6; i++) { const x = .05 + i * .18 + (j % 2) * .09, y = .05 + j * .1; ctx.fillStyle = rgba(mixc('#b5533c', '#7a3424', r() * .6)); ctx.fillRect(Math.max(.05, x), y, Math.min(.16, .95 - x), .085); } break;
      case 'door': { ctx.fillStyle = '#6e4428'; ctx.beginPath(); ctx.moveTo(.3, .95); ctx.lineTo(.3, .3); ctx.arc(.5, .3, .2, Math.PI, TAU); ctx.lineTo(.7, .95); ctx.fill(); for (const [x, y, w, h] of [[.34, .35, .14, .25], [.52, .35, .14, .25], [.34, .64, .14, .25], [.52, .64, .14, .25]]) { ctx.strokeStyle = '#4a2c18'; ctx.lineWidth = .008; ctx.strokeRect(x, y, w, h); } dot(ctx, .64, .62, .015, '#f2c84b'); break; }
      case 'window': { ctx.fillStyle = win; ctx.fillRect(.32, .22, .36, .5); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = .02; ctx.strokeRect(.32, .22, .36, .5); ctx.beginPath(); ctx.moveTo(.5, .22); ctx.lineTo(.5, .72); ctx.moveTo(.32, .47); ctx.lineTo(.68, .47); ctx.stroke(); for (const x of [.16, .7]) { ctx.fillStyle = p.shut || '#3f7f63'; ctx.fillRect(x, .22, .14, .5); } ctx.fillStyle = '#6e4428'; ctx.fillRect(.28, .72, .44, .04); for (let i = 0; i < 6; i++) dot(ctx, .32 + i * .07, .7, .025, ['#ff6b8a', '#ffd23a', '#ff8a3d'][i % 3]); break; }
      case 'fence': for (let i = 0; i < 7; i++) { const x = .08 + i * .14; poly(ctx, [[x, .9], [x, .45], [x + .04, .38], [x + .08, .45], [x + .08, .9]]); fill(ctx, '#f2ece0'); } ctx.fillStyle = '#e0d8c8'; ctx.fillRect(.05, .55, .9, .04); ctx.fillRect(.05, .75, .9, .04); break;
      case 'stairs': for (let i = 0; i < 8; i++) { ctx.fillStyle = rgba(mixc('#d6cbb8', '#8f8472', i / 8)); ctx.fillRect(.15 + i * .08, .9 - (i + 1) * .09, .7 - i * .08, .09); } break;
      case 'gothic': { ctx.fillStyle = '#5a5f73'; ctx.beginPath(); ctx.moveTo(.28, .95); ctx.lineTo(.28, .4); ctx.quadraticCurveTo(.28, .12, .5, .05); ctx.quadraticCurveTo(.72, .12, .72, .4); ctx.lineTo(.72, .95); ctx.fill(); ctx.save(); ctx.beginPath(); ctx.moveTo(.31, .92); ctx.lineTo(.31, .4); ctx.quadraticCurveTo(.31, .16, .5, .09); ctx.quadraticCurveTo(.69, .16, .69, .4); ctx.lineTo(.69, .92); ctx.clip(); for (let i = 0; i < 40; i++) { ctx.fillStyle = ['#d23a4a', '#3a6bd2', '#f2c84b', '#3aa86b', '#8a4ad2'][i % 5]; ctx.fillRect(.31 + (i % 5) * .076, .09 + Math.floor(i / 5) * .105, .076, .105); } ctx.restore(); ctx.beginPath(); ctx.moveTo(.5, .09); ctx.lineTo(.5, .92); stroke(ctx, '#2a2a33', .012); break; }
      case 'ruins': for (let i = 0; i < 5; i++) { const x = .12 + i * .18, h = .2 + r() * .55; ctx.fillStyle = linGrad(ctx, x, 0, x + .1, 0, [[0, '#cfc4b0'], [1, '#9a8f7c']]); poly(ctx, [[x, .92], [x, .92 - h], [x + .04, .92 - h - .03], [x + .1, .92 - h + .02], [x + .1, .92]]); ctx.fill(); } ctx.fillStyle = '#9a8f7c'; ctx.fillRect(.08, .9, .84, .04); break;
      case 'roof': for (let j = 0; j < 8; j++) for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(.1 + i * .1 + (j % 2) * .05, .15 + j * .1, .05, 0, Math.PI); fill(ctx, mixc(roof, '#000', r() * .3)); } break;
      case 'gate': { for (const x of [.15, .78]) { ctx.fillStyle = '#7d7d86'; ctx.fillRect(x, .3, .07, .62); dot(ctx, x + .035, .28, .04, '#7d7d86'); } for (let i = 0; i < 9; i++) { const x = .25 + i * .06; ctx.beginPath(); ctx.moveTo(x, .9); ctx.lineTo(x, .45 - Math.sin(i / 8 * Math.PI) * .12); stroke(ctx, '#2a2a33', .01); poly(ctx, [[x - .015, .45 - Math.sin(i / 8 * Math.PI) * .12], [x, .4 - Math.sin(i / 8 * Math.PI) * .12], [x + .015, .45 - Math.sin(i / 8 * Math.PI) * .12]]); fill(ctx, '#2a2a33'); } ctx.beginPath(); ctx.moveTo(.22, .6); ctx.lineTo(.78, .6); stroke(ctx, '#2a2a33', .01); break; }
      default: ctx.fillStyle = wall; ctx.fillRect(.2, .3, .6, .6);
    }
  },
  items: [
    ['Cottage', { k: 'house', chimney: true }], ['Blue House', { k: 'house', wall: '#a9c7e6', roof: '#3a4a6b' }], ['Stone Tower', { k: 'tower', wall: '#b9b2a6', roof: '#5a4a7a' }], ['Castle', { k: 'castle', wall: '#c9c2b4', roof: '#3f5f9e' }],
    ['Skyscraper', { k: 'tower2', lit: .2 }], ['Night Tower', { k: 'tower2', lit: .6, win: '#2d3a5a' }], ['City Skyline', { k: 'skyline' }], ['Masonry Arch', { k: 'arch', wall: '#d9cfbd' }],
    ['Column', { k: 'column' }], ['Arch Bridge', { k: 'bridge', wall: '#b9b0a0' }], ['Tiered Pagoda', { k: 'pagoda', wall: '#d94a3a', roof: '#2f3a4a' }], ['Domed Hall', { k: 'dome', wall: '#f2e6d0', roof: '#3fa38f' }],
    ['Lighthouse', { k: 'lighthouse' }], ['Windmill', { k: 'windmill' }], ['Red Barn', { k: 'barn' }], ['Brick Wall', { k: 'bricks' }],
    ['Wooden Door', { k: 'door' }], ['Window with Shutters', { k: 'window' }], ['Picket Fence', { k: 'fence' }], ['Staircase', { k: 'stairs' }],
    ['Stained Glass Window', { k: 'gothic' }], ['Ancient Ruins', { k: 'ruins' }], ['Clay Roof Tiles', { k: 'roof', roof: '#c4623e' }], ['Iron Gate', { k: 'gate' }], ['Desert House', { k: 'house', wall: '#e8c48f', roof: '#c47a3a' }],
  ],
};

// ---------------- CHARACTER BUILDER (line art, works great in Outline / Mono modes) ----------------
const CHAR = {
  name: 'Character Builder', icon: 'c-sketch',
  draw(ctx, p, r) {
    const ink = p.ink || '#2a2230', skin = p.skin || '#f6d2b8', W = .018;
    const eye = (x, y, s, style) => {
      if (style === 'closed') { ctx.beginPath(); ctx.arc(x, y - s * .2, s, .2, Math.PI - .2); stroke(ctx, ink, W); return; }
      if (style === 'sleepy') { ctx.beginPath(); ctx.ellipse(x, y, s, s * .7, 0, 0, Math.PI); fill(ctx, '#ffffff'); ctx.beginPath(); ctx.arc(x, y + s * .1, s * .45, 0, Math.PI); fill(ctx, ink); ctx.beginPath(); ctx.moveTo(x - s * 1.1, y); ctx.lineTo(x + s * 1.1, y); stroke(ctx, ink, W); return; }
      ctx.beginPath(); ctx.ellipse(x, y, s, s * (style === 'anime' ? 1.3 : 1.1), 0, 0, TAU); fill(ctx, '#ffffff'); stroke(ctx, ink, W * .8);
      ctx.beginPath(); ctx.ellipse(x, y + s * .1, s * .55, s * (style === 'anime' ? .85 : .6), 0, 0, TAU); fill(ctx, p.iris || '#5b8ad6'); dot(ctx, x, y + s * .1, s * .3, rgba(ink));
      dot(ctx, x - s * .25, y - s * .2, s * .18, rgba('#ffffff')); if (style === 'anime') dot(ctx, x + s * .2, y + s * .35, s * .09, rgba('#ffffff'));
      if (style === 'angry') { ctx.beginPath(); ctx.moveTo(x - s * 1.1, y - s * 1.1); ctx.lineTo(x + s * 1.1, y - s * .5); stroke(ctx, ink, W * 1.4); }
    };
    switch (p.k) {
      case 'eyes': eye(.32, .5, .12, p.style); ctx.save(); ctx.translate(1, 0); ctx.scale(-1, 1); eye(.32, .5, .12, p.style); ctx.restore(); break;
      case 'mouth': ctx.beginPath();
        if (p.style === 'smile') { ctx.arc(.5, .35, .25, .35, Math.PI - .35); stroke(ctx, ink, W * 1.3); }
        else if (p.style === 'frown') { ctx.arc(.5, .75, .25, Math.PI + .45, TAU - .45); stroke(ctx, ink, W * 1.3); }
        else if (p.style === 'open') { ctx.moveTo(.25, .42); ctx.quadraticCurveTo(.5, .45, .75, .42); ctx.quadraticCurveTo(.5, .85, .25, .42); fill(ctx, '#7a2638'); stroke(ctx, ink, W); ctx.beginPath(); ctx.ellipse(.5, .66, .12, .06, 0, 0, TAU); fill(ctx, '#ff8ca0'); }
        else if (p.style === 'o') { ctx.ellipse(.5, .5, .1, .13, 0, 0, TAU); fill(ctx, '#7a2638'); stroke(ctx, ink, W); }
        else if (p.style === 'tongue') { ctx.arc(.5, .4, .22, .2, Math.PI - .2); stroke(ctx, ink, W * 1.3); ctx.beginPath(); ctx.ellipse(.56, .64, .08, .1, .2, 0, Math.PI); fill(ctx, '#ff7a90'); stroke(ctx, ink, W * .8); }
        break;
      case 'nose': ctx.beginPath();
        if (p.style === 'dot') { ctx.ellipse(.5, .5, .06, .04, 0, 0, TAU); fill(ctx, mixc(skin, '#000', .25)); }
        else if (p.style === 'line') { ctx.moveTo(.5, .25); ctx.lineTo(.44, .6); ctx.lineTo(.54, .62); stroke(ctx, ink, W); }
        else { ctx.arc(.5, .5, .12, .3, Math.PI - .3); stroke(ctx, ink, W); for (const s of [-1, 1]) dot(ctx, .5 + s * .05, .55, .015, rgba(ink)); }
        break;
      case 'brows': for (const s of [-1, 1]) { ctx.beginPath(); const x = .5 + s * .2, tilt = p.style === 'angry' ? s * -.08 : p.style === 'raised' ? s * .0 : 0, lift = p.style === 'raised' ? -.08 : 0;
          ctx.moveTo(x - .14, .5 + lift + tilt); ctx.quadraticCurveTo(x, .42 + lift + (p.style === 'raised' ? -.04 : 0), x + .14, .5 + lift - tilt); stroke(ctx, ink, W * 2.2); } break;
      case 'head': ctx.beginPath(); if (p.style === 'round') ctx.arc(.5, .5, .38, 0, TAU); else { ctx.moveTo(.5, .08); ctx.bezierCurveTo(.85, .08, .85, .6, .72, .78); ctx.quadraticCurveTo(.5, .98, .28, .78); ctx.bezierCurveTo(.15, .6, .15, .08, .5, .08); } fill(ctx, skin); stroke(ctx, ink, W); break;
      case 'ear': ctx.beginPath(); ctx.moveTo(.4, .2); ctx.bezierCurveTo(.8, .1, .8, .7, .45, .82); ctx.quadraticCurveTo(.38, .7, .45, .6); fill(ctx, skin); stroke(ctx, ink, W); ctx.beginPath(); ctx.moveTo(.48, .3); ctx.bezierCurveTo(.68, .3, .66, .55, .52, .6); stroke(ctx, ink, W * .7); break;
      case 'hair': { const hc = p.hc || '#3a2a20'; ctx.beginPath();
        if (p.style === 'spiky') { ctx.moveTo(.12, .7); for (let i = 0; i <= 8; i++) { const a = Math.PI + i / 8 * Math.PI; ctx.lineTo(.5 + Math.cos(a) * .45, .62 + Math.sin(a) * .5); ctx.lineTo(.5 + Math.cos(a + Math.PI / 16) * .3, .62 + Math.sin(a + Math.PI / 16) * .32); } ctx.lineTo(.88, .7); ctx.quadraticCurveTo(.5, .45, .12, .7); }
        else if (p.style === 'bob') { ctx.moveTo(.12, .85); ctx.bezierCurveTo(.05, .05, .95, .05, .88, .85); ctx.lineTo(.74, .85); ctx.quadraticCurveTo(.76, .45, .55, .38); ctx.quadraticCurveTo(.3, .5, .26, .85); ctx.closePath(); }
        else { for (let i = 0; i < 22; i++) { const a = Math.PI * .9 + i / 21 * Math.PI * 1.2, x = .5 + Math.cos(a) * .36, y = .55 + Math.sin(a) * .36; ctx.moveTo(x + .09, y); ctx.arc(x, y, .09, 0, TAU); } }
        fill(ctx, hc); stroke(ctx, ink, W * .8); break; }
      case 'glasses': for (const s of [-1, 1]) { ctx.beginPath(); if (p.style === 'square') ctx.rect(.5 + s * .2 - .14, .4, .28, .2); else ctx.arc(.5 + s * .2, .5, .13, 0, TAU); fill(ctx, '#bfe3ff', .25); stroke(ctx, ink, W * 1.2); } ctx.beginPath(); ctx.moveTo(.43, .48); ctx.quadraticCurveTo(.5, .44, .57, .48); stroke(ctx, ink, W); break;
      case 'blush': for (const s of [-1, 1]) { glow(ctx, .5 + s * .24, .5, .14, '#ff8aa8', .6); for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(.5 + s * .24 - .06 + i * .05, .53); ctx.lineTo(.5 + s * .24 - .03 + i * .05, .47); stroke(ctx, '#e0567a', .008, .8); } } break;
      case 'freckles': for (const s of [-1, 1]) for (let i = 0; i < 7; i++) dot(ctx, .5 + s * (.14 + r() * .18), .42 + r() * .16, .01 + r() * .008, rgba('#b9764a', .85)); break;
      case 'beard': ctx.beginPath(); ctx.moveTo(.15, .3); ctx.quadraticCurveTo(.18, .9, .5, .92); ctx.quadraticCurveTo(.82, .9, .85, .3); ctx.quadraticCurveTo(.75, .6, .5, .55); ctx.quadraticCurveTo(.25, .6, .15, .3); fill(ctx, p.hc || '#5a3a24'); stroke(ctx, ink, W * .8); break;
      default: eye(.5, .5, .2, 'round');
    }
  },
  items: [
    ['Round Eyes', { k: 'eyes', style: 'round' }], ['Anime Eyes', { k: 'eyes', style: 'anime', iris: '#8a5bd6' }], ['Closed Eyes', { k: 'eyes', style: 'closed' }], ['Angry Eyes', { k: 'eyes', style: 'angry', iris: '#3fa86b' }], ['Sleepy Eyes', { k: 'eyes', style: 'sleepy' }],
    ['Smile', { k: 'mouth', style: 'smile' }], ['Open Laugh', { k: 'mouth', style: 'open' }], ['Frown', { k: 'mouth', style: 'frown' }], ['Surprised Mouth', { k: 'mouth', style: 'o' }], ['Tongue Out', { k: 'mouth', style: 'tongue' }],
    ['Dot Nose', { k: 'nose', style: 'dot' }], ['Line Nose', { k: 'nose', style: 'line' }], ['Button Nose', { k: 'nose', style: 'button' }],
    ['Neutral Brows', { k: 'brows', style: 'neutral' }], ['Angry Brows', { k: 'brows', style: 'angry' }], ['Raised Brows', { k: 'brows', style: 'raised' }],
    ['Oval Head', { k: 'head', style: 'oval' }], ['Round Head', { k: 'head', style: 'round', skin: '#c98d62' }], ['Ear', { k: 'ear' }],
    ['Spiky Hair', { k: 'hair', style: 'spiky', hc: '#f2c84b' }], ['Bob Hair', { k: 'hair', style: 'bob', hc: '#2a1a14' }], ['Curly Hair', { k: 'hair', style: 'curly', hc: '#7a3a1a' }],
    ['Round Glasses', { k: 'glasses', style: 'round' }], ['Rosy Blush', { k: 'blush' }], ['Freckles', { k: 'freckles' }],
  ],
};

// ---------------- LIGHT & SHADOW ----------------
const LIGHT = {
  name: 'Light & Shadow', icon: 'c-air',
  draw(ctx, p, r) {
    const c = p.c || '#fff1c4', c2 = p.c2 || '#7fb7ff';
    switch (p.k) {
      case 'flare': glow(ctx, .5, .5, .35, c, .8, .1); for (let i = 0; i < 6; i++) { const t = .15 + i * .14; ctx.beginPath(); ctx.arc(lerp(.5, .95, t), lerp(.5, .9, t), .02 + r() * .05, 0, TAU); fill(ctx, i % 2 ? c2 : '#ff9fb0', .25); } sparkle(ctx, .5, .5, .3, '#ffffff', .9, .04); break;
      case 'rays': for (let i = 0; i < (p.n || 9); i++) { const x = .1 + i / (p.n || 9) * .8; poly(ctx, [[.5 - .02, 0], [.5 + .02, 0], [x + .06, 1], [x - .03, 1]]); ctx.fillStyle = linGrad(ctx, 0, 0, 0, 1, [[0, c, .55], [1, c, 0]]); ctx.fill(); } break;
      case 'bokeh': for (let i = 0; i < (p.n || 18); i++) { const x = r(), y = r(), s = .03 + r() * .08; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fillStyle = radGrad(ctx, x, y, 0, s, [[0, r() < .5 ? c : c2, .25], [.85, r() < .5 ? c : c2, .45], [1, r() < .5 ? c : c2, 0]]); ctx.fill(); } break;
      case 'spot': poly(ctx, [[.45, .02], [.55, .02], [.9, .9], [.1, .9]]); ctx.fillStyle = linGrad(ctx, 0, 0, 0, .9, [[0, c, .7], [1, c, .15]]); ctx.fill(); ctx.beginPath(); ctx.ellipse(.5, .9, .4, .07, 0, 0, TAU); fill(ctx, c, .5); break;
      case 'orb': glow(ctx, .5, .5, .45, c, .9, .15); break;
      case 'burst': for (let i = 0; i < 36; i++) { const a = i / 36 * TAU, l = .3 + (i % 2) * .15; taper(ctx, [[.5, .5], [.5 + Math.cos(a) * l, .5 + Math.sin(a) * l]], .025, .001, c, .7); } glow(ctx, .5, .5, .2, '#ffffff', 1, .3); break;
      case 'god': for (let i = 0; i < 12; i++) { const a = .5 + (i / 11 - .5) * 1.2; poly(ctx, [[.5, 0], [.5 + .015, 0], [.5 + Math.sin(a - .5) * 1.2 + .04, 1], [.5 + Math.sin(a - .5) * 1.2 - .02, 1]]); ctx.fillStyle = linGrad(ctx, 0, 0, 0, 1, [[0, c, .45 * (i % 3 ? 1 : .5)], [1, c, 0]]); ctx.fill(); } glow(ctx, .5, 0, .2, '#ffffff', .8); break;
      case 'leak': glow(ctx, 0, .3, .7, '#ff7a3d', .55); glow(ctx, .1, .8, .5, '#ffd23a', .45); glow(ctx, .3, .5, .3, '#ff3d7f', .3); break;
      case 'shadow': ctx.beginPath(); ctx.ellipse(.5, .5, .42, p.flat || .14, 0, 0, TAU); ctx.fillStyle = radGrad(ctx, .5, .5, 0, .42, [[0, '#000000', .6], [1, '#000000', 0]]); ctx.save(); ctx.scale(1, 1); ctx.fill(); ctx.restore(); break;
      case 'cast': poly(ctx, [[.3, .7], [.7, .7], [.98, .35], [.62, .35]]); ctx.fillStyle = linGrad(ctx, .3, .7, .98, .35, [[0, '#1a1a2a', .6], [1, '#1a1a2a', 0]]); ctx.fill(); break;
      case 'hatch': for (let i = 0; i < 30; i++) { const x = .05 + i * .03; ctx.beginPath(); ctx.moveTo(x, .9); ctx.lineTo(x + .3, .1); stroke(ctx, '#2a2a33', .005, .25 + .5 * Math.sin(i / 30 * Math.PI)); } if (p.cross) for (let i = 0; i < 20; i++) { const x = .25 + i * .03; ctx.beginPath(); ctx.moveTo(x, .2); ctx.lineTo(x + .25, .8); stroke(ctx, '#2a2a33', .005, .35); } break;
      case 'streak': taper(ctx, [[.05, .55], [.5, .5], [.95, .45]], .002, .002, c, 1); ctx.beginPath(); ctx.ellipse(.5, .5, .45, .02, -.1, 0, TAU); fill(ctx, c, .5); glow(ctx, .5, .5, .12, '#ffffff', .9); break;
      case 'glint': sparkle(ctx, .5, .5, .44, '#ffffff', 1, .05); for (const a of [.785, 2.36]) { ctx.save(); ctx.translate(.5, .5); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, 0, .25, .008, 0, 0, TAU); fill(ctx, '#ffffff', .7); ctx.restore(); } break;
      case 'rim': ctx.beginPath(); ctx.arc(.5, .5, .38, -2.4, -.4); stroke(ctx, c, .05, .9); ctx.beginPath(); ctx.arc(.5, .5, .38, -2.4, -.4); stroke(ctx, '#ffffff', .015, .9); break;
      case 'windowlight': { ctx.save(); ctx.transform(1, 0, -.4, .7, .25, .2); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = rgba(c, .55); ctx.fillRect(.1 + i * .32, .1 + j * .38, .28, .34); } ctx.restore(); break; }
      case 'caustics': { const n = noise(31); for (let i = 0; i < 80; i++) { const x = r(), y = r(); ctx.beginPath(); ctx.ellipse(x, y, .04 + n(x * 5, y * 5) * .05, .02, n(x, y) * 6, 0, TAU); stroke(ctx, c2, .006, .5); } break; }
      case 'highlights': for (let i = 0; i < 14; i++) sparkle(ctx, r(), r(), .02 + r() * .05, i % 3 ? '#ffffff' : c); break;
      case 'vignette': ctx.fillStyle = radGrad(ctx, 1, 1, .2, 1, [[0, '#000000', .7], [1, '#000000', 0]]); ctx.fillRect(0, 0, 1, 1); break;
      case 'neon': ctx.beginPath(); ctx.arc(.5, .5, .32, 0, TAU); stroke(ctx, c2, .08, .25); ctx.beginPath(); ctx.arc(.5, .5, .32, 0, TAU); stroke(ctx, c2, .035, .6); ctx.beginPath(); ctx.arc(.5, .5, .32, 0, TAU); stroke(ctx, '#ffffff', .01, .95); break;
      case 'prism': ['#ff4b4b', '#ff9f3b', '#ffe14b', '#5fd35f', '#4ba3ff', '#8a5bff'].forEach((col, i) => { poly(ctx, [[.2, .5], [.95, .3 + i * .07], [.95, .37 + i * .07]]); fill(ctx, col, .55); }); poly(ctx, [[.2, .3], [.38, .65], [.02, .65]]); fill(ctx, '#dff3ff', .5); break;
      case 'dapple': for (let i = 0; i < 30; i++) { const x = r(), y = r(), s = .03 + r() * .06; blob(ctx, x, y, s, s * .7, r, .3, 12); fill(ctx, i % 4 ? c : '#ffffff', .35); } break;
      case 'candle': glow(ctx, .5, .5, .48, '#ffb347', .5); glow(ctx, .5, .5, .2, '#ffe9b0', .8); break;
      case 'reflect': ctx.beginPath(); ctx.ellipse(.42, .38, .16, .07, -.6, 0, TAU); fill(ctx, '#ffffff', .85); dot(ctx, .62, .55, .035, rgba('#ffffff', .8)); break;
      case 'soft': for (let i = 0; i < 5; i++) glow(ctx, .3 + i * .1, .5 + Math.sin(i) * .05, .2 + i * .02, i % 2 ? c : c2, .3); break;
      case 'gradient': ctx.fillStyle = linGrad(ctx, 0, 0, 1, 0, [[0, '#000000', .65], [1, '#000000', 0]]); ctx.beginPath(); ctx.arc(.5, .5, .45, 0, TAU); ctx.fill(); break;
      default: glow(ctx, .5, .5, .4, c);
    }
  },
  items: [
    ['Lens Flare', { k: 'flare' }], ['Light Rays', { k: 'rays', n: 9 }], ['Bokeh', { k: 'bokeh', n: 22, c: '#ffd36b', c2: '#ff8ac2' }], ['Cool Bokeh', { k: 'bokeh', n: 16, c: '#8ad8ff', c2: '#b48aff' }],
    ['Spotlight', { k: 'spot' }], ['Glow Orb', { k: 'orb' }], ['Sun Burst', { k: 'burst' }], ['God Rays', { k: 'god' }], ['Light Leak', { k: 'leak' }],
    ['Contact Shadow', { k: 'shadow', flat: .1 }], ['Soft Round Shadow', { k: 'shadow', flat: .38 }], ['Cast Shadow', { k: 'cast' }], ['Hatched Shadow', { k: 'hatch' }], ['Crosshatch Shadow', { k: 'hatch', cross: true }],
    ['Light Streak', { k: 'streak' }], ['Glint', { k: 'glint' }], ['Rim Light', { k: 'rim', c: '#ffd9a8' }], ['Window Light', { k: 'windowlight' }], ['Pool Caustics', { k: 'caustics', c2: '#bdf0ff' }],
    ['Sparkle Highlights', { k: 'highlights' }], ['Corner Vignette', { k: 'vignette' }], ['Neon Ring', { k: 'neon', c2: '#ff3dbb' }], ['Prism Rainbow', { k: 'prism' }], ['Dappled Light', { k: 'dapple', c: '#fff4c8' }], ['Candle Glow', { k: 'candle' }],
  ],
};

// ---------------- MATERIALS (procedural texture swatches) ----------------
const MATERIALS = {
  name: 'Materials', icon: 'c-texture',
  draw(ctx, p, r, S) {
    const n = noise(p.seed || 3), C1 = p.c1, C2 = p.c2;
    const col = (t) => { const a = mixc(C1, C2, clamp(t, 0, 1)); return a; };
    const F = {
      wood: (u, v) => { const t = Math.sin((u * 10 + n(u * 3, v * 12) * 4) * Math.PI) * .5 + .5; return [...col(t * .8 + n(u * 40, v * 4, 2) * .2)]; },
      marble: (u, v) => { const t = Math.abs(Math.sin((u + v) * 6 + n(u * 4, v * 4) * 6)); return [...col(Math.pow(t, .3))]; },
      brick: (u, v) => { const row = Math.floor(v * 7), x = u * 4 + (row % 2) * .5, mortar = (v * 7 % 1) < .1 || (x % 1) < .05; return mortar ? [205, 198, 186] : [...col(n(Math.floor(x) * 7.3, row * 3.1, 1) * .7 + n(u * 30, v * 30, 2) * .3)]; },
      tiles: (u, v) => { const gx = u * 4 % 1, gy = v * 4 % 1, g = gx < .04 || gy < .04; return g ? [70, 70, 76] : [...col(n(Math.floor(u * 4) * 5, Math.floor(v * 4) * 5, 1) * .6 + n(u * 20, v * 20, 2) * .4)]; },
      weave: (u, v) => { const a = Math.sin(u * 120) * Math.sin(v * 120), t = (Math.floor(u * 40) + Math.floor(v * 40)) % 2 ? Math.sin(v * 40 * Math.PI % Math.PI) : Math.sin(u * 40 * Math.PI % Math.PI); return [...col(.4 + t * .4 + a * .1)]; },
      denim: (u, v) => { const t = Math.sin((u * 2 + v) * 160) * .5 + .5; return [...col(t * .5 + n(u * 50, v * 50, 2) * .5)]; },
      leather: (u, v) => { const t = n(u * 25, v * 25, 3); return [...col(Math.pow(t, 1.5) + (n(u * 80, v * 80, 1) < .3 ? -.1 : 0))]; },
      brushed: (u, v) => [...col(.4 + n(u * 2, v * 140, 2) * .5 + v * .1)],
      rust: (u, v) => { const t = n(u * 6, v * 6, 5), s = n(u * 30, v * 30, 2); return t > .55 ? [...mixc('#8e3b17', '#c46a2a', s)] : [...col(s)]; },
      concrete: (u, v) => { const t = n(u * 20, v * 20, 4); return [...col(t + (n(u * 120, v * 120, 1) > .8 ? -.25 : 0))]; },
      sand: (u, v) => [...col(n(u * 200, v * 200, 1) * .5 + n(u * 8, v * 3, 3) * .5)],
      grass: (u, v) => { const t = Math.sin(u * 300 + n(u * 10, v * 10) * 20) * .5 + .5; return [...col(t * .6 + n(u * 5, v * 5, 2) * .4)]; },
      gravel: (u, v) => { const t = n(u * 30, v * 30, 2); return [...col(t > .5 ? t : t * .5)]; },
      scales: (u, v) => { const row = Math.floor(v * 10), x = u * 10 + (row % 2) * .5, dx = x % 1 - .5, dy = v * 10 % 1, d = Math.hypot(dx, dy - .1); return [...col(1 - d * 1.3 + n(u * 20, v * 20, 1) * .2)]; },
      honey: (u, v) => { const s = 12, q = (2 / 3 * u * s), rr = (-1 / 3 * u * s + Math.sqrt(3) / 3 * v * s); const d = Math.abs((q % 1) - .5) + Math.abs((rr % 1) - .5); return d > .85 ? [90, 60, 20] : [...col(d)]; },
      cracked: (u, v) => { const t = Math.abs(n(u * 8, v * 8, 2) - .5); return t < .02 ? [60, 40, 30] : [...col(n(u * 30, v * 30, 2))]; },
      ice: (u, v) => { const t = n(u * 6, v * 6, 4); return [...col(t), .85]; },
      paper: (u, v) => { const t = Math.abs(n(u * 5, v * 5, 4) - .5) * 2; return [...col(1 - t * .5)]; },
      carbon: (u, v) => { const x = Math.floor(u * 40), y = Math.floor(v * 40), t = (x + y) % 2 ? (u * 40 % 1) : (v * 40 % 1); return [...col(t * .6 + .2)]; },
      knit: (u, v) => { const x = u * 18 % 1, y = v * 14 % 1, t = Math.abs(x - .5) < .45 - Math.abs(y - .5) * .6 ? 1 - Math.abs(x - .5) * 2 : .2; return [...col(t)]; },
      bark: (u, v) => { const t = n(u * 18, v * 3, 3); return [...col(Math.pow(t, 2) * 1.6)]; },
      moss: (u, v) => [...col(n(u * 40, v * 40, 4) * 1.2)],
      terrazzo: (u, v) => { const t = n(u * 25, v * 25, 1); return t > .72 ? [...mixc('#e26d5c', '#f2c84b', n(u * 9, v * 9, 1))] : t < .2 ? [60, 90, 110] : [...col(.7 + n(u * 60, v * 60, 1) * .3)]; },
      lavarock: (u, v) => { const t = n(u * 20, v * 20, 3); return t > .62 ? [...mixc('#ff7a1f', '#ffd36b', t)] : [...col(t)]; },
      corrugated: (u, v) => [...col(Math.sin(u * 60) * .5 + .5)],
    };
    pixelPatch(ctx, S, F[p.k], { shape: p.shape || 'round', soft: .04 });
  },
  items: [
    ['Wood Grain', { k: 'wood', c1: '#8a5a32', c2: '#d4a06a' }], ['Marble', { k: 'marble', c1: '#7a7a82', c2: '#f4f2ee', seed: 5 }], ['Brick', { k: 'brick', c1: '#7a3424', c2: '#c4623e', shape: 'square' }], ['Stone Tiles', { k: 'tiles', c1: '#8f8a80', c2: '#cfc8bb', shape: 'square' }],
    ['Fabric Weave', { k: 'weave', c1: '#a85a3a', c2: '#e9c39a' }], ['Denim', { k: 'denim', c1: '#1f3a6b', c2: '#6f8fc4' }], ['Leather', { k: 'leather', c1: '#4a2a18', c2: '#a8643a', seed: 8 }], ['Brushed Metal', { k: 'brushed', c1: '#6f7680', c2: '#e2e6ec' }],
    ['Rust', { k: 'rust', c1: '#6b5a4f', c2: '#9a8f86', seed: 11 }], ['Concrete', { k: 'concrete', c1: '#7f7f80', c2: '#c7c6c2' }], ['Sand', { k: 'sand', c1: '#c79a5a', c2: '#f2d9a6' }], ['Grass Patch', { k: 'grass', c1: '#2f6b2a', c2: '#8fd16a' }],
    ['Gravel', { k: 'gravel', c1: '#4f4c48', c2: '#bdb6aa', seed: 14 }], ['Reptile Scales', { k: 'scales', c1: '#1f4a2a', c2: '#8fd16a' }], ['Honeycomb', { k: 'honey', c1: '#f2a81d', c2: '#ffe08a', shape: 'square' }], ['Cracked Earth', { k: 'cracked', c1: '#8a5a3a', c2: '#d6a26a', seed: 17 }],
    ['Ice', { k: 'ice', c1: '#9fd2f0', c2: '#ffffff' }], ['Crumpled Paper', { k: 'paper', c1: '#c9c2b2', c2: '#fbf8f0', seed: 19 }], ['Carbon Fiber', { k: 'carbon', c1: '#141418', c2: '#5a5a66', shape: 'square' }], ['Knit', { k: 'knit', c1: '#7a1f2f', c2: '#e86f7f' }],
    ['Tree Bark', { k: 'bark', c1: '#2e1d12', c2: '#8a6a4a', seed: 21 }], ['Moss', { k: 'moss', c1: '#24461c', c2: '#9fd16a', seed: 23 }], ['Terrazzo', { k: 'terrazzo', c1: '#cfc8bb', c2: '#f4f0e8', shape: 'square' }], ['Lava Rock', { k: 'lavarock', c1: '#1a1414', c2: '#5a4a46', seed: 25 }],
    ['Corrugated Metal', { k: 'corrugated', c1: '#6f7680', c2: '#d6dbe2', shape: 'square' }],
  ],
};

// ---------------- CINEMATIC EFFECTS ----------------
const CINE = {
  name: 'Cinematic Effects', icon: 'c-effect',
  draw(ctx, p, r) {
    const c = p.c || '#ffd36b', c2 = p.c2 || '#ff5a1f', ink = p.ink || '#1d1d22';
    switch (p.k) {
      case 'explosion': { for (let i = 0; i < 26; i++) { const a = r() * TAU, d = r() * .25; glow(ctx, .5 + Math.cos(a) * d, .55 + Math.sin(a) * d, .12 + r() * .1, r() < .5 ? c : c2, .7); } for (let i = 0; i < 14; i++) { const a = r() * TAU, d = .3 + r() * .1; glow(ctx, .5 + Math.cos(a) * d, .55 + Math.sin(a) * d * .8, .08, '#5a5a60', .5); } glow(ctx, .5, .55, .15, '#ffffff', .95, .3); break; }
      case 'speed': for (let i = 0; i < 40; i++) { const y = r(), l = .2 + r() * .6, x = r() * (1 - l); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y); stroke(ctx, ink, .004 + r() * .008, .5 + r() * .4); } break;
      case 'impact': star(ctx, .5, .5, p.n || 12, .46, .22, r() * TAU); ctx.fillStyle = radGrad(ctx, .5, .5, 0, .46, [[0, '#ffffff'], [.4, c], [1, c2]]); ctx.fill(); stroke(ctx, ink, .012); break;
      case 'pow': { const n = 14; ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TAU, rr = i % 2 ? .25 + r() * .05 : .42 + r() * .06; i ? ctx.lineTo(.5 + Math.cos(a) * rr, .5 + Math.sin(a) * rr * .85) : ctx.moveTo(.5 + rr, .5); } ctx.closePath(); fill(ctx, c); stroke(ctx, ink, .02); star(ctx, .5, .5, n, .26, .16); fill(ctx, c2); break; }
      case 'focus': for (let i = 0; i < 90; i++) { const a = r() * TAU, w = .004 + r() * .01; poly(ctx, [[.5 + Math.cos(a - w) * .75, .5 + Math.sin(a - w) * .75], [.5 + Math.cos(a + w) * .75, .5 + Math.sin(a + w) * .75], [.5 + Math.cos(a) * (.25 + r() * .15), .5 + Math.sin(a) * (.25 + r() * .15)]]); fill(ctx, ink, .9); } break;
      case 'blur': for (let i = 0; i < 12; i++) { const y = .3 + i * .035; ctx.beginPath(); ctx.moveTo(.05, y); ctx.lineTo(.95, y); ctx.strokeStyle = linGrad(ctx, .05, 0, .95, 0, [[0, c, 0], [.7, c, .5], [1, c, .9]]); ctx.lineWidth = .02; ctx.stroke(); } break;
      case 'shock': for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(.5, .5, .1 + i * .11, (.1 + i * .11) * .4, 0, 0, TAU); stroke(ctx, i % 2 ? c : '#ffffff', .02 - i * .004, .9 - i * .2); } break;
      case 'debris': for (let i = 0; i < 26; i++) { const a = r() * TAU, d = .1 + r() * .35, x = .5 + Math.cos(a) * d, y = .5 + Math.sin(a) * d, s = .015 + r() * .04; poly(ctx, [[x, y - s], [x + s * .8, y + s * .3], [x - s * .6, y + s * .7]]); fill(ctx, mixc('#5a4a3a', '#a89482', r())); } break;
      case 'shatter': { for (let i = 0; i < 18; i++) { const a = i / 18 * TAU + (r() - .5) * .2; ctx.beginPath(); ctx.moveTo(.5, .5); let x = .5, y = .5; for (let k = 0; k < 4; k++) { x += Math.cos(a + (r() - .5) * .4) * .12; y += Math.sin(a + (r() - .5) * .4) * .12; ctx.lineTo(x, y); } stroke(ctx, '#e8f6ff', .005, .9); }
        for (let k = 1; k < 4; k++) { ctx.beginPath(); for (let i = 0; i <= 18; i++) { const a = i / 18 * TAU, rr = k * .11 + (r() - .5) * .03; i ? ctx.lineTo(.5 + Math.cos(a) * rr, .5 + Math.sin(a) * rr) : ctx.moveTo(.5 + rr, .5); } stroke(ctx, '#e8f6ff', .004, .7); } break; }
      case 'beam': ctx.beginPath(); ctx.moveTo(.05, .5); ctx.lineTo(.95, .5); stroke(ctx, c2, .16, .25); ctx.beginPath(); ctx.moveTo(.05, .5); ctx.lineTo(.95, .5); stroke(ctx, c2, .07, .6); ctx.beginPath(); ctx.moveTo(.05, .5); ctx.lineTo(.95, .5); stroke(ctx, '#ffffff', .025); glow(ctx, .05, .5, .12, c2, .9); break;
      case 'flash': star(ctx, .5, .5, 8, .44, .08, r()); fill(ctx, '#ffffff', .9); glow(ctx, .5, .5, .3, c, .8, .2); break;
      case 'dustkick': for (let i = 0; i < 30; i++) { const a = Math.PI + r() * Math.PI, d = r() * .4; glow(ctx, .5 + Math.cos(a) * d, .85 + Math.sin(a) * d * .5, .06 + r() * .06, '#c9a97a', .5); } break;
      case 'burn': ctx.fillStyle = radGrad(ctx, .15, .2, .05, .7, [[0, '#ffffff', .95], [.3, '#ffd36b', .8], [.6, '#ff5a1f', .5], [1, '#5a0f05', 0]]); ctx.fillRect(0, 0, 1, 1); break;
      case 'tunnel': for (let i = 0; i < 120; i++) { const a = r() * TAU, r0 = .05 + r() * .2, r1 = r0 + .1 + r() * .3; ctx.beginPath(); ctx.moveTo(.5 + Math.cos(a) * r0, .5 + Math.sin(a) * r0); ctx.lineTo(.5 + Math.cos(a) * r1, .5 + Math.sin(a) * r1); stroke(ctx, r() < .5 ? c : '#ffffff', .004, .8); } break;
      case 'slash': taper(ctx, curvePts(.1, .85, .45, .2, .95, .15, 30), .002, .07, '#ffffff', .95); taper(ctx, curvePts(.12, .88, .48, .26, .95, .2, 30), .002, .03, c2, .6); break;
      case 'cone': for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(.15, .5, .15 + i * .16, -.5, .5); stroke(ctx, c, .015, .8 - i * .12); } break;
      case 'crack': { ctx.beginPath(); ctx.ellipse(.5, .7, .4, .1, 0, 0, TAU); fill(ctx, '#000000', .25); for (let i = 0; i < 9; i++) { const a = Math.PI + (i / 8) * Math.PI * .9 + .1; let x = .5, y = .7; ctx.beginPath(); ctx.moveTo(x, y); for (let k = 0; k < 4; k++) { x += Math.cos(a) * .1 * (1 + r()); y += Math.sin(a) * .03 * (1 + r()) + (r() - .3) * .03; ctx.lineTo(x, y); } stroke(ctx, ink, .01); } break; }
      case 'electric': for (let k = 0; k < 5; k++) { const pts = [[.5, .5]]; let x = .5, y = .5; const a = r() * TAU; for (let i = 0; i < 7; i++) { x += Math.cos(a + (r() - .5) * 1.2) * .07; y += Math.sin(a + (r() - .5) * 1.2) * .07; pts.push([x, y]); } poly(ctx, pts, false); stroke(ctx, c2, .02, .4); poly(ctx, pts, false); stroke(ctx, '#ffffff', .006); } glow(ctx, .5, .5, .1, c2, .9); break;
      case 'glitch': for (let i = 0; i < 26; i++) { ctx.fillStyle = ['#ff2d6b', '#2de1ff', '#ffffff', '#1d1d22'][i % 4]; ctx.globalAlpha = .7; ctx.fillRect(r() * .8, r(), .05 + r() * .3, .01 + r() * .04); } ctx.globalAlpha = 1; break;
      case 'halftone': for (let y = 0; y < 22; y++) for (let x = 0; x < 22; x++) { const u = (x + .5) / 22, v = (y + .5) / 22, d = Math.hypot(u - .5, v - .5); if (d < .48) dot(ctx, u, v, .022 * (1 - d * 2), rgba(ink)); } break;
      case 'heavyrain': for (let i = 0; i < 140; i++) { const x = r() * 1.3 - .2, y = r(), l = .1 + r() * .15; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + .08, y + l); stroke(ctx, '#cfe3f5', .004, .3 + r() * .5); } break;
      case 'dirt': for (let i = 0; i < 40; i++) glow(ctx, r(), r(), .02 + r() * .08, '#ffffff', .12); for (let i = 0; i < 12; i++) { ctx.beginPath(); const x = r(), y = r(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + .05, y + .05, x + .1 * r(), y + .12 * r()); stroke(ctx, '#ffffff', .003, .3); } break;
      case 'muzzleflare': for (let i = 0; i < 3; i++) { poly(ctx, [[.1, .5], [.95, .5 - .06 + i * .06], [.95, .5 - .03 + i * .06]]); fill(ctx, i === 1 ? '#ffffff' : c, .85); } glow(ctx, .15, .5, .15, c, .9); break;
      case 'smokeboom': { for (let i = 0; i < 24; i++) { const a = r() * TAU, d = r() * .35; glow(ctx, .5 + Math.cos(a) * d, .5 + Math.sin(a) * d * .7, .1 + r() * .1, mixc('#5a5a62', '#c9c9cf', r()), .65); } break; }
      default: star(ctx, .5, .5, 10, .4, .2); fill(ctx, c);
    }
  },
  items: [
    ['Explosion', { k: 'explosion' }], ['Speed Lines', { k: 'speed' }], ['Impact Star', { k: 'impact', n: 12 }], ['Comic Burst', { k: 'pow', c: '#ffe14b', c2: '#ff4b4b' }], ['Focus Lines', { k: 'focus' }],
    ['Motion Streaks', { k: 'blur', c: '#9fd8ff' }], ['Shockwave', { k: 'shock', c: '#bfe6ff' }], ['Flying Debris', { k: 'debris' }], ['Glass Shatter', { k: 'shatter' }], ['Energy Beam', { k: 'beam', c2: '#3fd0ff' }],
    ['Laser Blast', { k: 'beam', c2: '#ff3d5a' }], ['Spark Flash', { k: 'flash' }], ['Dust Kick', { k: 'dustkick' }], ['Film Burn', { k: 'burn' }], ['Light-speed Tunnel', { k: 'tunnel', c: '#bfe6ff' }],
    ['Slash Arc', { k: 'slash', c2: '#7fd8ff' }], ['Sonic Cone', { k: 'cone', c: '#ffffff' }], ['Ground Crack', { k: 'crack' }], ['Electric Arcs', { k: 'electric', c2: '#b48aff' }], ['Glitch Blocks', { k: 'glitch' }],
    ['Halftone Burst', { k: 'halftone' }], ['Heavy Rain Streaks', { k: 'heavyrain' }], ['Lens Dirt', { k: 'dirt' }], ['Flare Spikes', { k: 'muzzleflare' }], ['Smoke Explosion', { k: 'smokeboom' }],
  ],
};

export const CRAFTED = [WEATHER, MAGIC, ANIMALS, ARCH, CHAR, LIGHT, MATERIALS, CINE];
