import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { IHosannaScene } from '../hosanna-api';
import { BaseView } from '../views/lib/BaseView';
import { BaseAggregateViewView } from '../views/aggregate-views/BaseAggregateView';
import { PopupView } from '../views/controls/Popup';
import type { ViewState } from '../views/lib/view-api';
import { BaseApp } from './BaseApp';
import { NotificationCenter } from './NotificationCenter';
import { type INotification, onNotification } from './notification-api';

vi.mock('@hs-platform/PlatformAppInitializer', () => ({
  PlatformAppInitializer: class {},
}));

const serviceNames = ['nodePool', 'appConfig', 'viewManager', 'viewBuilder', 'focusManager', 'instancePool'];
const notificationName = 'bootstrap-ready';

class InspectableView extends BaseView<ViewState> {
  services() {
    return [this.nodePool, this.appConfig, this.viewManager, this.viewBuilder, this.focusManager, this.instancePool];
  }
}

class NotifyingView extends InspectableView {
  received: number[] = [];

  @onNotification(notificationName)
  handleReady(notification: INotification<number>): void {
    this.received.push(notification.data);
  }
}

class BootstrapApp extends BaseApp {
  received: number[] = [];

  // Pause after the real BaseApp constructor so a cold process can be inspected.
  override begin(): void {}

  start(): void {
    super.begin();
  }

  services() {
    return [this.nodePool, this.appConfig, this.viewManager, this.viewBuilder, this.focusManager, this.instancePool];
  }

  @onNotification(notificationName)
  handleReady(notification: INotification<number>): void {
    this.received.push(notification.data);
  }
}

function installServices(omit?: string) {
  const container = new IoCContainer([]);
  const services = serviceNames.map(name => ({ name }));
  serviceNames.forEach((name, index) => {
    if (name !== omit) container.register(name, services[index]);
  });
  const notificationCenter = new NotificationCenter();
  container.register('notificationCenter', notificationCenter);
  return { services, notificationCenter };
}

function expectServices(actual: unknown[], expected: unknown[]): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((service, index) => expect(service).toBe(expected[index]));
}

describe('BaseApp cold startup', () => {
  let previousGlobalAA: ReturnType<typeof GetGlobalAA>;

  beforeEach(() => {
    previousGlobalAA = GetGlobalAA();
    SetGlobalAA({});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    SetGlobalAA(previousGlobalAA);
  });

  it.each([true, false])('registers the image generator before shape loading with Roku=%s', async isRoku => {
    vi.stubGlobal('__ROKU__', isRoku);
    const app = new BootstrapApp({} as IHosannaScene);
    const container = new IoCContainer([]);
    const start = vi.fn();
    container.register('instancePool', { prepopulate: vi.fn() });
    container.register('asyncCommandHandler', { start });
    container.register('buildConfig', { getConfig: () => ({ default: 1 }) });

    await app.initializeAsyncServices();

    expect(start).toHaveBeenCalledWith({ default: 1, imageGenerator: 1 });
  });

  it.each([false, true])('initializes an ordinary view before returning from its constructor with Roku=%s', isRoku => {
    vi.stubGlobal('__ROKU__', isRoku);
    const initial = installServices();
    const resolve = vi.spyOn(AppUtils, 'resolve');

    const view = new NotifyingView();
    expect(resolve.mock.calls.map(([key]) => key)).toEqual([...serviceNames, 'notificationCenter']);
    expectServices(view.services(), initial.services);
    initial.notificationCenter.dispatch({ name: notificationName, data: 7 });
    expect(view.received).toEqual([7]);

    const replacement = installServices();
    resolve.mockClear();
    expectServices(view.services(), initial.services);
    expect(resolve).not.toHaveBeenCalled();
    expectServices(new InspectableView().services(), replacement.services);
  });

  it.each([false, true])('rejects an ordinary view whose required service is missing with Roku=%s', isRoku => {
    vi.stubGlobal('__ROKU__', isRoku);
    installServices('focusManager');

    expect(() => new InspectableView()).toThrow('Service focusManager not found in the container');
  });

  it.each([
    ['PopupView', () => new PopupView(), serviceNames],
    ['BaseAggregateViewView', () => new BaseAggregateViewView(), [...serviceNames, 'focusManager', 'nodePool']],
  ] as const)('initializes %s through its existing zero-argument constructor', (_name, createView, expectedResolves) => {
    const { services } = installServices();
    const resolve = vi.spyOn(AppUtils, 'resolve');

    const view = createView();

    expect(resolve.mock.calls.map(([key]) => key)).toEqual(expectedResolves);
    expect(view.nodePool).toBe(services[0]);
    expect(view.appConfig).toBe(services[1]);
    expect(view.instancePool).toBe(services[5]);
  });

  it.each([PlatformType.Web, PlatformType.Roku])(
    'creates the %s app container before resolving view services and subscribing notifications',
    platform => {
      vi.stubGlobal('__ROKU__', platform === PlatformType.Roku);
      vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(platform);
      const resolve = vi.spyOn(AppUtils, 'resolve');
      // The scene is only stored by the real constructor; scene setup is a boundary below.
      const app = new BootstrapApp({} as IHosannaScene);
      expect(resolve).not.toHaveBeenCalled();
      expect(GetGlobalAA().__hs_ioc).toBeUndefined();

      let installed: ReturnType<typeof installServices>;
      const pendingLaunch = new HsPromise<void>();
      const beforeLaunch = vi.fn(() => {
        expect(resolve.mock.calls.map(([key]) => key)).toEqual([...serviceNames, 'notificationCenter']);
        expectServices(app.services(), installed.services);
        installed.notificationCenter.dispatch({ name: notificationName, data: 11 });
        expect(app.received).toEqual([11]);
      });
      // Keep begin(), service resolution and notification dispatch real. Only
      // scene/platform setup and the unrelated asynchronous launch are bounded.
      Object.assign(app, {
        prepareScene: vi.fn(),
        observeSceneDesignResolutionChanges: vi.fn(),
        configureIoC: () => {
          expect(resolve).not.toHaveBeenCalled();
          installed = installServices();
        },
        beforeLaunch,
        resolveIOCDependencies: vi.fn(),
        addSceneLevelViews: vi.fn(),
        beginAppLaunch: vi.fn(),
        startLoop: vi.fn(),
        runAppLaunchSequence: () => pendingLaunch,
      });

      app.start();

      expect(beforeLaunch).toHaveBeenCalledOnce();
      expect(app.received).toEqual([11]);
    },
  );
});
