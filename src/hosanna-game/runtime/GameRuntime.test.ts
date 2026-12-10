import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameInput } from '../core/GameInput';
import type { GameController, GameScreen } from '../core/types';
import { GameRuntime } from './GameRuntime';
import { GameCollisionManager } from '../collision/GameCollisionManager';

function screen(): GameScreen & { SwapBuffers(): void } {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(),
    DrawScaledObject: vi.fn(),
    DrawRotatedObject: vi.fn(),
    DrawText: vi.fn(),
    DrawRect: vi.fn(),
    SwapBuffers: vi.fn(),
  } as unknown as GameScreen & { SwapBuffers(): void };
}

function inputManager(inputs: GameInput[]) {
  return {
    _tick: vi.fn(),
    drainInputs: vi.fn().mockReturnValue(inputs),
  };
}

function controller(): GameController {
  return {
    update: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn(),
  };
}

describe('GameRuntime', () => {
  afterEach(() => {
    GameCollisionManager.resetDebugRegistryForTests();
    vi.unstubAllGlobals();
  });

  it('ticks services, updates active controller, renders, and presents one frame', () => {
    const gameScreen = screen();
    const inputs = [new GameInput({ buttonCode: 6, press: true })];
    const manager = inputManager(inputs);
    const systemService = { _tick: vi.fn() };
    const timerService = { _tick: vi.fn() };
    const audioManager = { _tick: vi.fn(), clear: vi.fn() };
    const activeController = controller();

    const runtime = new GameRuntime({ screen: gameScreen, inputManager: manager, systemService, timerService, audioManager });
    runtime.setController(activeController);
    const didPresentFrame = runtime.tick(16);

    expect(didPresentFrame).toBe(true);
    expect(systemService._tick).toHaveBeenCalledWith(16);
    expect(timerService._tick).toHaveBeenCalledWith(16);
    expect(audioManager._tick).toHaveBeenCalledWith(16);
    expect(manager._tick).toHaveBeenCalledWith(16);
    expect(manager.drainInputs).toHaveBeenCalled();
    expect(activeController.update).toHaveBeenCalledWith(16, inputs);
    expect(activeController.render).toHaveBeenCalledWith(gameScreen);
    expect(gameScreen.SwapBuffers).toHaveBeenCalled();
  });

  it('disposes the previous controller when replacing it', () => {
    const first = controller();
    const second = controller();
    const runtime = new GameRuntime({ screen: screen(), inputManager: inputManager([]) });

    runtime.setController(first);
    runtime.setController(second);

    expect(first.dispose).toHaveBeenCalled();
    expect(second.dispose).not.toHaveBeenCalled();
    expect(runtime.getController()).toBe(second);
  });

  it('clears the active controller without throwing', () => {
    const gameScreen = screen();
    const activeController = controller();
    const runtime = new GameRuntime({ screen: gameScreen, inputManager: inputManager([]) });

    runtime.setController(activeController);
    runtime.setController(undefined);
    runtime.tick(20);

    expect(activeController.dispose).toHaveBeenCalled();
    expect(activeController.update).not.toHaveBeenCalled();
    expect(activeController.render).not.toHaveBeenCalled();
    expect(gameScreen.SwapBuffers).toHaveBeenCalled();
    expect(runtime.getController()).toBeUndefined();
  });

  it('does not render a controller that was replaced during update', () => {
    const gameScreen = screen();
    const manager = inputManager([]);
    const runtime = new GameRuntime({ screen: gameScreen, inputManager: manager });
    const first = controller();
    const second = controller();
    vi.mocked(first.update).mockImplementation(() => {
      runtime.setController(second);
    });

    runtime.setController(first);
    runtime.tick(33);

    expect(first.update).toHaveBeenCalled();
    expect(first.render).not.toHaveBeenCalled();
    expect(second.update).not.toHaveBeenCalled();
    expect(second.render).toHaveBeenCalledWith(gameScreen);
  });

  it('lets a platform input hook handle inputs before controller update', () => {
    const gameScreen = screen();
    const inputs = [new GameInput({ buttonCode: 0, press: true })];
    const manager = inputManager(inputs);
    const activeController = controller();
    const handleInputs = vi.fn().mockReturnValue(true);
    const runtime = new GameRuntime({ screen: gameScreen, inputManager: manager, handleInputs });

    runtime.setController(activeController);
    runtime.tick(12);

    expect(handleInputs).toHaveBeenCalledWith(12, inputs);
    expect(activeController.update).not.toHaveBeenCalled();
    expect(activeController.render).toHaveBeenCalledWith(gameScreen);
    expect(gameScreen.SwapBuffers).toHaveBeenCalled();
  });

  it('lets a platform input hook be registered after construction', () => {
    const gameScreen = screen();
    const inputs = [new GameInput({ buttonCode: 0, press: true })];
    const manager = inputManager(inputs);
    const activeController = controller();
    const handleInputs = vi.fn().mockReturnValue(true);
    const runtime = new GameRuntime({ screen: gameScreen, inputManager: manager });

    runtime.setController(activeController);
    runtime.setInputHandler(handleInputs);
    runtime.tick(12);

    expect(handleInputs).toHaveBeenCalledWith(12, inputs);
    expect(activeController.update).not.toHaveBeenCalled();
    expect(activeController.render).toHaveBeenCalledWith(gameScreen);
    expect(gameScreen.SwapBuffers).toHaveBeenCalled();
  });

  it('uses a screen present hook before falling back to SwapBuffers', () => {
    const gameScreen = {
      ...screen(),
      Present: vi.fn(),
    };
    const runtime = new GameRuntime({ screen: gameScreen, inputManager: inputManager([]) });

    runtime.tick(16);

    expect(gameScreen.Present).toHaveBeenCalled();
    expect(gameScreen.SwapBuffers).not.toHaveBeenCalled();
  });

  it('presents a Roku frame without probing browser-only screen methods', () => {
    vi.stubGlobal('__ROKU__', true);
    const gameScreen = screen();
    Object.defineProperty(gameScreen, 'Present', {
      get: () => { throw new Error('Native roScreen does not expose a Present member'); },
    });
    const activeController = controller();
    const runtime = new GameRuntime({ screen: gameScreen, inputManager: inputManager([]) });
    runtime.setController(activeController);

    expect(runtime.tick(16)).toBe(true);

    expect(activeController.render).toHaveBeenCalledOnce();
    expect(vi.mocked(activeController.render).mock.calls[0][0]).toBe(gameScreen);
    expect(gameScreen.SwapBuffers).toHaveBeenCalledOnce();
    expect(vi.mocked(activeController.render).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(gameScreen.SwapBuffers).mock.invocationCallOrder[0]);
    expect(runtime.getPerformanceStats().frameCount).toBe(1);
  });

  it('toggles collision debug rendering with the options button before presenting', () => {
    const gameScreen = screen();
    const activeController = controller();
    const runtime = new GameRuntime({
      screen: gameScreen,
      inputManager: inputManager([new GameInput({ buttonCode: 10, press: true })]),
    });
    runtime.setController(activeController);

    runtime.tick(16);

    expect(GameCollisionManager.isDebugRenderingEnabled()).toBe(true);
    expect(activeController.update).not.toHaveBeenCalled();
    expect(activeController.render).toHaveBeenCalledWith(gameScreen);
    expect(gameScreen.SwapBuffers).toHaveBeenCalled();
  });

  it('accumulates performance stats for MCP game debug snapshots', () => {
    const gameScreen = screen();
    const activeController = controller();
    const runtime = new GameRuntime({
      screen: gameScreen,
      inputManager: inputManager([]),
      now: (() => {
        const values = [0, 2, 9, 12];
        return () => values.shift() ?? 12;
      })(),
    });
    runtime.setController(activeController);

    runtime.tick(16);

    expect(runtime.getPerformanceStats()).toMatchObject({
      fps: 0,
      frameCount: 1,
      targetFps: 60,
      lastFrameMs: 16,
      lastUpdateMs: 2,
      lastRenderMs: 7,
      lastPresentMs: 3,
    });
  });

  it('reuses one stats object and publishes allocation-free frame pacing windows', () => {
    let timingCall = 0;
    let frameBaseMs = 0;
    const runtime = new GameRuntime({
      screen: screen(),
      inputManager: inputManager([]),
      now: () => {
        const phase = timingCall % 4;
        timingCall++;
        if (phase === 0) return frameBaseMs;
        if (phase === 1) return frameBaseMs + 2;
        if (phase === 2) return frameBaseMs + 5;
        frameBaseMs += 9;
        return frameBaseMs;
      },
    });
    runtime.setController(controller());
    const retainedStats = runtime.getPerformanceStats();

    for (let i = 0; i < 50; i++) runtime.tick(5);
    for (let i = 0; i < 45; i++) runtime.tick(10);
    for (let i = 0; i < 4; i++) runtime.tick(50);
    runtime.tick(100);

    const stats = runtime.getPerformanceStats();
    expect(stats).toBe(retainedStats);
    expect(stats).toMatchObject({
      fps: 100,
      frameCount: 0,
      windowFrameCount: 100,
      windowElapsedMs: 1000,
      frameDeltaP50Ms: 5,
      frameDeltaP95Ms: 10,
      frameDeltaP99Ms: 50,
      frameDeltaMaxMs: 100,
      overBudgetFrameCount: 5,
      missedFrameBudgetCount: 13,
      slowFrameCount: 5,
      consecutiveSlowFrameCount: 4,
      maxConsecutiveSlowFrames: 5,
      shortFrameCount: 95,
      longFrameCount: 5,
      bunchedFrameCount: 1,
      shortLongFrameCount: 1,
      averageUpdateMs: 2,
      maxUpdateMs: 2,
      averageRenderMs: 3,
      maxRenderMs: 3,
      averagePresentMs: 4,
      maxPresentMs: 4,
    });
  });

  it('skips controller update and render until the 30fps frame budget is reached', () => {
    const gameScreen = screen();
    const activeController = controller();
    const manager = inputManager([]);
    const systemService = { _tick: vi.fn() };
    const timerService = { _tick: vi.fn() };
    const audioManager = { _tick: vi.fn(), clear: vi.fn() };
    const runtime = new GameRuntime({ screen: gameScreen, inputManager: manager, systemService, timerService, audioManager });
    runtime.setController(activeController);
    runtime.setTargetFps(30);

    expect(runtime.tick(16)).toBe(false);
    expect(runtime.tick(16)).toBe(false);
    expect(runtime.tick(2)).toBe(true);

    expect(systemService._tick).toHaveBeenNthCalledWith(1, 16);
    expect(systemService._tick).toHaveBeenNthCalledWith(2, 16);
    expect(systemService._tick).toHaveBeenNthCalledWith(3, 2);
    expect(timerService._tick).toHaveBeenNthCalledWith(1, 16);
    expect(timerService._tick).toHaveBeenNthCalledWith(2, 16);
    expect(timerService._tick).toHaveBeenNthCalledWith(3, 2);
    expect(audioManager._tick).toHaveBeenNthCalledWith(1, 16);
    expect(audioManager._tick).toHaveBeenNthCalledWith(2, 16);
    expect(audioManager._tick).toHaveBeenNthCalledWith(3, 2);
    expect(manager._tick).toHaveBeenCalledTimes(1);
    expect(manager._tick).toHaveBeenCalledWith(34);
    expect(activeController.update).toHaveBeenCalledTimes(1);
    expect(activeController.update).toHaveBeenCalledWith(34, []);
    expect(activeController.render).toHaveBeenCalledTimes(1);
    expect(gameScreen.SwapBuffers).toHaveBeenCalledTimes(1);
  });

  it('uses the next tick immediately after changing back to 60fps', () => {
    const gameScreen = screen();
    const activeController = controller();
    const runtime = new GameRuntime({ screen: gameScreen, inputManager: inputManager([]) });
    runtime.setController(activeController);
    runtime.setTargetFps(30);

    runtime.tick(16);
    runtime.setTargetFps(60);
    runtime.tick(16);

    expect(activeController.update).toHaveBeenCalledTimes(1);
    expect(activeController.update).toHaveBeenCalledWith(16, []);
  });
});
