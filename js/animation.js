// Animation Assist: every top-level layer (or group, with its clipping layers) is one frame.
// Timeline strip, onion skins (previous frames red, next frames green), playback, GIF / MP4 export.
import { $, toast, showMenu } from './ui.js';
import { encodeGIF } from './gif.js';
import { pickMime } from './timelapse.js';

export const ANIM_DEFAULT = { on: false, fps: 8, onion: 2, onionOp: .45, tint: true, bg: false, loop: 'loop' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Animation {
  constructor(ed) {
    this.ed = ed; this.cfg = { ...ANIM_DEFAULT }; this.timer = 0;
    this.bar = $('#anim-bar'); this.strip = $('#an-strip');
    $('#an-play').onclick = () => (this.timer ? this.stop() : this.play());
    $('#an-add').onclick = () => this.addFrame();
    $('#an-set').onclick = (ev) => this.settings(ev.currentTarget);
    $('#an-close').onclick = () => this.toggle(false);
    this.strip.onclick = (ev) => { const b = ev.target.closest('[data-u]'); if (b) this.select(+b.dataset.u); };
  }
  get e() { return this.ed.engine; }

  load(p) { this.stop(); this.cfg = { ...ANIM_DEFAULT, ...(p.anim || {}) }; p.anim = this.cfg; this.apply(); }
  apply() {
    this.e.anim = this.cfg.on ? this.cfg : null;
    this.bar.hidden = !this.cfg.on;
    this.ed.el.classList.toggle('anim-on', this.cfg.on);
    if (this.e.doc) this.e.dirty();
    this.refresh();
  }
  toggle(on = !this.cfg.on) {
    this.stop(); this.cfg.on = on; this.apply(); this.ed.scheduleSave();
    if (on) toast('Animation: each layer is a frame', 1600);
  }

  // Frame list as unit indices (the background unit is not a frame).
  frames(units = this.e.units()) { return units.map((_, u) => u).filter((u) => !(this.cfg.bg && u === 0)); }

  select(u) {
    this.stop();
    const units = this.e.units(); if (!units[u]) return;
    this.e.selectLayer(units[u][1] - 1); this.e.dirty();
  }

  refresh() {
    if (!this.cfg.on || !this.e.doc) return;
    clearTimeout(this._rt);
    this._rt = setTimeout(() => this._refresh(), 60);
  }
  _refresh() {
    const e = this.e, units = e.units(), cur = this.timer ? e.anim.play : e.unitOf(e.doc.active, units);
    const fr = this.frames(units);
    this.strip.textContent = '';
    if (this.cfg.bg && units[0]) this.strip.append(this.cell(units, 0, cur, 'BG'));
    fr.forEach((u, k) => this.strip.append(this.cell(units, u, cur, String(k + 1))));
    this.strip.querySelector('.cur')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('#an-play').classList.toggle('on', !!this.timer);
  }
  cell(units, u, cur, label) {
    const b = document.createElement('button'); b.className = `an-cell${u === cur ? ' cur' : ''}${label === 'BG' ? ' bg' : ''}`; b.dataset.u = u;
    const c = document.createElement('canvas'), d = this.e.doc, k = 54 / Math.max(d.w, d.h);
    c.width = Math.max(1, Math.round(d.w * k)); c.height = Math.max(1, Math.round(d.h * k));
    const x = c.getContext('2d');
    if (d.bg?.[3] > 0) { x.fillStyle = `rgba(${d.bg.slice(0, 3).map((v) => Math.round(v * 255)).join(',')},${d.bg[3]})`; x.fillRect(0, 0, c.width, c.height); }
    const [i, j] = units[u];
    for (let n = i; n < j; n++) {
      const l = d.layers[n]; if (!l.visible) continue;
      const img = this.e.layerImageData(l, 54); const t = document.createElement('canvas'); t.width = img.width; t.height = img.height;
      t.getContext('2d').putImageData(img, 0, 0); x.globalAlpha = l.opacity; x.drawImage(t, 0, 0, c.width, c.height);
    }
    const s = document.createElement('span'); s.textContent = label;
    b.append(c, s); return b;
  }

  addFrame() {
    this.stop();
    const e = this.e, units = e.units(), u = e.unitOf(e.doc.active, units);
    e.doc.active = units[u][1] - 1;
    e.addLayer({ name: `Frame ${this.frames(units).length + 1}` });
    e.dirty();
  }
  duplicateFrame() {
    this.stop();
    const e = this.e, units = e.units(), [i, j] = units[e.unitOf(e.doc.active, units)];
    if (j - i > 1) { toast('Duplicate works on single-layer frames'); return; }
    e.duplicateLayer(i);
  }
  deleteFrame() {
    this.stop();
    const e = this.e, units = e.units(), [i, j] = units[e.unitOf(e.doc.active, units)];
    if (units.length <= 1) { toast('Last frame can’t be deleted'); return; }
    if (j - i === 1) e.deleteLayer(i); else e.deleteLayers([...Array(j - i)].map((_, k) => i + k));
  }

  sequence() {
    const f = this.frames();
    if (this.cfg.loop === 'pingpong' && f.length > 2) return [...f, ...f.slice(1, -1).reverse()];
    return f;
  }
  play() {
    const seq = this.sequence();
    if (seq.length < 2) { toast('Add at least 2 frames to play'); return; }
    let k = 0;
    const tick = () => {
      if (k >= seq.length) { if (this.cfg.loop === 'once') { this.stop(); return; } k = 0; }
      this.e.anim.play = seq[k++]; this.e.dirty(); this._refresh();
    };
    this.timer = setInterval(tick, 1000 / this.cfg.fps); tick();
  }
  stop() {
    if (!this.timer) return;
    clearInterval(this.timer); this.timer = 0;
    if (this.e.anim) this.e.anim.play = null;
    this.e.dirty(); this.refresh();
  }

  settings(anchor) {
    const c = this.cfg, save = () => this.ed.scheduleSave(), redraw = () => { this.e.dirty(); this.refresh(); };
    const loopSet = (v) => { c.loop = v; save(); if (this.timer) { this.stop(); this.play(); } };
    showMenu($('#more-menu'), [
      { header: 'Animation' },
      { label: 'Frames per second', range: { min: 1, max: 30, value: c.fps, format: (v) => `${Math.round(v)} fps`, oninput: (v) => { c.fps = Math.round(v); }, onchange: () => { save(); if (this.timer) { this.stop(); this.play(); } } } },
      { label: 'Onion skin frames', range: { min: 0, max: 5, value: c.onion, format: (v) => String(Math.round(v)), oninput: (v) => { c.onion = Math.round(v); redraw(); }, onchange: save } },
      { label: 'Onion skin opacity', range: { min: 5, max: 90, value: Math.round(c.onionOp * 100), oninput: (v) => { c.onionOp = v / 100; redraw(); }, onchange: save } },
      { label: 'Colored onion skins', check: c.tint, action: () => { c.tint = !c.tint; redraw(); save(); } },
      { label: 'First layer is background', check: c.bg, action: () => { c.bg = !c.bg; redraw(); save(); } },
      { sep: true },
      { label: 'Loop', check: c.loop === 'loop', action: () => loopSet('loop') },
      { label: 'Ping-pong', check: c.loop === 'pingpong', action: () => loopSet('pingpong') },
      { label: 'One shot', check: c.loop === 'once', action: () => loopSet('once') },
      { sep: true },
      { label: 'Duplicate frame', action: () => this.duplicateFrame() },
      { label: 'Delete frame', danger: true, action: () => this.deleteFrame() },
      { sep: true },
      { label: 'Export animated GIF', action: () => this.exportGif() },
      { label: 'Export video (MP4/WebM)', action: () => this.exportVideo() },
    ], anchor, 'above');
  }

  // Renders each frame of the sequence (background + frame, no onion skins) at most maxSide px.
  frameImages(maxSide) {
    const e = this.e, A = e.anim, keep = A.play;
    const out = new Map(), seq = this.sequence();
    for (const u of new Set(seq)) { A.play = u; out.set(u, e.compositeImageData(true, maxSide)); }
    A.play = keep; e.dirty();
    return seq.map((u) => out.get(u));
  }

  async exportGif() {
    this.stop();
    if (this.frames().length < 2) { toast('Add at least 2 frames first'); return; }
    toast('Building GIF…', 6000); await sleep(30);
    const imgs = this.frameImages(720);
    const blob = encodeGIF(imgs, { delay: 100 / this.cfg.fps, loop: this.cfg.loop !== 'once' });
    await this.ed.shareFiles([new File([blob], `${this.ed.baseName()} animation.gif`, { type: 'image/gif' })]);
  }

  async exportVideo() {
    this.stop();
    const mime = pickMime();
    if (!mime) { toast('This browser can’t record video — use GIF'); return; }
    if (this.frames().length < 2) { toast('Add at least 2 frames first'); return; }
    toast('Recording video…', 8000); await sleep(30);
    const imgs = this.frameImages(1080);
    const W = imgs[0].width & ~1, H = imgs[0].height & ~1;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    Object.assign(cv.style, { position: 'fixed', left: '-100000px', top: 0 });
    document.body.append(cv);
    const x = cv.getContext('2d'), bmps = await Promise.all(imgs.map((im) => createImageBitmap(im)));
    const paint = (b) => { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(b, 0, 0); };
    try {
      paint(bmps[0]);
      const stream = cv.captureStream(Math.max(this.cfg.fps, 24)), chunks = [];
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6e6 });
      rec.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
      const done = new Promise((r) => { rec.onstop = r; });
      rec.start(200);
      const dt = 1000 / this.cfg.fps, loops = this.cfg.loop === 'once' ? 1 : Math.max(1, Math.ceil(3000 / (dt * bmps.length)));
      for (let n = 0; n < loops; n++) for (const b of bmps) { paint(b); await sleep(dt); }
      if (this.cfg.loop === 'once') await sleep(800);
      rec.stop(); await done;
      const ext = mime.includes('mp4') ? 'mp4' : 'webm';
      await this.ed.shareFiles([new File([new Blob(chunks, { type: mime.split(';')[0] })], `${this.ed.baseName()} animation.${ext}`, { type: mime.split(';')[0] })]);
    } finally { cv.remove(); }
  }
}
