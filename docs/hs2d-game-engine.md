# Hs2d Game Engine — Design

Hs2d is a Cocos2d-style 2D game engine for Hosanna, extracted from the proven
`roScreen`/compositor rendering pipeline of the vertical shooter
(`VerticalShooterCodexGameController2`). It targets Roku (BrightScript via HSC) first,
with the same code running on the web emulator through the Hosanna bridge.

The pitch to a game developer is simple:

> Author your level in Tiled. Bind your entities and rules in ~200 lines of TypeScript.
> The engine guarantees the frame budget — if you stay inside its patterns, you do not
> get FPS drops.

That guarantee is only honest because the engine's hot loops are **frozen**: the
update/render pipeline, pooling, and sprite-sync patterns that make the shooter fast are
the engine's contract, not an implementation detail. Section 3 (the Performance
Covenant) is therefore the most important section in this document. Everything else —
scenes, maps, bindings — exists to let developers *describe* a game without ever
writing code inside the hot path.

Validated against seven existing games spanning every genre we ship:
vertical shooter, micro-racer, mini-golf, gauntlet-dungeon, rampage-city, swing-tennis,
and pool (Section 9).

---

## 1. Goals and non-goals

**Goals**

- One engine that all games in the host samples repo can be expressed in.
- Levels, layers, and placed sprites driven by Tiled JSON wherever a map makes sense.
- A stable, documented imperative builder API underneath the map layer (the escape
  hatch — pool, tennis, and diagnostics rigs have no tilemap and never will).
- Smooth 60fps on reference Roku hardware as an *enforced* property: pool-stability
  tests, lint rules on hot paths, and a published budget table.
- Reuse of every existing runtime system: `GameRuntime`, `GameController`,
  `GameSceneRenderer`, compositor layers, `Hs2dWorld`, sprite pools, collision manager,
  particle system, text renderer, audio manager.

**Non-goals**

- No new rendering primitives. The engine composes the existing
  `GameSceneLayer` pipeline; it does not replace it.
- No physics engine. Games own their simulation (golf/pool/tennis ball physics,
  rampage character physics). The engine provides collision *detection*
  (`GameCollisionManager` + `Hs2dCollisionBridge`), not dynamics.
- No runtime support for the full Tiled format. The device parser reads a canonical
  subset; `hst game prep-level` normalizes arbitrary Tiled output offline (Section 6.3).
- No changes to `GameRuntime` or the `GameController` interface.

---

## 2. Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│ Game code (per game)                                            │
│   scenes (menu/level/pause/game-over) · bindings · rules · sim  │
├─────────────────────────────────────────────────────────────────┤
│ Hs2d Game layer            src/hosanna-game/hosanna2d/game/     │
│   Hs2dGame (scene stack) · Hs2dScene · Hs2dLevelScene           │
│   Hs2dOverlayScene · Hs2dPurchaseMenuScene · Hs2dTelemetry       │
├─────────────────────────────────────────────────────────────────┤
│ Hs2d World layer           src/hosanna-game/hosanna2d/          │
│   Hs2dWorld · Hs2dWorldBuilder · layers (tile/sprite/parallax/  │
│   particle/custom/cached-surface) · Hs2dSpritePool · entity     │
│   pools · camera rigs · text pools · collision bridge           │
├─────────────────────────────────────────────────────────────────┤
│ Level layer                src/hosanna-game/hosanna2d/level/    │
│   Hs2dLevel · Hs2dTiledLevel (canonical parser) ·               │
│   Hs2dLevelManager · Hs2dLevelLoader                            │
├─────────────────────────────────────────────────────────────────┤
│ Scene/runtime layer (FROZEN — reuse, never modify)              │
│   GameRuntime · GameController · GameSceneRenderer ·            │
│   GameSceneLayer · compositor/sprite/surface layers ·           │
│   GameCollisionManager · CompositorParticleSystem ·             │
│   Hs2dTextRenderer · GameAudioManager · GameInput               │
└─────────────────────────────────────────────────────────────────┘
```

Purchases are a cold-path Hs2d service rather than part of the frame pipeline.
`Hs2dStoreService` connects the purchase scene to a platform provider and an
idempotent fulfillment ledger. See [Hs2d purchases and game store](hs2d-store.md).

Construction flows downward exactly once per scene; frames flow through the bottom two
layers only. A game's per-frame code path is:

```
GameRuntime.tick
  → Hs2dGame.update(deltaMs, inputs)        // scene stack: first updating scene up
      → scene.update                         // game rules: flat loops over pools
  → Hs2dGame.render(screen)                  // all scenes bottom-up (overlays last)
      → Hs2dWorld.render
          → layer.update(camera)             // visibility/recycling, dirty marking
          → layer.render()                   // off-screen surfaces, only if dirty
          → layer.compose(screen)            // blit to screen
  → screen.SwapBuffers()
```

---

## 3. The Performance Covenant (frozen hot-loop patterns)

These patterns are why the shooter holds 60fps with a scrolling dynamic tile layer,
24 enemies, 12 projectiles, 160 particles, and ~80 animated text labels on a Roku.
They are **invariants**. Engine APIs must make each one the path of least resistance;
engine changes that violate one are rejected regardless of how clean they look.

**C1 — Two-phase frames.** `update(deltaMs, inputs)` mutates state; `render(screen)`
draws it. No state mutation in render, no drawing in update. Scene and layer APIs keep
this split (`update(camera)` / `render()` / `compose(screen)`).

**C2 — Zero steady-state allocation.** After a scene reports ready, no object, array,
closure, or string concatenation is created per frame in engine code. Everything is
preallocated at build time: sprites, entities, collision registrations, particle slots,
text labels, even status strings (rebuilt at most once per second, C8). Game `onUpdate`
code is held to the same rule by lint (Section 11).

**C3 — Pools with active flags, never create/destroy.** Entities live in fixed-capacity
arrays created at build time. Activation sets `active = true` and shows the sprite;
deactivation clears the flag and *moves the sprite off-screen*
(`hide(OFFSCREEN, OFFSCREEN)` + drawable/collidable flags off). Pool exhaustion reuses
the oldest slot or drops the request — it never grows the pool.
*Corollary — pools allocate, systems tick.* A pool class owns allocation and slot
lifecycle only; per-frame behavior (velocity, lifetime, fade, AI) lives in a separate
system that iterates the pool, the way `Hs2dParticleLayer` wraps the particle pool.
One class doing both is a C3 violation even if it never allocates — it forks the
update-loop shape and hides behavior where reuse can't find it. Known debt:
`Hs2dAnimatedTextPool` currently bundles both and is slated to split into
`Hs2dTextSpritePool` (allocation) + a floating-text system on `Hs2dEntityPool`.

**C4 — Flat index loops over monomorphic structs.** Hot loops are
`for (let i = 0; i < pool.length; i++)` over arrays of one fixed shape. Entity structs
declare every field at creation, use `-1` sentinels for invalid indexes, and never gain
or lose fields. No `forEach`, no callbacks per entity, no `Map`/`Set` in the hot path.

**C5 — Declarative at build time, imperative at frame time.** Specs, option objects,
factories, and callbacks are welcome during construction (`Hs2dWorldBuilder`, map
bindings, pool definitions). At frame time the engine calls a small set of known
methods: `update`, `render`, `setWorldPosition`, `setVisible`, `setFrame`. The only
per-frame callbacks are *one per layer* (custom layers, `drawHud`) — never one per
entity.

**C6 — Sync, don't rebuild.** Logical state and render state are separate; once per
frame a sync step writes positions/visibility/frames from logical entities to pooled
sprites (`updateSceneSprites` in the shooter; snapshot sync in golf/pool). Sprites are
permanent; only their fields change.

**C7 — Cache surfaces, mark dirty.** Anything static or slow-changing renders to an
off-screen bitmap once and blits per frame: static tile layers, cached world viewports
(micro-racer track, gauntlet dungeon), parallax strips, bitmap text. Layers track dirty
flags; an unchanged layer's `render()` is a no-op and only `compose()` runs.

**C8 — Amortize everything observable.** FPS/stats/HUD strings roll up once per second.
Y-sorted visibility refreshes only when the camera moves ≥ N pixels
(`ENEMY_RENDER_VISIBILITY_REFRESH_PIXELS` pattern). Text redraws only on cache-key
change. The engine exposes these cadences as knobs; it never recomputes per frame what
the eye can't see per frame.

**C9 — Camera ticks once, layers read it.** One camera update per frame
(`Hs2dWorld.tick`), then every layer projects through the same camera snapshot. Layers
never move the camera; camera rigs (Section 4.5) are the only writers.

**C10 — Phase timing is built in, not bolted on.** Every engine phase (input, sim,
sprite sync, particles, render) runs under `Hs2dTelemetry` phase timers with per-second
rollups and a frame-spike watchdog. Perf regressions are visible the frame they ship.

---

## 4. Core runtime objects

### 4.1 Game and scene stack (exists — `hosanna2d/game/`)

- `Hs2dGame implements GameController` — owns a LIFO scene stack. `update` runs from
  the first updating scene upward (overlays with `pauseBelow` freeze scenes beneath);
  `render` draws every scene bottom-up. Registry entries expose
  `createGame: (context) => new MyGame(context)`.
- `Hs2dScene` — lifecycle: `onEnter(game)` / `onExit(game)` / `update` / `render` /
  `dispose`, plus optional debug/music/collision-debug hooks delegated by the game.
- `Hs2dOverlayScene` — pause menus, dialogs, game-over panels. Renders on top; pauses
  below by default.
- `Hs2dControllerScene` — wraps any legacy `GameController` as a scene. This is a
  **permanent compatibility tier**, not a deprecation shim; games may stay on it
  indefinitely.
- `Hs2dGame` additionally owns (new): the debug stats HUD toggle, the frame watchdog,
  and default input routing (back → pop scene or exit hook).

### 4.2 Hs2dLevelScene (exists, grows)

The workhorse base class for world-rendering scenes. Adds to `Hs2dScene`:

- **Asset readiness gate** (extracted from the shooter's `ensureScene` dance): the
  scene polls its asset manifest each frame until all bitmaps resolve, rendering an
  overridable `renderLoading(screen)` meanwhile; on readiness it builds the world once
  and calls `onWorldReady(world)`. Games never hand-roll loading screens again.
- **World construction** from one of the three tiers in Section 5.
- **Default frame skeleton**: `update` = (handle inputs → `onUpdate(dt, inputs)` →
  camera tick → entity/sprite sync → particles → telemetry rollup); `render` =
  `world.render(screen)`. Each step is overridable but the order is fixed (C1, C6, C9).

### 4.3 World and layers (exists — `Hs2dWorld` + scene layers)

`Hs2dWorld` orchestrates `GameSceneRenderer`, `Hs2dCamera`, and `Hs2dTextRenderer`.
Layer kinds, all existing today:

| Layer | Backing | Use |
|---|---|---|
| Sky | `SkyLayer` | full-screen background image |
| Parallax strip | `Hs2dParallaxLayer` | repeating background bands with scroll factors |
| Parallax sprites | `ParallaxSpriteLayer` | placed decor with per-sprite parallax/cull |
| Sprite layer | `SpriteLayer` (compositor) | pooled sprites, groups, tile pools |
| Tile layer (dynamic) | `Hs2dTileLayer` on a sprite layer | scrolling maps, recycles visible tiles |
| Tile layer (static) | `Hs2dStaticTileLayer` | whole map pre-rendered to a surface (C7) |
| Particle layer | `Hs2dParticleLayer` | pooled compositor particles |
| HUD | `HudLayer` | screen-space; one `drawHud(screen)` callback per frame |

Two additions, both formalizing patterns games already hand-roll:

- **`Hs2dCustomLayer`** — a thin `GameSceneLayer` adapter taking
  `{ id, update?(camera), draw(screen, camera) }`. This is rampage-city's
  `RampageCityForegroundSceneLayer` and swing-tennis's geometry rendering, made
  first-class. One callback per layer per frame is covenant-legal (C5).
- **`Hs2dCachedSurfaceLayer`** — generalizes `Hs2dStaticTileLayer`: render arbitrary
  content to an off-screen bitmap once (or on explicit invalidation), blit the camera
  viewport per frame with optional scaling. This is micro-racer's
  `MicroRacerTrackBitmapRenderer` and gauntlet's `CachedWorldViewportRenderer`,
  extracted and shared.

### 4.4 Entities and pools

- `Hs2dSpritePool` / `Hs2dSpriteGroup` (exist) — pooled compositor sprites with frame
  definitions, anchors, z, off-screen parking, and collision-bridge wiring.
- **`Hs2dEntityPool<T>`** (new, extracted from the shooter's projectile/enemy code) —
  fixed-capacity logical entities bound to a sprite pool: `activate()` / `deactivate()`
  (which parks the sprite and disables collision per C3), age/lifetime ticking, a
  `sync(camera)` step (C6), and optional Y-sorted render-visibility refresh with a
  camera-movement threshold (C8, wraps the existing
  `updateHs2dYSortedSpriteRenderVisibilityForCamera`).
- **Floating text** — world- and screen-space pooled floating text (score popups,
  combo labels). Today this is `Hs2dAnimatedTextPool`, which bundles pooling with its
  motion/lifetime/fade behavior — a violation of the C3 corollary (pools allocate,
  systems tick). It splits with the `Hs2dEntityPool` work into `Hs2dTextSpritePool`
  (preallocated `Hs2dTextSprite` flyweights, cache-key prewarm per C2, no update logic)
  plus a floating-text system that owns `update(dt)`/`draw(camera)` over the pool —
  the same pool+system shape as particles. `emitText()` stays on the system, so the
  three existing consumers (shooter, sound-rig diagnostic, tests) barely change.

### 4.5 Camera rigs

One `Hs2dCamera` per world (C9); rigs are interchangeable controllers over it:

- `Hs2dFixedCamera` — single screen, optional letterbox scale (tennis, racer).
- `FollowCameraController` (exists) — deadzone follow with push delegate (shooter,
  platformers).
- **`Hs2dAutoScrollCamera`** (new, extracted) — base speed, throttle/boost/brake
  ramps, speed-coupled zoom, mega-boost — the shooter's scroll block as a reusable
  behavior for any scroller.
- **`Hs2dFocusZoomCamera`** (new, extracted from pool/golf/gauntlet) — track a focus
  point (cue ball, golf ball, player), user-controlled zoom range, clamped to world
  bounds.

### 4.6 HUD and text

- `Hs2dTextRenderer` (exists) — cached bitmap text keyed by `cacheKey`; redraw only on
  key change (C7/C8).
- **`Hs2dHud`** (new, extracted) — `drawCachedText`, cache prewarming, redraw counters,
  and the standard debug status line. Raw `DrawText` remains available for trivial
  HUDs (gauntlet, tennis) — it's covenant-legal as long as the strings are amortized
  (C8).

### 4.7 Collision, particles, audio, telemetry

- `GameCollisionManager` + `Hs2dCollisionBridge` (exist) — shapes registered at build
  time, enabled/disabled with sprite visibility, queried with `checkFirst` in flat
  loops. `Hs2dEntityPool` wires this automatically.
- `Hs2dParticleLayer` (exists) — pooled emitters; `emitForEmitter` for bursts.
- `GameAudioManager` (exists) — music, SFX channels, looped SFX handles.
- `Hs2dTelemetry` (exists, grows) — phase timers → named per-second accumulators, the
  formatted stats line, and a **frame watchdog** (generalized from the shooter's
  scroll-jump telemetry: log when `deltaMs` or camera step exceeds thresholds).

---

## 5. Building worlds — three tiers

Tier 1 sits on Tier 2 sits on Tier 3. A game picks the highest tier that fits and drops
down freely; tiers compose within one world.

### Tier 1 — Map-driven (`Hs2dWorldBuilder.fromLevel`)

For games with authored levels (shooter, mini-golf, future platformers). The Tiled
JSON **is** the world definition: layer order, parallax, tile layers, decor, entity
placements (Section 6). TypeScript supplies only bindings (Section 7).

```typescript
class ShooterLevelScene extends Hs2dLevelScene {
  constructor(context: GameExampleContext) {
    super(context, {
      level: { manager: shooterLevels, number: 1 },
      assets: SHOOTER_ASSETS,
      entities: {
        enemy: { capacity: 24, sprite: enemySpriteDef, collision: enemyCollision, spawn: spawnEnemy },
      },
      pools: {
        projectiles: { capacity: 12, sprite: projectileSpriteDef, collision: projectileCollision },
      },
      camera: hs2dAutoScrollCamera({ baseSpeed: 130, boost: { speed: 45, ratePerSecond: 0.24 } }),
    });
  }

  override onUpdate(deltaMs: number, inputs: GameInput[]): void {
    // firing rules, scoring, SFX — flat loops over this.entities/this.pools
  }
}
```

The builder reads the parsed level exactly once at build time (C5); nothing touches
level JSON afterwards.

### Tier 2 — Imperative builder (the escape hatch, public and permanent)

The existing `Hs2dWorld` fluent API: `addSky`, `addParallaxLayer`,
`addHs2dSpriteLayer`, `addTileLayer`, `addParticleLayer`, `addSpritePool`, `addHud`,
`setCameraController`. Tier 1 is implemented *on* this API, so anything the map can
express, code can too — and games whose worlds are procedural or geometric build here
directly:

- **pool**: one sprite layer each for table, balls, cue; `Hs2dFocusZoomCamera`.
- **rampage-city**: parallax strips + an `Hs2dCustomLayer` for buildings/actors.
- **mini-golf** (today): static tile layer + sprite groups + particles — moves to
  Tier 1 when its courses become Tiled maps.

### Tier 3 — Custom layers inside the world

`Hs2dCustomLayer` and `Hs2dCachedSurfaceLayer` for games that draw directly:

- **swing-tennis**: one custom layer drawing the court/players/ball geometry; fixed
  camera; world exists mainly for the frame skeleton, HUD, and telemetry.
- **micro-racer / gauntlet-dungeon**: an `Hs2dCachedSurfaceLayer` for the pre-rendered
  track/dungeon plus a custom layer (or sprite pool) for actors.

Even Tier 3 games get the full scene stack, asset gate, telemetry, HUD helpers, and
camera rigs for free — the engine's value is not just sprites.

---

## 6. Tiled as the world source

### 6.1 What Tiled natively expresses (and we honor)

| Engine concept | Tiled source |
|---|---|
| Render z-order | layer order in the file, bottom-up (matches "later siblings draw on top") |
| Sky / repeating backgrounds | `imagelayer` + `repeatx`/`repeaty` |
| Parallax | native `parallaxx`/`parallaxy` on any layer |
| Layer offset | native `offsetx`/`offsety` |
| Terrain | `tilelayer` data |
| Decor sprites, spawn points, entities, triggers, zones | `objectgroup` objects with `class` (a.k.a. `type`) |
| Solidity / collision shapes | tileset per-tile properties and tile `objectgroup` shapes |
| Tile animations | tileset tile `animation` frames |
| Organization | `group` layers (flattened at parse, inheriting parallax/offset) |

### 6.2 `hs2d:` custom-property conventions

Engine-specific knobs ride on Tiled custom properties. Anything omitted gets a
covenant-safe default. This vocabulary is the designer-facing API and is versioned
with the engine.

**Map properties**

| Property | Type | Default | Meaning |
|---|---|---|---|
| `hs2d:clearColor` | color | `#000000` | world clear color |
| `hs2d:music` | string | — | music asset key, auto-played on scene enter |
| `hs2d:cameraBounds` | string | `world` | `world` \| `none` |

**Tile layer properties**

| Property | Type | Default | Meaning |
|---|---|---|---|
| `hs2d:mode` | string | `auto` | `static` (pre-render, C7) \| `dynamic` (recycled pool) \| `auto` (engine picks by map size) |
| `hs2d:spriteLayer` | string | one shared default | which compositor layer hosts the tile pool |
| `hs2d:z` | int | layer order | z within the sprite layer |
| `hs2d:poolPadding` | int | `2` | extra tile rows/cols kept alive off-screen |
| `hs2d:solid` | bool | `false` | layer participates in `isSolidTile` queries |

**Image layer properties**

| Property | Type | Default | Meaning |
|---|---|---|---|
| `hs2d:role` | string | `parallax` | `sky` \| `parallax` |
| `hs2d:zoomScaleRatio` | float | `0` | how much camera zoom affects this layer |
| `hs2d:minScale` / `hs2d:maxScale` | float | — | zoom clamps |
| `hs2d:scrollSlack` | int | `0` | wrap slack for repeating strips |

**Object layer properties**

| Property | Type | Default | Meaning |
|---|---|---|---|
| `hs2d:role` | string | `entities` | `entities` \| `decor` \| `zones` |
| `hs2d:spriteLayer` | string | default | hosting compositor layer (decor) |
| `hs2d:cullPaddingX/Y` | int | `512` | decor culling pads |

**Objects** — `class` selects the binding (`enemy`, `coin`, `player-spawn`,
`checkpoint`, …). All other custom properties (`variant`, `health`, `frame`,
`parallaxX`, `zIndex`, …) flow through to the binding's `spawn` factory via the
existing `getNumberProperty`/`getStringProperty` accessors. **Designer-tunable data
lives in the map; anything referencing code (factories, collision masks, callbacks)
lives in bindings.** Capacities default from bindings and may be overridden by a map
property (`hs2d:capacity` on the object layer).

### 6.3 Offline normalization — `hst game prep-level`

The device parser stays small and fast (C2: parse once, allocate once). It reads only
the **canonical subset**: orthogonal, finite, uncompressed CSV tile data, embedded
tilesets, single firstgid space, no flip flags.

`hst game prep-level <map.json> [-o out.json] [--pretty]` (implemented in the
hosanna-tools repo) converts what Tiled produces into that subset:

- decodes base64 tile data (none/zlib/gzip compression) into plain arrays,
  including layers nested in groups
- inlines external JSON tilesets relative to the map path; drops tilesets that
  no tile or tile-object gid references
- strips editor-only fields (`version`, `nextlayerid`, …) and writes compact
  JSON for smaller device payloads

Anything the runtime can't express **fails at prep time with an actionable
error** pointing at the Tiled setting to change: infinite/chunked maps,
non-orthogonal maps, zstd compression, external `.tsx` (XML) tilesets, maps
that genuinely use more than one tileset, and flip/rotation flags. (Baking
flips into duplicated tile entries and merging multi-tileset images are
possible future upgrades; today the tool refuses loudly instead of degrading.)
Budget-table validation (Section 12) hooks in here once budgets are measured —
an over-budget map should fail at prep time, never degrade at frame time.

A canonical map passes through unchanged (idempotent), verified against the
shooter's level-1.json: a re-encoded base64+zlib export of it round-trips
byte-identical to the canonical file.

The two existing parsers (`hosanna2d/level/Hs2dTiledLevel.ts` and
`src/hosanna-game/tiled/Hs2dTiledLevel.ts`) consolidate into one canonical parser under
`hosanna2d/level/`.

---

## 7. Bindings API (Tier 1)

```typescript
interface Hs2dLevelSceneOptions {
  level: { manager: Hs2dLevelManager; number: number };
  assets: Hs2dAssetManifest;                 // name → bundle key + fallback URI;
                                             // map tileset/image names resolve through this
  entities?: Record<string, Hs2dEntityBinding>;  // object class → binding
  pools?: Record<string, Hs2dPoolBinding>;       // pools with no map presence (projectiles)
  camera?: Hs2dCameraRigFactory;
  particles?: Hs2dParticleBinding;
  hud?: Hs2dHudOptions;
}

interface Hs2dEntityBinding {
  capacity: number;                          // build-time pool size (C3)
  sprite: Hs2dSpriteDefinition;              // atlas frames, anchor, z
  collision?: Hs2dCollisionSpec;             // shape, layer, mask — wired by the engine
  spawn: (object: Hs2dLevelObject, entity: Hs2dEntitySlot) => void;  // build time only (C5)
  ySortedVisibility?: { padding: number; refreshPixels: number };    // C8 knob
}
```

`spawn` runs once per placed object at build time, writing initial fields into the
preallocated entity slot. Per-frame behavior is *not* a callback — it's the game's
`onUpdate` iterating `this.entities.enemy.items` in a flat loop (C4/C5). This is
deliberate: per-entity behavior callbacks are the classic way engines destroy frame
budgets on device, and Hs2d does not offer them.

---

## 8. The snapshot-driven simulation pattern (keep it)

Five of the seven surveyed games already separate **simulation** (a plain-TS module in
`src/hosanna-game/games/<name>/` that ticks and exposes a snapshot of monomorphic
structs) from **rendering** (the controller that syncs snapshot → sprites/draws).
This is C6 applied at the architecture level and it is excellent: simulations are
trivially unit-testable with no engine mocks, and the sync step is the single place
render state is touched.

The engine endorses it: an `Hs2dLevelScene` may own a sim module and implement
`onUpdate` as `sim.tick(dt, inputs)` followed by snapshot sync onto entity pools and
custom layers. Mini-golf, micro-racer, gauntlet, rampage, tennis, and pool all keep
their sims **unchanged** — migration touches only the rendering half. Snapshot structs
must follow C4 (fixed shape, `-1` sentinels) since they are read in the hot loop;
sims must not allocate fresh snapshot arrays per tick (reuse and overwrite).

---

## 9. Coverage: the seven games

| Game | Tier | World composition | Camera rig | Sim |
|---|---|---|---|---|
| **native-shoot-em-up** | 1 (map) | sky + parallax strips + dynamic tile layer + decor objects + entity pools (enemies/projectiles) + particles + floating text + HUD — all from level1 tiled.json + bindings | AutoScroll | inline rules in scene (reference implementation) |
| **mini-golf** | 1 (map; today 2) | static tile layer per course + sprite groups (ball/coins/enemies/aim dots) + particles + cached text | FocusZoom (ball) | existing `MiniGolfGame` snapshot sim, unchanged |
| **gauntlet-dungeon** | 3 | `Hs2dCachedSurfaceLayer` (pre-rendered dungeon) + sprite pool or custom layer for actors + raw-text HUD | FocusZoom (player) | existing sim, unchanged |
| **micro-racer** | 3 | `Hs2dCachedSurfaceLayer` (pre-rendered track, replaces `MicroRacerTrackBitmapRenderer`) + sprite pool for vehicles/missiles | Fixed (viewport from snapshot) | existing `MicroRacerGame`, unchanged |
| **rampage-city** | 2 + 3 | parallax strips (builder) + `Hs2dCustomLayer` for buildings/windows/actors/debris + HUD | Follow (horizontal) | existing sim, unchanged |
| **swing-tennis** | 3 | single `Hs2dCustomLayer` drawing court/players/ball geometry | Fixed (letterbox scale) | existing sim, unchanged |
| **pool** | 2 | three sprite layers (table/balls/cue) via builder; manual ball-sprite sync formalized as an entity pool sync | FocusZoom (cue ball) | existing physics, unchanged |

Design checks this table enforces:

- A map is **optional** (tennis, pool, rampage have none) — Tier 1 must be sugar, not
  a requirement. ✅ Tiers 2/3 are public.
- Direct geometry drawing must remain first-class (tennis, rampage, gauntlet). ✅
  `Hs2dCustomLayer`, one callback per layer.
- Pre-rendered world surfaces are a shared need (racer, gauntlet, golf courses,
  static maps). ✅ `Hs2dCachedSurfaceLayer` extracted once, used everywhere.
- Zoom-to-focus cameras appear in four games. ✅ `Hs2dFocusZoomCamera` rig.
- Existing sims survive untouched. ✅ Section 8.

If a future game can't be placed in this table without modifying Section 3, the
design — not the covenant — is what changes.

---

## 10. Reuse guidance

**Never modify (frozen):** `GameRuntime`, `GameController`, `GameInput`,
`GameSceneRenderer` + `GameSceneLayer` contract, compositor layers,
`GameCollisionManager`, `CompositorParticleSystem`, `Hs2dTextRenderer` internals,
`GameAudioManager`. The engine wraps these; it does not fork them. Any perceived need
to change them is a design smell — raise it before writing code.

**Reuse as-is (already engine-grade):** `Hs2dWorld`, `Hs2dCamera`,
`FollowCameraController`, `Hs2dSpritePool`/`Hs2dSpriteGroup`, `Hs2dTileLayer`,
`Hs2dStaticTileLayer`, `Hs2dParallaxBackground`, `Hs2dParticleLayer`,
`Hs2dCollisionBridge`, `Hs2dLevel`/`Hs2dLevelManager`, the `hosanna2d/game` scene
stack, `Hs2dTelemetry`.

**Extract from games into the engine (the refactor backlog):**

| New engine piece | Extracted from |
|---|---|
| asset readiness gate in `Hs2dLevelScene` | shooter `ensureScene` |
| `Hs2dWorldBuilder` (+ `fromLevel`) | shooter world setup (~lines 967–1217) |
| `Hs2dEntityPool<T>` | shooter projectile/enemy pools + pool ball sync |
| `Hs2dTextSpritePool` + floating-text system | split of `Hs2dAnimatedTextPool` per the C3 corollary (pools allocate, systems tick) |
| `Hs2dHud` | shooter `drawCachedText`/prewarm + golf HUD |
| `Hs2dAutoScrollCamera` | shooter scroll/boost/zoom block |
| `Hs2dFocusZoomCamera` | pool/golf/gauntlet zoom code |
| `Hs2dCachedSurfaceLayer` | micro-racer track renderer + gauntlet viewport renderer |
| `Hs2dCustomLayer` | rampage scene layers + tennis geometry |
| telemetry accumulators + frame watchdog | shooter per-second counters + scroll-jump telemetry |
| canonical Tiled parser | merge of the two `Hs2dTiledLevel` parsers |

**Stays in game code, always:** rules (firing, scoring, win/lose), sims and physics,
SFX/music *choices*, input *meanings* (charge meters, aim), entity stats and tuning
constants, HUD layout.

Rule of thumb when writing a new game: if you are about to write a loop that touches
sprites, surfaces, pools, cameras, or text caching, the engine should already have it —
go look, and if it genuinely doesn't, extract it into `hosanna2d/` with tests rather
than hand-rolling it in the game. The shooter is the reference implementation: it may
only use the public engine API, and every place it can't is an engine bug to fix, not
a private workaround to add.

---

## 11. Enforcement

The covenant is enforced, not trusted:

- **Lint (`../hosanna-lint`):** a rule flagging allocation (object/array literals,
  closures, string concatenation) inside engine hot paths and inside game
  `onUpdate`/`render`/sync methods. Per repo policy, this lives in the lint/transpiler
  repos, not as app-repo scripts.
- **Pool-stability tests:** build a scene from a fixture map, simulate N frames with
  scripted inputs, assert pool sizes, sprite counts, collision registrations, and text
  cache entries are identical before and after. This is the cheap, deterministic proxy
  for "zero steady-state allocation" and runs in Vitest on every PR.
- **Builder golden tests:** map + bindings in → layer/z/pool/region snapshot out.
- **Parser golden tests:** canonical-subset fixtures, plus prep-level round-trip tests
  in `hosanna-tools` from real Tiled exports.
- **Device baseline rig:** scripted run via the hosanna-debugger MCP capturing
  fps / maxDeltaMs / renderMs on reference Roku hardware; baselines recorded per
  engine change.

## 12. Budget table (published with the engine)

Measured by `node scripts/roku-game-perf-baseline.mjs` (raw samples in
`docs/hs2d-perf-baseline.json`), which drives the reference shooter through
scripted scenarios over the debugger proxy + ECP and samples the runtime debug
state once per second.

**Baseline 2026-06-10 — Roku Ultra 4850X, 1920×1080 game surface:**

| Scenario | fps min/avg | frame ms avg/max | update ms avg/max | render ms avg/max | present ms avg/max | tiles | sprites | particles |
|---|---|---|---|---|---|---|---|---|
| title-menu | 57/60 | 16.3/17 | 0/0 | 3.3/5 | 11.8/12 | 0 | 0 | 0 |
| gameplay-scroll+autofire | 57/59 | 16.3/17 | 5.6/7 | 2.8/3 | 6.6/7 | 64 | 6 | 38 |
| gameplay-active-movement | 57/58 | 16.4/32 | 5.9/7 | 2.5/3 | 7.6/8 | 52 | 6 | 33 |
| hyperspace-boost | 57/58 | 16.3/17 | 6/7 | 3.3/4 | 5.8/7 | 63 | 7 | 41 |
| paused-menu | 57/59 | 16/16 | 0/0 | 3.2/4 | 11.7/12 | 0 | 0 | 0 |

Readings: every scenario is vsync-locked at ~60fps with a 16.6ms frame budget;
gameplay spends ~6ms in update and ~3ms in render, leaving ~7ms headroom even
during hyperspace (9× scroll speed). The paused row's 0ms update is the
overlay freeze (pauseBelow) visible in telemetry. The lone 32ms frame in
active-movement coincided with ECP key injection.

**Working budgets** (≈70% of the measured envelope; revisit on weaker
reference hardware — an Express 4K class device should be added before these
are treated as floor guarantees):

| Resource | Budget @ 60fps | Measured peak |
|---|---|---|
| update phase | ≤ 8 ms | 7 ms |
| render phase | ≤ 5 ms | 5 ms |
| dynamic tile layer visible tiles | 80 | 64 (128px tiles, 1920×1080 viewport at zoom) |
| active pooled sprites | 24 | 7 (capacity: 24 enemies + 12 projectiles + ship) |
| live particles | 100 | 41 (pool 160) |
| parallax strips | 3 | 3 (sky + two strips, each one cached surface, C7) |

`prep-level` budget validation should reject maps whose worst-case visible
tile count exceeds the tile budget once wired (§6.3).

---

## 13. Delivery phases (summary)

1. **Checkpoint** — commit the current shooter scene/game classes and `Hs2dTelemetry`.
2. **Contract** — this document plus the `hs2d:` conventions finalized.
3. **Level pipeline** — parser consolidation + extensions (image layers, native
   parallax, groups, per-tile properties, animations); `hst game prep-level`.
4. **Engine systems** — extract the Section 10 backlog bottom-up; shooter stays green
   after every step (focused Vitest + eslint + `tsc -p tsconfig.roku-game.json` +
   `npm run roku:game:build` per step).
5. **Shooter as reference** — its world data moves into level1 tiled.json; scenes split
   (menu/level/pause); the monolith controller is deleted.
6. **Enforcement** — lint rule, pool-stability tests, device baseline rig, measured
   budget table.
7. **Generality proof** — port gauntlet-dungeon (Tier 3 cached surface) and mini-golf
   (Tier 1 map) next; remaining games migrate opportunistically or stay on
   `Hs2dControllerScene` forever.
