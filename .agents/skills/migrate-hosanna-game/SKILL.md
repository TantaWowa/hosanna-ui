---
name: migrate-hosanna-game
description: Use when migrating an existing Hosanna Game controller to the newer Hosanario2 / Vertical Shooter Codex 2 architecture: shared game simulation, asset-bundle-backed art, Hs2dScene/GameSceneRenderer layers, compositor sprite pools, cached text, camera culling, and Roku-safe validation.
---

# Migrate Hosanna Game

Use this when converting older `src/hosanna-game-examples/*` controllers to the newer Roku-first renderer pattern used by:

- `src/hosanna-game-examples/hosanario/HosanarioGameController2.ts`
- `src/hosanna-game-examples/native-shoot-em-up/VerticalShooterCodexGameController2.ts`

Also use `hosanna-game-runtime` for general game-runtime constraints.

## Target Shape

Prefer this split:

- Shared deterministic game state under `src/hosanna-game/games/<game>/`.
- Thin example controller under `src/hosanna-game-examples/<game>/`.
- Assets in `asset-bundles/<game>/`, referenced through bundle keys and `resolveGameAssetBundleUri` / `resolveGameAssetUri`.
- Rendering through `Hs2dScene`, `GameSceneRenderer`, `SpriteLayer`, `CompositorSurfaceLayer`, `ParallaxSpriteGroup`, sprite pools, cached surfaces, and `GameCachedTextRenderer`.

Formalize the game engine while migrating. If a concept already exists as a named engine class, use that named class instead of inventing a controller-local equivalent. The standard renderer vocabulary is:

- `Hs2dScene` for scene assembly and layer lookup.
- `GameSceneRenderer` for frame composition.
- `SkyLayer`, `ParallaxLayer`, `ParallaxSpriteLayer`, `ParallaxSpriteGroup`, `CompositorSurfaceLayer`, `SpriteLayer`, and `HudLayer` for render layers.
- `Hs2dSpritePool`, `Hs2dTileLayer`, and `Hs2dParticleLayer` for reusable sprite/tile/particle systems.
- `GameBitmapCache`, `GameCachedTextRenderer`, and `GameTextCache` for asset and text caching.
- `Sprite`, `CompositorAnimatedSpriteSystem`, and `GameCamera` for shared sprite animation and camera behavior.

Controller-local classes are acceptable only when they model game-specific simulation data or a missing engine abstraction. If a local renderer/cache/pool looks reusable, move it into the game engine with a named class first, then migrate the game to that class.

Do not use `async` / `await`, browser APIs, DOM APIs, direct `fetch`, or web-only helpers in shared game/controller code. Use `HsPromise` only where async work is unavoidable.

## Migration Workflow

1. Read the current controller and identify simulation, input, asset loading, rendering, audio, and HUD responsibilities.
2. Extract or reuse shared game logic in `src/hosanna-game/games/<game>/` when the controller mixes simulation and rendering.
3. Add or verify bundle manifest entries in `asset-bundles/<game>/asset-bundle.json`; use stable keys like `<game>.images.sprite-atlas` and `<game>.audio.music`.
4. Resolve every image/audio/font through the game context:
   - `resolveGameAssetBundleUri(context, bundleId, key, fallbackUri)` for explicit keys.
   - `resolveGameAssetUri(context, pkgUri)` for legacy `pkg:/asset-bundles/...` paths.
5. Preload steady-state bitmaps with `GameBitmapCache.preloadAll(...)`, but render a useful loading/failure state while assets are unavailable.
6. Build the scene once in `ensureScene()` after all required bitmaps exist.
7. Use `Hs2dScene.create(...)`, add a sky/parallax background, add one foreground `SpriteLayer`, and add HUD with `hs2dScene.addHud(this)`.
8. Create `roRegion`s once from loaded atlases and store them. Use `SetPretranslation` and collision shapes when collisions matter.
9. Allocate compositor sprites once with `NewSprite(...)`; keep pools for tiles, actors, projectiles, particles, collectibles, and effects.
10. On each update, move sprites with `MoveTo`, swap regions when frames change, and use `SetDrawableFlag(false)` plus an offscreen location for unused sprites.
11. Redraw cached compositor surfaces only when their contents changed. For dynamic sprite layers, mark dirty every frame through `SpriteLayer`; for parallax/static layers, mark dirty only on integer position changes.
12. Draw HUD/text through `GameCachedTextRenderer`; direct `DrawText` is acceptable only for tiny loading/debug fallbacks.

## Renderer Pattern

Use this controller structure:

```ts
export class MyGameController2 implements GameController {
  private readonly bitmapCache = new GameBitmapCache();
  private readonly textRenderer = new GameCachedTextRenderer();
  private hs2dScene?: Hs2dScene;
  private scene?: GameSceneRenderer;
  private foregroundLayer?: SpriteLayer;

  update(deltaMs: number, inputs: GameInput[]): void {
    this.handleInputs(inputs);
    this.ensureScene();
    this.updateSimulation(deltaMs);
    this.updateSceneSprites();
  }

  render(screen: GameScreen): void {
    const scene = this.ensureScene();
    if (!scene) {
      screen.Clear(0x000000ff);
      this.drawLoadingStatus(screen);
      return;
    }
    scene.renderFrame(screen);
  }

  drawHud(screen: GameScreen): void {
    this.textRenderer.draw(screen, 'score', `SCORE ${this.score}`, 36, 28, 0xffffffff, this.hudFont);
  }
}
```

Keep `ensureScene()` idempotent: if scene exists, return it; if any required bitmap is missing, update status and return `undefined`; otherwise allocate all surfaces, regions, and sprite pools exactly once.

## Performance Rules

- Do not draw tiles or actors with per-frame `screen.DrawRect`, `screen.DrawObject`, or `DrawScaledObject` loops on Roku.
- Do not create `roBitmap`, `roRegion`, fonts, or sprites during steady-state frames.
- Do not use full-screen transparent parallax stacks. Prefer one cached compositor background layer with decorative sprites inside it.
- Cull offscreen actors before moving or drawing them.
- Quantize render positions with integer math (`floorToInt` / `Math.round`) before `MoveTo`.
- Prefer atlas regions over many standalone bitmaps when a game has many sprites.

## Diagnostics

Add low-noise counters while migrating:

- fps
- visible tiles / actors / projectiles / particles
- pool sizes
- text redraws/sec and text draws/sec
- active collision counts if collisions are enabled

Log once per second, not every frame.

## Validation

Run focused checks first:

```sh
npx tsc -p tsconfig.roku-game.json --noEmit --pretty false
npx vitest run <focused-game-tests>
npm run roku:game:build
```

For visual validation, run the game on Roku:

```sh
npm run roku:game:run
```

Then inspect device logs and take a Roku screenshot. Confirm:

- loading/failure text is visible;
- background, foreground sprites, HUD, and text all render;
- navigation back to the menu still works;
- no BrightScript runtime errors appear;
- idle FPS is normally at or near 60 before adding more visuals.

## Common Failure Modes

- Background visible but sprites/HUD missing: inspect foreground `SpriteLayer` dirtying, `HudLayer` composition, cached text baseline, and whether required bitmaps/regions were actually created.
- Loading text invisible: cached text probably drew into an offscreen bitmap with the wrong baseline; `GameTextCache` should use font ascent.
- Promises never resolve: make sure the main loop drives `TimerService._tick(deltaMs)` and that asset requests use message ports.
- Works on web but not Roku: remove browser assumptions, inspect generated BrightScript, and validate on device before continuing.
