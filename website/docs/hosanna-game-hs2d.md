---
id: hosanna-game-hs2d
title: Hs2d / Hosanna Game
description: Start here to build, run, and validate 2D games with the Hosanna game runtime.
---

# Hs2d / Hosanna Game

Hs2d is Hosanna's Roku 2D game framework. A game owns a stack of scenes, gameplay scenes build a world from ordered renderer layers, one camera projects that world, and the runtime separates input, simulation, render-state synchronization, rendering, and presentation.

Use this page to choose the right starting point. The engine is maintained in `hosanna-ui`; runnable games, hosts, assets, and tests are maintained in `games-samples`.

Hosanna UI 2 includes the game runtime in the `@tantawowa/hosanna-ui` npm
package. `npx hst sdk:install` connects the installed source to the application's
`hosanna-ui` path. The game guides use `hosanna-ui/src/...` for framework source
and `games-samples/...` for example application source; those names do not
require a shared sibling SDK checkout.

## Start Here

For a new world-based game:

1. Extend `Hs2dGame` or compose an `Hs2dSingleSceneGame`.
2. Start with a title or menu scene and replace it with a gameplay scene.
3. Extend `Hs2dLevelScene` for gameplay that renders an `Hs2dWorld`.
4. Load assets through asset bundles and an `Hs2dAssetGate`.
5. Build the world once, usually with `Hs2dWorldBuilder.fromLevel()`.
6. Keep game rules in `onUpdate()` and synchronize stable render objects in `updateSceneSprites()`.
7. Tick one camera and render through `Hs2dWorld.render(screen)`.
8. Use fixed-capacity pools, cached text, and an appropriate layer renderer for steady-state work.

The vertical shooter is the clearest end-to-end example:

| Source | Purpose |
| --- | --- |
| `games-samples/src/hosanna-game-examples/native-shoot-em-up/VerticalShooterGame.ts` | `Hs2dGame` entrypoint and title-scene installation. |
| `games-samples/src/hosanna-game-examples/native-shoot-em-up/VerticalShooterMenuScene.ts` | Title menu and transition into gameplay. |
| `games-samples/src/hosanna-game-examples/native-shoot-em-up/VerticalShooterLevelScene.ts` | `Hs2dLevelScene`, Tiled world build, pools, camera, HUD, particles, and telemetry. |
| `games-samples/src/hosanna-game-examples/native-shoot-em-up/VerticalShooterPauseScene.ts` | Pausing overlay, restart and quit actions, and controller-management entrypoints. |
| `games-samples/asset-bundles/native-shoot-em-up/` | Bundle manifest, app config, images, audio, fonts, and prepared levels. |

Do not use a diagnostic controller with an ad hoc `DrawRect`, `DrawObject`, or `DrawScaledObject` loop as the template for a production world renderer. Diagnostic controllers are intentionally small probes.

## Read In This Order

1. [Runtime Frame Loop](./hosanna-game/runtime-frame-loop.md) explains the host-owned tick.
2. [Game And Scene Stack](./hosanna-game/game-and-scene-stack.md) explains navigation and overlays.
3. [Level Scene Lifecycle](./hosanna-game/level-scene-lifecycle.md) covers loading, one-time world construction, and restart.
4. [Level Scene Frame Hooks](./hosanna-game/level-scene-frame-hooks.md) assigns ready-state work to input, simulation, synchronization, telemetry, and render hooks.
5. [Worlds, Layers, And Camera](./hosanna-game/worlds-layers-and-camera.md) explains world composition.
6. [Building A New Game](./hosanna-game/building-a-new-game.md) turns those pieces into a working skeleton.
7. [Performance Covenant](./hosanna-game/performance-covenant.md) defines the device-safe steady-state rules.

Then choose the focused rendering, systems, Tiled, and example pages below.

## Source Layout

| Path | Owns |
| --- | --- |
| `hosanna-ui/src/hosanna-game` | Runtime, scenes, worlds, layers, input, controls, assets, audio, collisions, particles, economy, items, settings, store integration, and core utilities. |
| `games-samples/src/hosanna-game-examples` | Runnable games, diagnostic rigs, shared shell/menu code, registry, and game-level tests. |
| `games-samples/src/sample-platform/roku-game` | Roku host loop, runtime wiring, input adapters, paired-control server, audio, and launch code. |
| `games-samples/asset-bundles/<game>` | Bundle manifests, app config, images, audio, fonts, atlases, and prepared Tiled data. |

Shared game code compiled for Roku must remain compatible with the Hosanna compiler. Keep browser-only APIs out of shared engine and gameplay code; isolate them in target-specific adapters.

## Run the game starter

Create the `game` project from [Getting started](./environment-setup-getting-started.md#choose-a-starter). From its root, run:

```bash
npm run lint
npm test
npm run build:browser
npm run build:roku
```

Use `npm run dev` for the Roku browser emulator. Use `npm run run:roku` with a reserved device and its developer credentials for hardware testing. The Roku build uses the proprietary compiler installed from npm without a license key.

## Rendering And Layers

- [Sprites And Sprite Pools](./hosanna-game/sprites-and-sprite-pools.md)
- [Layers Overview](./hosanna-game/layers-overview.md)
- [Sky Layers](./hosanna-game/layers-sky.md)
- [Direct Parallax Layers](./hosanna-game/layers-direct-parallax.md)
- [Surface Parallax Layers](./hosanna-game/layers-surface-parallax.md)
- [Parallax Sprite Groups](./hosanna-game/layers-parallax-sprite-groups.md)
- [Sprite Layers](./hosanna-game/layers-sprite.md)
- [Dynamic Tile Layers](./hosanna-game/layers-dynamic-tile.md)
- [Static Tile Layers](./hosanna-game/layers-static-tile.md)
- [Cached Chunk Tile Layers](./hosanna-game/layers-cached-chunk-tile.md)
- [Particle Layers](./hosanna-game/layers-particle.md)
- [HUD Layers](./hosanna-game/layers-hud.md)
- [Cached Surface Layers](./hosanna-game/layers-cached-surface.md)
- [Custom Layers](./hosanna-game/layers-custom.md)

## Game Systems

- [Asset Bundles](./hosanna-game/assets-and-asset-bundles.md)
- [Asset Gates And Bitmap Cache](./hosanna-game/asset-gates-and-bitmap-cache.md)
- [Audio Manager](./hosanna-game/audio-manager.md)
- [Game Input](./hosanna-game/game-input.md)
- [Controller Pairing](./hosanna-game/controller-pairing.md)
- [Controller Pairing Scenes And Presentation](./hosanna-game/controller-pairing-scenes-and-presentation.md)
- [Collisions](./hosanna-game/collisions.md)
- [Particles And Effects](./hosanna-game/particles-and-effects.md)
- [Text, HUD, And Floating Labels](./hosanna-game/text-hud-and-floating-labels.md)
- [Economy, Progression, Drops, And Modifiers](./hosanna-game/economy-progression-drops-and-modifiers.md)
- [Items, Inventory, And Persistence](./hosanna-game/items-inventory-and-persistence.md)
- [Settings And Store Fulfillment](./hosanna-game/settings-and-store-fulfillment.md)
- [Minimap And Core Utilities](./hosanna-game/minimap-and-core-utilities.md)
- [Telemetry And Debugging](./hosanna-game/telemetry-and-debugging.md)
- [Performance Covenant](./hosanna-game/performance-covenant.md)

## Tiled Worlds

- [Tiled Map Requirements](./hosanna-game/tiled-map-requirements.md)
- [Tiled Layer Properties](./hosanna-game/tiled-layer-properties.md)
- [World Builder And Level Loading](./hosanna-game/world-builder-and-level-loading.md)
- [Entity Bindings, Decor, And Zones](./hosanna-game/entity-bindings-decor-and-zones.md)
- [Tiled Levels And World Builder Overview](./hosanna-game/tiled-levels-and-world-builder.md)

## Example Walkthroughs

- [Vertical Shooter Walkthrough](./hosanna-game/example-vertical-shooter.md)
- [Vertical Shooter Quick Reference](./hosanna-game/vertical-shooter-reference.md)
- [Hosanario Walkthrough](./hosanna-game/example-hosanario.md)
- [Diagnostics And Pairing Walkthrough](./hosanna-game/example-diagnostics-and-pairing.md)

## Current Example Registry

The source of truth is `games-samples/src/hosanna-game-examples/registry.ts`.

| ID | Demonstrates |
| --- | --- |
| `vertical-shooter` | Canonical Hs2d level scene, Tiled world, pooled combat objects, particles, parallax, upgrades, menu, and pause flow. |
| `police-chase` | Single-player and split-screen play, paired-controller role selection, traffic, AI, weapons, and objectives. |
| `hosanario-2` | Multi-level platformer, title/level selection, checkpoints, camera, parallax, particles, and pause/settings flow. |
| `hosanaptor` | High-density arcade shooter with pooled combat objects, upgrade bay, checkpoints, and persistent settings. |
| `hosanna-blaster` | Grid arena, bombs, power-ups, destructible blocks, CPU rivals, and controller presentation. |
| `hosantris-2` | Falling-block rules, cached background, audio, and effects. |
| `rampage-city` | World composition, parallax skyline, and animated arcade sprites. |
| `mini-golf-2` | Cached course rendering, ball physics, moving hazards, course locking, scoring, and particles. |
| `micro-racer` | Top-down tile racing, pickups, weapons, ramps, laps, and zoom. |
| `hosanna-run` | Pseudo-3D road slices, traffic, scenery, speed HUD, and custom controller presentation. |
| `swing-tennis` | Court rendering, directional shots, timing, opponent behavior, and impact effects. |
| `pool` | Aiming, power, ball physics, collisions, and table rendering. |
| `sound-rig` | Music, SFX, rate controls, and audio stress diagnostics. |
| `diagnostic-particles` | Emitter modes, compositor pooling, and particle telemetry. |
| `diagnostic-colliders` | Collider shapes, centered sprites, camera zoom, and debug rendering. |
| `controller-rig` | Four-player routing, pairing, assignments, and controller-state diagnostics. |
| `diagnostic-text` | Direct, cached bitmap, and animated sprite text paths. |
| `h2d-tilemap-static` | Bounded cached chunks, camera composition, zoom, and repaint telemetry. |
| `h2d-tilemap-dynamic` | Ring-tile scrolling, entering-row/column repaint, zoom, and movement telemetry. |
