# Hosanna Game runtime

Hosanna Game runtime controllers under `src/hosanna-game`, and game controllers in host apps, should use the H2D renderer path for steady-state rendering: `Hs2dScene`, pooled sprite layers, cached surfaces, and bundle-backed bitmap assets.

## H2D text

Use `Hs2dCachedTextRenderer` for game HUD text and other repeated labels. It keeps stable keyed text bitmaps through `Hs2dTextCache`, so per-frame HUD updates do not call `DrawText` directly unless a bitmap cache fallback is required.

Use stable keys for repeated text:

- Static HUD labels: `title`, `score`, `hp`, `status`, `paused`
- Pooled floating labels: one key per pool slot, such as `score-float-0`

Direct `GameScreen.DrawText` is acceptable for loading or diagnostic fallback paths before a scene exists.

## Bundle assets

Sprite, tile, projectile, background, logo, and audio assets should live in the host app's relevant `asset-bundles/<game>/` bundle. Register every shipped file in `asset-bundle.json` and expose matching constants from the game asset module, then resolve through bundle helpers before loading with `GameBitmapCache`.

Do not generate steady-state gameplay art in controllers with local `roBitmap` drawing when an asset file should exist in the bundle.

## Purchases

Use the config-driven Hs2d store APIs for `roScreen` games. They keep classic
`roChannelStore` and shared-message-port handling outside game scenes, while
`Hs2dPurchaseMenuScene` supplies the horizontal controller UI. See
[Hs2d purchases and game store](hs2d-store.md) for configuration, fulfillment,
restore behavior, web emulation, and Roku host integration.
