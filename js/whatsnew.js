// "What's new in Strova": shown once after each update (version-tracked in localStorage), plus the full
// update history (Settings → What's new, ⋯ menu, command palette).
// RELEASE NOTES: add a new entry at the top of RELEASES for every release and bump APP_VERSION.
const ICON = {
  sparkle: '<path d="M12 3l1.8 4.9L19 9.6l-4.9 1.8L12 16l-1.8-4.6L5 9.6l5.2-1.7Z"/><path d="M19 3v4M17 5h4"/>',
  pencil: '<path d="M16.9 3.6a2 2 0 0 1 2.9 2.9L8 18.3 4 19.6l1.3-4Z"/>',
  radial: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>',
  import: '<path d="M14 3l7 7-9 9-7-7Z"/><path d="M3 21l4-4M10 7l7 7"/>',
  dual: '<path d="M4 8h16M4 12h16M4 16h16"/><path d="M6 8c2-3 10-3 12 0" />',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
  split: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z"/><path d="m9 12 2 2 4-4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  water: '<path d="M12 2c3 4.5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7.5 6-12Z"/>',
  wand: '<path d="m15 4 5 5L9 20l-5-5Z"/><path d="M18 2v3M21 5h-3"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  brush: '<path d="M18.4 2.6a2 2 0 0 1 3 3L12 15l-4 1 1-4Z"/><path d="M7 21c-2 0-4-1-4-3 1 0 3-1 3-3a3 3 0 0 1 6 0c0 3-3 6-5 6Z"/>',
  fix: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4Z"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  coach: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/><circle cx="9" cy="9" r="2"/>',
  stamp: '<path d="M9.5 4.5a2.5 2.5 0 0 1 5 0c0 1.6-1.2 2.4-1.2 4.2V11H18a2 2 0 0 1 2 2v2H4v-2a2 2 0 0 1 2-2h4.7V8.7c0-1.8-1.2-2.6-1.2-4.2Z"/><path d="M5 18.5h14"/>',
  cube: '<path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7Z"/><path d="M3.5 7 12 11.5 20.5 7M12 11.5v10"/>',
  move3d: '<path d="M12 3v18M3 12h18"/><path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  scatter: '<circle cx="6" cy="7" r="2"/><circle cx="16" cy="5" r="1.5"/><circle cx="11" cy="13" r="2.5"/><circle cx="18" cy="15" r="1.8"/><circle cx="6" cy="18" r="1.4"/>',
};
export const APP_VERSION = '3.1';
export const RELEASES = [
  { version: '3.1', date: '2026-12-14', tagline: 'Cut real openings in walls and fill them with doors, windows and glass.', items: [
    { tag: 'NEW', icon: 'cube', title: 'Cut tool', desc: 'Choose Cut, then tap a wall to make a door, window, round or custom opening. It is a real hole in the geometry, with proper inner edges, so it also appears in SketchUp. Openings snap to the grid and to the middle of the wall.' },
    { tag: 'NEW', icon: 'move3d', title: 'Edit openings easily', desc: 'Drag an opening to slide it along the wall and the hole moves as you drag. Type its width, height, height from the floor or distance from the left, or delete it. Undo and redo work for every change, and a new wall thickness re-cuts all of its openings.' },
    { tag: 'NEW', icon: 'stamp', title: 'Doors, windows and glass in one tap', desc: 'Pick what goes into the opening: a door, window, glass pane, frameless glass door, double glass door, sliding door, glass storefront or round window. It fits the opening and the wall thickness, and it moves when the opening moves.' },
    { tag: 'NEW', icon: 'layers', title: 'Split wall', desc: 'In the Cut tool, choose Split wall and tap where the wall should come apart. Walls drawn in Strova become two editable walls, and their openings stay on the correct side. Imported walls are split cleanly, with closed ends.' },
    { tag: 'NEW', icon: 'sun', title: 'Glass materials', desc: 'New glass materials: extra clear, satin frosted, smoked, bronze, blue and green tinted, reflective and gold reflective. Glass now catches real reflections. Use Material Studio to change its transparency, roughness and reflection.' },
    { tag: 'NEW', icon: 'wand', title: 'Glass presets', desc: 'Glass storefront, frameless single and double glass doors, frameless sliding door, frameless glass partition, office partition with a door, glass pane, and a parametric door. In Shop › Displays you will also find a glass display cabinet, a glass counter, a showcase on a plinth and a wall glass cabinet. Glass thickness can be edited.' },
    { tag: 'NOTE', icon: 'import', title: 'Imported walls', desc: 'Walls imported from SketchUp can be cut too, including single-face walls. Those cuts are permanent, so use Undo to remove one. Openings in walls drawn in Strova stay editable.' },
  ] },
  { version: '3.0', date: '2026-12-12', tagline: 'Plan rooms, walk through them, dress them in your own materials and turn them into drawings.', items: [
    { tag: 'NEW', icon: 'brush', title: 'Fine Art brushes', desc: 'A new Fine Art set with 14 brushes: Acrylic Heavy Body and Glaze, Oil Impasto, Filbert and Blender, Dry Brush, Gouache Flat, Soft Pastel, Oil Pastel, Pastel Blending Stump, Alcohol and Chisel Marker, Brush Pen and Vine Charcoal. Each one reacts to Apple Pencil pressure and tilt, shows paper or canvas grain and blends wet paint.' },
    { tag: 'NEW', icon: 'wand', title: 'Smart Fill', desc: 'Tap the Fill tool again to choose Smart Fill. It closes small, medium or large gaps in your line art, so colour no longer leaks out, then fills right up to the lines without crossing them. Choose a tolerance too.' },
    { tag: 'NEW', icon: 'sun', title: 'Smart Shade', desc: 'In a layer’s ⋯ menu, choose Smart Shade. Pick where the light comes from, then set depth, softness and strength. Strova adds a Shadow layer and a Highlight layer clipped to your shape, with cool shadows and warm light. Both stay editable.' },
    { tag: 'NEW', icon: 'layers', title: 'Floor planning with walls', desc: 'Use the new Walls tool in 3D: tap the corners and the walls go up. Tap the first corner again to close the room, and a floor is added with its area. Set wall height and thickness, and undo the last wall. Walls snap to the grid and to 45° angles.' },
    { tag: 'NEW', icon: 'move3d', title: 'Walkthrough', desc: 'Tap Walk to explore your room at eye height. Drag to look around and use the joystick or W A S D to move. Walls stop you, and Exit takes you back.' },
    { tag: 'NEW', icon: 'cube', title: 'Material Studio', desc: 'Find it in the ⋯ menu or under Colour. Apply a material in one tap to a whole object or to just one face. Import your own texture image or use one of your drawings as a texture. Adjust tile size, rotation, roughness, reflection, tint and opacity. Lighting presets go from Morning to Golden hour to Studio.' },
    { tag: 'NEW', icon: 'pencil', title: '3D to line art', desc: 'In the ⋯ menu, Send to Drawing as line art turns the current 3D view into clean outlines with hidden lines removed. It opens as a new drawing, with the lines set as a Reference layer and a Colour layer ready for painting.' },
    { tag: 'NEW', icon: 'stamp', title: 'Pose references and more templates', desc: 'Eight posable wooden mannequins: standing, walking, running, sitting, reaching, arms up, pointing and thinking. You can set every arm, elbow, leg, knee, lean and shoulder turn in degrees. There are new templates too: shoe shop, accessories shop, menswear shop, hotel lobby, studio apartment and kitchen. That makes 16 templates and 185 presets.' },
    { tag: 'FIXED', icon: 'fix', title: 'Menus that closed by themselves', desc: 'Some menus, such as the left ⋯ More menu, could open and close again in the same tap. This happened when the app was opened directly into a drawing. Now they stay open.' },
  ] },
  { version: '2.8.2', date: '2026-12-12', tagline: 'Find and select imported walls on their own.', items: [
    { tag: 'FIXED', icon: 'import', title: 'Walls get their own row', desc: 'In many SketchUp buildings the walls, floor and ceiling are loose faces inside the building group, next to its other groups. They used to be stuck to that group, with no row in Objects. They now come in as “Walls”, “Floor” and “Ceiling” objects, so you can select, hide, recolour or delete them on their own.' },
  ] },
  { version: '2.8.1', date: '2026-12-12', tagline: 'SketchUp walls now keep their tag (layer).', items: [
    { tag: 'FIXED', icon: 'import', title: 'Walls keep their SketchUp tag', desc: 'Walls, floors and other faces drawn straight into a SketchUp model were merged into the imported model, so they had no row of their own and lost their tag. Each tag now becomes its own object (for example “Walls” or “Floor”), and untagged loose faces go into “Loose geometry”. Faces on hidden tags come in hidden.' },
    { tag: 'NEW', icon: 'layers', title: 'Tags (layers) in Objects', desc: 'The Objects tab lists every SketchUp tag with how many objects use it. Tap the dot to show or hide the whole tag, or tap its name to select everything on it. Tags are written back when you export to .skp.' },
  ] },
  { version: '2.8', date: '2026-12-12', tagline: 'Plan a clothing shop in minutes: Beginner Mode, shop presets and shop templates.', items: [
    { tag: 'NEW', icon: 'wand', title: 'Beginner Mode', desc: 'The 3D Studio opens in Beginner Mode: only the essential tools, bigger buttons and clear labels. A quick bar adds a rack, counter, mirror, trial room, mannequin or shelf, and changes the floor or wall colour in one tap. Switch it off at the top for every tool.' },
    { tag: 'NEW', icon: 'stamp', title: '20 clothing-shop presets', desc: 'Wall and double-sided racks, hanging rail, folded-clothes, shoe and bag shelves, display table and platform, cash counter, checkout and reception desks, mannequin, full-length mirror, trial room, storage cabinet, sign board, ceiling and spot lights, bench and plant. All light, low-poly and resizable.' },
    { tag: 'NEW', icon: 'cube', title: 'Shop templates', desc: 'Start from a small clothing shop, a medium fashion boutique, a large garment showroom, a minimal boutique or an empty retail room, from New Project or the Templates button.' },
    { tag: 'NEW', icon: 'move3d', title: 'Tap to place, snap to wall', desc: 'Tap an item, then tap the floor where it should go. Racks and shelves turn and sit flat against the nearest wall by themselves. Snap to wall works for anything you select.' },
    { tag: 'NEW', icon: 'layers', title: 'Selection bar', desc: 'Select anything to see its size in metres, plus Turn 90°, Resize, Duplicate, Snap to wall, To floor, Colour and Delete. Tap the size to type exact dimensions.' },
    { tag: 'IMPROVED', icon: 'sparkle', title: 'Recent items, Help and Save Project', desc: 'The Add panel remembers what you used last, a Help button explains the basics in 7 steps, and the ⋯ menu has Save Project.' },
  ] },
  { version: '2.7', date: '2026-12-12', tagline: '3D Studio bug fix & preset update: complete SketchUp imports and 150+ ready-to-use models.', items: [
    { tag: 'FIXED', icon: 'import', title: 'SketchUp walls & objects no longer go missing', desc: 'Walls, floors and anything drawn directly in the model now import, along with every group and component. Lines without faces come in as edges, faces keep a different front and back material, and tags (layers) are kept. Tested with real files of up to 36,000 objects.' },
    { tag: 'NEW', icon: 'shield', title: 'Clear import notes', desc: 'After opening a .skp, Strova lists anything it couldn’t show (hidden faces, text, dimensions, section planes, guides, scenes) instead of dropping it silently. Objects hidden in SketchUp come in hidden, with a “Show hidden objects” button.' },
    { tag: 'IMPROVED', icon: 'layers', title: 'Better .skp export', desc: 'Exported SketchUp files keep tags, edges, back-side materials and very small parts (buttons, screws), and every export is read back to check nothing was lost.' },
    { tag: 'FIXED', icon: 'fix', title: 'Three-dot menus work everywhere', desc: 'The ⋯ menus on project cards and the Projects screen open again, with Open, Rename, Duplicate, Save As, Export and Delete. The 3D Studio has a new ⋯ menu with Import, Export, Project Settings and Reset Camera. Menus work with mouse, touch and Apple Pencil, and long menus and dialogs scroll.' },
    { tag: 'NEW', icon: 'cube', title: '150+ ready-to-use 3D presets', desc: 'Original procedural furniture, architecture (walls with doors and windows, stairs, roofs), decoration, plants and lighting, plus 69 materials. Search them, browse by category, see thumbnails, and drag them onto the floor or any surface. Change Width, Height and Depth and the model rebuilds to size.' },
    { tag: 'NEW', icon: 'move3d', title: 'Room templates', desc: 'Start from a living room, bedroom, home office, café or an empty space with walls, a door and a window, from New Project or the Add tab. Everything in them stays editable.' },
    { tag: 'IMPROVED', icon: 'sun', title: 'Smoother big models', desc: 'Large scenes stay fluid while you orbit (small details pause until the camera stops). Saving keeps only the textures a scene uses, and flat shapes stay visible from both sides.' },
  ] },
  { version: '2.6', date: '2026-12-12', tagline: 'Strova 3D Studio: build rooms, furniture and models next to your drawings.', items: [
    { tag: 'NEW', icon: 'cube', title: 'Strova 3D Studio', desc: 'A second workspace beside the Drawing Studio. Switch with “Drawing Studio | 3D Studio” on the Projects screen. Your drawings, brushes and projects are unchanged.' },
    { tag: 'NEW', icon: 'import', title: 'Open & save SketchUp files', desc: 'Open .skp files from SketchUp 3 to 2026, with groups, components, materials and textures. Edit them and export a real .skp (SketchUp 2017 format, which opens in SketchUp 2017 and newer). Powered by the open-source OpenSKP library, on your device.' },
    { tag: 'NEW', icon: 'move3d', title: 'Model like SketchUp', desc: 'Draw a rectangle and Push/Pull it into a solid. Move, rotate, scale, duplicate, group and align. Measure with the tape, and snap to the grid and to 15° steps. Undo and redo everything.' },
    { tag: 'NEW', icon: 'stamp', title: 'Furniture, shapes & materials', desc: 'Drag in 29 furniture and décor pieces, 15 basic shapes and 40 colours and textures (wood, tiles, marble, brick, fabric, metal, glass…), or start from a furnished room.' },
    { tag: 'NEW', icon: 'sun', title: 'Light & realistic preview', desc: 'Time-of-day sun with soft shadows, a realistic reflections mode, 3D/Top/Front/Side views and a parallel camera.' },
    { tag: 'NEW', icon: 'layers', title: 'Export anywhere', desc: 'SketchUp .skp, GLB, OBJ (with .mtl and textures), STL for 3D printing and high-resolution PNG. Also imports GLB, OBJ and STL. It saves automatically and works offline.' },
    { tag: 'NOTE', icon: 'shield', title: 'What SketchUp import keeps', desc: 'Faces, groups, components, materials, textures and hidden objects. Loose lines without faces, dimensions, text, section planes, scenes and tags/layers are not brought in yet.' },
  ] },
  { version: '2.5', date: '2026-12-06', tagline: 'Realistic Pencil Engine Update: graphite that feels like a real pencil.', items: [
    { tag: 'NEW', icon: 'pencil', title: 'Realistic Pencil Engine Update', desc: 'Graphite pencils are rebuilt from the engine up: light-to-dark pressure, tilt shading, real paper tooth and gradual buildup that never turns into flat digital black.' },
    { tag: 'NEW', icon: 'sparkle', title: 'True tilt shading', desc: 'Lay Apple Pencil on its side for wide, soft-edged shading that follows the lead, even on a rotated or flipped canvas.' },
    { tag: 'NEW', icon: 'grid', title: 'Procedural paper & graphite grain', desc: 'Original, non-repeating paper texture with fibres, plus graphite flakes on soft leads. No tiled pattern and no blur.' },
    { tag: 'IMPROVED', icon: 'brush', title: 'Distinct 4H–8B grades', desc: 'Every lead has its own darkness limit, hardness, grain and pressure feel: H leads stay silvery and crisp, B leads go rich, dark and crumbly. Layering approaches the grade’s tone smoothly, and a lighter lead never lightens darker graphite.' },
    { tag: 'IMPROVED', icon: 'layers', title: 'Graphite tools tuned', desc: 'Mechanical, clutch, sketching, shading, graphite stick, woodless, powder and charcoal pencils use the new engine. New “Graphite darkness” and “Graphite flakes” sliders in Brush Studio.' },
    { tag: 'FIXED', icon: 'fix', title: 'Pencil input', desc: 'Feather-light Pencil touches no longer start as dark blobs, pressure is smoothed to remove banding, and tilt direction is correct when the canvas is rotated.' },
  ] },
  { version: '2.4', date: '2026-12-01', tagline: 'Watercolour that behaves like real paint.', items: [
    { tag: 'NEW', icon: 'water', title: 'Watercolor Studio', desc: 'A new watercolour engine: subtractive pigment mixing (yellow + blue = green, not grey), transparent glazes, controlled bleeding, granulation, edge pooling and blooms.' },
    { tag: 'NEW', icon: 'sparkle', title: 'Wet-on-wet & wet-on-dry', desc: 'Paint into wet paper and colours feather and mingle; wait until it dries for crisp edges. Show wet areas, keep paint wet, or dry it now.' },
    { tag: 'NEW', icon: 'grid', title: 'Papers & controls', desc: 'Cold-press, hot-press, rough and cotton papers. Sliders for water, pigment, bleeding, granulation, edge pooling, blooms and drying time.' },
    { tag: 'NEW', icon: 'shield', title: 'Beginner Assist', desc: 'Automatic water balance, smooth blending, a boundary lock that keeps washes inside your line art, and guided shadow washes.' },
    { tag: 'NEW', icon: 'brush', title: 'New wet brushes', desc: 'Clear Water, Wet-into-Wet, Graded Wash, Sponge Lift and White Gouache, plus a stronger water-only Blender and Lift.' },
    { tag: 'NEW', icon: 'coach', title: 'Watercolour palettes', desc: '18 tube pigments with real behaviour (granulating, staining, opaque), mixes for sky, foliage, skin, water, wood, stone, flowers and shadows, and palettes from reference images.' },
    { tag: 'FIXED', icon: 'fix', title: 'No more muddy or runaway washes', desc: 'Fixed excessive bleeding, muddy blending, unnatural opacity and flat-looking watercolour strokes.' },
  ] },
  { version: '2.3', date: '2026-12-01', tagline: 'Colour with confidence, and a sturdier Strova.', items: [
    { tag: 'NEW', icon: 'coach', title: 'Color Coach', desc: 'Hue-shifted 7-tone palettes from any colour; skin, hair, fabric, metal, glass, wood and nature presets; palettes from reference images.' },
    { tag: 'NEW', icon: 'sparkle', title: '3D lighting reference', desc: 'Drag the light around a lit sphere to see exactly where shadows, light, reflected light and the cast shadow fall, tone by tone.' },
    { tag: 'NEW', icon: 'layers', title: 'Guided colouring', desc: 'Step-by-step flats, clipped shadow and light layers, brush picks, boundary lock, shadow/highlight brushes with intensity and a value check.' },
    { tag: 'FIXED', icon: 'fix', title: 'Import Image', desc: 'Picking a photo now reliably shows it on the canvas (iPad photo picker, HEIC/SVG fallback, placed where you are looking). You can also drag & drop or paste images.' },
    { tag: 'FIXED', icon: 'fix', title: 'Soft edges after reopening', desc: 'Reopened artwork no longer shows bright fringes around soft or transparent strokes.' },
    { tag: 'IMPROVED', icon: 'shield', title: 'Memory & stability', desc: 'Undo history no longer leaks GPU memory (rotate, flip, resize, crop, deleted layers), with a safer budget on iPad.' },
  ] },
  { version: '2.2', date: '2026-12-01', tagline: 'Stamp a whole world in seconds.', items: [
    { tag: 'NEW', icon: 'stamp', title: 'Stamp Studio', desc: '400 original stamps in 16 collections: clouds, water, trees, flowers, fire, smoke, mountains, galaxy, weather, magic, animals, architecture, character builder, light & shadow, materials and cinematic effects.' },
    { tag: 'NEW', icon: 'scatter', title: 'Tap or scatter', desc: 'Tap to place a stamp, then move, scale and rotate it before it’s committed. Or drag to scatter stamps with spacing, randomness and Pencil pressure.' },
    { tag: 'NEW', icon: 'sparkle', title: 'Color, Mono and Outline', desc: 'Use stamps as designed, tinted with your colour, or as clean outlines. Size, opacity, rotation and flip controls.' },
    { tag: 'NEW', icon: 'import', title: 'Your own stamps', desc: 'Create a stamp from your artwork or selection, or import PNG, SVG and compatible .ABR tips. Favorites and search included.' },
    { tag: 'IMPROVED', icon: 'layers', title: 'Undo-friendly', desc: 'Every stamp or scatter stroke is a single undo step on the current layer.' },
  ] },
  { version: '2.1', date: '2026-11-30', tagline: 'Your creative workspace just got better.', items: [
    { tag: 'NEW', icon: 'pencil', title: 'Professional Pencils', desc: '30 pencils with real paper tooth: pressure fills the grain, tilt shades with the side of the lead, graphite builds up. Blending stumps and lifting erasers included.' },
    { tag: 'NEW', icon: 'radial', title: 'Radial Quick Menu', desc: 'Touch and hold one finger on the canvas. Six customizable actions, always within reach.' },
    { tag: 'NEW', icon: 'import', title: 'Photoshop Brush Import', desc: 'Bring compatible .ABR brushes (v1, v2, v6+) into Strova, with a report of anything that couldn’t be converted.' },
    { tag: 'NEW', icon: 'dual', title: 'Dual Brush Engine', desc: 'A second tip masks the first for broken, textured strokes. Brush Settings → Dual brush.' },
    { tag: 'NEW', icon: 'crop', title: 'Reference Cropping', desc: 'Crop tracing references without changing the original image.' },
    { tag: 'NEW', icon: 'split', title: 'Split Canvas', desc: 'Two live views of one artwork, each with its own zoom, pan and rotation. Side by side or top and bottom.' },
    { tag: 'NEW', icon: 'shield', title: 'Crash Recovery', desc: 'Recovery copies while you work, and a restore option if Strova ever closes unexpectedly.' },
    { tag: 'NEW', icon: 'bell', title: 'What’s New', desc: 'This screen. See every past update in Settings → What’s new.' },
  ] },
  { version: '2.0.1', date: '2026-11-30', items: [
    { tag: 'IMPROVED', icon: 'bell', title: 'Reliable updates', desc: 'Strova checks for updates on its own and shows “A new version is ready – Reload”. Your work is saved first.' },
  ] },
  { version: '2.0', date: '2026-11-29', items: [
    { tag: 'NEW', icon: 'water', title: 'Watercolor engine', desc: 'Real wet-media simulation: wet-on-wet blending, edge darkening, granulation, blooms, lifting. 20 watercolor brushes.' },
    { tag: 'NEW', icon: 'sparkle', title: 'Command palette, draggable panels, gradients', desc: 'Search every action (⌘K or 🔍), move panels anywhere, gradient fill and gradient map.' },
    { tag: 'NEW', icon: 'wand', title: 'Magic Wand, Distort, Versions', desc: 'Select by colour, perspective-distort selections, save and restore named versions.' },
    { tag: 'NEW', icon: 'grid', title: 'Guides, rulers, animation', desc: 'Perspective / isometric / Bangla lettering guides, Drawing Assist, rulers, frame-by-frame animation with GIF and video export.' },
    { tag: 'FIXED', icon: 'fix', title: 'Apple Pencil taps and pinch zoom', desc: 'Pencil taps reliably press buttons; two-finger pinch zoom is exact.' },
  ] },
  { version: '1.7', date: null, items: [
    { tag: 'NEW', icon: 'brush', title: 'Brush collections and exports', desc: '36 brush collections; WebP, layered PSD and Strova project export; project import.' },
  ] },
  { version: '1.4–1.6', date: null, items: [
    { tag: 'NEW', icon: 'layers', title: 'Masks, groups, custom canvas, smudge & wet paint', desc: 'Layer masks and groups, canvases up to 8192 px with DPI, navigator, Smudge tool, wet mixing, pressure curves.' },
  ] },
  { version: '1.1–1.3', date: null, items: [
    { tag: 'NEW', icon: 'sparkle', title: 'Symmetry, QuickShape, selection, timelapse, Color & Tracing Studio', desc: 'The first Phase 2 tools.' },
  ] },
];

const KEY = 'strova.seenVersion';
const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[k] || ICON.sparkle}</svg>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }) : 'Earlier in Phase 2');
const seen = () => { try { return localStorage.getItem(KEY); } catch { return APP_VERSION; } };
export function markSeen() { try { localStorage.setItem(KEY, APP_VERSION); } catch { /* */ } }

function items(list, stagger = true) {
  return list.map((it, i) => `<div class="wn-item" style="${stagger ? `animation-delay:${80 + i * 45}ms` : 'animation:none'}"><span class="wn-ico">${svg(it.icon)}</span>
    <div><b>${esc(it.title)} <em class="wn-tag wn-${it.tag.toLowerCase()}">${esc(it.tag)}</em></b><small>${esc(it.desc)}</small></div></div>`).join('');
}

function sheet(html) {
  const back = document.createElement('div'); back.className = 'wn-back';
  back.innerHTML = `<div class="wn-card" role="dialog" aria-modal="true" aria-labelledby="wn-title">${html}</div>`;
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add('in'));
  const close = () => { back.classList.remove('in'); setTimeout(() => back.remove(), 220); };
  back.addEventListener('click', (ev) => { if (ev.target === back) close(); });
  return { back, close };
}

export function showWhatsNew({ release = RELEASES[0] } = {}) {
  const { back, close } = sheet(`
    <header class="wn-head"><span class="wn-badge">${svg('sparkle')}</span><div><h2 id="wn-title">What’s new in Strova</h2><p>Version ${esc(release.version)} · ${esc(fmtDate(release.date))}</p></div></header>
    ${release.tagline ? `<p class="wn-tagline">${esc(release.tagline)}</p>` : ''}
    <div class="wn-list" data-scroll>${items(release.items)}</div>
    <button class="wn-go">Start Creating</button>
    <button class="wn-link">View full release notes</button>`);
  back.querySelector('.wn-go').onclick = () => { markSeen(); close(); };
  back.querySelector('.wn-link').onclick = () => { markSeen(); close(); setTimeout(showHistory, 230); };
  back.addEventListener('click', (ev) => { if (ev.target === back) markSeen(); });
}

export function showHistory() {
  const { back, close } = sheet(`
    <header class="wn-head"><span class="wn-badge">${svg('sparkle')}</span><div><h2 id="wn-title">Update history</h2><p>You’re on version ${esc(APP_VERSION)}</p></div></header>
    <div class="wn-list wn-hist" data-scroll>${RELEASES.map((r) => `<section><h3>Version ${esc(r.version)} <small>${esc(fmtDate(r.date))}</small></h3>${items(r.items, false)}</section>`).join('')}</div>
    <button class="wn-go">Done</button>`);
  back.querySelector('.wn-go').onclick = close;
}

// Launch: show once per version. Brand-new users (not onboarded yet) don't need a changelog.
export function maybeShowWhatsNew({ onboarded }) {
  const s = seen();
  if (s === APP_VERSION) return;
  if (!onboarded) { markSeen(); return; }
  // Wait until no other dialog (e.g. first-run pressure calibration) is open.
  const t0 = Date.now(), tryShow = () => {
    const m = document.getElementById('modal'), busy = !!m && !m.hidden;
    if (busy && Date.now() - t0 < 60000) setTimeout(tryShow, 700); else showWhatsNew();
  };
  setTimeout(tryShow, 900);
}
