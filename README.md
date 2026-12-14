# Strova

A drawing app in the style of Procreate, built for **Safari on iPad with Apple Pencil**. It's an offline PWA: no install, no build step, no backend. Every drawing stays on the device, in IndexedDB.

## Files

```
index.html      screens: splash, projects, editor (plus an SVG icon sprite)
styles.css      dark theme, lime accent #D4F25A, spring animations
app.js          entry point: routing, service worker registration
manifest.json   PWA manifest
sw.js           offline cache (network-first, cache fallback)
icons/          app icons (SVG + PNG 180/192/512)
js/gl.js        WebGL2 helpers + shaders (dabs, stroke apply, blend-mode composite, view)
js/engine.js    document: layers as GPU textures, live stroke, view transform, fill, pick, export
js/history.js   undo/redo commands (100 steps; strokes store only the changed region)
js/brushes.js   48 bundled brushes in 9 categories, overrides, stroke builder, input filters
js/textures.js  procedural brush shapes + tileable grains, imported texture normalising
js/library.js   Brush Library (categories | brushes) + Brush Settings sheet
js/brushset.js  .brushset / .brush / image import (zip + binary plist, no libraries)
js/slider.js    Pointer-Events slider (works with Apple Pencil, finger, mouse)
js/encoder.worker.js  PNG/JPEG encoding off the main thread for autosave
js/input.js     Pointer Events: Pencil draws, fingers do gestures, palm rejection, Safari lockdown
js/store.js     IndexedDB: projects, layer PNGs, recorded strokes, settings
js/editor.js    editor UI wiring + autosave + pressure calibration
js/projects.js  gallery, new-project presets, settings
js/color.js     hue ring + SB square, swatches, recent colors
js/ui.js        toast / modal / menu helpers
```

## Run locally

The service worker is network-first with an offline cache fallback. Service workers and `crypto.randomUUID` need `http://localhost` or HTTPS. Opening the file directly with `file://` won't work.

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080> on your Mac.

To test on the iPad over your Wi-Fi network you need HTTPS, because Safari only enables service workers on secure origins. Hosting (below) is the easiest way to get it.

## Hosting (any static host, all free)

Every option just serves the folder as static files.

- **GitHub Pages:** push this folder to a repo, then go to *Settings → Pages → Deploy from branch → main / root*. The URL will be `https://<you>.github.io/<repo>/`.
- **Netlify:** drag the folder onto <https://app.netlify.com/drop>.
- **Cloudflare Pages / Vercel:** create a new project from the folder or repo. Leave the build command empty and set the output directory to `/`.

All paths are relative, so the app works from a sub-path such as GitHub Pages.

**When you deploy an update,** bump `VERSION` in `sw.js` (for example `strova-v2`). Installed copies will then pick up the new files on their next launch.

## Add to Home Screen (iPad)

1. Open the hosted URL in **Safari**.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Launch Strova from the Home Screen icon. It opens full-screen with no browser bar.
4. Open the app once while online. After that it works fully offline, including in Airplane Mode.

Tip: the Home Screen app keeps its own storage, separate from Safari tabs. Draw in the Home Screen app so your projects are always in one place. The first time you tap Get Started, Strova asks Safari to keep its storage persistent so your data isn't evicted.

## Gestures

| Input | Action |
|---|---|
| Apple Pencil | draw with the current tool (pressure + tilt) |
| 1 finger | gestures only by default; set the finger to paint or erase with the ✏️ button in the zoom pill |
| 2-finger pinch / drag / twist | zoom / pan / rotate (rotation snaps at 90°) |
| 2-finger tap | undo |
| 3-finger tap | redo |
| 4-finger tap | hide or show all UI |
| Zoom pill: % | fit canvas to screen |
| Hold a layer, then drag | reorder layers |
| Magic Keyboard | ⌘Z / ⇧⌘Z, B brush, E eraser, [ ] size |

## Brushes

- **Library:** tap the library icon in the Brush panel. Categories are on the left and brushes on the right, each with a live stroke preview.
- **Brush Settings:** tap the selected brush again (or the big stroke preview) to edit spacing, StreamLine, taper, scatter, shape, grain, Pencil pressure/tilt and size limits. Changes are saved; bundled brushes have **Reset**.
- **Import your own brushes:** tap **+** in the library and pick `.brushset`, `.brush` (Procreate format) or a PNG/JPG to use as a brush shape. Save the file to the Files app first (from AirDrop, Mail or Safari downloads). Shape and grain images are used exactly; settings from the brush file are mapped approximately, so fine-tune them in Brush Settings.

## Phase 1 features

- 15 brushes across Sketch, Inking, Painting, Textures and Effects, each with its own pressure→size/opacity and tilt→size/opacity (shading) curves.
- Pressure calibration on first run; you can redo it from **••• → Calibrate pressure**.
- Layers: add, delete, duplicate, hide, opacity, blend mode, reorder, merge down, clear.
- 100 undo steps, covering both strokes and layer operations.
- Grayscale value check and horizontal canvas flip, both in the ••• menu.
- Fill (with tolerance and edge growth), shapes (line, rect, ellipse), text (Latin and বাংলা), image import, eyedropper.
- PNG/JPG export through the iPad share sheet, with a download fallback.
- Autosave after every stroke: dirty layers are saved as PNGs, plus a project thumbnail.
- **Stroke recording.** Every stroke is stored in the `strokes` store with its tool, brush, color, size, seed and all points (`x, y, pressure, altitude, azimuth, dt`). The brush RNG is seeded, so a replay is deterministic.

## Extension points

| Feature | Where to plug in |
|---|---|
| Blend modes | `gl.js` `FS_COMPOSITE` + `BLEND_MODES` (7 modes already wired to the layer menu) |
| StreamLine | `brushes.js` `INPUT_FILTERS` / `smoothingFilter` (basic version already driven by the slider) |
| QuickShape | `engine.restroke(points)` replaces a live stroke's path; add hold detection in `editor.js` `drawMove` |
| Selection / transform | `engine.js`: add a selection mask target and multiply it in `applyStroke`; the toolbar buttons already route to `select` / `transform` |
| Palette from photo | `Palette.setSwatches(hexList)` in `color.js` |
| Kaleidoscope / symmetry | `engine.dabTransform = (data, count, doc) => ({data, count})` to mirror or rotate dabs |
| Bangla lettering guide | overlay pass in `engine._draw()` after the composite; the text tool already uses Bangla fonts |
| Version snapshots | the `snapshots` IndexedDB store + `history.onChange` |
| Auto watermark | `engine.exportBlob`: draw onto the canvas before `toBlob` |
| PSD export | `engine.layerImageData(layer)` gives straight-alpha pixels per layer, plus name, opacity and blend |
| 9:16 Reels timelapse | `store.getStrokes(projectId)` → replay through `Engine.beginStroke/strokePoint/endStroke` into a 1080×1920 frame → `MediaRecorder` |
| Instagram carousel splitter | `engine.compositeImageData()`, then slice into 1080×1350 tiles |

## Notes

- Canvases are capped at 4096 px per side to keep memory safe in Safari. A4 at 300 dpi (2480×3508) is fine.
- If the GPU context is lost (rare, under memory pressure), the app reloads and restores from autosave.

## Phase 2 — Milestone 1
- **Zoom fixed:** pinch zooms exactly around your fingers; a small twist no longer rotates the canvas (twist past ~12° to rotate, snaps to 90°); soft snap at 100%; smooth (no shimmer) when zoomed out, crisp pixels when zoomed in.
- **Symmetry / Kaleidoscope:** ⋯ menu → Symmetry (Vertical, Horizontal, Quadrant, Radial 2–16 segments).
- **QuickShape:** finish a stroke and hold the Pencil still ~½ s → snaps to line, circle/ellipse, triangle, rectangle, polygon or polyline. Toggle in ⋯ menu.
- **Layers:** Alpha Lock, Clipping Mask, Lock (layer ⋯ menu).

## Phase 2 — Milestone 2
- **Selection:** Select tool → Freehand / Rect / Ellipse, plus All, Invert, Clear. Brushes and the eraser only affect the selected area.
- **Transform:** Transform tool lifts the layer (or the selection). Drag to move, drag a corner to scale, drag the top handle to rotate (snaps every 45°). Flip H, Flip V, ↻ 90°, Reset, Cancel, Done. Undo while transforming cancels it.
- **Timelapse:** Share → Timelapse 9:16 / 1:1 / 16:9. Replays your recorded strokes (6–30 s) and ends on the real final artwork. MP4 on Safari, WebM elsewhere. Strokes made before this update replay without symmetry.

## Phase 2 — Milestone 3
- **Color Studio** (palette icon in the Palette panel, or ⋯ → Color Studio): HEX input, RGB and HSB sliders, harmony (complementary, analogous, triadic, split, tetradic), last 12 colors, saved palettes, **palette from photo** (k-means), import `.swatches` (Procreate) / `.gpl` / `.json`, export `.swatches`.
- **Tracing Studio** (⋯ → Tracing Studio): multiple reference images above the artwork (never exported). Opacity, scale, rotation, flip, lock, Move (drag with Pencil or finger), Fit; Grayscale, Contrast, Threshold, Lightbox (multiply), hold for before/after; **Extract outline → new editable layer**; adjustable grid. Saved per project.

## Phase 2 — Milestone 4
- **Layer masks** (layer ⋯ → Add mask; uses the selection if there is one): tap the mask thumbnail to paint on it — white/brush shows, black/eraser hides. Invert, Apply (bake in) or Delete mask. Saved with the project.
- **Groups:** layer ⋯ → Group, or multi-select → Group. Group row: hide, collapse ▾/▸, opacity, rename, merge, ungroup, delete.
- **Multi-select:** swipe a layer to the right (or layer ⋯ → Select). Bar: Group, Merge, Hide, Delete.
- **Reference layer:** layer ⋯ → Reference — the Fill tool uses that layer's lines as borders while filling on the current layer.
- **Flatten all** (layer ⋯). Everything is undoable.
- **Fix:** sliders inside menus (layer/group opacity, StreamLine, kaleidoscope segments) had zero width and couldn't be dragged.

## Phase 2 — Milestone 5
- **Custom canvas:** width/height up to 8192 px (or the GPU limit), DPI, live memory estimate and a per-size layer limit so big canvases don't crash Safari.
- **Canvas…** (tap the title): Resize (resample), Crop / extend with 9-point anchor, Crop to selection, Rotate 90° left/right, Flip horizontal/vertical, DPI, Background white / current color / transparent (checkerboard). All undoable.
- **Exports carry DPI** (PNG pHYs, JPEG JFIF). Transparent PNG when the background is transparent; JPEG gets white.
- **⋯ menu:** Navigator (mini-map, tap/drag to move), Brush cursor (Pencil hover / mouse), Left-handed layout, Focus mode (with an Exit button).

## Phase 2 — Milestone 6
- **Smudge tool** (finger icon, key S): drags paint with any brush tip; Opacity = strength.
- **Wet paint:** brushes with *Wet mix* pick up and blend the colour underneath (new: Wet Oil, Soft Blender). *Paint load* makes paint run out along the stroke. Mixing is RGB, not pigment (yellow + blue → grey-green, not bright green).
- **Dynamics:** Speed → thinner/lighter (new: Speed Ink), per-stroke hue/saturation/brightness jitter (new: Confetti Marker), and a **per-brush pressure curve editor** in Brush Settings.
- **Library:** search, ☆ Favorites, Duplicate, Export / import native `.strovabrush` files.
- **Fix:** importing a picture now opens Transform straight away (drag a corner to resize, **Fit** fills the canvas).
- Not yet: ABR (Photoshop) brush import, dual brushes, symmetry/selection with smudge & wet brushes.

## Phase 2 — Milestone 7
- **484 brushes** (was 52): 36 new collections listed first in the library — Pencils (2H/HB/4B/8B × Sharp/Sketching/Shading), Colored Pencils, Technical Pens, Fineliners, Brush Pens, Dip Inks, Markers, Highlighters, Oils, Acrylics, Watercolor, Gouache, Soft & Oil Pastels, Crayons, Charcoal & Conté, Graphite, Chalk, Spray Paint, Airbrush Pro, Comics & Manga, Screentones, Hatching, Calligraphy Pro, Lettering (incl. Bangla Matra), Organic, Botanical, Clouds & Sky, Water & Waves, Materials, Fabric, Grunge, Retro Print, Light & Glow, Particles, Blenders & Smudgers. All original recipes on Strova's own procedural textures; every preview is distinct.
- **Share menu:** PNG, JPG, **WebP** (falls back to PNG where the browser can't encode WebP, e.g. some Safari versions), **PSD with layers** (names incl. Bangla, opacity, blend, visibility, clipping, DPI; masks are applied; groups export as plain layers), **Instagram carousel** (2–10 seamless 1080 px slides, 4:5 or 1:1), **Strova project (.strova)** with layers, masks, groups and timelapse strokes, and **Auto watermark** (text, corner, opacity, size — exports only).
- **Projects → New → Open .strova** imports a project file.

## Phase 2 · Milestone 8 — Guides, rulers, Drawing Assist, animation

- **Apple Pencil taps on the interface**: a short, still Pencil tap on any button, menu row or list item now always counts as a tap (iPadOS was dropping the click when the tip wobbled a few pixels). Dragging with the Pencil still never clicks.
- **Two-finger pinch zoom**: a finger whose lift iPadOS lost no longer breaks the next pinch. Pinch to zoom around your fingers, twist to rotate (with a dead zone), and two-finger tap still means undo.
- **Guides** (More → Guides): 2D grid, isometric, 1-, 2- and 3-point perspective with draggable vanishing points (Edit vanishing points…), and a **Bangla lettering** guide. The lettering guide has upper-mark, matra (red), mid, baseline and lower-mark lines, plus an optional slant. Size, density and opacity are adjustable. Guides are saved with each project.
- **Drawing Assist**: strokes snap to the guide; the first few pixels choose the direction (grid H/V, isometric 30°/90°/150°, toward a vanishing point, matra/slant).
- **Rulers**: top and left rulers in px, mm, cm or in (based on the project DPI), with a Pencil hover marker. Hidden while the canvas is rotated.
- **Animation** (More → Animation): each layer (or group) is a frame. Timeline with thumbnails, + frame, play/pause, 1–30 fps, onion skins (0–5 frames; earlier frames red, later green; opacity adjustable), background layer option, and loop/ping-pong/one-shot playback. Duplicate or delete frames. **Export as animated GIF** (built-in encoder, shared palette, transparency) or **MP4/WebM** video. Settings are saved with each project.
- Limits: duplicating a frame only works for single-layer frames; video export needs MediaRecorder (GIF always works); onion skins show only while editing, never in exports.

## Phase 2 · Milestone 9 — Magic Wand, Distort, version snapshots

- **Magic Wand** (Select → Wand): tap to select a region of similar colour. Drag left or right without lifting to change the threshold live. Sample the current layer or all layers (the "Layer / All layers" button). The selection shows as a blue tint and works with Invert, painting, erasing, fill and Transform. It grows by 1 px so anti-aliased edges are covered.
- **Distort** (Transform → Distort): drag any corner freely for a true perspective (projective) transform, rendered on the GPU with perspective-correct sampling. Drag inside to move; Flip, Rotate 90° and Reset still work. Corner moves that would fold the image are refused. Undo works as normal.
- **Versions** (title menu → Versions…): save named full copies of the artwork (layers, masks, groups, guides, animation settings). Restore one in place (your current state is saved first as "Before restore") or open it as a new project. Delete asks for confirmation.
- **Automatic versions**: one every 10 minutes while you draw; the newest 5 are kept.
- **Storage**: versions go to the browser's private file storage (OPFS) when it supports writing files, otherwise IndexedDB. Everything stays on the device.
- **Crash safety**: autosave runs 0.4 s after every change and immediately when the app is sent to the background.
- Limits:
  - Magic Wand selections are dropped (not distorted) after a Distort; after a normal move, scale or rotate they follow the transform.
  - Warp (mesh bending) is not included yet.

## Phase 2 · Milestone 10 — Command palette, draggable panels, gradients

- **Command palette**: the 🔍 button in the top bar, ⌘K / Ctrl+K, or "/" on a keyboard. Search about 560 commands: tools, layer and canvas actions, view toggles, guides, symmetry, studios, animation, exports, Versions, and every brush by name or collection. Multi-word search ("pencil hb sharp") works. Arrow keys plus Enter, or tap a result. Recent commands show first.
- **Draggable panels**: drag the Brush, Layers, Palette, Color Studio, Tracing Studio, Brush Library or Brush Settings panel by its title bar. Positions are remembered and kept on screen. Double-tap a title bar to put that panel back; "Reset panel positions" in the palette restores the default layout.
- **Color Studio → Gradients**: tap the bar to add a stop with the current colour and drag stops to move them. Use current color, Transparent, Delete stop and Reverse. Six original presets, plus your own saved gradients (tap × to delete).
  - **Gradient fill**: linear or radial; drag on the canvas. Respects the selection and alpha lock; undoable.
  - **Gradient map**: recolours the current layer by brightness. Respects the selection; undoable.
- Fix: "Crop to selection" now also works with Magic Wand selections.

## Watercolor engine overhaul

**Why the old watercolors looked wrong**
- They were a soft airbrush with paper grain cut out of the alpha, so the texture showed up as holes rather than pooled pigment.
- The "wet" versions reused the smudge pipeline. It mixed colours in gamma-encoded, 8-bit premultiplied RGB, so red plus blue went dark and muddy, and colours drifted a little with every dab.
- There was no water, so there was no diffusion, bleeding, wet edges or blooms.

**The new engine (`js/watercolor.js`)** is a GPU wet-media simulation with water and pigment on a procedural paper height field.
- **Even pigment:** each stroke deposits an even film of pigment through a coverage mask, so stroke centres don't become denser than the edges.
- **Clean colour mixing:** colours mix in linear light, so red and blue make purple.
- **Wet vs dry:** water spreads and evaporates, and pigment flows only between wet pixels. Painting into a wet area blends; painting onto dry paper keeps a hard edge. Only very wet paint bleeds into dry paper, and less absorbent paper bleeds more.
- **Blooms and backruns:** fresh water pushes damp pigment outward.
- **Wet-on-wet:** new water re-dissolves paint that is still damp from earlier strokes. The Lift and Blender brushes can re-dissolve dry paint too.
- **Edge darkening:** pigment collects at each stroke's dried wet edge.
- **Granulation:** pigment settles in paper valleys, with slight per-colour separation. Dry-brush catches only the paper's peaks.
- **Glazing:** transparent glazes in linear light, plus an optional subtractive mix using √(a·b). A colour glazed over itself keeps its hue and only builds density, so it never "burns".
- **Live and undoable:** the layer updates live, and each stroke is committed to undo when it dries. Any other edit to the layer, or undo, finishes drying first.
- **Buffers:** simulation buffers are half-float when the GPU supports it and the canvas is up to about 6 MP; otherwise 8-bit with dithering. Simulation steps per frame adapt to device speed.

**Watercolor collection: 20 brushes**
- Soft Watercolor
- Wet Wash
- Flat Watercolor
- Round Watercolor
- Realistic Watercolor
- Dry Watercolor
- Watercolor Blender
- Wet Edge
- Watercolor Bloom
- Watercolor Splatter
- Granulation
- Watercolor Glaze
- Pigment Brush
- Watercolor Detail
- Rough Paper Wash
- Watercolor Liner
- Watercolor Mop
- Watercolor Texture
- Watercolor Lift
- Color Bleed

Each one uses different simulation settings. The old watercolor brush IDs (`wash` and the previous Watercolor pack) now open the closest new brush, so saved selections and timelapse replays still work.

**Brush Settings → Watercolor** has controls for:
- water amount
- pigment concentration
- wetness (drying time)
- wet-on-wet blending
- colour diffusion
- granulation
- edge darkening
- edge roughness
- paper absorption
- dry brush
- blooms
- glaze
- lifting dry paint

Opacity, flow, and Apple Pencil pressure, tilt and curve use the existing controls.

**Assets:** all paper and tip textures are generated procedurally in code. No third-party brush files were imported, so there are no licence or attribution requirements.

## Version 2.1: pencils, quick menu, ABR import, dual brush, crop, split canvas, recovery, What's New
- **Pencil engine:** a paper-tooth model in the dab shader (`u_tooth`).
  - Light pressure or tilt only touches the paper's peaks; pressing harder fills the valleys. Hard leads keep some tooth even at full pressure.
  - The grain is fixed to the paper, so layered strokes build up like graphite.
  - Tilting lays the lead on its side for wide, soft shading (`tiltRound`).
  - `lift` brushes erase, for kneaded and precision erasers.
  - Three new procedural papers: `g-tooth`, `g-smooth`, `g-laid`.
- **Pencils collection (30 brushes):**
  - Graphite: 4H, 2H, HB, 2B, 4B, 6B and 8B pencils; Mechanical 0.3, 0.5 and 0.7; Clutch 2mm; Sketching, Shading and Flat Sketch pencils; Graphite Stick, Woodless Graphite, Graphite Powder; Charcoal Pencil.
  - Blending and lifting: Blending Stump, Tortillon, Kneaded Eraser, Precision Eraser.
  - Colored: Wax, Oil, Layering, Burnish, Watercolor (dry), Pastel, Grainy, Fine.
  - The old Pencils and Colored Pencils pack IDs open the closest new pencil.
- **Radial quick menu:** touch and hold one finger still on the canvas for about 0.45 s.
  - Six slots, customizable from the ⚙ in the centre. Brush size and opacity open an inline slider.
  - Optionally, two-finger tap can open it instead of undo. The default stays undo, and Pencil strokes and QuickShape are unaffected.
- **Photoshop .ABR import** (`js/abr.js`):
  - Supported formats: v1 and v2 (computed and sampled brushes), and v6 and later (`samp` tips, raw or RLE, 8- and 16-bit; `desc` presets).
  - Mapped settings: name, diameter, spacing, angle, roundness and hardness; size, angle and opacity jitter; pen pressure; scatter and count; colour jitter (applied per stroke); noise; sampled dual brushes.
  - Reported as not converted: texture patterns, wet edges, airbrush build-up, brush pose, roundness jitter and missing tips.
  - Tested with ABR files generated in the v2 and v6.2 layouts; not yet tested with a wide range of real Photoshop files.
- **Dual brush:** a secondary tip (chalk, sponge, splatter, dry, bristle, speck, hatch, cloud, or an imported tip) is stamped along the same path into its own mask, which masks the primary stroke.
  - Modes: Multiply, Darken or Contrast.
  - Controls: size, spacing, scatter, count and rotation, under Brush Settings → Dual brush.
  - Not applied to wet-paint or watercolor brushes.
- **Tracing reference crop:** Crop, then drag near an edge of the reference. The crop is stored with the reference and the image is kept. "Reset crop" undoes it. Outline extraction respects the crop.
- **Split canvas:** ⋯ menu or command palette, side by side or top and bottom.
  - The same artwork appears in two live views, each with its own zoom, pan and rotation.
  - Touching a side makes it active. Guides and references are drawn for the active side.
- **Crash recovery** (`js/recovery.js`):
  - A session marker records the open artwork, unsaved changes and any save in progress.
  - A recovery copy is saved once a minute while you edit, separate from autosave.
  - After an unexpected exit, Strova offers the last autosave or the recovery copy, which opens as a new artwork.
  - Recovery copies are hidden from Versions and deleted when the artwork is closed normally.
- **What's New** (`js/whatsnew.js`): shown once per version, with release notes and NEW, IMPROVED and FIXED badges. The full history is under Settings → What's new, the ⋯ menu and the command palette.
  - **For every future release:** add an entry at the top of `RELEASES`, bump `APP_VERSION`, and bump `VERSION` in `sw.js`.

## Version 2.2: Stamp Studio
- **400 original stamps** in 16 collections of 25: Clouds, Water, Trees, Flowers, Fire, Smoke, Mountains, Galaxy, Weather, Magic, Animals, Architecture, Character Builder, Light & Shadow, Materials and Cinematic Effects.
  - Every stamp is drawn procedurally in `js/stamps/` and rendered at 512 px when needed. No image assets are shipped; see `STAMPS-LICENSE.md` for the manifest.
  - Thumbnails render lazily as they scroll into view, and LRU caches keep memory bounded.
- **Stamp tool** (rail button or ⋯ / command palette → Stamp Studio):
  - **Tap:** places a stamp that stays editable. Drag inside to move it, drag a corner to scale and rotate it (snaps to 45°), and use Flip / Done / Cancel in the bar. Tapping elsewhere or switching tools commits it; Undo removes it.
  - **Scatter:** drag to place stamps along the path, with spacing, randomness (size, rotation, offset, flip, opacity) and Pencil pressure.
  - **Modes and controls:** Color (as designed), Mono (your colour, keeping shading) or Outline; size, opacity, rotation and flip. Works with Pencil and touch.
  - **Undo:** each placement is one undo step on the current layer.
- **Your stamps:** "Create from artwork" uses the current layer, or the selection if there is one, cropped to its content. Import PNG, JPG, WebP, SVG or .abr tips (via the ABR importer). Search, favourites and a My Stamps category included.
- **Not yet:** stamps ignore the selection mask and alpha lock when placed, and the dual brush and symmetry don't apply to stamps.

## Version 2.3: Color Coach and stability
- **Color Coach** (palette panel ◐ button, quick menu or command palette): a draggable panel with four tabs, using only local algorithms.
  - **Palette:** hue-shifted 7-tone ramps in OKLab, with adjustable hue shift and contrast. Material presets for skin, hair, fabric, metal, glass, wood and nature (several variants each). Tap a tone to paint with it, save the ramp to Color Studio, or build a ramp from a reference image or the Tracing Studio reference.
  - **Light:** an interactive lit sphere. Drag to move the light; it shows tone bands and labels for highlight, light, core shadow, reflected light and cast shadow. Shading is material-aware: wrap lighting for skin, an anisotropic band for hair, environment reflection for metal, fresnel for glass.
  - **Guide:** step-by-step colouring (flats, then clipped Multiply shadows, clipped Add light, reflected light, specular, value check). Each step has a "Do it" button, plus recommended brushes and tips.
  - **Tools:** boundary lock (alpha lock), a new clipped layer, shadow and highlight brushes (clipped Multiply / Add layers with an Intensity slider), and a grayscale value check with value read-outs.
- **Fixes:**
  - **Import Image:** robust decoding (`js/imageio.js`) with EXIF orientation and fallbacks for HEIC and SVG. The rail button is now a native file input, so a Pencil tap opens the iPad picker. Work is saved before the picker opens. The image is placed at the centre of your view, and drag-and-drop and paste are supported.
  - **Reopened artwork:** layers were uploaded as ImageBitmaps, whose alpha WebGL never premultiplies, which caused bright fringes on soft edges. They are now uploaded correctly.
  - **Undo history memory:** dropped steps now free their GPU textures (reshape, deleted and merged layers, applied masks). Rotate and flip are lossless with no stored pixels. The budget is 256 MB on iPad and 640 MB on desktop.
  - A blocked-haptics console error from the quick menu.

## Version 2.4: Watercolor Studio and Beginner Assist
- **New pigment model** (`js/watercolor.js`). Pigment is stored as optical density (Beer–Lambert), so mixing is subtractive (yellow + blue = green, red + blue = violet) and every wash is a transparent glaze. Diffusion, flow and lifting conserve paint. A colour-to-alpha compose keeps washes transparent over whatever is underneath.
- **Controlled bleeding.** Water spreads freely inside wet paper (the stroke and areas wetted earlier). Water that creeps into dry paper dries fast, so the new **Bleeding** setting sets the fringe width: no runaway halos.
- **Wet-into-wet.** A wide, fibre-guided diffusion pass makes colour feather inside pre-wet paper.
- **Natural, not flat, strokes.**
  - The brush runs dry along the stroke (**load**), and flow mottles with the paper.
  - Granulation and colour separation settle in the paper valleys; pigment pools at the drying edge.
  - Blooms and backruns have uneven, cauliflower-like fronts.
- **Papers:** cold-press, hot-press, rough and cotton rag, each with its own tooth, absorbency, granulation and bleed character.
- **Drying controls:** a wetness overlay, Keep wet (freezes paint wet until the next stroke), drying speed (fast/normal/slow) and Dry now.
- **Watercolor Studio panel** (water-drop button in the Brush panel, quick menu or command palette):
  - **Paint:** brushes, plus sliders for water, pigment, bleeding, granulation, edge pooling, blooms, wet-on-wet blending and drying time. These are saved per brush.
  - **Beginner Assist:**
    - Automatic water/pigment balance.
    - Smooth blending.
    - **Boundary lock:** water stays inside the line-art region (other layers or the reference layer) where the stroke starts.
  - **Paper:** paper choice and the wetness and drying controls.
  - **Palette:**
    - 18 tube pigments with granulating, staining and opaque behaviour that the engine uses.
    - Material palettes (sky, foliage, skin, water, wood, stone, flowers, shadows) mixed with the same subtractive model.
    - Palettes from a photo or the Tracing Studio reference, each colour labelled with its nearest two-pigment mix.
  - **Guide:** guided shadow washes. Base wash, then dry, then a clipped Multiply shadow layer with a cool shadow mix and an optional automatic graded wash on the side away from the light. Then soften, lift highlights and check values.
- **New brushes:** Clear Water, Wet-into-Wet, Graded Wash, Sponge Lift and White Gouache. The Blender (water only) and Lift are stronger. Every watercolour brush has new Bleeding, Load and Body settings.
- Watercolour brush previews render light colours correctly on the dark preview background.

## Version 2.5: Realistic Pencil Engine Update

Graphite pencils were rebuilt in the engine itself, not just retuned presets:

- **Input fixes:** a pen touch reporting zero pressure now counts as feather-light (it used to fall back to 0.5 and leave dark blobs). Pressure is lightly smoothed for pencils to remove banding. Apple Pencil azimuth is converted into document space, so tilt shading follows the lead on a rotated or flipped canvas.
- **Procedural paper (gl.js `paperTooth`):** integer-hash value noise in document space. Three octaves on rotated lattices plus crossing fibres replace the tiled 256 px grain texture for pencils, so the texture never repeats. Smooth, cold-press and rough variants.
- **Pressure-true deposit (`u_accum`):** overlapping dabs inside one stroke are normalised by spacing, so one pass gives the tone of the pressure rather than stacking to solid black. Crossing the same area again still builds up.
- **Graphite flakes (`speckle`):** seeded per stroke, so layered strokes fill different specks and build up smoothly.
- **Tilt contact patch:** a tilted lead gives a wider, flatter dab with a softer edge, shifted toward the barrel.
- **Darkness ceiling (`FS_GRAPHITE`, brush `graphite`):** each grade composites towards its own maximum tone. Approximate ceilings:

  | Grade | Ceiling |
  |---|---|
  | 4H | .38 |
  | 2H | .50 |
  | HB | .68 |
  | 2B | .78 |
  | 4B | .86 |
  | 6B | .92 |
  | 8B | .96 |

  Repeated strokes approach the ceiling smoothly, and a lighter grade never lightens darker graphite.
- **Distinct grades:** hardness, paper tooth, flakes, grain, pressure curve and tilt width now vary from 4H to 8B. The mechanical, clutch, sketch, shading, stick, woodless, powder and charcoal pencils get their own ceilings. Brush Studio has new *Graphite darkness* and *Graphite flakes* sliders.

## Version 2.6: Strova 3D Studio

Strova now has two workspaces, the **Drawing Studio** (unchanged) and the new **3D Studio**. Switch between them with *Drawing Studio | 3D Studio* on the Projects screen or in the 3D Studio's top bar. Drawing projects, brushes and settings are untouched. A 3D project is a normal project record with `kind: '3d'`.

### Technology (all free and open source, all on the device)

| Library | Version | Licence | Used for |
|---|---|---|---|
| [three.js](https://github.com/mrdoob/three.js) | r187 | MIT | rendering, camera and transform controls, GLB/OBJ/STL loaders and exporters |
| [OpenSKP](https://github.com/iamahsanmehmood/openskp) (`openskp` on npm) | 1.8.0 | MIT | reading and writing SketchUp `.skp` files |
| fflate, flatbuffers, earcut | — | MIT / Apache-2.0 / ISC | dependencies of OpenSKP |

The libraries are vendored in `vendor/` (see `vendor/*/README.md`). The npm integrity hashes were checked, and bare imports were rewritten to relative paths.

There is no server, account or paid API. The 3D engine loads only when a 3D project is opened. Its renderer and GPU memory are released when you leave. SketchUp parsing runs in a Web Worker that is terminated after each import or export.

### SketchUp (.skp) support

We tested OpenSKP before building on it:

- **Import:** a real 50 MB SketchUp 2026 file (`{26.2.243}`) opened in 3.5 s. It has 3,382 objects, 633,556 unique triangles, 60 materials and 14 textures.
- **Edit and export:** after moving a rack and pushing/pulling a part, the file was exported as `.skp`.
- **Read-back check:** the exported file reopened with OpenSKP with:
  - identical bounds;
  - the same 2,504 objects and 14 textures;
  - the moved object in its new place.

  Every export repeats this read-back check automatically.

**Not yet verified in SketchUp itself.** SketchUp isn't installed on the development machine, so no exported file has been opened in SketchUp yet. Opening the exported files in SketchUp is the last remaining check.

| | Import (.skp → Strova) | Export (Strova → .skp) |
|---|---|---|
| Versions | SketchUp 3 – 2026 | SketchUp 2017 format (`{17.0.1}`), which opens in SketchUp 2017 and every newer release |
| Faces & geometry | ✔ (triangulated meshes, shared per component) | ✔ as real SketchUp faces: coplanar triangles are merged back into polygons with holes; curved surfaces get soft and smooth edges |
| Groups / components | ✔ hierarchy, names, placements | ✔ identical subtrees become one shared component, others become groups |
| Materials / colours / opacity | ✔ | ✔ (both sides of each face are painted) |
| Textures & texture positioning | ✔ | ✔ |
| Hidden objects / hidden tags | ✔ (stay hidden) | ✔ |
| Loose edges (lines without faces), construction guides | ✘ not imported | ✘ |
| Dimensions, text, section planes | ✘ | ✘ |
| Scenes (pages), styles, tags/layers as a list | ✘ | ✘ |
| Dynamic components / attributes, edge styles | ✘ | ✘ |
| Very large files | limited by device memory (OpenSKP needs roughly 20× the file size during parsing) | 2017 classic files are uncompressed, so exports can be larger than a 2021+ original |

Faces SketchUp can't store, such as zero-area slivers, are skipped and counted in the export message. Objects with nothing SketchUp can store are left out, and the export message reports them too. Strova never relabels another format as `.skp`: every `.skp` comes from OpenSKP's writer.

### 3D Studio features

- **Tools:** Select (V), Move (M), Rotate (Q), Scale (S) gizmos, Push/Pull (P), Rectangle (R), Measure/tape (T), Paint (B) and Orbit (O).
  - Snap to the grid (1 cm – 50 cm) and to 15° angles.
  - Arrow keys nudge the selection (Shift+↑/↓ moves it vertically).
  - Shortcuts: ⌘Z / ⇧⌘Z undo/redo, ⌘D duplicate, ⌘G / ⇧⌘G group/ungroup, ⌘A select all, Delete, F to focus, Esc to leave a group.
- **Push/Pull:** drag any flat face. Neighbouring perpendicular faces stretch with it, and open edges get new walls, so a rectangle becomes a closed solid. Tap a face to repeat the last distance. Editing a shared (component) object makes it unique.
- **Hierarchy:** double-tap a group to edit inside it, shown with a breadcrumb. The Objects tab shows the outliner with show/hide, lock and rename. Duplicates share geometry, like components.
- **Library:**
  - 15 shapes: box, rounded box, cylinder, cone, sphere, pyramid, wedge, torus, tube, arch, stairs, wall, floor, rectangle, circle.
  - 29 procedural furniture and décor pieces in 10 categories.
  - 40 materials, made of colours, procedural textures (woods, tiles, stone, fabric and more) and metals, glass and mirror.
  - A furnished room starter.
  - Drag items into the scene or tap them.
- **Edit panel:** exact position, rotation and world size, live shape parameters, duplicate, delete, group, ungroup, make unique, drop to floor, lock, hide, and align/distribute for several objects.
- **Scene panel:** time-of-day sun and sun direction, shadows, a realistic mode with image-based reflections, light/sky/dark backgrounds, grid, metric or imperial units, snap step, measurements and model statistics.
- **Camera:** orbit, pan, zoom with touch, Apple Pencil, mouse or trackpad. 3D/Top/Front/Side views, Fit all, and perspective or parallel projection.
- **Import:** `.skp`, `.glb`, `.gltf` (embedded), `.obj` (or a `.zip` with `.obj` + `.mtl` + textures) and `.stl`. OBJ and STL files in millimetres are converted automatically.
- **Export:** `.skp`, `.glb`, `.obj` (zip with `.mtl` and textures), `.stl`, and PNG at 2× resolution or more.
- **Saving:** automatic and offline. The scene is stored in IndexedDB (kv `s3d:<id>`), geometry in chunks written once (`s3dg:<id>:<gid>`), and imported textures as images (`s3dt:<id>:<tid>`). Unused chunks are garbage-collected when the project closes, and deleting a project removes all of them.

### Performance notes

- The scene renders only on demand.
- Shadows are redrawn only when the model changes, not while orbiting.
- The pixel ratio is capped (1.75 on iPad, 2 on Mac), and the shadow map is 2048 px on iPad and 4096 px on Mac.
- Repeated SketchUp components share one GPU geometry.
- Measured on a Mac with the 50 MB test model:
  - the browser heap is about 140 MB after import;
  - a frame takes 11–20 ms;
  - an undo snapshot takes 7 ms;
  - autosave takes about 130 ms;
  - a SketchUp export takes about 6 s.


## Version 2.7: 3D Studio bug fix & preset update

- **SketchUp import fixes:**
  - Faces and edges drawn directly in the model (often the walls and floors) are imported. 2.6 dropped them.
  - Edge-only groups come in as lines, and faces keep separate front and back materials.
  - Tags and hidden objects are kept. Hidden objects come in hidden, and the dialog offers to show them.
  - One parse also counts what can't be shown yet (hidden faces, text, dimensions, section planes, guides, scenes), and an import dialog lists them.
- **SketchUp export:**
  - Writes tags, loose edges and back materials.
  - Small sub-millimetre parts are no longer lost.
  - Every file is read back to check it.
  - Verified round trips: 11,553 / 11,553 objects (Level-1) and 3,383 / 3,383 (a shop model).
- **Menus:**
  - Project ⋯ menus work again: Open, Rename, Duplicate, Save As, Export, Delete, and sorting.
  - The 3D Studio ⋯ menu adds Import, Export, Project Settings and Reset Camera.
  - The drawing title menu adds Duplicate, Save As, Export and Delete.
  - Menus and dialogs scroll, and Escape closes menus.
- **Preset library (`js/s3d/presets.js`, `js/s3d/library.js`):**
  - 113 new parametric procedural presets, plus the 29 from 2.6 and 15 shapes, for 157 items in Furniture, Architecture, Decoration, Plants, Lighting and Shapes.
  - 69 procedural materials.
  - Search, category chips, thumbnails rendered on the device and cached, and drag-and-drop that lands on the floor or the surface under your finger.
  - Editable dimensions that rebuild the model.
  - Room templates: living room, bedroom, home office, café and empty space.
  - All models are original and built in code. No downloaded assets.
- **Performance:** in very large scenes, small parts are skipped while the camera moves. Saves keep only the textures in use.

## Version 2.8: Beginner Mode & clothing-shop planning

- **Beginner Mode (`js/s3d/easy.js`)** is on by default and can be switched at the top of the 3D Studio.
  - It shows only Select, Move, Rotate, Measure and Paint, with larger buttons. The Scene tab and extra views are hidden.
  - A quick bar holds Templates, Add Rack/Counter/Mirror/Trial Room/Mannequin/Shelf, Change Floor, Wall Colour and Help.
- **Tap to place:** tap a library item or quick action, then tap the floor. Wall items (racks, shelves, counters, trial rooms…) turn and snap flat against the nearest wall within reach.
- **Selection bar:** live size (W × D × H in metres; tap it to type exact sizes), turn ±90°, Resize handles, Duplicate, Snap to wall, To floor, Colour and Delete.
- **Shop presets:** 20 low-poly parametric presets in a new **Shop** category (about 35k triangles for all 20).
- **Shop templates:** small clothing shop, medium fashion boutique, large garment showroom, minimal boutique and empty retail room. They are available in New Project and in Templates.
- **Also:** Recent items in the Add panel, Save Project in the ⋯ menu, and a 7-step Help sheet.

## Version 2.8.1: SketchUp tags for loose faces

- OpenSKP now splits face groups by each face's tag and reports `layerId` per primitive (patch noted in `vendor/openskp/README.md`).
- On import, loose faces with mixed tags are split into one child object per tag. Geometry drawn straight in the model root always gets its own objects (for example “Walls”, “Floor”, “Loose geometry”), and faces on hidden tags come in hidden.
- The Objects tab has a **Tags (layers)** list: show or hide a tag, or select everything on it.

## Version 2.8.2: imported walls get their own row

- A building-sized imported group that holds both its own loose faces and other groups now splits those faces by direction into **Walls**, **Floor**, **Ceiling** and **Other faces** child objects. Back-face data is kept, and instances share the split geometry.
- Verified with Level-2: the walls are selectable on their own (3.63 × 7.80 × 2.95 m), and an export round trip skips nothing.

## Version 3.0

- **Fine Art brushes**: 14 new brushes for acrylic, oil, gouache, pastel, marker and charcoal. They respond to pressure and tilt, show canvas and paper grain, and blend wet paint.
- **Smart Fill**: tap Fill twice to choose it. It closes gaps in line art, using a dilated barrier and then regrowing the fill up to the real lines. You can set the tolerance.
- **Smart Shade** (layer ⋯ menu): adds Shadow and Highlight layers clipped to your shape, from a light direction you choose. You can set depth, softness and strength, with cool shadows and warm light.
- **3D floor planning**: a Walls tool with corner taps, 45° and grid snap, room closing with an automatic floor, and settings for height and thickness.
- **Walkthrough**: explore at eye height with a joystick or WASD. Walls stop you.
- **Material Studio**: apply a material to a whole object or one face. Use custom texture images or your own drawings as textures. Adjust tile size, rotation, roughness, reflection, tint and opacity, and choose a lighting preset.
- **3D to line art**: turns the current view into a new drawing, with the lines as a Reference layer.
- **Pose references**: 8 posable mannequins. Six new templates bring the totals to 16 templates and 185 presets.
- **Fix**: the editor could be created twice at start-up, so menus opened and closed in the same tap.

## Version 3.1 — Wall & Glass

- **Cut tool (3D)**: tap a wall to cut a door, window, round or custom opening. The cut is a true Boolean operation on the geometry (`js/s3d/csg.js`, an original BSP implementation), so the holes have proper reveal faces and export to SketchUp.
- **Editing**: drag an opening to move it with a live preview, or type its width, height, height from the floor and distance from the left. Snaps to the grid and the wall centre, with full undo/redo. Changing a wall's thickness re-cuts its openings. Openings stay editable on Strova walls; cuts in imported geometry are permanent.
- **Fill openings** with a door, window, glass pane, frameless glass door (single or double), sliding door, glass storefront or round window. The insert sizes itself to the opening and moves with the wall.
- **Split wall**: a Strova wall becomes two editable walls that keep their openings. Other solids are split with capped ends.
- **Glass**: 8 new glass materials rendered as physical glass (IOR 1.5, clear-coat reflections). Material Studio adjusts transparency, roughness and reflection.
- **Presets**: glass storefront, frameless doors, sliding door, partitions, glass pane, parametric door, and glass display cabinets.
- Tested: openings survive save/reload and an SKP export → import round trip.
