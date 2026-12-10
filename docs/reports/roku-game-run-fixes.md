# Roku Game Run Fixes

Date: 2026-05-31

## Fixes Applied

- `npm run roku:game:run` now uses `scripts/roku-game-run.mjs`.
- The runner starts a Vite server on `0.0.0.0:${HS_GAME_ASSET_PORT || HS_VITE_PORT || 5170}` when `/asset-bundles/mini-golf/asset-bundle.json` is not already reachable.
- `scripts/prepare-roku-game-build.mjs` generates `src/hosanna-game/platform/roku/RokuGameAssetHost-generated-local.ts` with the local LAN URL, for example `http://192.0.2.30:5170`.
- `npm run roku:game:build` now runs that generator before invoking `hsc`, so Roku game builds get a current local asset host.
- The Roku game launcher context now exposes ready asset-bundle descriptors whose asset URLs point at the Vite server over the local Mac IP.
- The Roku entrypoint no longer uses optional disposal calls such as `runtimeState.controller?.dispose?.()`. Those generated invalid-looking BrightScript in the launcher path.
- The Roku game runner forwards extra CLI args to `hst roku:run`, so `npm run roku:game:run -- --ip <roku-ip>` still works.

## Runtime Validation

- `node scripts/prepare-roku-game-build.mjs && npx tsc -p tsconfig.roku-game.json --noEmit --pretty false` passed.
- `npm run roku:game:build` passed and loaded the TypeScript program successfully.
- `npm run roku:game:run` started Vite, generated the asset host as `http://192.0.2.30:5170`, built, and deployed to `192.0.2.28`.
- Telnet log streaming could not be used for runtime diagnosis because the Roku reported `Console connection is already in use`.

## Mistranspilation Notes

- Confirmed fixed in the launcher path: optional method disposal calls in `src/hosanna-game/platform/roku/hs-game-main.ts` previously mapped to generated lines like `runtimeState.controller?.dispose?()`.
- Generated source maps now map the launcher close path to plain calls such as `hs_game_close_game(runtimeState)`.
- Remaining generated game-runtime code still contains optional-chain style BrightScript from shared modules, for example `event.GetKey?.call?()` and `m.adapters.get(adapter.name)?.detach?()`. Because telnet was blocked, these were not confirmed as device failures in this pass.
- Several richer web game controllers still depend on web-only bitmap/preload helpers (`GameBitmapCache`, `SpriteSheetDrawHelper`) or UI/rig modules. They remain on safe Roku message screens rather than being wired to Roku gameplay until those dependencies are made Roku-safe.

## Lessons

- Treat `hsc` "Build succeeded" as insufficient for Roku runtime safety; also inspect generated BrightScript/source maps and use telnet when available.
- Avoid optional chaining and optional calls in Roku-transpiled entrypoint code until the generated BrightScript has been verified on-device.
- Do not wire web game controllers into the Roku standalone launcher just because TypeScript compiles in the web app. Check for web-only bitmap, DOM, native `Promise`, and Hosanna UI/SceneGraph dependencies first.
- Asset bundles for Roku game experiments should be served from Vite over a LAN-reachable host, not `localhost` or package-relative assumptions.
