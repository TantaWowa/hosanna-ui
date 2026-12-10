import type { GameInputAdapterManager } from '../input';
import type { GameInput } from '../core/GameInput';
import type { DisposableGameController, GameController, GameScreen } from '../core/types';
import { GameCollisionManager } from '../collision/GameCollisionManager';

type GameRuntimeInputManager = Pick<GameInputAdapterManager, '_tick' | 'drainInputs'>;

interface GameRuntimeOptions {
  screen: GameScreen & { SwapBuffers(): void };
  inputManager: GameRuntimeInputManager;
  systemService?: { _tick(deltaMs: number): void };
  timerService?: { _tick(deltaMs: number): void };
  audioManager?: { _tick(deltaMs: number): void; clear(): void };
  handleInputs?: (deltaMs: number, inputs: GameInput[]) => boolean;
  now?: () => number;
}

export interface GameRuntimePerformanceStats {
  fps: number;
  frameCount: number;
  targetFps: 30 | 60;
  targetFrameMs: number;
  windowFrameCount: number;
  windowElapsedMs: number;
  lastFrameMs: number;
  lastUpdateMs: number;
  lastRenderMs: number;
  lastPresentMs: number;
  frameDeltaP50Ms: number;
  frameDeltaP95Ms: number;
  frameDeltaP99Ms: number;
  frameDeltaMaxMs: number;
  overBudgetFrameCount: number;
  missedFrameBudgetCount: number;
  slowFrameCount: number;
  consecutiveSlowFrameCount: number;
  maxConsecutiveSlowFrames: number;
  shortFrameCount: number;
  longFrameCount: number;
  bunchedFrameCount: number;
  shortLongFrameCount: number;
  averageUpdateMs: number;
  maxUpdateMs: number;
  averageRenderMs: number;
  maxRenderMs: number;
  averagePresentMs: number;
  maxPresentMs: number;
}

const PERFORMANCE_WINDOW_MS = 1000;
const FRAME_DELTA_HISTOGRAM_BUCKETS = 256;
const OVER_BUDGET_FRAME_RATIO = 1.05;
const SLOW_FRAME_RATIO = 1.25;
const SHORT_FRAME_RATIO = 0.75;
const FRAME_CLASS_SHORT = -1;
const FRAME_CLASS_NORMAL = 0;
const FRAME_CLASS_LONG = 1;

export class GameRuntime {
  private controller?: GameController;
  private frameCount = 0;
  private fpsElapsedMs = 0;
  private targetFps: 30 | 60 = 60;
  private throttledElapsedMs = 0;
  private readonly frameDeltaHistogram: number[] = [];
  private readonly touchedFrameDeltaBuckets: number[] = [];
  private touchedFrameDeltaBucketCount = 0;
  private frameDeltaMaxMs = 0;
  private overBudgetFrameCount = 0;
  private missedFrameBudgetCount = 0;
  private slowFrameCount = 0;
  private consecutiveSlowFrameCount = 0;
  private maxConsecutiveSlowFrames = 0;
  private currentSlowFrameStreak = 0;
  private shortFrameCount = 0;
  private longFrameCount = 0;
  private bunchedFrameCount = 0;
  private shortLongFrameCount = 0;
  private previousFrameClass = FRAME_CLASS_NORMAL;
  private totalUpdateMs = 0;
  private maxUpdateMs = 0;
  private totalRenderMs = 0;
  private maxRenderMs = 0;
  private totalPresentMs = 0;
  private maxPresentMs = 0;
  private readonly performanceStats: GameRuntimePerformanceStats = {
    fps: 0,
    frameCount: 0,
    targetFps: 60,
    targetFrameMs: 1000 / 60,
    windowFrameCount: 0,
    windowElapsedMs: 0,
    lastFrameMs: 0,
    lastUpdateMs: 0,
    lastRenderMs: 0,
    lastPresentMs: 0,
    frameDeltaP50Ms: 0,
    frameDeltaP95Ms: 0,
    frameDeltaP99Ms: 0,
    frameDeltaMaxMs: 0,
    overBudgetFrameCount: 0,
    missedFrameBudgetCount: 0,
    slowFrameCount: 0,
    consecutiveSlowFrameCount: 0,
    maxConsecutiveSlowFrames: 0,
    shortFrameCount: 0,
    longFrameCount: 0,
    bunchedFrameCount: 0,
    shortLongFrameCount: 0,
    averageUpdateMs: 0,
    maxUpdateMs: 0,
    averageRenderMs: 0,
    maxRenderMs: 0,
    averagePresentMs: 0,
    maxPresentMs: 0,
  };

  constructor(private readonly options: GameRuntimeOptions) {
    if (__TELEMETRY__) {
      for (let i = 0; i < FRAME_DELTA_HISTOGRAM_BUCKETS; i++) {
        this.frameDeltaHistogram.push(0);
        this.touchedFrameDeltaBuckets.push(0);
      }
    }
  }

  setController(controller?: GameController): void {
    const previous = this.controller;
    this.controller = controller;
    if (previous) {
      try {
        // DIRECT call via the DisposableGameController shape. Member-value probes
        // (`previous.dispose`, `?.()`) do not see transpiled class methods on
        // device, so the old optional guard never ran dispose and every
        // game<->menu cycle leaked its bitmap set (texture pool measured at 256
        // bytes free after three cycles). Controllers without dispose throw here
        // and are intentionally tolerated.
        (previous as DisposableGameController).dispose();
      } catch (_error) {
        // Controller without dispose — nothing to tear down.
      }
    }
  }

  getController(): GameController | undefined {
    return this.controller;
  }

  getPerformanceStats(): GameRuntimePerformanceStats {
    return this.performanceStats;
  }

  setInputHandler(handleInputs?: (deltaMs: number, inputs: GameInput[]) => boolean): void {
    this.options.handleInputs = handleInputs;
  }

  setAudioManager(audioManager?: { _tick(deltaMs: number): void; clear(): void }): void {
    this.options.audioManager = audioManager;
  }

  setTargetFps(fps: 30 | 60): void {
    this.targetFps = fps === 30 ? 30 : 60;
    this.throttledElapsedMs = 0;
    this.performanceStats.targetFps = this.targetFps;
    this.performanceStats.targetFrameMs = 1000 / this.targetFps;
    this.performanceStats.fps = 0;
    if (__TELEMETRY__) {
      this.clearPublishedPerformanceWindow();
      this.resetPerformanceWindow();
    }
  }

  tick(deltaMs: number): boolean {
    this.tickServices(deltaMs);
    const frameDeltaMs = this.consumeFrameDelta(deltaMs);
    if (frameDeltaMs <= 0) {
      return false;
    }
    let frameStartMs = 0;
    if (__TELEMETRY__) frameStartMs = this.now();
    this.options.inputManager._tick(frameDeltaMs);
    const inputs = this.options.inputManager.drainInputs();
    let isInputHandled = this.handleRuntimeInputs(inputs);
    const handleInputs = this.options.handleInputs;
    if (!isInputHandled && handleInputs) {
      isInputHandled = handleInputs(frameDeltaMs, inputs);
    }
    const controllerBeforeUpdate = this.controller;
    if (controllerBeforeUpdate && !isInputHandled) {
      controllerBeforeUpdate.update(frameDeltaMs, inputs);
    }
    let updateEndMs = 0;
    if (__TELEMETRY__) updateEndMs = this.now();
    const controllerBeforeRender = this.controller;
    if (controllerBeforeRender) {
      controllerBeforeRender.render(this.options.screen);
    }
    let renderEndMs = 0;
    if (__TELEMETRY__) renderEndMs = this.now();
    if (__DEV__) {
      if (!controllerBeforeRender?.isCollisionDebugRenderingHandled?.()) {
        GameCollisionManager.renderDebugColliders(this.options.screen);
      }
    }
    if (!__ROKU__) {
      // Present is a browser hook; probing it on native roScreen raises an error.
      if (this.options.screen.Present) {
        this.options.screen.Present();
        if (__TELEMETRY__) {
          this.updatePerformanceStats(frameDeltaMs, frameStartMs, updateEndMs, renderEndMs, this.now());
        }
        return true;
      }
    }
    this.options.screen.SwapBuffers();
    if (__TELEMETRY__) {
      this.updatePerformanceStats(frameDeltaMs, frameStartMs, updateEndMs, renderEndMs, this.now());
    }
    return true;
  }

  private tickServices(deltaMs: number): void {
    const systemService = this.options.systemService;
    if (systemService) {
      systemService._tick(deltaMs);
    }
    const timerService = this.options.timerService;
    if (timerService) {
      timerService._tick(deltaMs);
    }
    const audioManager = this.options.audioManager;
    if (audioManager) {
      audioManager._tick(deltaMs);
    }
  }

  private consumeFrameDelta(deltaMs: number): number {
    if (this.targetFps === 60) {
      return deltaMs;
    }
    this.throttledElapsedMs += deltaMs;
    if (this.throttledElapsedMs < 1000 / 30) {
      return 0;
    }
    const frameDeltaMs = this.throttledElapsedMs;
    this.throttledElapsedMs = 0;
    return frameDeltaMs;
  }

  private handleRuntimeInputs(inputs: GameInput[]): boolean {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (__DEV__) {
        if (input.isButton('options') && !input.release && !input.held) {
          GameCollisionManager.toggleDebugRendering();
          return true;
        }
      }
    }
    return false;
  }

  private now(): number {
    if (this.options.now) {
      return this.options.now();
    }
    return Date.now();
  }

  private updatePerformanceStats(deltaMs: number, frameStartMs: number, updateEndMs: number, renderEndMs: number, presentEndMs: number): void {
    let updateMs = updateEndMs - frameStartMs;
    if (updateMs < 0) updateMs = 0;
    let renderMs = renderEndMs - updateEndMs;
    if (renderMs < 0) renderMs = 0;
    let presentMs = presentEndMs - renderEndMs;
    if (presentMs < 0) presentMs = 0;

    this.frameCount++;
    this.fpsElapsedMs += deltaMs;
    const stats = this.performanceStats;
    stats.frameCount = this.frameCount;
    stats.lastFrameMs = deltaMs;
    stats.lastUpdateMs = updateMs;
    stats.lastRenderMs = renderMs;
    stats.lastPresentMs = presentMs;

    this.recordFrameDelta(deltaMs);
    this.totalUpdateMs += updateMs;
    if (updateMs > this.maxUpdateMs) this.maxUpdateMs = updateMs;
    this.totalRenderMs += renderMs;
    if (renderMs > this.maxRenderMs) this.maxRenderMs = renderMs;
    this.totalPresentMs += presentMs;
    if (presentMs > this.maxPresentMs) this.maxPresentMs = presentMs;

    if (this.fpsElapsedMs >= PERFORMANCE_WINDOW_MS) {
      this.publishPerformanceWindow();
      this.resetPerformanceWindow();
    }
  }

  /** @hotPath - scalar counters + one retained histogram bucket; never allocates. */
  private recordFrameDelta(deltaMs: number): void {
    let bucket = Math.floor(deltaMs + 0.5);
    if (bucket < 0) bucket = 0;
    if (bucket >= FRAME_DELTA_HISTOGRAM_BUCKETS) bucket = FRAME_DELTA_HISTOGRAM_BUCKETS - 1;
    if (this.frameDeltaHistogram[bucket] === 0) {
      this.touchedFrameDeltaBuckets[this.touchedFrameDeltaBucketCount] = bucket;
      this.touchedFrameDeltaBucketCount++;
    }
    this.frameDeltaHistogram[bucket]++;
    if (deltaMs > this.frameDeltaMaxMs) this.frameDeltaMaxMs = deltaMs;

    const targetFrameMs = 1000 / this.targetFps;
    if (deltaMs > targetFrameMs * OVER_BUDGET_FRAME_RATIO) {
      this.overBudgetFrameCount++;
    }
    const frameBudgets = Math.floor(deltaMs / targetFrameMs + 0.5);
    if (frameBudgets > 1) {
      this.missedFrameBudgetCount += frameBudgets - 1;
    }

    let frameClass = FRAME_CLASS_NORMAL;
    const isSlow = deltaMs > targetFrameMs * SLOW_FRAME_RATIO;
    if (deltaMs < targetFrameMs * SHORT_FRAME_RATIO) {
      frameClass = FRAME_CLASS_SHORT;
      this.shortFrameCount++;
    } else if (isSlow) {
      frameClass = FRAME_CLASS_LONG;
      this.longFrameCount++;
    }
    if (isSlow) {
      this.slowFrameCount++;
      this.currentSlowFrameStreak++;
      if (this.currentSlowFrameStreak > 1) this.consecutiveSlowFrameCount++;
      if (this.currentSlowFrameStreak > this.maxConsecutiveSlowFrames) {
        this.maxConsecutiveSlowFrames = this.currentSlowFrameStreak;
      }
    } else {
      this.currentSlowFrameStreak = 0;
    }
    if (this.previousFrameClass === FRAME_CLASS_SHORT && frameClass === FRAME_CLASS_LONG) {
      this.shortLongFrameCount++;
      this.bunchedFrameCount++;
    } else if (this.previousFrameClass === FRAME_CLASS_LONG && frameClass === FRAME_CLASS_SHORT) {
      this.bunchedFrameCount++;
    }
    this.previousFrameClass = frameClass;
  }

  private publishPerformanceWindow(): void {
    const stats = this.performanceStats;
    const count = this.frameCount;
    stats.fps = count > 0 ? Math.floor(count * 1000 / this.fpsElapsedMs) : 0;
    stats.windowFrameCount = count;
    stats.windowElapsedMs = this.fpsElapsedMs;
    stats.frameDeltaP50Ms = this.getFrameDeltaPercentile(50, count);
    stats.frameDeltaP95Ms = this.getFrameDeltaPercentile(95, count);
    stats.frameDeltaP99Ms = this.getFrameDeltaPercentile(99, count);
    stats.frameDeltaMaxMs = this.frameDeltaMaxMs;
    stats.overBudgetFrameCount = this.overBudgetFrameCount;
    stats.missedFrameBudgetCount = this.missedFrameBudgetCount;
    stats.slowFrameCount = this.slowFrameCount;
    stats.consecutiveSlowFrameCount = this.consecutiveSlowFrameCount;
    stats.maxConsecutiveSlowFrames = this.maxConsecutiveSlowFrames;
    stats.shortFrameCount = this.shortFrameCount;
    stats.longFrameCount = this.longFrameCount;
    stats.bunchedFrameCount = this.bunchedFrameCount;
    stats.shortLongFrameCount = this.shortLongFrameCount;
    stats.averageUpdateMs = count > 0 ? this.totalUpdateMs / count : 0;
    stats.maxUpdateMs = this.maxUpdateMs;
    stats.averageRenderMs = count > 0 ? this.totalRenderMs / count : 0;
    stats.maxRenderMs = this.maxRenderMs;
    stats.averagePresentMs = count > 0 ? this.totalPresentMs / count : 0;
    stats.maxPresentMs = this.maxPresentMs;
  }

  private getFrameDeltaPercentile(percentile: number, count: number): number {
    if (count <= 0) return 0;
    const rank = Math.ceil(count * percentile / 100);
    let seen = 0;
    for (let i = 0; i < this.frameDeltaHistogram.length; i++) {
      seen += this.frameDeltaHistogram[i];
      if (seen >= rank) return i;
    }
    return FRAME_DELTA_HISTOGRAM_BUCKETS - 1;
  }

  private resetPerformanceWindow(): void {
    this.frameCount = 0;
    this.fpsElapsedMs = 0;
    this.performanceStats.frameCount = 0;
    for (let i = 0; i < this.touchedFrameDeltaBucketCount; i++) {
      this.frameDeltaHistogram[this.touchedFrameDeltaBuckets[i]] = 0;
    }
    this.touchedFrameDeltaBucketCount = 0;
    this.frameDeltaMaxMs = 0;
    this.overBudgetFrameCount = 0;
    this.missedFrameBudgetCount = 0;
    this.slowFrameCount = 0;
    this.consecutiveSlowFrameCount = 0;
    this.maxConsecutiveSlowFrames = 0;
    this.currentSlowFrameStreak = 0;
    this.shortFrameCount = 0;
    this.longFrameCount = 0;
    this.bunchedFrameCount = 0;
    this.shortLongFrameCount = 0;
    this.previousFrameClass = FRAME_CLASS_NORMAL;
    this.totalUpdateMs = 0;
    this.maxUpdateMs = 0;
    this.totalRenderMs = 0;
    this.maxRenderMs = 0;
    this.totalPresentMs = 0;
    this.maxPresentMs = 0;
  }

  private clearPublishedPerformanceWindow(): void {
    const stats = this.performanceStats;
    stats.windowFrameCount = 0;
    stats.windowElapsedMs = 0;
    stats.frameDeltaP50Ms = 0;
    stats.frameDeltaP95Ms = 0;
    stats.frameDeltaP99Ms = 0;
    stats.frameDeltaMaxMs = 0;
    stats.overBudgetFrameCount = 0;
    stats.missedFrameBudgetCount = 0;
    stats.slowFrameCount = 0;
    stats.consecutiveSlowFrameCount = 0;
    stats.maxConsecutiveSlowFrames = 0;
    stats.shortFrameCount = 0;
    stats.longFrameCount = 0;
    stats.bunchedFrameCount = 0;
    stats.shortLongFrameCount = 0;
    stats.averageUpdateMs = 0;
    stats.maxUpdateMs = 0;
    stats.averageRenderMs = 0;
    stats.maxRenderMs = 0;
    stats.averagePresentMs = 0;
    stats.maxPresentMs = 0;
  }
}
