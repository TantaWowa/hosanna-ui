# Game Migration Advice For `hosanna-game`

This is a handoff note from the Hosantris and Hosanario migrations. Use it when porting the remaining games into `src/hosanna-game`.

## Architecture

- Keep game logic renderer-neutral. Emit a snapshot model containing only gameplay state: camera, entities, positions, animation frames, score, lifecycle state, and sound events.
- Build the standalone runtime as a draw2d renderer over that snapshot:
  - `GameController.update(deltaMs, inputs)` owns input translation and sound-event dispatch.
  - `GameController.render(screen)` draws directly to `roScreen` / `GameScreen`.
  - Use cached bitmaps/regions with `DrawObject`, `DrawScaledObject`, `DrawRotatedObject`, and `DrawRect`.
- Do not use SceneGraph nodes, Posters, NodePool, Hosanna UI views, or UI focus events inside `src/hosanna-game`.
- If an old example still needs deprecated SG compatibility while migration is in progress, keep that compatibility outside `hosanna-game`. Do not import it back into the new engine library.

## Package Boundaries

- Put migrated engine/library code under meaningful packages:
  - `core/`: loop, canvas/screen, input primitives, controller interfaces.
  - `input/`: keyboard/gamepad/Roku input adapters.
  - `audio/`: draw2d/runtime sound wrappers such as `AudioManager`.
  - `assets/`: bootstrap, bitmap cache, asset-bundle loading.
  - `sprite/`: draw2d spritesheet helpers only.
  - `tile-map/`: pure tile data/windowing plus draw2d tile renderers only.
  - `games/<game-id>/`: renderer-neutral game logic, snapshots, assets, sounds, controller helpers.
  - `runtime/`: warm caches, instance pools, runtime services.
  - `ui/`: draw2d menu/control rendering.
- Search before finishing:
  - `rg "ISGN|Poster|nodePool|SGImage|SGAnimated|SceneGraph" src/hosanna-game`
  - This should return nothing except old tests that still need migration.

## Draw2d Sprites

- `hosanna-game/sprite/Sprite` should be a spritesheet helper backed by clipped `roRegion`s, not a Poster wrapper.
- Construct sprites from a cached sheet bitmap plus frame metadata:
  - `sheet`
  - `frames`
  - `animations`
  - optional `createRegion` for tests/platform hooks
- Draw with `screen.DrawObject` or `screen.DrawScaledObject`.
- Use Sprite instances only for animated/moving actors: player, enemies, projectiles, effects, animated pickups.
- Do not create one Sprite per static map tile.
- When flipping with negative scale, anchor the sprite explicitly. Canvas/draw2d negative scale flips around the draw origin, so the caller usually needs to add the frame width to the x coordinate for left-facing sprites.
- Add tests for negative-scale draw behavior. A flipped sprite can look correct in one frame and visibly jump left/right when facing changes if the anchor is wrong.

## Draw2d Tile Maps

- Tile maps should use immediate draw2d rendering by default:
  - keep tile data in arrays
  - compute visible cells from camera
  - for each visible non-empty tile, draw the cached bitmap/region directly to screen
  - allocate nothing per frame
- Do not render tiles as Sprites.
- Do not pool Posters.
- A simple direct visible-tile renderer is the right first implementation and is easy to test.
- If tile draw count becomes too high, add a second renderer that caches static chunks:
  - split static layers into chunks, for example `8x8` or `16x8` tiles
  - render each chunk once into an offscreen bitmap
  - each frame draw visible chunk bitmaps
  - mark chunks dirty when tiles change
- Keep dynamic actors separate from static tile layers. Animated tiles can stay direct-drawn or live in a separate dirty layer.
- Preserve the pure `TileMap` windowing/model code. Renderer-specific pooling, caching, or draw behavior belongs in renderer classes.

## Runtime And Caching

- Prefer warm bitmap/region caches and runtime pools.
- Preload image assets before constructing bitmaps. The web `roBitmap` path expects images to be preloaded.
- Use a bitmap cache keyed by URI so renderers do not repeatedly create bitmap objects.
- Keep rect fallbacks while images load or fail so the game remains playable during asset wiring.
- Avoid per-frame allocations in render paths. Allocate arrays, bitmaps, regions, and sprites during load/setup where possible.

## Input

- Use the `hosanna-game/input` adapters rather than Hosanna UI focus events.
- Translate adapter events into a game-specific input state in the controller.
- Reset one-shot inputs, such as `jumpPressed` or `rotatePressed`, every update after applying them.
- For held down/drop controls, add a small long-press threshold and repeat cadence. Immediate repeat can feel overreactive and can skip intended movement states.
- Keep controls simple for demos and expose mode toggles with clear UI feedback.

## Sound

- The renderer-neutral game core should emit sound events in its snapshot, for example `['jump', 'coin']`.
- The draw2d controller should play those events after `tickForRenderer`.
- Prefer runtime audio resources through `AudioManager` / `roAudioResource`.
- Register every needed sound in runtime bootstrap.
- Do not assume sounds work because the old implementation had a sound helper. The standalone `hosanna-game` runtime needs its own sound resources.

## Assets

- Generate every needed image up front:
  - background
  - logo/title
  - frame/panel art
  - sprite tiles
  - effect overlays
- Transparent sprites should be real PNGs. If image generation produces chroma-key backgrounds, process them to alpha before using them in the repo.
- Do not generate redundant ghost/variant sprites if opacity/tint can be applied to the same base sprite.
- Keep sprite dimensions consistent so transforms stay predictable.
- Keep spritesheet frame sizes explicit and stable. Hosanario used a 64x80 player sheet and needed frame offsets in shared asset metadata.

## Testing And Validation

- Unit test game core first:
  - movement
  - collision
  - bounds
  - rotation
  - scoring/state transitions
  - compaction/reordering bugs
  - CPU/auto logic if present
- Add small renderer tests where practical:
  - draw2d sprites create clipped regions lazily
  - tile renderers draw visible cells with camera offsets
  - missing tile images use fallback or report skipped tiles
  - negative scaled sprites keep a stable anchor
  - controller sound events trigger the runtime sound bank
- Run focused validation while migrating:
  - targeted `npx vitest run ...`
  - targeted `npx eslint <files>`
  - targeted `tsc` output filters if generated files produce unrelated noise
- Before PR readiness, run the project-standard checks documented in `AGENTS.md`.

## Specific Hosantris Bugs To Avoid Repeating

- Board compaction bug: rebuilding rows with the wrong array operation reversed horizontal cell order after line clears. Preserve row order explicitly when compacting.
- Rotation bug: passing `90` into rotation code caused huge CSS rotations in the old rig because that path expected radians. Keep units explicit in snapshots and renderers.
- Long-press drop bug: after a hard/fast drop, cancel or gate the down long-press so the next piece/entity does not immediately continue dropping.
- Autoplay and sound can disappear when bypassing the old rig controller. Reuse or port the controller behavior, not only the raw game state class.

## Specific Hosanario Bugs To Avoid Repeating

- SG leakage bug: the first migrated sprite and tile-map helpers still used Poster/Group under `hosanna-game`. That is the wrong boundary. Keep `hosanna-game` draw2d-only.
- Tile renderer mistake: static tiles should not be Sprites. Draw visible tiles directly from cached bitmaps/regions. Add chunk caching later if performance requires it.
- Player flip bug: left/right facing changed the player x offset because negative scale flipped around the draw origin. Compensate by anchoring the flipped sprite with the frame width.
- Silent draw2d game bug: Hosanario game logic emitted sound events, but the standalone controller did not play them. Wire snapshot sound events to `AudioManager`, and register those audio resources in runtime startup.
- Asset-loading gap: draw2d `roBitmap` creation can fail if the image URI was not preloaded. Use a cache/preload step and keep rect fallbacks.

## Porting Checklist For The Remaining Games

- Move pure game logic into `src/hosanna-game/games/<game-id>/`.
- Define a snapshot model: camera, entities, animation frames, score, lifecycle flags, and sound events.
- Build a standalone draw2d `GameController` under `src/hosanna-game-examples/<game-id>/`.
- Use `GameInput` adapters in that controller.
- Preload/cache bitmap assets through `hosanna-game/assets`.
- Use `Sprite` only for animated/moving actors.
- Render static tile/background layers directly with draw2d or a chunked tile renderer.
- Play snapshot sound events through runtime `AudioManager`.
- Add the game to the game example registry and include its asset bundle/app config if needed.
- Run focused tests for the migrated game core, renderer helpers, menu registry, and any touched web draw2d primitives.
