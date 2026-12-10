# Hosanario Rebuild Plan — the Tier-1 Hs2d platformer

> **Status (2026-06-12, branch `hosanario-update`):** Phases 1–3 ✅ shipped and verified on the
> web sim (engine rebuild on `HosanarioLevelScene`, Tiled level 1 with holes/checkpoints/gate,
> lives + death loop, sounds/emissions/popups, prominent HUD). Phase 4 (water + foreground
> clouds) and Phase 5 (levels 2–3 + locked picker) remain. One deviation from §A: zoom stays in
> the engine's proven 0.8–1.0 envelope — scale > 1 projects sprites past the viewport-sized
> layer surfaces, so "zoom in" needs engine work first (tracked under phase 4 polish).

## The principle (read this first)

Hosanario is currently a renderer rig that grew gameplay. `HosanarioGameController2`
hand-rolls sprite pools, culling, scaling, zoom, and viewport math that the Hs2d engine
already owns — and that hand-rolled half is exactly where the frame time goes. **We do
not patch it. We delete it** and rebuild Hosanario as the engine's Tier-1 map-driven
platformer, the same shape as `VerticalShooterLevelScene` (the engine's reference
implementation, `docs/hs2d-game-engine.md` §5/§9).

Two things survive:

1. **The sim** — `src/hosanna-game/games/hosanario/HosanarioGame.ts`. The engine doc
   (§8) explicitly endorses the snapshot-driven sim pattern: sims stay, migration
   touches only the rendering half. It gets a C2/C4 cleanup, not a rewrite.
2. **The art and audio** — `asset-bundles/hosanario/` (incl. the already-present but
   unused `player-spritesheet.png`).

Everything designer-facing — terrain, parallax, **checkpoints, holes, water, foreground
clouds, exit gates, spawns, coins, enemies** — moves into Tiled level JSON, because in
the Tier-1 model *the map is the world definition* (§6). That directly satisfies
"checkpoints are in the tiled level config" and makes levels 2–3 a content task, not a
code task.

---

## Phase 1 — Rebuild on the engine (the fix)

### 1.1 New scene: `HosanarioLevelScene extends Hs2dLevelScene`

Lives in `src/hosanna-game-examples/hosanario/`, modeled line-for-line on
`VerticalShooterLevelScene`:

- **World**: `Hs2dWorldBuilder.fromLevel` (Hs2dWorldBuilder.ts:97) from a Tiled level
  via `Hs2dLevelManager` — tile layer (dynamic mode), sky/hills/cloud image layers with
  native Tiled `parallaxx` + `hs2d:` properties, decor objects.
- **Actors**: `Hs2dSpriteGroup`/`Hs2dSpritePool` per kind — player (atlas frames from
  `player-spritesheet.png`), coins, walkers, flyers, moving platforms, checkpoint
  flags, exit gate. Fixed capacities from the map (C3), spawn factories run once at
  build time (C5). Y-sorted amortized visibility (`ySortedVisibility` /
  `updateHs2dYSortedSpriteRenderVisibilityForCamera`) replaces the per-frame
  `GameCameraCuller` loops.
- **Camera**: `FollowCameraController` (Hs2dCameraController.ts:93) tuned for a
  platformer (horizontal lead, vertical deadzone). **Zoom goes through the camera
  rig** (scale on the camera transform, `hs2d:zoomScaleRatio` on layers) — sprites are
  never re-rasterized on zoom. This kills the region-churn problem *by construction*
  instead of by tuning.
- **Frame loop**: the `Hs2dLevelScene` template — asset gate → `onUpdate` (sim tick +
  rules) → `updateSceneSprites` (snapshot→pool sync, C6) → particles → amortized stats.
  HUD via `Hs2dHud`, telemetry via `Hs2dTelemetry`/`__TELEMETRY__`.
- **Particles / floating text**: `Hs2dParticleLayer` + `Hs2dFloatingTextSystem` wired
  through the builder, replacing the ad-hoc `CompositorParticleOverlay` + custom
  compose layer.

Note: the §7 declarative `entities:` options block is still aspirational in code —
`Hs2dLevelSceneOptions` (Hs2dLevelScene.ts:16) doesn't carry bindings yet. We do what
the shooter does: bind pools imperatively in the scene constructor on top of
`fromLevel`. If generic pieces fall out (e.g. an entity-binding helper), they land in
`hosanna2d/`, not in game code — per CLAUDE.md, policy/infra goes in the shared layer.

### 1.2 Sim cleanup (`HosanarioGame.ts`) — C2/C4 compliance, no behavior change

- Delete the dead heavyweight path: `LIGHTWEIGHT_RUNTIME` flag, `step()`, the legacy
  `TileMap` construction + cloud-layer data, `getRenderSnapshot` tile-window plumbing.
  The lightweight runtime *is* the sim.
- Reuse **one** mutable snapshot struct per tick (no fresh object/array per frame;
  fixed shape, `-1` sentinels). Sound/effect events become fixed-capacity ring arrays.
- Keep/extend the unit tests; they run against the sim with zero engine mocks.

### 1.3 Level 1 → Tiled

- Convert `HOSANARIO_LEVEL_1` (ASCII) to
  `asset-bundles/hosanario/levels/level-1.json`, normalized by `hst game prep-level`
  (tools live in `../hosanna-tools`, but `npx hst` runs `../hosanna-tools2` — see
  memory). Shooter's `level-1.json` is the structural template.
- Object classes (each becomes a binding): `player-spawn`, `coin`, `enemy`
  (`variant: walker|flyer`), `platform` (`axis`), `checkpoint`, `exit-gate`,
  `hazard` (water/pit kill rects). Map properties: `hs2d:music`, `hs2d:clearColor`.
- Sim parses the loaded `Hs2dLevel` (solidity from the tile layer via `hs2d:solid`,
  objects from object groups). The ASCII parser is kept only as a test fixture or
  deleted once parity tests pass.

### 1.4 Delete list (the point of the phase)

- `HosanarioGameController2.ts` — entire file: hand-rolled pools (`getPooledSprite`,
  `hideUnusedSprites`), `getScaledRegion`/`createScaledBitmapRegion` scaled-bitmap
  cache, `GameCameraCuller` usage, `updateZoom`/`updateViewportForScale`,
  `DIAGNOSTIC_SCROLL_ONLY`, all `DRAW_*` kill switches, manual `ensureScene`.
- `HosanarioGame.ts` legacy half (per 1.2): old `TileMap` layers, heavyweight step.
- Registry entry "Hosanario 2 … renderer rig" copy → real game description.

### 1.5 Acceptance (gate to every later phase)

- Telemetry runs (web sim on web-sim-alt :5172 + Roku device): idle, full-speed run,
  zoom-while-running, stomp burst. Target: **60fps sustained, shooter parity**;
  numbers recorded against `docs/hs2d-perf-baseline.json`.
- All existing hosanario tests green; new parity test: Tiled level 1 produces the same
  solidity/coin/enemy layout as the ASCII level did.

---

## Phase 2 — Death loop: lives, checkpoints, holes, exit gate

Sim features (unit-tested, engine-free), surfaced through map objects:

- **Lives**: start at 3. Enemy hit or falling into a hole/hazard → `lives--`, short
  death beat (existing dead frame), then **respawn at the last activated checkpoint**
  with ~1.5s invulnerability flicker; nearby enemies reset to spawn. `lives === 0` →
  game-over state → scene routes to the level picker. Score and collected coins
  persist across deaths within a level.
- **Checkpoints**: `checkpoint` objects from the map, ordered. Crossing one activates
  it exactly once: flag swaps to raised frame, chime sfx, particle puff.
- **Holes**: levels get real gaps in the floor (the old level's bottom rows were
  hardcoded solid — `resolveFallDeath` exists but could never fire). Falling below the
  kill plane or into a `hazard` rect = death (water rects add splash sfx/particles).
- **Exit gate**: winning requires reaching the `exit-gate` object (replaces the
  invisible goal rect; gate art rendered by its own sprite binding). Gate → level-clear
  state → unlock + return to picker.

---

## Phase 3 — Feedback: sounds, emissions, score popups, HUD

- **Sfx audit**: the pipeline already works (sim events → `playSfx('hosanario.*')`,
  keys registered in the bundle). Verify audibility web + Roku; rebalance volumes
  (several are ≤0.35 under 0.6 music). New sfx: checkpoint chime, life-lost sting,
  game-over, splash; gate reuses `win.wav`.
- **Coin pickup**: sim emits a `coin` effect event with the coin rect → sparkle burst
  (`Hs2dParticleLayer`) + floating **"+100"** popup — the same `Hs2dFloatingTextSystem`
  path the stomp "+250" already uses. Stomp keeps its fireworks + popup.
- **HUD** (`Hs2dHud`, always on — no flag):
  - Top-left: coin icon + **large prominent score** (cached text, redraws only on
    change).
  - Top-right: 3 life icons (player-head frames), dimmed as lost.
  - Center overlays: "Checkpoint!", "Try again — 2 left", "Game over", "Level clear!".

---

## Phase 4 — Atmosphere: water foreground, occluding clouds

All authored in the map (Tiled layer order = z-order, §6.1 — a layer placed above the
entity layers draws **in front**):

- **Water band (front, bottom)**: image layer above the actor layers, `parallaxx`
  slightly > 1 so it slides faster than the world, slack-wrapped two-phase wave strip
  (same wrap trick and 2048px Roku texture cap discipline as the existing cloud band).
  Gentle auto-drift. Visually sells the water `hazard` pits.
- **Foreground clouds**: a second drifting cloud strip composed above the player —
  large, semi-opaque, faster drift + high `parallaxx`, so clouds periodically occlude
  the action (the intended "can't quite see yourself" moment). Densest in level 3.
- Engine gap to close *in the engine*: image-layer drift is a strip option today
  (`driftXPxPerSec` on `addParallaxStrip`) but needs an `hs2d:driftX` Tiled property so
  maps can express it; add to the §6.2 vocabulary + `prep-level` validation.
- Re-run the Phase 1.5 telemetry matrix with both layers on; fill-rate must stay in
  budget before this phase merges.

---

## Phase 5 — Content: three levels + level picker with locks

- **Level 1 — "Meadows" (teach)**: flat opener → coin trail → first walker → small
  hole → checkpoint → moving platform over a wide hole → gate. 2 checkpoints.
- **Level 2 — "Climb" (verticality)**: vertical sections, vertical platforms, flyers,
  water pits between islands, hidden coin cache above the cloud line. 3 checkpoints.
- **Level 3 — "Storm run" (hard)**: long hole-heavy stretches, flyers patrolling gaps,
  densest foreground cloud cover, gate guarded by walkers. Tight checkpoints.
- **Level picker**: scene between the games menu and play (pattern:
  `Hs2dMenuScene` / `menu/Hs2dExamplesMenuScene`): 3 cards with name, best score, and
  a lock icon on locked levels. Finishing level N's gate unlocks N+1. Progress + best
  scores persist in the same registry/settings store the games shell already uses
  (key `hosanario.progress`); survives app restart. Game-over and level-clear both
  route back here (clear pre-selects the next level).

---

## Verification per phase

- **Vitest**: sim tests next to source — lives/checkpoint/respawn, hole + hazard
  death, gate win, invulnerability window, Tiled object parsing, unlock logic.
- **Headless web drive**: `game.html` via `runtime.tick` from preview eval (hidden-tab
  rAF freeze — drive ticks manually); screenshots at checkpoint/water/cloud moments.
- **Roku**: deploy + `game_screenshot`/perf report via hosanna-debugger MCP each phase;
  watch texture-cap and RGBA-literal (pink screen) regressions.
- **Perf gate**: the Phase 1.5 telemetry matrix re-runs at the end of *every* phase;
  a phase that drops below 60fps does not merge.

## Standing constraints

- Colors are RGBA (`0xRRGGBBAA`); ARGB literals render translucent-red.
- BRS hot paths: no per-frame string building/allocation (C2), `for const of`,
  fixed-shape structs with `-1` sentinels (C4), pools never grow (C3).
- Engine changes (drift property, any binding helpers) go in `hosanna2d/` + the engine
  doc vocabulary — never as one-off game-side workarounds.
- Commit promptly and in batches — the Release Bot sweeps foreign working-tree edits.
