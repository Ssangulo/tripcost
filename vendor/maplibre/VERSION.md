# MapLibre GL JS (vendored)

- Version: 6.21.0 (npm `maplibre-gl@6.21.0`), licence BSD-3-Clause (`LICENSE.txt`).
- Source: https://registry.npmjs.org/maplibre-gl/-/maplibre-gl-6.21.0.tgz
  (tarball sha256 31c731c0098e9d7c9b15c1459b399c09a4524275c8f45466ff240120990756ee),
  project https://github.com/maplibre/maplibre-gl-js
- Copied: 2026-12-04, unchanged from the package's `dist/` (no source maps, no dev builds).
- Used by `src/ui/map.js`, imported on first use of From/To (D-052). `maplibre-gl.mjs` finds its
  worker as `./maplibre-gl-worker.mjs` next to itself (from `import.meta.url`), so no
  `setWorkerUrl` is needed; keep the two files together. The empty `maplibre-gl-shared.mjs` in the
  package is not imported by either file and is not copied. Needs WebGL 2.
- `.mjs` is served as JavaScript by Python's `http.server` (`application/javascript`) and by
  GitHub Pages (`text/javascript`).

| file | bytes | sha256 |
|---|---|---|
| `maplibre-gl.mjs` | 1124871 | `4e2ae64b895d3e7830fafb50b17a3ef4a11ccd648e5ddcc7c35d6263a4e4b8f1` |
| `maplibre-gl-worker.mjs` | 524310 | `ca8f8620e73ccfbb761624c9a54773630c7e2cff6ce1d2db52839a801aaddba8` |
| `maplibre-gl.css` | 71596 | `a90798a1953017790e590f7e1bd35ff103a8a4263972cb47290b78adf86f8c20` |
| `LICENSE.txt` | 5984 | `ee5fc05a0677eaf69601d2c7db0d9ecd6cc27c3abc1d0733bc9ed34707cf8ef2` |
