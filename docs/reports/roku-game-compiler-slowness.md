# Roku Game Compiler Slowness Notes

These are Roku game hot paths where the TypeScript source is intentionally shaped around current BrightScript output costs.

## Current Native Hot Paths

- `src/hosanna-game/hosanna2d/Hs2dTileLayer.ts`: dynamic visible-tile sprite recycling uses an `hs_native_roku` loop because transpiled nested loops over entries, regions, and sprite handles are too expensive at 60fps.
- `src/hosanna-game/hosanna2d/Hs2dChunkedTileLayer.ts`: visible cached-chunk composition uses an `hs_native_roku` loop because it is a per-frame camera cull/blit pass.

## Transpiler Improvement Targets

- Numeric `for` loops over dense arrays should lower to local BrightScript variables without repeated safe-key/object helper calls.
- Repeated object property reads inside marked hot loops should hoist to locals when the source object is unchanged for the loop body.
- Optional property reads on known internal records should avoid generic helper paths after TypeScript has already narrowed the type.
- Array length/count reads in hot loops should be cached automatically when the array is not mutated.
