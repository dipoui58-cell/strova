// Color Studio: HEX / RGB / HSB editing, color harmony, history, saved palettes,
// palette-from-photo (k-means) and palette import/export (Procreate .swatches, GIMP .gpl, JSON).
import { decodeImage } from './imageio.js';
import { $, toast, download, esc } from './ui.js';
import { store } from './store.js';
import { Slider } from './slider.js';
import { hsvToRgb, rgbToHsv, rgbToHex, hexToRgb } from './color.js';
import { unzip } from './brushset.js';

export const HARMONIES = { complementary: [0, 180], analogous: [-30, 0, 30], triadic: [0, 120, 240], split: [0, 150, 210], tetradic: [0, 90, 180, 270] };

export class ColorStudio {
  constructor(editor) {
    this.ed = editor; this.pal = editor.palette; this.el = $('#color-studio');
    this.harmony = 'complementary'; this.palettes = [];
    store.get('palettes', []).then((p) => { this.palettes = p; });
    const prev = this.pal.onChange;
    this.pal.onChange = (rgb) => { prev(rgb); if (!this.el.hidden && !this._lock) this.sync(); };
    $('#cs-close').onclick = () => this.close();
    $('#file-palette').addEventListener('change', (ev) => { const f = [...ev.target.files]; ev.target.value = ''; this.importFiles(f); });
    $('#file-photo').addEventListener('change', (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) this.fromPhoto(f); });
  }

  open() { this.el.hidden = false; this.render(); }
  close() { this.el.hidden = true; }
  toggle() { this.el.hidden ? this.open() : this.close(); }

  setRgb(rgb) { this._lock = true; this.pal.set(rgb); this._lock = false; this.sync(true); }

  render() {
    const b = $('#cs-body'); b.innerHTML = `
      <div class="cs-top"><div class="cs-big" id="cs-big"></div><input id="cs-hex" maxlength="7" spellcheck="false" autocomplete="off"></div>
      <h3>RGB</h3><div id="cs-r"></div><div id="cs-g"></div><div id="cs-b"></div>
      <h3>HSB</h3><div id="cs-h"></div><div id="cs-s"></div><div id="cs-v"></div>
      <h3>Harmony</h3><div class="seg cs-seg" id="cs-harm">${Object.keys(HARMONIES).map((k) => `<button data-h="${k}">${k[0].toUpperCase() + k.slice(1, 5)}</button>`).join('')}</div>
      <div class="cs-row" id="cs-harmony"></div>
      <h3>History</h3><div class="cs-row" id="cs-history"></div>
      <h3>Gradients</h3><div id="cs-grad"></div>
      <h3>Palettes</h3>
      <div class="cs-actions"><button id="cs-save">Save current</button><button id="cs-photo">From photo</button><button id="cs-import">Import</button><button id="cs-export">Export</button></div>
      <div id="cs-palettes"></div>`;
    this.ed.gradients?.mount($('#cs-grad'));
    const S = (id, label, max, fmt, apply) => new Slider($(id), { label, min: 0, max, step: 1, value: 0, format: fmt, oninput: apply });
    const rgbIn = () => this.setRgb([this.sr.value / 255, this.sg.value / 255, this.sb.value / 255]);
    const hsvIn = () => this.setRgb(hsvToRgb(this.sh.value, this.ss.value / 100, this.sv.value / 100));
    this.sr = S('#cs-r', 'Red', 255, String, rgbIn); this.sg = S('#cs-g', 'Green', 255, String, rgbIn); this.sb = S('#cs-b', 'Blue', 255, String, rgbIn);
    this.sh = S('#cs-h', 'Hue', 359, (v) => `${v}°`, hsvIn); this.ss = S('#cs-s', 'Saturation', 100, (v) => `${v}%`, hsvIn); this.sv = S('#cs-v', 'Brightness', 100, (v) => `${v}%`, hsvIn);
    const hex = $('#cs-hex');
    hex.addEventListener('change', () => { const v = hex.value.trim().replace(/^#?/, '#'); if (/^#[0-9a-f]{6}$/i.test(v)) this.setRgb(hexToRgb(v)); else if (/^#[0-9a-f]{3}$/i.test(v)) this.setRgb(hexToRgb('#' + [...v.slice(1)].map((c) => c + c).join(''))); else this.sync(); });
    $('#cs-harm').onclick = (ev) => { const k = ev.target.closest('[data-h]')?.dataset.h; if (k) { this.harmony = k; this.sync(); } };
    $('#cs-save').onclick = () => this.saveCurrent();
    $('#cs-photo').onclick = () => $('#file-photo').click();
    $('#cs-import').onclick = () => $('#file-palette').click();
    $('#cs-export').onclick = () => this.exportSwatches(this.pal.swatches, 'Strova Palette');
    this.sync(); this.renderPalettes();
  }

  sync(fromInput = false) {
    if (this.el.hidden || !this.sr) return;
    const rgb = this.pal.rgb, [h, s, v] = [this.pal.h, this.pal.s, this.pal.v], hx = rgbToHex(rgb);
    $('#cs-big').style.background = hx;
    if (document.activeElement !== $('#cs-hex')) $('#cs-hex').value = hx.toUpperCase();
    [this.sr, this.sg, this.sb].forEach((sl, i) => sl.set(Math.round(rgb[i] * 255)));
    if (!fromInput || true) { this.sh.set(Math.round(h) % 360); this.ss.set(Math.round(s * 100)); this.sv.set(Math.round(v * 100)); }
    for (const b of document.querySelectorAll('#cs-harm button')) b.classList.toggle('active', b.dataset.h === this.harmony);
    this.row('#cs-harmony', HARMONIES[this.harmony].map((d) => rgbToHex(hsvToRgb((h + d + 360) % 360, s, v))));
    this.row('#cs-history', this.pal.recent.slice(0, 12));
  }

  row(sel, hexes) {
    const el = $(sel); el.innerHTML = '';
    for (const hx of hexes) { const b = document.createElement('button'); b.style.background = hx; b.title = hx; b.onclick = () => this.setRgb(hexToRgb(hx)); el.append(b); }
  }

  renderPalettes() {
    const el = $('#cs-palettes'); if (!el) return; el.innerHTML = '';
    if (!this.palettes.length) { el.innerHTML = '<p class="cs-empty">No saved palettes yet.</p>'; return; }
    this.palettes.forEach((p, i) => {
      const r = document.createElement('div'); r.className = 'cs-pal';
      r.innerHTML = `<button class="cs-load"><b>${esc(p.name)}</b><span>${p.colors.slice(0, 12).map((c) => `<i style="background:${c}"></i>`).join('')}</span></button>
        <button class="cs-x" aria-label="Export">⇪</button><button class="cs-x" aria-label="Delete">✕</button>`;
      const [load, exp, del] = r.querySelectorAll('button');
      load.onclick = () => { this.pal.setSwatches(p.colors.slice(0, 30)); toast(`Loaded “${p.name}”`, 900); };
      exp.onclick = () => this.exportSwatches(p.colors, p.name);
      del.onclick = () => { this.palettes.splice(i, 1); this.persist(); };
      el.append(r);
    });
  }

  persist() { store.set('palettes', this.palettes); this.renderPalettes(); }
  addPalette(name, colors) { this.palettes.unshift({ name, colors }); this.persist(); }

  async saveCurrent() {
    const { promptText } = await import('./editor.js');
    const name = await promptText('Save Palette', `Palette ${this.palettes.length + 1}`);
    if (name) { this.addPalette(name, this.pal.swatches.slice()); toast('Palette saved', 900); }
  }

  // k-means on a downsampled copy of the photo → 8 dominant colors.
  async fromPhoto(file) {
    try {
      const colors = extractPalette(await decodeImage(file, { maxSide: 1024 }), 8);
      this.pal.setSwatches(colors); this.addPalette(file.name.replace(/\.\w+$/, '').slice(0, 24) || 'Photo palette', colors);
      toast('Palette made from photo', 1000);
    } catch { toast('Could not read that photo'); }
  }

  async importFiles(files) {
    let n = 0;
    for (const f of files) {
      try {
        for (const p of await parsePaletteFile(f)) { this.palettes.unshift(p); n++; }
      } catch (err) { console.warn(err); }
    }
    if (n) { this.persist(); toast(`Imported ${n} palette${n > 1 ? 's' : ''}`, 1000); } else toast('No palettes found in that file');
  }

  exportSwatches(colors, name) {
    const json = JSON.stringify([{ name, swatches: colors.slice(0, 30).map((hx) => { const [h, s, v] = rgbToHsv(hexToRgb(hx)); return { hue: h / 360, saturation: s, brightness: v, alpha: 1, colorSpace: 0 }; }) }]);
    download(new Blob([zipStore([['Swatches.json', new TextEncoder().encode(json)]])], { type: 'application/zip' }), `${name.replace(/[^\w\- ]+/g, '') || 'Palette'}.swatches`);
  }
}

export function extractPalette(src, k = 8) {
  const N = 72, c = new OffscreenCanvas(N, N), x = c.getContext('2d');
  x.drawImage(src, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N).data, px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]);
  if (!px.length) throw new Error('empty');
  // k-means++ seeding, 10 iterations
  const cent = [px[(px.length / 2) | 0].slice()];
  const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  while (cent.length < k) {
    let best = null, bd = -1;
    for (let i = 0; i < px.length; i += 7) { const m = Math.min(...cent.map((q) => dist(px[i], q))); if (m > bd) { bd = m; best = px[i]; } }
    cent.push(best.slice());
  }
  for (let it = 0; it < 10; it++) {
    const sum = cent.map(() => [0, 0, 0, 0]);
    for (const p of px) { let bi = 0, bd = Infinity; cent.forEach((q, j) => { const v = dist(p, q); if (v < bd) { bd = v; bi = j; } }); const s = sum[bi]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }
    sum.forEach((s, j) => { if (s[3]) cent[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  return cent.map((q) => rgbToHex(q.map((v) => v / 255))).filter((h, i, a) => a.indexOf(h) === i)
    .sort((a, b) => rgbToHsv(hexToRgb(a))[0] - rgbToHsv(hexToRgb(b))[0]);
}

export async function parsePaletteFile(f) {
  const name = f.name.replace(/\.\w+$/, '');
  if (/\.(swatches|zip)$/i.test(f.name)) {
    const zip = await unzip(await f.arrayBuffer()), out = [];
    for (const path of zip.names) {
      if (!/\.json$/i.test(path)) continue;
      const bytes = await zip.read(path);
      let j = JSON.parse(new TextDecoder().decode(bytes)); if (!Array.isArray(j)) j = [j];
      for (const p of j) {
        const colors = (p.swatches || []).filter(Boolean).map((s) => rgbToHex(hsvToRgb((s.hue || 0) * 360, s.saturation || 0, s.brightness || 0)));
        if (colors.length) out.push({ name: p.name || name, colors });
      }
    }
    return out;
  }
  const text = await f.text();
  if (/^GIMP Palette/.test(text)) {
    const colors = text.split(/\r?\n/).map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)/)).filter(Boolean).map((m) => rgbToHex([m[1], m[2], m[3]].map((v) => v / 255)));
    return colors.length ? [{ name: (text.match(/^Name:\s*(.+)$/m) || [])[1] || name, colors }] : [];
  }
  const j = JSON.parse(text), list = Array.isArray(j) ? j : [j];
  return list.map((p) => ({ name: p.name || name, colors: (p.colors || []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)) })).filter((p) => p.colors.length);
}

// Minimal uncompressed ZIP writer (enough for .swatches).
export function zipStore(entries) {
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (u) => { let c = ~0; for (const b of u) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const parts = [], central = []; let off = 0;
  for (const [name, data] of entries) {
    const nm = new TextEncoder().encode(name), cr = crc(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, cr, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(h.buffer), nm, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, cr, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + data.length;
  }
  const size = central.reduce((n, u) => n + u.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)]);
}
