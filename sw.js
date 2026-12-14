// Strova service worker — cache-first app shell so the app works fully offline.
// Bump VERSION whenever you deploy changed files.
const VERSION = 'strova-v27';
const SHELL = [
  './', './index.html', './styles.css', './app.js', './manifest.json',
  './js/gl.js', './js/engine.js', './js/history.js', './js/brushes.js', './js/input.js',
  './js/store.js', './js/color.js', './js/editor.js', './js/projects.js', './js/ui.js',
  './js/slider.js', './js/textures.js', './js/library.js', './js/brushset.js', './js/encoder.worker.js', './js/assist.js', './js/selection.js', './js/timelapse.js', './js/colorstudio.js', './js/tracing.js', './js/canvas.js', './js/brushpacks.js', './js/exporters.js', './js/guides.js', './js/gif.js', './js/animation.js', './js/snapshots.js', './js/commands.js', './js/panels.js', './js/gradients.js', './js/watercolor.js', './js/abr.js', './js/radial.js', './js/recovery.js', './js/whatsnew.js', './js/imageio.js', './js/colorcoach.js', './js/wcstudio.js', './js/stampstudio.js', './js/stamps/index.js', './js/stamps/kit.js', './js/stamps/natural.js', './js/stamps/crafted.js',
  // 3D Studio (loaded only when a 3D project opens; cached here so it also works offline)
  './js/s3d/studio.js', './js/s3d/io.js', './js/s3d/geom.js', './js/s3d/materials.js', './js/s3d/skp.worker.js', './js/s3d/presets.js', './js/s3d/library.js', './js/s3d/easy.js', './js/s3d/plan.js', './js/s3d/matstudio.js', './js/s3d/lineart.js', './js/s3d/csg.js', './js/s3d/cut.js', './js/smartshade.js',
  './vendor/three/three.module.js', './vendor/three/three.core.js',
  './vendor/three/addons/controls/OrbitControls.js', './vendor/three/addons/controls/TransformControls.js', './vendor/three/addons/environments/RoomEnvironment.js',
  './vendor/three/addons/exporters/GLTFExporter.js', './vendor/three/addons/exporters/OBJExporter.js', './vendor/three/addons/exporters/STLExporter.js',
  './vendor/three/addons/loaders/GLTFLoader.js', './vendor/three/addons/loaders/OBJLoader.js', './vendor/three/addons/loaders/MTLLoader.js', './vendor/three/addons/loaders/STLLoader.js',
  './vendor/three/addons/utils/BufferGeometryUtils.js', './vendor/three/addons/utils/SkeletonUtils.js', './vendor/three/addons/geometries/RoundedBoxGeometry.js',
  './vendor/openskp/openskp.js', './vendor/openskp/fflate.js', './vendor/openskp/earcut.js',
  './vendor/openskp/flatbuffers/flatbuffers.js', './vendor/openskp/flatbuffers/builder.js', './vendor/openskp/flatbuffers/byte-buffer.js', './vendor/openskp/flatbuffers/constants.js',
  './vendor/openskp/flatbuffers/encoding.js', './vendor/openskp/flatbuffers/types.js', './vendor/openskp/flatbuffers/utils.js', './vendor/openskp/flatbuffers/flexbuffers.js',
  './vendor/openskp/flatbuffers/flexbuffers/bit-width-util.js', './vendor/openskp/flatbuffers/flexbuffers/bit-width.js', './vendor/openskp/flatbuffers/flexbuffers/builder.js',
  './vendor/openskp/flatbuffers/flexbuffers/flexbuffers-util.js', './vendor/openskp/flatbuffers/flexbuffers/reference-util.js', './vendor/openskp/flatbuffers/flexbuffers/reference.js',
  './vendor/openskp/flatbuffers/flexbuffers/stack-value.js', './vendor/openskp/flatbuffers/flexbuffers/value-type-util.js', './vendor/openskp/flatbuffers/flexbuffers/value-type.js',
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
