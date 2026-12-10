# Game Engine MCP Debugging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add first-class Hosanna Game debugging through the browser extension and MCP, making it easy to inspect what is on screen from the game loop, renderer, sprites, animations, tilemaps, cameras, fonts, FPS, and active game objects.

**Architecture:** Add a lightweight, Roku-compatible telemetry layer in `src/hosanna-game/debug` and let core engine primitives optionally report into it without browser APIs or `async`/`await`. The web game runtime exposes this telemetry over the existing `GameRemoteDebugClient`, `../hosanna-tools` wraps it in focused MCP tools, and `../hosanna-ui-browser-extension` adds a Game Debugger panel using the same WebSocket command path.

**Tech Stack:** TypeScript, Vitest, Hosanna remote debug WebSocket protocol, `@modelcontextprotocol/sdk` tools in `../hosanna-tools`, React + Zustand browser extension UI.

---

## File Structure

### Hosanna UI / Game Engine

- Modify: `src/hosanna-ui/lib/debugger/remote-debug-types.ts`
  Add game-specific `RemoteDebugCommand` values shared by the game runtime and extension.

- Modify: `src/hosanna-ui/lib/debugger/remote-debug-payloads.ts`
  Add command request/response payload typings for game debug commands.

- Modify: `src/hosanna-ui/lib/debugger/remote-debug-validation.ts`
  Allow the new game debug commands through existing validation.

- Modify: `src/hosanna-game/debug/GameDebugProtocol.ts`
  Expand the wire-level game debug state and define normalized snapshot types.

- Create: `src/hosanna-game/debug/GameDebugTelemetry.ts`
  Central recorder for per-frame debug data, draw calls, sprite usage, animation state, tile windows, font use, camera state, FPS, and registered game objects.

- Create: `src/hosanna-game/debug/GameDebugTelemetry.test.ts`
  Unit tests for frame sampling, capped arrays, filtering, and reset behavior.

- Modify: `src/hosanna-game/core/GameLoop.ts`
  Accept optional telemetry and record frame timing/FPS/update/render durations.

- Modify: `src/hosanna-game/core/GameCanvas.ts`
  Add serializable canvas snapshot helpers for offset, scale, bitmap identity, and dimensions.

- Modify: `src/hosanna-game/core/GameFont.ts`
  Track font creation through telemetry without changing the `GameFont` public contract.

- Modify: `src/hosanna-game/sprite/Sprite.ts`
  Add optional debug ids and report sprite draw/frame/animation state to telemetry.

- Modify: `src/hosanna-game/web/rendering/SpriteAnimation.ts`
  Expose `getDebugSnapshot()` for web-rendering animation consumers.

- Modify: `src/hosanna-game/tile-map/TileMapRenderer.ts`
  Report visible tile windows, rendered/skipped tile counts, missing tile ids, layer ids, and camera/render scale.

- Modify: `src/hosanna-game/camera/GameCamera.ts`
  Add `getDebugSnapshot()` for camera position, viewport, scale, and visible bounds.

- Modify: `src/hosanna-game/core/types.ts`
  Add optional `getGameDebugObjects?()` to `GameController` so games can expose domain objects without engine reflection.

- Modify: `src/game.ts`
  Instantiate telemetry, pass it into engine services, include it in `window.__HS_GAME_DEBUG__`, and serve new debug commands through `GameRemoteDebugClient`.

- Modify: `src/hosanna-game/debug/web/GameRemoteDebugClient.ts`
  Handle the new command set and route filter payloads into the telemetry provider.

- Modify: `src/hosanna-game/debug/web/GameRemoteDebugClient.test.ts`
  Test command routing for summary, scene, sprites, animations, tiles, camera, fonts, FPS, objects, and reset.

- Modify selected example games as smoke coverage:
  `src/hosanna-game-examples/diagnostics/SpriteLabController.ts`,
  `src/hosanna-game-examples/diagnostics/TilemapLabController.ts`,
  and one real game such as `src/hosanna-game-examples/hosanario/HosanarioGameController.ts`.
  Add debug ids and `getGameDebugObjects()` only where useful.

### Hosanna Tools MCP

- Modify: `../hosanna-tools/src/support-tools/mcp-server/types.ts`
  Mirror the new `RemoteDebugCommand` values and add response interfaces.

- Create: `../hosanna-tools/src/support-tools/mcp-server/game-debug-format.ts`
  Shared summarizers for human-readable MCP output and compact JSON output.

- Modify: `../hosanna-tools/src/support-tools/mcp-server/tools.ts`
  Register the MCP commands listed below.

- Create: `../hosanna-tools/src/support-tools/mcp-server/game-debug-format.test.ts`
  Unit tests for summaries, filtering, truncation, and actionable hints.

- Modify: `../hosanna-tools/scripts/debug-mcp-command.mjs`
  Document example game debug command probes.

### Browser Extension

- Modify: `../hosanna-ui-browser-extension/src/types/store.ts`
  Add `NavTab.GameDebug`.

- Modify: `../hosanna-ui-browser-extension/src/types/index.ts`
  Add the new game debug `WebSocketMessageEnum` entries.

- Modify: `../hosanna-ui-browser-extension/src/store/nav-store.ts`
  Add a `Game` tab and icon metadata.

- Create: `../hosanna-ui-browser-extension/src/store/game-debug-store.ts`
  Zustand store for selected game debug section, snapshot, filters, recording state, and errors.

- Create: `../hosanna-ui-browser-extension/src/pages/GameDebugPage.tsx`
  Main game debugger page with overview, scene, sprites, animations, tilemaps, camera, fonts, FPS, and objects.

- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugSummary.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugScene.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugSprites.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugTilemaps.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugTimeline.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugFilters.tsx`
  Focused components for each game debug surface.

- Modify: `../hosanna-ui-browser-extension/src/hooks/useSocket.ts`
  Parse game debug command responses into `useGameDebugStore`.

- Modify: `../hosanna-ui-browser-extension/src/App.tsx`
  Render the new `GameDebugPage`.

---

## MCP Command Suite

Implement these MCP tools in `../hosanna-tools/src/support-tools/mcp-server/tools.ts`. Each tool must accept optional `appId`; default resolution should prefer a connected app whose metadata name/app id indicates `hosanna-game`, then fall back to the current default app.

- `get_game_state`
  Returns the existing route/app/game state plus a compact debug summary. Backed by `RemoteDebugCommand.GetGameDebugState`.

- `get_game_scene`
  Returns "what is on screen": screen size, frame number, camera, canvas transform, visible draw calls, sprite count, tile count, active object count, and optional screenshot metadata. Backed by `RemoteDebugCommand.GetGameSceneDebug`.

- `get_game_sprites`
  Lists sprites by id/type/source/frame/position/visible/inViewport/drawCount. Supports `{ visibleOnly?: boolean, limit?: number, query?: string }`.

- `get_game_animations`
  Lists active and recently stopped animations by owner id, animation id/name, frame index, frame id, elapsed time, FPS/frame duration, loop mode, and playing state.

- `get_game_tilemaps`
  Lists tilemap layers, visible tile windows, rendered/skipped tile counts, missing tile ids/uris, collision/object layers if exposed, and per-layer scroll factor.

- `get_game_tiles`
  Slices tile data by layer id and screen/world bounds. Supports `{ layerId?: string, x?: number, y?: number, width?: number, height?: number, coords?: "world" | "tile" | "screen" }`.

- `get_game_camera`
  Returns active camera position, viewport, scale/zoom, visible bounds, tracked target if exposed, and recent camera history.

- `get_game_fonts`
  Lists font family/size/bold/italic creation and draw use counts, plus text samples capped to short snippets.

- `get_game_fps`
  Returns recent frame timings, current/average/min/max FPS, update/render/swap timings, slow frames, and dropped-frame hints.

- `get_game_objects`
  Returns registered domain objects from `GameController.getGameDebugObjects()`: id, type, tags, position, velocity, bounds, state, health/score fields when provided.

- `find_game_debug_items`
  Cross-searches sprites, animations, tile layers, fonts, objects, and draw calls by id/type/source/text/tags.

- `watch_game_debug`
  Captures a short timeline while optionally sending keys. Supports `{ keys?: string[], durationMs?: number, intervalMs?: number, sections?: string[] }`.

- `reset_game_debug`
  Clears telemetry history while preserving current counters.

- `set_game_debug_options`
  Enables/disables expensive tracking, draw call capture, object capture, and history depth at runtime.

---

## Task 1: Define Game Debug Protocol Types

**Files:**
- Modify: `src/hosanna-ui/lib/debugger/remote-debug-types.ts`
- Modify: `src/hosanna-ui/lib/debugger/remote-debug-payloads.ts`
- Modify: `src/hosanna-ui/lib/debugger/remote-debug-validation.ts`
- Modify: `src/hosanna-game/debug/GameDebugProtocol.ts`
- Test: `src/hosanna-game/debug/GameDebugProtocol.test.ts`

- [ ] **Step 1: Write failing protocol tests**

```ts
import { describe, expect, it } from 'vitest';
import { RemoteDebugCommand } from '@hs-src/hosanna-ui/lib/debugger/remote-debug-types';
import type { GameDebugSnapshot } from './GameDebugProtocol';

describe('GameDebugProtocol', () => {
  it('defines command names used by MCP and browser extension game debugging', () => {
    expect(RemoteDebugCommand.GetGameSceneDebug).toBe('GetGameSceneDebug');
    expect(RemoteDebugCommand.GetGameSpritesDebug).toBe('GetGameSpritesDebug');
    expect(RemoteDebugCommand.GetGameAnimationsDebug).toBe('GetGameAnimationsDebug');
    expect(RemoteDebugCommand.GetGameTilemapsDebug).toBe('GetGameTilemapsDebug');
    expect(RemoteDebugCommand.GetGameCameraDebug).toBe('GetGameCameraDebug');
    expect(RemoteDebugCommand.GetGameFontsDebug).toBe('GetGameFontsDebug');
    expect(RemoteDebugCommand.GetGameFpsDebug).toBe('GetGameFpsDebug');
    expect(RemoteDebugCommand.GetGameObjectsDebug).toBe('GetGameObjectsDebug');
    expect(RemoteDebugCommand.SetGameDebugOptions).toBe('SetGameDebugOptions');
    expect(RemoteDebugCommand.ResetGameDebug).toBe('ResetGameDebug');
  });

  it('keeps the normalized snapshot shape serializable', () => {
    const snapshot: GameDebugSnapshot = {
      runtime: 'hosanna-game',
      capturedAt: 1,
      frame: { number: 2, deltaMs: 16, fps: 62.5, averageFps: 60, slowFrameCount: 0 },
      screen: { width: 1280, height: 720 },
      canvas: { width: 1280, height: 720, offset: { x: 0, y: 0 }, scale: { x: 1, y: 1 } },
      cameras: [],
      drawCalls: [],
      sprites: [],
      animations: [],
      tilemaps: [],
      fonts: [],
      objects: [],
      limits: { drawCalls: 250, sprites: 500, objects: 500, historyFrames: 120 },
    };

    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
  });
});
```

- [ ] **Step 2: Run tests and verify failure**

Run: `npx vitest run src/hosanna-game/debug/GameDebugProtocol.test.ts`

Expected: FAIL because the new enum values and `GameDebugSnapshot` type do not exist.

- [ ] **Step 3: Add command enum values**

In `src/hosanna-ui/lib/debugger/remote-debug-types.ts`, add:

```ts
GetGameSceneDebug = 'GetGameSceneDebug',
GetGameSpritesDebug = 'GetGameSpritesDebug',
GetGameAnimationsDebug = 'GetGameAnimationsDebug',
GetGameTilemapsDebug = 'GetGameTilemapsDebug',
GetGameTilesDebug = 'GetGameTilesDebug',
GetGameCameraDebug = 'GetGameCameraDebug',
GetGameFontsDebug = 'GetGameFontsDebug',
GetGameFpsDebug = 'GetGameFpsDebug',
GetGameObjectsDebug = 'GetGameObjectsDebug',
FindGameDebugItems = 'FindGameDebugItems',
WatchGameDebug = 'WatchGameDebug',
SetGameDebugOptions = 'SetGameDebugOptions',
ResetGameDebug = 'ResetGameDebug',
```

Mirror the same values in `../hosanna-tools/src/support-tools/mcp-server/types.ts` during Task 7.

- [ ] **Step 4: Add normalized protocol interfaces**

In `src/hosanna-game/debug/GameDebugProtocol.ts`, add these exported interfaces below `GameDebugState`:

```ts
export interface GameDebugPoint {
  x: number;
  y: number;
}

export interface GameDebugRect extends GameDebugPoint {
  width: number;
  height: number;
}

export interface GameDebugFrameStats {
  number: number;
  deltaMs: number;
  fps: number;
  averageFps: number;
  updateMs?: number;
  renderMs?: number;
  swapMs?: number;
  slowFrameCount: number;
}

export interface GameDebugCameraSnapshot {
  id: string;
  x: number;
  y: number;
  viewportWidth: number;
  viewportHeight: number;
  scale: number;
  visibleBounds: GameDebugRect;
  targetId?: string;
}

export interface GameDebugSpriteSnapshot {
  id: string;
  source?: string;
  frameId?: string;
  animationId?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  scaleX: number;
  scaleY: number;
  visible: boolean;
  inViewport?: boolean;
  drawCount: number;
  tags?: string[];
}

export interface GameDebugAnimationSnapshot {
  id: string;
  ownerId?: string;
  name: string;
  frameIndex: number;
  frameId?: string;
  frameCount: number;
  elapsedMs: number;
  frameDurationMs?: number;
  framesPerSecond?: number;
  loopMode?: string;
  isPlaying: boolean;
}

export interface GameDebugTilemapSnapshot {
  id: string;
  layerId: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  tileWidth: number;
  tileHeight: number;
  renderedTiles: number;
  skippedTiles: number;
  missingTiles: Array<{ gid: number; uri?: string; count: number }>;
  scrollFactor: GameDebugPoint;
}

export interface GameDebugFontSnapshot {
  id: string;
  family: string;
  size: number;
  bold: boolean;
  italic: boolean;
  createCount: number;
  drawCount: number;
  samples: string[];
}

export interface GameDebugDrawCallSnapshot {
  id: number;
  kind: 'bitmap' | 'region' | 'rect' | 'text' | 'unknown';
  source?: string;
  bounds: GameDebugRect;
  cameraId?: string;
  spriteId?: string;
  tileLayerId?: string;
  fontId?: string;
}

export interface GameDebugObjectSnapshot {
  id: string;
  type: string;
  tags?: string[];
  bounds?: GameDebugRect;
  position?: GameDebugPoint;
  velocity?: GameDebugPoint;
  state?: Record<string, string | number | boolean | null>;
}

export interface GameDebugSnapshot {
  runtime: 'hosanna-game';
  capturedAt: number;
  frame: GameDebugFrameStats;
  screen: { width: number; height: number };
  canvas?: {
    width: number;
    height: number;
    bitmapId?: string;
    offset: GameDebugPoint;
    scale: GameDebugPoint;
  };
  cameras: GameDebugCameraSnapshot[];
  drawCalls: GameDebugDrawCallSnapshot[];
  sprites: GameDebugSpriteSnapshot[];
  animations: GameDebugAnimationSnapshot[];
  tilemaps: GameDebugTilemapSnapshot[];
  fonts: GameDebugFontSnapshot[];
  objects: GameDebugObjectSnapshot[];
  limits: {
    drawCalls: number;
    sprites: number;
    objects: number;
    historyFrames: number;
  };
}
```

- [ ] **Step 5: Add payload typings and validation**

In `src/hosanna-ui/lib/debugger/remote-debug-payloads.ts`, map each new command to a JSON-safe request and `IGenericDataResponse` response. In `src/hosanna-ui/lib/debugger/remote-debug-validation.ts`, include the new commands in the accepted command list beside `GetGameDebugState`.

- [ ] **Step 6: Run protocol tests**

Run: `npx vitest run src/hosanna-game/debug/GameDebugProtocol.test.ts`

Expected: PASS.

---

## Task 2: Add Core Game Telemetry Recorder

**Files:**
- Create: `src/hosanna-game/debug/GameDebugTelemetry.ts`
- Create: `src/hosanna-game/debug/GameDebugTelemetry.test.ts`
- Modify: `src/hosanna-game/debug/index.ts`

- [ ] **Step 1: Write failing telemetry tests**

```ts
import { describe, expect, it } from 'vitest';
import { GameDebugTelemetry } from './GameDebugTelemetry';

describe('GameDebugTelemetry', () => {
  it('records bounded frame, sprite, draw, font, tilemap, camera, and object snapshots', () => {
    const telemetry = new GameDebugTelemetry({ drawCalls: 2, sprites: 2, objects: 2, historyFrames: 3 });
    telemetry.beginFrame(16);
    telemetry.recordCamera({ id: 'main', x: 10, y: 20, viewportWidth: 100, viewportHeight: 80, scale: 2 });
    telemetry.recordSprite({ id: 'player', x: 12, y: 24, scaleX: 1, scaleY: 1, visible: true, drawCount: 1 });
    telemetry.recordDrawCall({ kind: 'bitmap', bounds: { x: 1, y: 2, width: 3, height: 4 }, spriteId: 'player' });
    telemetry.recordFontUse({ family: 'Arial', size: 24, bold: false, italic: false, sample: 'Score 10' });
    telemetry.recordTilemap({ id: 'level', layerId: 'ground', startX: 0, startY: 0, endX: 4, endY: 3, tileWidth: 16, tileHeight: 16, renderedTiles: 12, skippedTiles: 1, missingTiles: [], scrollFactor: { x: 1, y: 1 } });
    telemetry.setObjects([{ id: 'player', type: 'hero', position: { x: 12, y: 24 }, state: { hp: 3 } }]);
    telemetry.endFrame({ updateMs: 2, renderMs: 6, swapMs: 1 });

    const snapshot = telemetry.getSnapshot({ screen: { width: 1280, height: 720 } });
    expect(snapshot.frame.number).toBe(1);
    expect(snapshot.frame.fps).toBeCloseTo(62.5);
    expect(snapshot.cameras[0].visibleBounds).toEqual({ x: 10, y: 20, width: 100, height: 80 });
    expect(snapshot.sprites.map((s) => s.id)).toEqual(['player']);
    expect(snapshot.drawCalls).toHaveLength(1);
    expect(snapshot.fonts[0].samples).toEqual(['Score 10']);
    expect(snapshot.tilemaps[0].layerId).toBe('ground');
    expect(snapshot.objects[0].type).toBe('hero');
  });

  it('clears history while keeping options', () => {
    const telemetry = new GameDebugTelemetry({ drawCalls: 1, sprites: 1, objects: 1, historyFrames: 1 });
    telemetry.beginFrame(20);
    telemetry.recordDrawCall({ kind: 'rect', bounds: { x: 0, y: 0, width: 1, height: 1 } });
    telemetry.reset();
    expect(telemetry.getSnapshot({ screen: { width: 1, height: 1 } }).drawCalls).toEqual([]);
    expect(telemetry.getSnapshot({ screen: { width: 1, height: 1 } }).limits.drawCalls).toBe(1);
  });
});
```

- [ ] **Step 2: Run tests and verify failure**

Run: `npx vitest run src/hosanna-game/debug/GameDebugTelemetry.test.ts`

Expected: FAIL because the telemetry class does not exist.

- [ ] **Step 3: Implement `GameDebugTelemetry`**

Create `src/hosanna-game/debug/GameDebugTelemetry.ts` with a synchronous class that:

- Stores only JSON-safe plain objects.
- Uses capped arrays for draw calls, sprites, objects, and history.
- Avoids `Map`, `Set`, `WeakMap`, `Date`, browser types, `async`, and `await` in shared game code.
- Offers `beginFrame`, `endFrame`, `recordDrawCall`, `recordSprite`, `recordAnimation`, `recordTilemap`, `recordCamera`, `recordFontUse`, `setObjects`, `getSnapshot`, `getSection`, `setOptions`, and `reset`.

The first implementation should use simple object dictionaries and arrays:

```ts
export class GameDebugTelemetry {
  private frameNumber = 0;
  private lastDeltaMs = 0;
  private averageFps = 0;
  private slowFrameCount = 0;
  private drawCallSequence = 0;
  private readonly drawCalls: GameDebugDrawCallSnapshot[] = [];
  private readonly spritesById: Record<string, GameDebugSpriteSnapshot> = {};
  private readonly animationsById: Record<string, GameDebugAnimationSnapshot> = {};
  private readonly tilemapsByKey: Record<string, GameDebugTilemapSnapshot> = {};
  private readonly camerasById: Record<string, GameDebugCameraSnapshot> = {};
  private readonly fontsById: Record<string, GameDebugFontSnapshot> = {};
  private objects: GameDebugObjectSnapshot[] = [];

  constructor(private options: GameDebugLimits = DEFAULT_GAME_DEBUG_LIMITS) {}

  beginFrame(deltaMs: number): void {
    this.frameNumber += 1;
    this.lastDeltaMs = deltaMs;
    this.drawCalls.length = 0;
  }

  endFrame(timing: { updateMs?: number; renderMs?: number; swapMs?: number } = {}): void {
    const fps = this.lastDeltaMs > 0 ? 1000 / this.lastDeltaMs : 0;
    this.averageFps = this.averageFps === 0 ? fps : this.averageFps * 0.9 + fps * 0.1;
    if (this.lastDeltaMs > 33.34) this.slowFrameCount += 1;
    this.lastTiming = timing;
  }
}
```

Complete the missing methods in the same file.

- [ ] **Step 4: Export telemetry**

In `src/hosanna-game/debug/index.ts`, add:

```ts
export * from './GameDebugTelemetry';
```

- [ ] **Step 5: Run telemetry tests**

Run: `npx vitest run src/hosanna-game/debug/GameDebugTelemetry.test.ts`

Expected: PASS.

---

## Task 3: Instrument Engine Primitives

**Files:**
- Modify: `src/hosanna-game/core/GameLoop.ts`
- Modify: `src/hosanna-game/core/GameCanvas.ts`
- Modify: `src/hosanna-game/core/GameFont.ts`
- Modify: `src/hosanna-game/camera/GameCamera.ts`
- Modify: `src/hosanna-game/sprite/Sprite.ts`
- Modify: `src/hosanna-game/web/rendering/SpriteAnimation.ts`
- Modify: `src/hosanna-game/tile-map/TileMapRenderer.ts`
- Test: existing tests plus focused new cases in adjacent `*.test.ts` files

- [ ] **Step 1: Write failing instrumentation tests**

Add focused tests:

- `src/hosanna-game/core/GameLoop.test.ts`: verifies telemetry `beginFrame` and `endFrame` are called.
- `src/hosanna-game/sprite/Sprite.test.ts`: verifies `debugId` sprite draw reports frame/position/visibility.
- `src/hosanna-game/tile-map/TileMapRenderer.test.ts`: verifies layer stats are recorded.
- `src/hosanna-game/camera/GameCamera.test.ts`: verifies camera snapshot values.

Example for sprite:

```ts
it('records sprite debug state when telemetry is provided', () => {
  const telemetry = new GameDebugTelemetry();
  const sprite = new Sprite({
    debugId: 'hero',
    telemetry,
    sheet: bitmapSource('sheet'),
    frames: { idle: { x: 0, y: 0, width: 16, height: 16 } },
    animations: {},
  });
  sprite.setFrame('idle');
  sprite.draw(screen(), 10, 20);
  expect(telemetry.getSnapshot({ screen: { width: 100, height: 100 } }).sprites[0]).toMatchObject({
    id: 'hero',
    frameId: 'idle',
    x: 10,
    y: 20,
    visible: true,
  });
});
```

- [ ] **Step 2: Run focused tests and verify failure**

Run:

```bash
npx vitest run src/hosanna-game/core/GameLoop.test.ts src/hosanna-game/sprite/Sprite.test.ts src/hosanna-game/tile-map/TileMapRenderer.test.ts src/hosanna-game/camera/GameCamera.test.ts
```

Expected: FAIL because telemetry options do not exist on these classes.

- [ ] **Step 3: Add optional telemetry to `GameLoop`**

Extend `GameLoopOptions`:

```ts
debugTelemetry?: Pick<GameDebugTelemetry, 'beginFrame' | 'endFrame'>;
now?: () => number;
```

In `step()`, record update/render/swap timing with `now` when provided. Use `Date.now` only as a fallback in web-only tests; for Roku compatibility, prefer injected timing.

- [ ] **Step 4: Add `GameCanvas.getDebugSnapshot()`**

Add:

```ts
getDebugSnapshot(): { width: number; height: number; bitmapId?: string; offset: { x: number; y: number }; scale: { x: number; y: number } } {
  const bitmap = this.bitmap as { id?: string; uri?: string } | undefined;
  return {
    width: this.width,
    height: this.height,
    bitmapId: bitmap?.id ?? bitmap?.uri,
    offset: this.getOffset(),
    scale: this.getScale(),
  };
}
```

- [ ] **Step 5: Add font telemetry**

Keep `createGameFont` signature source-compatible by adding optional trailing telemetry:

```ts
export function createGameFont(size: number, bold = false, italic = false, family = 'Arial', telemetry?: GameDebugTelemetry): GameFont
```

Call `telemetry?.recordFontUse({ family, size, bold, italic })` before returning.

- [ ] **Step 6: Add camera snapshot**

In `GameCamera`, add:

```ts
getDebugSnapshot(id = 'main'): GameDebugCameraSnapshot {
  return {
    id,
    x: this.x,
    y: this.y,
    viewportWidth: this.viewportWidth,
    viewportHeight: this.viewportHeight,
    scale: this.scale,
    visibleBounds: { x: this.x, y: this.y, width: this.viewportWidth, height: this.viewportHeight },
  };
}
```

- [ ] **Step 7: Add sprite debug options**

Extend `SpriteOptions` with:

```ts
debugId?: string;
debugTags?: string[];
telemetry?: GameDebugTelemetry;
```

On `draw` and `drawWithCamera`, call `telemetry.recordSprite(...)` and `telemetry.recordAnimation(...)` when `debugId` exists.

- [ ] **Step 8: Add animation snapshot**

In `src/hosanna-game/web/rendering/SpriteAnimation.ts`, add:

```ts
getDebugSnapshot(ownerId?: string): GameDebugAnimationSnapshot {
  return {
    id: ownerId ? `${ownerId}:${this.name}` : this.name,
    ownerId,
    name: this.name,
    frameIndex: this.currentFrameIndex,
    frameCount: this.frames.length,
    elapsedMs: this.elapsedMs,
    framesPerSecond: this.framesPerSecond,
    isPlaying: this.frames.length > 0 && this.framesPerSecond > 0,
  };
}
```

- [ ] **Step 9: Add tilemap telemetry option**

Extend `TileMapRendererOptions` with:

```ts
debugId?: string;
telemetry?: GameDebugTelemetry;
```

At the end of each layer render, record a tilemap snapshot with layer window, stats, tile size, scroll factor, and missing tile aggregation.

- [ ] **Step 10: Run focused tests**

Run:

```bash
npx vitest run src/hosanna-game/core/GameLoop.test.ts src/hosanna-game/sprite/Sprite.test.ts src/hosanna-game/tile-map/TileMapRenderer.test.ts src/hosanna-game/camera/GameCamera.test.ts
```

Expected: PASS.

---

## Task 4: Expose Runtime Debug Commands in Web Game

**Files:**
- Modify: `src/hosanna-game/debug/web/GameRemoteDebugClient.ts`
- Modify: `src/hosanna-game/debug/web/GameRemoteDebugClient.test.ts`
- Modify: `src/game.ts`
- Modify: `src/hosanna-game/core/types.ts`

- [ ] **Step 1: Write failing command routing tests**

In `GameRemoteDebugClient.test.ts`, add tests that simulate incoming WebSocket messages for:

```ts
RemoteDebugCommand.GetGameSceneDebug
RemoteDebugCommand.GetGameSpritesDebug
RemoteDebugCommand.GetGameTilemapsDebug
RemoteDebugCommand.GetGameFpsDebug
RemoteDebugCommand.ResetGameDebug
```

Assert that responses contain the same command id and JSON string message.

- [ ] **Step 2: Run tests and verify failure**

Run: `npx vitest run src/hosanna-game/debug/web/GameRemoteDebugClient.test.ts`

Expected: FAIL because the client does not handle new commands.

- [ ] **Step 3: Extend web debug client config**

Add:

```ts
getGameDebugSnapshot?: (filter?: GameDebugFilter) => GameDebugSnapshot;
resetGameDebug?: () => void;
setGameDebugOptions?: (options: Partial<GameDebugLimits>) => GameDebugLimits;
```

- [ ] **Step 4: Route new commands**

In `handleMessage`, handle all game debug commands by parsing `command.message` and selecting the requested section from `getGameDebugSnapshot`.

For example:

```ts
case RemoteDebugCommand.GetGameSceneDebug:
  this.send(command.command, this.config.getGameDebugSnapshot?.(this.parseFilter(command.message)), command.id);
  break;
case RemoteDebugCommand.ResetGameDebug:
  this.config.resetGameDebug?.();
  this.send(command.command, { success: true }, command.id);
  break;
```

- [ ] **Step 5: Add controller object hook**

In `src/hosanna-game/core/types.ts`, extend `GameController`:

```ts
getGameDebugObjects?(): GameDebugObjectSnapshot[];
```

Import only the type from `src/hosanna-game/debug` to avoid runtime cycles.

- [ ] **Step 6: Wire telemetry in `src/game.ts`**

Instantiate telemetry once:

```ts
const gameDebugTelemetry = new GameDebugTelemetry();
```

Pass it to `GameLoop`, include `runtimeState.controller?.getGameDebugObjects?.()` before each snapshot, and expose:

```ts
getGameDebugSnapshot: () => {
  gameDebugTelemetry.setObjects(runtimeState.controller?.getGameDebugObjects?.() ?? []);
  return gameDebugTelemetry.getSnapshot({
    screen: { width: context.screenWidth, height: context.screenHeight },
  });
}
```

Add it to `window.__HS_GAME_DEBUG__`.

- [ ] **Step 7: Run web debug client tests**

Run: `npx vitest run src/hosanna-game/debug/web/GameRemoteDebugClient.test.ts`

Expected: PASS.

---

## Task 5: Add Example Game Debug Data

**Files:**
- Modify: `src/hosanna-game-examples/diagnostics/SpriteLabController.ts`
- Modify: `src/hosanna-game-examples/diagnostics/TilemapLabController.ts`
- Modify: one real controller, preferably `src/hosanna-game-examples/hosanario/HosanarioGameController.ts`
- Test: adjacent controller tests where available

- [ ] **Step 1: Add debug object tests for one controller**

For the chosen real controller, add:

```ts
it('exposes useful game debug objects', () => {
  const controller = createControllerForTest();
  expect(controller.getGameDebugObjects?.()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: expect.any(String), type: expect.any(String) }),
    ])
  );
});
```

- [ ] **Step 2: Run focused tests and verify failure**

Run the selected controller test file with `npx vitest run`.

Expected: FAIL because `getGameDebugObjects` is not implemented.

- [ ] **Step 3: Add `getGameDebugObjects()`**

Return compact domain objects only:

```ts
getGameDebugObjects(): GameDebugObjectSnapshot[] {
  return [
    {
      id: 'player',
      type: 'player',
      tags: ['actor'],
      position: { x: this.player.x, y: this.player.y },
      bounds: { x: this.player.x, y: this.player.y, width: this.player.width, height: this.player.height },
      velocity: { x: this.player.vx, y: this.player.vy },
      state: { isGrounded: this.player.isGrounded, health: this.player.health },
    },
  ];
}
```

Use actual local property names in the target controller.

- [ ] **Step 4: Add debug ids to diagnostic sprites/tilemaps**

Where sprites or tilemap renderers are constructed, pass `debugId`, `debugTags`, and `telemetry` from the example context if available. If the current `GameExampleContext` does not expose telemetry, add optional `debugTelemetry?: GameDebugTelemetry` to `src/hosanna-game-examples/types.ts` and set it in `src/game.ts`.

- [ ] **Step 5: Run focused example tests**

Run:

```bash
npx vitest run src/hosanna-game-examples/diagnostics src/hosanna-game-examples/hosanario
```

Expected: PASS.

---

## Task 6: Add MCP Command Types and Formatters

**Files:**
- Modify: `../hosanna-tools/src/support-tools/mcp-server/types.ts`
- Create: `../hosanna-tools/src/support-tools/mcp-server/game-debug-format.ts`
- Create: `../hosanna-tools/src/support-tools/mcp-server/game-debug-format.test.ts`

- [ ] **Step 1: Write formatter tests**

```ts
import { describe, expect, it } from 'vitest';
import { formatGameSceneSummary, summarizeGameSprites } from './game-debug-format';

describe('game-debug-format', () => {
  it('summarizes scene state for agents', () => {
    expect(formatGameSceneSummary({
      frame: { number: 10, fps: 58, averageFps: 60, slowFrameCount: 1 },
      cameras: [{ id: 'main', x: 20, y: 30, scale: 2 }],
      sprites: [{ id: 'player', visible: true }],
      tilemaps: [{ layerId: 'ground', renderedTiles: 44, skippedTiles: 2 }],
      objects: [{ id: 'player', type: 'hero' }],
    })).toContain('fps');
  });

  it('limits sprite lists deterministically', () => {
    const sprites = summarizeGameSprites(
      Array.from({ length: 3 }, (_, i) => ({ id: `s${i}`, visible: true, x: i, y: 0, scaleX: 1, scaleY: 1, drawCount: i }))
      , { limit: 2 }
    );
    expect(sprites.items.map((s) => s.id)).toEqual(['s0', 's1']);
    expect(sprites.truncated).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests and verify failure**

Run: `cd ../hosanna-tools && npm test -- game-debug-format.test.ts`

Expected: FAIL because the formatter file does not exist.

- [ ] **Step 3: Mirror enum values**

Add the same game debug command enum values to `../hosanna-tools/src/support-tools/mcp-server/types.ts`.

- [ ] **Step 4: Implement formatters**

Create formatter functions for scene, sprites, animations, tilemaps, tiles, camera, fonts, FPS, and objects. Each formatter must return both:

```ts
{
  summary: string;
  items: unknown[];
  truncated: boolean;
}
```

- [ ] **Step 5: Run formatter tests**

Run: `cd ../hosanna-tools && npm test -- game-debug-format.test.ts`

Expected: PASS.

---

## Task 7: Register MCP Game Debug Tools

**Files:**
- Modify: `../hosanna-tools/src/support-tools/mcp-server/tools.ts`
- Test: existing MCP tool registration tests or new `../hosanna-tools/src/support-tools/mcp-server/game-debug-tools.test.ts`

- [ ] **Step 1: Write MCP registration tests**

Add a test that creates the MCP server with a fake `HosannaDebuggerClient`, invokes `get_game_scene`, and asserts it calls:

```ts
client.executeCommand(appId, RemoteDebugCommand.GetGameSceneDebug, expectedPayload)
```

- [ ] **Step 2: Run test and verify failure**

Run: `cd ../hosanna-tools && npm test -- game-debug-tools.test.ts`

Expected: FAIL because tools are not registered.

- [ ] **Step 3: Add shared app resolver**

Near existing app resolution helpers in `tools.ts`, add a helper that prefers `hosanna-game`:

```ts
async function resolveGameAppId(inputAppId?: string): Promise<string> {
  if (inputAppId) return inputAppId;
  const apps = await client.listApps();
  return apps.find((app) =>
    app.appId === 'hosanna-game' ||
    app.metadata?.name === 'Hosanna Game' ||
    app.metadata?.name?.toLowerCase().includes('game')
  )?.appId ?? resolveTargetAppId(undefined);
}
```

Adjust to match the real local client API.

- [ ] **Step 4: Register each MCP tool**

For each command in "MCP Command Suite", call `server.tool(...)` with:

- Clear description.
- `z.object(...)` schema with `appId` optional.
- Call to `client.executeCommand`.
- Parse JSON response through existing helper patterns.
- Return both compact text and JSON payload.

Example:

```ts
server.tool(
  'get_game_scene',
  'Inspect what the Hosanna Game engine currently has on screen: frame, camera, draw calls, sprites, tilemaps, fonts, and active objects.',
  {
    appId: z.string().optional(),
    includeDrawCalls: z.boolean().optional(),
    limit: z.number().int().positive().max(1000).optional(),
  },
  async ({ appId, ...filter }) => {
    const targetAppId = await resolveGameAppId(appId);
    const result = await executeWithRetryAndParse(targetAppId, RemoteDebugCommand.GetGameSceneDebug, filter);
    return asMcpJsonAndText(formatGameSceneSummary(result), result);
  }
);
```

- [ ] **Step 5: Add watch tool carefully**

`watch_game_debug` should be bounded:

- Default `durationMs`: 1000.
- Max `durationMs`: 10000.
- Default `intervalMs`: 250.
- Max snapshots: 50.
- If keys are supplied, send key down/up using existing key helper patterns.

- [ ] **Step 6: Run MCP tests**

Run:

```bash
cd ../hosanna-tools
npm test -- game-debug-format.test.ts game-debug-tools.test.ts
```

Expected: PASS.

---

## Task 8: Add Browser Extension Game Debug Store and Navigation

**Files:**
- Modify: `../hosanna-ui-browser-extension/src/types/store.ts`
- Modify: `../hosanna-ui-browser-extension/src/types/index.ts`
- Modify: `../hosanna-ui-browser-extension/src/store/nav-store.ts`
- Create: `../hosanna-ui-browser-extension/src/store/game-debug-store.ts`
- Test: `../hosanna-ui-browser-extension/src/store/game-debug-store.test.ts`

- [ ] **Step 1: Write store tests**

```ts
import { describe, expect, it } from 'vitest';
import { useGameDebugStore } from './game-debug-store';

describe('game-debug-store', () => {
  it('stores snapshots and selected sections', () => {
    useGameDebugStore.getState().setSelectedSection('sprites');
    useGameDebugStore.getState().setSnapshot({ runtime: 'hosanna-game', sprites: [{ id: 'player' }] } as never);
    expect(useGameDebugStore.getState().selectedSection).toBe('sprites');
    expect(useGameDebugStore.getState().snapshot?.sprites[0].id).toBe('player');
  });
});
```

- [ ] **Step 2: Run tests and verify failure**

Run: `cd ../hosanna-ui-browser-extension && npm test -- game-debug-store.test.ts`

Expected: FAIL because the store does not exist.

- [ ] **Step 3: Add `NavTab.GameDebug` and tab metadata**

In `store.ts`, add:

```ts
GameDebug = 'gameDebug',
```

In `nav-store.ts`, add `game` to `TabIcon` and:

```ts
{ id: NavTab.GameDebug, icon: 'game', title: 'Game', shortcut: 'g' },
```

- [ ] **Step 4: Add WebSocket message enum values**

Mirror the game debug remote commands in `WebSocketMessageEnum`.

- [ ] **Step 5: Implement store**

Create `game-debug-store.ts` with:

```ts
export type GameDebugSection = 'overview' | 'scene' | 'sprites' | 'animations' | 'tilemaps' | 'camera' | 'fonts' | 'fps' | 'objects';

interface GameDebugState {
  selectedSection: GameDebugSection;
  snapshot: GameDebugSnapshot | null;
  isRecording: boolean;
  error: string | null;
  setSelectedSection(section: GameDebugSection): void;
  setSnapshot(snapshot: GameDebugSnapshot): void;
  setError(error: string | null): void;
  setRecording(isRecording: boolean): void;
  clear(): void;
}
```

- [ ] **Step 6: Run store tests**

Run: `cd ../hosanna-ui-browser-extension && npm test -- game-debug-store.test.ts`

Expected: PASS.

---

## Task 9: Add Browser Extension Game Debug Page

**Files:**
- Create: `../hosanna-ui-browser-extension/src/pages/GameDebugPage.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugSummary.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugScene.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugSprites.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugTilemaps.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugTimeline.tsx`
- Create: `../hosanna-ui-browser-extension/src/features/GameDebugPanel/GameDebugFilters.tsx`
- Modify: `../hosanna-ui-browser-extension/src/App.tsx`
- Modify: `../hosanna-ui-browser-extension/src/hooks/useSocket.ts`
- Test: component tests if local setup has React Testing Library coverage

- [ ] **Step 1: Write page smoke test**

If component tests are configured, add a smoke test that renders `GameDebugPage` with a populated store and asserts visible sections: `FPS`, `Camera`, `Sprites`, `Tilemaps`, `Objects`.

- [ ] **Step 2: Create page layout**

Use existing extension styling conventions: dense two-column debugger layout, no marketing content, no nested cards. Provide:

- Top toolbar: refresh, record/watch, reset, section filter.
- Left section nav: overview, scene, sprites, animations, tilemaps, camera, fonts, fps, objects.
- Main panel: table/list for selected section.
- Right detail panel: selected item JSON/details.

- [ ] **Step 3: Add refresh behavior**

On page load and refresh button:

```ts
sendMessageToServer(WebSocketMessageEnum.GetGameSceneDebug);
```

For subsection refresh, request the specific command so large sections can be loaded on demand.

- [ ] **Step 4: Parse socket responses**

In `useSocket.ts`, add cases for game debug commands:

```ts
case WebSocketMessageEnum.GetGameSceneDebug:
case WebSocketMessageEnum.GetGameSpritesDebug:
case WebSocketMessageEnum.GetGameAnimationsDebug:
case WebSocketMessageEnum.GetGameTilemapsDebug:
case WebSocketMessageEnum.GetGameCameraDebug:
case WebSocketMessageEnum.GetGameFontsDebug:
case WebSocketMessageEnum.GetGameFpsDebug:
case WebSocketMessageEnum.GetGameObjectsDebug: {
  const response = handleParseSocketMessage(parsedData.message);
  useGameDebugStore.getState().setSnapshot(response?.data ?? response);
  break;
}
```

Match the real response wrapper shape used by the proxy.

- [ ] **Step 5: Render the page in `App.tsx`**

Add:

```tsx
case NavTab.GameDebug:
  return <GameDebugPage />;
```

- [ ] **Step 6: Run extension tests and build**

Run:

```bash
cd ../hosanna-ui-browser-extension
npm test
npm run build
```

Expected: PASS.

---

## Task 10: Add End-to-End Debug Workflow Tests

**Files:**
- Create or modify: `src/hosanna-game/debug/GameDebugE2E.test.ts`
- Modify: `../hosanna-tools/scripts/debug-mcp-command.mjs`
- Optional docs: `docs/hosanna-game-mcp-debugging.md`

- [ ] **Step 1: Add a runtime-level test**

Create a test that assembles telemetry, fake controller objects, and a fake screen, then asserts a complete snapshot includes:

- FPS.
- Camera.
- Sprite.
- Animation.
- Tilemap.
- Font.
- Object.

- [ ] **Step 2: Add manual probe examples**

In `../hosanna-tools/scripts/debug-mcp-command.mjs`, update usage comments:

```js
 *   node scripts/debug-mcp-command.mjs GetGameSceneDebug '{"includeDrawCalls":true}' hosanna-game
 *   node scripts/debug-mcp-command.mjs GetGameSpritesDebug '{"visibleOnly":true,"limit":20}' hosanna-game
 *   node scripts/debug-mcp-command.mjs GetGameTilemapsDebug '{}' hosanna-game
```

- [ ] **Step 3: Add docs**

Create `docs/hosanna-game-mcp-debugging.md` with:

- How to launch: `npm run dev`, open `http://localhost:5170/game.html?game=hosanario`.
- How to start debugger: `npx hst run:debugger` or `npx hst run:mcp`.
- Browser extension "Game" tab workflow.
- MCP command examples.
- Boundaries: no browser APIs in shared game code; no `async`/`await` in Roku-transpiled game code.

- [ ] **Step 4: Run focused validation**

Run:

```bash
npx vitest run src/hosanna-game/debug src/hosanna-game/core src/hosanna-game/sprite src/hosanna-game/tile-map src/hosanna-game/camera
cd ../hosanna-tools && npm test -- game-debug
cd ../hosanna-ui-browser-extension && npm test && npm run build
```

Expected: PASS.

---

## Task 11: Full Validation Before PR

**Files:**
- No source edits unless validation fails.

- [ ] **Step 1: Validate Hosanna UI repo**

Run from `<framework-root>`:

```bash
npm run lint
npm run build
npm test
npm run roku:build
```

Expected: all pass.

- [ ] **Step 2: Validate Hosanna Tools**

Run from `../hosanna-tools`:

```bash
npm run lint
npm test
npm run build
```

Expected: all pass.

- [ ] **Step 3: Validate Browser Extension**

Run from `../hosanna-ui-browser-extension`:

```bash
npm run lint
npm test
npm run build
```

Expected: all pass.

- [ ] **Step 4: Run BrightScript map check before PR**

After all validation passes and before committing/pushing/opening a PR, use `pr-brightscript-map-check` against the final changed TypeScript. Fix any generated BrightScript/source map issues it finds.

---

## Self-Review

**Spec coverage:** This plan covers MCP support, game engine telemetry, browser extension debugging tools, and `../hosanna-tools` MCP command wrappers. It includes fonts, sprites, animations, tilemaps, tiles, camera position/zoom, FPS, active objects, and scene renderer visibility.

**Boundary coverage:** Shared game code remains synchronous and Roku-compatible. Browser-specific work stays in `src/game.ts`, `src/hosanna-game/debug/web`, and the extension. MCP behavior stays in `../hosanna-tools`.

**Testing coverage:** Each subsystem has focused unit tests, then extension/tools builds, then full Hosanna UI lint/build/test/Roku compile and PR BrightScript map validation.
