// Strova service worker — cache-first app shell so the app works fully offline.
// Bump VERSION whenever you deploy changed files.
const VERSION = 'strova-v20';
const SHELL = [
  './', './index.html', './styles.css', './app.js', './manifest.json',
  './js/gl.js', './js/engine.js', './js/history.js', './js/brushes.js', './js/input.js',
  './js/store.js', './js/color.js', './js/editor.js', './js/projects.js', './js/ui.js',
  './js/slider.js', './js/textures.js', './js/library.js', './js/brushset.js', './js/encoder.worker.js', './js/assist.js', './js/selection.js', './js/timelapse.js', './js/colorstudio.js', './js/tracing.js', './js/canvas.js', './js/brushpacks.js', './js/exporters.js', './js/guides.js', './js/gif.js', './js/animation.js', './js/snapshots.js', './js/commands.js', './js/panels.js', './js/gradients.js', './js/watercolor.js', './js/abr.js', './js/radial.js', './js/recovery.js', './js/whatsnew.js', './js/imageio.js', './js/colorcoach.js', './js/wcstudio.js', './js/stampstudio.js', './js/stamps/index.js', './js/stamps/kit.js', './js/stamps/natural.js', './js/stamps/crafted.js',
  './icons/icon.svg', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Network-first (fresh code when online), cache fallback (fully offline otherwise).
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html')))
  );
});
