# Vendored: OpenSKP 1.8.0 (MIT) and its runtime dependencies

Strova is a no-build static app, so these npm packages are vendored as plain ES modules.

| File | Package | Licence | Source |
|---|---|---|---|
| `openskp.js` | openskp 1.8.0 `dist/index.mjs` | MIT | https://registry.npmjs.org/openskp/-/openskp-1.8.0.tgz |
| `fflate.js` | fflate 0.8.4 `esm/browser.js` | MIT | https://registry.npmjs.org/fflate/-/fflate-0.8.4.tgz |
| `flatbuffers/` | flatbuffers 25.9.23 `mjs/` | Apache-2.0 | https://registry.npmjs.org/flatbuffers/-/flatbuffers-25.9.23.tgz |
| `earcut.js` | earcut 3.2.4 `src/earcut.js` | ISC | https://registry.npmjs.org/earcut/-/earcut-3.2.4.tgz |

Each tarball's integrity was checked against the npm registry's sha512.

The only change: the bare imports `"fflate"`, `"flatbuffers"` and `"earcut"` in `openskp.js` were rewritten to the relative paths above.

**Strova addition (2.7):** two internal functions are re-exported at the end of `openskp.js`
(`_parseToRaw`, `_buildInstancedSceneFromParsed`), so a single parse yields both the 3D scene and the
counts of entities Strova can't import yet (hidden faces, text, dimensions, section planes, guides, scenes).
No OpenSKP code was changed.

- Strova patch (2.8.1): face groups are also split by each face's tag (layer), and primitives carry `layerId`, so loose faces keep their SketchUp tag.
