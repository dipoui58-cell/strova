// Milestone 8: drawing guides (2D grid, isometric, 1/2/3-point perspective, Bangla lettering), rulers,
// and Drawing Assist (strokes snap to the guide's lines). Guides are drawn in screen space on #guides;
// all geometry lives in document pixels so it follows zoom, pan, rotation and flip.

export const GUIDE_TYPES = {
  off: 'Off', grid: '2D grid', iso: 'Isometric', p1: 'Perspective · 1 point', p2: 'Perspective · 2 point', p3: 'Perspective · 3 point', bangla: 'Bangla lettering',
};
export const RULER_UNITS = { px: 'px', mm: 'mm', cm: 'cm', in: 'in' };

const DEFAULT_VPS = { p1: [[.5, .42]], p2: [[-.25, .42], [1.25, .42]], p3: [[-.25, .3], [1.25, .3], [.5, 1.9]] };
export function defaultGuide() {
  return { type: 'off', size: 120, density: 24, opacity: .55, assist: false, slant: 0, vps: structuredClone(DEFAULT_VPS) };
}
export const isPersp = (t) => t === 'p1' || t === 'p2' || t === 'p3';
export const resetVps = (g) => { g.vps[g.type] = structuredClone(DEFAULT_VPS[g.type]); };
export const vpsDoc = (g, d) => (isPersp(g.type) ? g.vps[g.type].map(([x, y]) => [x * d.w, y * d.h]) : []);

// Bangla lettering rows: ascender zone (ি ী ৈ ৌ marks above the matra), matra (headline), body, baseline, descender (ু ূ ৃ).
export function letterRows(g, d) {
  const xh = g.size, asc = xh * .45, desc = xh * .42, gap = xh * .38, pitch = asc + xh + desc + gap, rows = [];
  for (let top = gap / 2; top + asc + xh + desc <= d.h + 1; top += pitch) {
    const matra = top + asc, base = matra + xh;
    rows.push({ asc: top, matra, mid: matra + xh * .5, base, desc: base + desc });
  }
  return rows;
}

export function drawGuide(ctx, engine, g, { edit = false } = {}) {
  const d = engine.doc; if (!d || !g || g.type === 'off') return;
  const S = (x, y) => engine.docToScreen(x, y);
  const R = Math.hypot(d.w, d.h);
  ctx.save();
  const c = [S(0, 0), S(d.w, 0), S(d.w, d.h), S(0, d.h)];
  ctx.beginPath(); c.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip();
  const seg = (x0, y0, x1, y1) => { const [a, b] = S(x0, y0), [e, f] = S(x1, y1); ctx.moveTo(a, b); ctx.lineTo(e, f); };
  // Parallel lines n·p = k*step across the doc (n is a unit normal).
  const family = (nx, ny, step) => {
    const ks = [[0, 0], [d.w, 0], [d.w, d.h], [0, d.h]].map(([x, y]) => (x * nx + y * ny) / step);
    const k0 = Math.floor(Math.min(...ks)), k1 = Math.ceil(Math.max(...ks));
    if (k1 - k0 > 2000) return;
    for (let k = k0; k <= k1; k++) { const px = nx * k * step, py = ny * k * step; seg(px - ny * R * 2, py + nx * R * 2, px + ny * R * 2, py - nx * R * 2); }
  };
  const stroke = (color, width, alpha, dash = []) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]); };
  const A = g.opacity, blue = '#3BA4FF';

  if (g.type === 'grid') {
    ctx.beginPath(); family(1, 0, g.size); family(0, 1, g.size); stroke(blue, 1, A);
  } else if (g.type === 'iso') {
    const h = g.size * Math.sqrt(3) / 2;
    ctx.beginPath(); family(1, 0, h); family(-.5, Math.sqrt(3) / 2, h); family(.5, Math.sqrt(3) / 2, h); stroke(blue, 1, A);
  } else if (isPersp(g.type)) {
    const vps = vpsDoc(g, d), n = g.density;
    ctx.beginPath();
    for (const [vx, vy] of vps) {
      // Rays fan over the angle the canvas covers as seen from the vanishing point.
      const inside = vx >= 0 && vx <= d.w && vy >= 0 && vy <= d.h;
      const base = Math.atan2(d.h / 2 - vy, d.w / 2 - vx);
      let lo = -Math.PI, hi = Math.PI;
      if (!inside) {
        const rel = [[0, 0], [d.w, 0], [d.w, d.h], [0, d.h]].map(([x, y]) => { let a = Math.atan2(y - vy, x - vx) - base; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; });
        lo = Math.min(...rel); hi = Math.max(...rel);
      }
      for (let i = 0; i <= n; i++) { const a = base + lo + (hi - lo) * (i / n); seg(vx, vy, vx + Math.cos(a) * R * 4, vy + Math.sin(a) * R * 4); }
    }
    if (g.type === 'p1') { const s = Math.max(d.w, d.h) / Math.max(4, n / 2); family(1, 0, s); family(0, 1, s); }
    if (g.type === 'p2') family(1, 0, Math.max(d.w, d.h) / Math.max(4, n / 2));
    stroke(blue, 1, A * .8);
    // Horizon line through the first two vanishing points (or level through the single one).
    const [h0, h1] = vps.length > 1 ? [vps[0], vps[1]] : [vps[0], [vps[0][0] + 1, vps[0][1]]];
    const dx = h1[0] - h0[0], dy = h1[1] - h0[1], L = Math.hypot(dx, dy) || 1;
    ctx.beginPath(); seg(h0[0] - dx / L * R * 4, h0[1] - dy / L * R * 4, h0[0] + dx / L * R * 4, h0[1] + dy / L * R * 4); stroke('#FF8A3D', 1.6, Math.min(1, A + .2));
  } else if (g.type === 'bangla') {
    const rows = letterRows(g, d);
    const hl = (y, color, w, a, dash) => { ctx.beginPath(); seg(0, y, d.w, y); stroke(color, w, a, dash); };
    for (const r of rows) {
      hl(r.asc, blue, 1, A * .7, [6, 5]);
      hl(r.matra, '#FF5A5F', 2.2, Math.min(1, A + .25));
      hl(r.mid, blue, 1, A * .45, [2, 4]);
      hl(r.base, blue, 1.4, A);
      hl(r.desc, blue, 1, A * .7, [6, 5]);
    }
    if (g.slant) {
      const t = Math.tan(g.slant * Math.PI / 180), step = g.size * .9;
      ctx.beginPath();
      for (let x = -d.h * Math.abs(t) - step; x < d.w + d.h * Math.abs(t) + step; x += step) seg(x + d.h * t, 0, x, d.h);
      stroke(blue, 1, A * .35);
    }
    if (rows[0]) { // zone labels on the first row
      const z = engine.view.zoom, fs = Math.max(9, Math.min(14, g.size * z * .18));
      ctx.globalAlpha = Math.min(1, A + .3); ctx.fillStyle = '#FF5A5F'; ctx.font = `600 ${fs}px "Hind Siliguri","Noto Sans Bengali",system-ui,sans-serif`; ctx.textBaseline = 'bottom';
      const lab = (txt, y, col) => { const [x, yy] = S(6 / z, y); ctx.fillStyle = col; ctx.fillText(txt, x, yy - 2); };
      lab('মাত্রা', rows[0].matra, '#FF5A5F'); lab('base', rows[0].base, blue);
    }
  }
  ctx.restore();
  if (isPersp(g.type)) { // vanishing point handles (may sit outside the canvas)
    for (const [vx, vy] of vpsDoc(g, d)) {
      const [x, y] = S(vx, vy);
      ctx.beginPath(); ctx.arc(x, y, edit ? 13 : 6, 0, Math.PI * 2);
      ctx.globalAlpha = 1; ctx.fillStyle = edit ? 'rgba(255,138,61,.35)' : 'rgba(255,138,61,.8)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#FF8A3D'; ctx.stroke();
      if (edit) { ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); }
    }
  }
  ctx.globalAlpha = 1;
}

// Rulers along the top and left edges of the canvas area. Units use the project DPI.
export function drawRulers(ctx, engine, unit, dpi, { top = 0, cursor = null } = {}) {
  const d = engine.doc; if (!d) return;
  const W = ctx.canvas.clientWidth, H = ctx.canvas.clientHeight, T = 22, v = engine.view;
  const per = { px: 1, in: dpi, cm: dpi / 2.54, mm: dpi / 25.4 }[unit] || 1; // doc px per unit
  ctx.save();
  ctx.fillStyle = 'rgba(18,18,20,.88)'; ctx.fillRect(0, top, W, T); ctx.fillRect(0, top + T, T, H - top - T);
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, top + T + .5); ctx.lineTo(W, top + T + .5); ctx.moveTo(T - .5, top + T); ctx.lineTo(T - .5, H); ctx.stroke();
  const rot = ((v.rot % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  ctx.font = '500 9.5px system-ui, sans-serif'; ctx.fillStyle = '#9A9AA0'; ctx.textBaseline = 'top';
  if (Math.min(rot, 2 * Math.PI - rot) > .01) { ctx.fillText('Reset rotation to use rulers', T + 8, top + 6); ctx.restore(); return; }
  const pxPerUnit = per * v.zoom; // screen px per unit
  const nice = [1, 2, 5]; let major = 1;
  outer: for (let e = -3; e < 9; e++) for (const m of nice) { major = m * 10 ** e; if (major * pxPerUnit >= 64) break outer; }
  const sub = major * pxPerUnit / 10 >= 6 ? 10 : major * pxPerUnit / 5 >= 6 ? 5 : 2;
  const fmt = (u) => (Math.abs(u) < 1e-9 ? '0' : (+u.toFixed(3)).toString());
  // Horizontal: doc x of screen column; vertical: doc y of screen row (flip mirrors x).
  const sx0 = engine.screenToDoc(0, 0)[0] / per, sx1 = engine.screenToDoc(W, 0)[0] / per;
  const sy0 = engine.screenToDoc(0, 0)[1] / per, sy1 = engine.screenToDoc(0, H)[1] / per;
  ctx.beginPath();
  const step = major / sub;
  for (let u = Math.floor(Math.min(sx0, sx1) / step) * step; u <= Math.max(sx0, sx1); u += step) {
    const x = engine.docToScreen(u * per, 0)[0]; if (x < T) continue;
    const k = Math.round(u / step), isMajor = k % sub === 0, len = isMajor ? 10 : (sub === 10 && k % 5 === 0 ? 6 : 3.5);
    ctx.moveTo(Math.round(x) + .5, top + T); ctx.lineTo(Math.round(x) + .5, top + T - len);
    if (isMajor) ctx.fillText(fmt(u), x + 3, top + 2);
  }
  for (let u = Math.floor(Math.min(sy0, sy1) / step) * step; u <= Math.max(sy0, sy1); u += step) {
    const y = engine.docToScreen(0, u * per)[1]; if (y < top + T) continue;
    const k = Math.round(u / step), isMajor = k % sub === 0, len = isMajor ? 10 : (sub === 10 && k % 5 === 0 ? 6 : 3.5);
    ctx.moveTo(T, Math.round(y) + .5); ctx.lineTo(T - len, Math.round(y) + .5);
    if (isMajor) { ctx.save(); ctx.translate(2, y + 3); ctx.rotate(Math.PI / 2); ctx.fillText(fmt(u), 0, -9); ctx.restore(); }
  }
  ctx.strokeStyle = '#7A7A80'; ctx.stroke();
  // Doc edges + cursor markers
  ctx.fillStyle = 'rgba(212,242,90,.25)';
  const [ex0] = engine.docToScreen(0, 0), [ex1] = engine.docToScreen(d.w, 0);
  ctx.fillRect(Math.max(T, Math.min(ex0, ex1)), top + T - 2, Math.abs(ex1 - ex0), 2);
  const ey0 = engine.docToScreen(0, 0)[1], ey1 = engine.docToScreen(0, d.h)[1];
  ctx.fillRect(T - 2, Math.max(top + T, Math.min(ey0, ey1)), 2, Math.abs(ey1 - ey0));
  if (cursor) {
    ctx.strokeStyle = '#D4F25A'; ctx.beginPath();
    ctx.moveTo(cursor.sx + .5, top); ctx.lineTo(cursor.sx + .5, top + T); ctx.moveTo(0, cursor.sy + .5); ctx.lineTo(T, cursor.sy + .5); ctx.stroke();
  }
  ctx.fillStyle = '#16161A'; ctx.fillRect(0, top, T, T);
  ctx.fillStyle = '#D4F25A'; ctx.textAlign = 'center'; ctx.fillText(unit, T / 2, top + 6);
  ctx.restore();
}

// Drawing Assist: the stroke's first few px pick the nearest guide direction; then every point is
// projected onto that straight line (perspective lines run through their vanishing point).
export class Snapper {
  constructor(g, d, zoom) { this.g = g; this.d = d; this.min = 10 / zoom; this.buf = []; this.dir = null; this.o = null; }
  dirs(o) {
    const g = this.g, deg = (a) => [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)];
    const toward = ([vx, vy]) => { const dx = vx - o.x, dy = vy - o.y, L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; };
    if (g.type === 'grid') return [[1, 0], [0, 1]];
    if (g.type === 'iso') return [deg(90), deg(30), deg(150)];
    if (g.type === 'bangla') return [[1, 0], deg(90 - g.slant)];
    const v = vpsDoc(g, this.d).map(toward);
    if (g.type === 'p1') return [...v, [1, 0], [0, 1]];
    if (g.type === 'p2') return [...v, [0, 1]];
    return v;
  }
  feed(pts) {
    if (this.dir) return pts.map((p) => this.proj(p));
    if (!this.o) this.o = pts[0];
    this.buf.push(...pts);
    const last = this.buf[this.buf.length - 1], mx = last.x - this.o.x, my = last.y - this.o.y, L = Math.hypot(mx, my);
    if (L < this.min) return [];
    let best = null, bc = -1;
    for (const [dx, dy] of this.dirs(this.o)) { const c = Math.abs(mx * dx + my * dy) / L; if (c > bc) { bc = c; best = [dx, dy]; } }
    this.dir = best;
    const out = this.buf.map((p) => this.proj(p)); this.buf = [];
    return out;
  }
  flush() { const b = this.buf; this.buf = []; return b; } // a dot/short tap: draw it as-is
  proj(p) { const [dx, dy] = this.dir, o = this.o, t = (p.x - o.x) * dx + (p.y - o.y) * dy; return { ...p, x: o.x + dx * t, y: o.y + dy * t }; }
}
