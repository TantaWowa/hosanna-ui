import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformAppInitializer } from '@hs-platform/PlatformAppInitializer';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { BaseApp } from './BaseApp';
vi.mock('@hs-platform/PlatformAppInitializer', () => ({
  PlatformAppInitializer: class {
    afterPlatformLaunch(): void { return undefined; }
  },
}));

const completionOrder = [
  'connectRemoteDebugClient',
  'onLaunch',
  'registerInputAdapters',
  'startOrientationController',
  'startKeyboardInsetsService',
  'afterPlatformLaunch',
];

describe('BaseApp launch completion', () => {
  let previousGlobalAA: ReturnType<typeof GetGlobalAA>;
  let now: number;

  beforeEach(() => {
    previousGlobalAA = GetGlobalAA();
    SetGlobalAA({});
    now = 0;
    const container = new IoCContainer([]);
    container.register('systemService', { now: () => now });
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('hs_native_roku', () => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    SetGlobalAA(previousGlobalAA);
  });

  function makeApp(
    launchSequence: HsPromise<void>,
    platform = PlatformType.Roku,
    onHook?: (hook: string) => void,
  ) {
    vi.stubGlobal('__ROKU__', platform === PlatformType.Roku);
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(platform);
    const calls: string[] = [];
    const timerService = new TimerService();
    // Roku lowers the public setTimeout API to TimerService.setTimeout.
    vi.stubGlobal('setTimeout', (callback: () => void, delay?: number) => timerService.setTimeout(callback, delay));
    const app = Object.create(BaseApp.prototype) as BaseApp;
    const recordHook = (hook: string) => {
      calls.push(hook);
      onHook?.(hook);
    };

    // Keep the launch orchestration, promises, and timer dispatch real. Scene
    // construction and platform services are environmental boundaries here.
    Object.assign(app, {
      timerService,
      prepareScene: vi.fn(),
      observeSceneDesignResolutionChanges: vi.fn(),
      configureIoC: vi.fn(),
      assignBaseIOCServices: vi.fn(),
      beforeLaunch: vi.fn(),
      resolveIOCDependencies: vi.fn(),
      addSceneLevelViews: vi.fn(),
      beginAppLaunch: vi.fn(),
      startLoop: vi.fn(),
      runAppLaunchSequence: () => launchSequence,
      connectRemoteDebugClient: () => { recordHook('connectRemoteDebugClient'); },
      onLaunch: () => { recordHook('onLaunch'); },
      registerInputAdapters: () => { recordHook('registerInputAdapters'); },
      startOrientationController: () => { recordHook('startOrientationController'); },
      startKeyboardInsetsService: () => { recordHook('startKeyboardInsetsService'); },
    });
    vi.spyOn(PlatformAppInitializer.prototype, 'afterPlatformLaunch').mockImplementation(() => {
      recordHook('afterPlatformLaunch');
    });

    return {
      app,
      calls,
      timerService,
      tick: () => {
        now += 1;
        timerService._tick(1);
      },
    };
  }

  it('unwinds a pending rejection and recovery chain before completing Roku launch once', () => {
    const response = new HsPromise<void>();
    const failure = new Error('Refresh request was unauthorized');
    const recover = vi.fn(() => undefined);
    let launchSequence = response.catch(recover);
    // Returning already-settled promises also exercises synchronous adoption,
    // as well as propagation through the handlers attached while HTTP is pending.
    for (let index = 0; index < 24; index += 1) {
      launchSequence = launchSequence.then(() => HsPromise.resolve<void>());
    }
    let settlingResponse = false;
    const launchDuringSettlement: boolean[] = [];
    const fixture = makeApp(launchSequence, PlatformType.Roku, hook => {
      if (hook === 'onLaunch') launchDuringSettlement.push(settlingResponse);
    });

    fixture.app.begin();
    expect(fixture.calls).toEqual([]);
    settlingResponse = true;
    response.reject(failure);
    settlingResponse = false;

    expect(recover).toHaveBeenCalledExactlyOnceWith(failure);
    expect(fixture.calls).toEqual([]);
    fixture.tick();
    expect(launchDuringSettlement).toEqual([false]);
    expect(fixture.calls).toEqual(completionOrder);

    response.reject(failure);
    fixture.tick();
    expect(fixture.calls).toEqual(completionOrder);
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each(['pending', 'fulfilled'] as const)('defers a %s Roku launch sequence until a timer tick', state => {
    const launchSequence = new HsPromise<void>();
    if (state === 'fulfilled') launchSequence.resolve();
    const fixture = makeApp(launchSequence);

    fixture.app.begin();
    expect(fixture.calls).toEqual([]);
    if (state === 'pending') launchSequence.resolve();
    expect(fixture.calls).toEqual([]);
    fixture.tick();
    expect(fixture.calls).toEqual(completionOrder);
    fixture.tick();
    expect(fixture.calls).toEqual(completionOrder);
  });

  it('reports a rejected launch sequence without scheduling completion hooks', () => {
    const launchSequence = new HsPromise<void>();
    const failure = new Error('Launch configuration failed');
    const fixture = makeApp(launchSequence);
    const schedule = vi.spyOn(fixture.timerService, 'setTimeout');

    fixture.app.begin();
    launchSequence.reject(failure);
    fixture.tick();

    expect(schedule).not.toHaveBeenCalled();
    expect(fixture.calls).toEqual([]);
    expect(console.error).toHaveBeenCalledWith('App launch sequence error:', failure);
    expect(console.error).toHaveBeenCalledWith('App launch sequence error message:', failure.message);
    expect(console.error).toHaveBeenCalledWith('App launch sequence error stack:', failure.stack);
  });

  it('keeps non-Error rejections and logs fallback launch details', () => {
    const sequence = new HsPromise<void>();
    const fixture = makeApp(sequence);
    fixture.app.begin();
    sequence.reject('offline');
    fixture.tick();
    expect(fixture.calls).toEqual([]);
    expect(console.error).toHaveBeenCalledWith('App launch sequence error:', 'offline');
    expect(console.error).toHaveBeenCalledWith('App launch sequence error message:', '(no message)');
    expect(console.error).toHaveBeenCalledWith('App launch sequence error stack:', '(no stack)');
  });

  it.each(['connectRemoteDebugClient', 'onLaunch', 'afterPlatformLaunch'])(
    'routes a scheduled %s exception through the existing error handler',
    failedHook => {
      const failure = new Error(`${failedHook} failed`);
      const fixture = makeApp(HsPromise.resolve<void>(), PlatformType.Roku, hook => {
        if (hook === failedHook) throw failure;
      });

      fixture.app.begin();
      expect(fixture.calls).toEqual([]);
      expect(console.error).not.toHaveBeenCalled();
      expect(() => fixture.tick()).not.toThrow();

      const completedHooks = completionOrder.slice(0, completionOrder.indexOf(failedHook) + 1);
      expect(fixture.calls).toEqual(completedHooks);
      expect(console.error).toHaveBeenCalledWith('App launch sequence error:', failure);
      fixture.tick();
      expect(fixture.calls).toEqual(completedHooks);
    },
  );

  it.each([PlatformType.Web])(
    'preserves synchronous launch completion on %s',
    platform => {
      const launchSequence = new HsPromise<void>();
      const fixture = makeApp(launchSequence, platform);
      const schedule = vi.spyOn(fixture.timerService, 'setTimeout');

      fixture.app.begin();
      expect(fixture.calls).toEqual([]);
      launchSequence.resolve();

      expect(fixture.calls).toEqual(completionOrder);
      expect(schedule).not.toHaveBeenCalled();
      fixture.tick();
      expect(fixture.calls).toEqual(completionOrder);
      expect(console.error).not.toHaveBeenCalled();
    },
  );
});
