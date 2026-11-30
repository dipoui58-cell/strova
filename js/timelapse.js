// Timelapse: replays the recorded strokes in a hidden second engine and records it with MediaRecorder.
// The last 2 s show the real final artwork, so fills, imported images and transforms (which are not
// stroke-replayable) still appear in the ending.
import { Engine } from './engine.js';
import { getBrush } from './brushes.js';
import { symmetryTransform } from './assist.js';

export const TIMELAPSE_FORMATS = { '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080] };

export function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'])
    if (MediaRecorder.isTypeSupported?.(m)) return m;
  return null;
}

export async function renderTimelapse(main, strokes, format = '9:16', onProgress = () => {}) {
  const mime = pickMime();
  if (!mime) throw new Error('This browser cannot record video');
  const [W, H] = TIMELAPSE_FORMATS[format];
  const src = main.doc, dpr = Math.min(devicePixelRatio || 1, 2);
  const cv = document.createElement('canvas');
  Object.assign(cv.style, { position: 'fixed', left: '-100000px', top: '0', width: `${W / dpr}px`, height: `${H / dpr}px`, pointerEvents: 'none' });
  document.body.append(cv);
  const eng = new Engine(cv);
  eng.noHistory = true; eng.clearRGB = [.043, .043, .047];
  try {
    eng.open({ id: 'tl', name: 'tl', w: src.w, h: src.h, bg: src.bg, layers: src.layers.map(({ id, name, visible, opacity, blend, clip }) => ({ id, name, visible, opacity, blend, clip })) });
    eng.resize();
    const cw = W / dpr, ch = H / dpr;
    Object.assign(eng.view, { zoom: Math.min(cw / src.w, ch / src.h) * .9, rot: 0, x: cw / 2, y: ch / 2, flip: false });
    eng.dirty();

    const stream = cv.captureStream(30), chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 });
    rec.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start(250);

    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    const total = strokes.reduce((n, s) => n + s.pts.length / 6, 0) || 1;
    const seconds = Math.min(30, Math.max(6, total / 400)), step = total / (seconds * 60); // points per frame (may be < 1)
    const index = new Map(eng.doc.layers.map((l, i) => [l.id, i]));
    await frame(); await frame();
    let done_ = 0, budget = 0;
    for (const s of strokes) {
      eng.doc.active = index.get(s.layerId) ?? 0;
      eng.dabTransform = symmetryTransform(s.sym, s.seg || 6);
      eng.beginStroke({ tool: s.tool, brush: getBrush(s.brush), size: s.size, opacity: s.opacity, flow: s.flow, rgb: s.rgb });
      const p = s.pts;
      for (let i = 0; i < p.length; i += 6) {
        eng.strokePoint({ x: p[i], y: p[i + 1], p: p[i + 2], alt: p[i + 3], az: p[i + 4], t: p[i + 5] });
        done_++; budget++; while (budget >= step) { budget -= step; await frame(); } onProgress(done_ / total * .9);
      }
      eng.endStroke();
    }
    // Ending: the true final image (every layer's real pixels and props).
    src.layers.forEach((l, i) => {
      const t = eng.doc.layers[i]; if (!t) return;
      eng.g.write(t.t, main.g.read(l.t));
      Object.assign(t, { visible: l.visible, opacity: l.opacity, blend: l.blend, clip: l.clip });
    });
    eng.dabTransform = null; eng.dirty();
    for (let i = 0; i < 120; i++) { await frame(); if (i % 20 === 0) onProgress(.9 + i / 1200); }
    rec.stop(); await done;
    onProgress(1);
    return { blob: new Blob(chunks, { type: mime.split(';')[0] }), ext: mime.includes('mp4') ? 'mp4' : 'webm' };
  } finally {
    eng.close();
    eng.g.gl.getExtension('WEBGL_lose_context')?.loseContext();
    cv.remove();
  }
}
