// Encodes ImageData to PNG/JPEG off the main thread (used by autosave and thumbnails).
self.onmessage = async (e) => {
  const { id, w, h, buf, type, q } = e.data;
  try {
    const c = new OffscreenCanvas(w, h);
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(buf), w, h), 0, 0);
    const blob = await c.convertToBlob({ type, quality: q });
    self.postMessage({ id, blob });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
