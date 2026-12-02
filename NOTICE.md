# Third-party notices / 第三方声明

## RhineLabUI — MIT, Copyright (c) 2026 LBEILC

The `frontend/` directory is built directly on **RhineLabUI**
(<https://github.com/LBEILC/RhineLabUI>) by **LBEILC**: the 3D archive array,
GLB models (`frontend/public/assets/*.glb`), lighting, depth of field, infinite
drag scrolling, open/explode/360° viewer, opening sequence, HUD layout and
related build scripts. Business data, copy and the health-record screens are
adapted here. The original license and copyright notice are preserved in
`frontend/LICENSE` and must be kept in copies and substantial portions.

Also kept from upstream: `frontend/PR15-ATTRIBUTION.md` (rendering optimizations
by PacificSauryMan, as credited upstream) and `frontend/DESIGN.md`.
This project is not affiliated with Arknights or its rights holders.

## MiSans (Xiaomi)

Split webfonts from `misans-webfont@4.3.1` are shipped in
`frontend/public/fonts/misans-webfont-4.3.1/`. Copyright (c) 2020-2025 Beijing
Xiaomi Mobile Software Co., Ltd. Licensed under the MiSans font license — see
`frontend/public/fonts/MiSans-license.pdf` and `frontend/public/fonts/NOTICE.txt`.
The project's MIT license does not relicense this font.

## Novecento Sans Wide

Not included. The opening lettering uses pre-authored vector phrase graphics
(`frontend/src/boot-lettering-art.json`); see `frontend/public/assets/boot-lettering-notice.txt`.
The MIT license does not cover the underlying typeface.

## npm dependencies

three.js (MIT), @kitlangton/rolling-number (MIT, see
`frontend/public/licenses/rolling-number.txt`), Vite (MIT), TypeScript (Apache-2.0).
