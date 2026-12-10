import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceLayoutOrientation } from '@hs-src/hosanna-bridge-core/api';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { OrientationController, UnsupportedOrientationPlatformAdapter } from './OrientationController';
import {
  IOrientationAppHost,
  IOrientationPlatformAdapter,
} from './orientation-api';

function makeAdapter(overrides: Partial<IOrientationPlatformAdapter> = {}): IOrientationPlatformAdapter {
  return {
    supportsOrientationChange: vi.fn().mockReturnValue(true),
    getCurrentState: vi.fn().mockReturnValue({
      orientation: DeviceLayoutOrientation.Portrait,
      designWidth: 393,
      designHeight: 852,
    }),
    prepareOrientationChange: vi.fn().mockReturnValue({
      orientation: DeviceLayoutOrientation.Landscape,
      designWidth: 852,
      designHeight: 393,
    }),
    applyOrientationChange: vi.fn().mockImplementation(() => new HsPromise<boolean>((resolve) => resolve(true))),
    unlockOrientation: vi.fn().mockImplementation(() => new HsPromise<void>((resolve) => resolve())),
    ...overrides,
  };
}

function makeApp(overrides: Partial<IOrientationAppHost> = {}): IOrientationAppHost {
  return {
    canChangeOrientation: vi.fn().mockReturnValue(true),
    handleOrientationWillChange: vi.fn(),
    handleOrientationDidChange: vi.fn(),
    ...overrides,
  };
}

describe('OrientationController', () => {
  beforeEach(() => {
    new IoCContainer([{ key: 'orientationPlatformAdapter', value: makeAdapter() }]);
  });
  it('keeps the unsupported adapter arity aligned with BrightScript call sites', () => {
    const adapter = new UnsupportedOrientationPlatformAdapter();

    expect(adapter.supportsOrientationChange.length).toBe(1);
    expect(adapter.applyOrientationChange.length).toBe(1);
    expect(adapter.supportsOrientationChange(DeviceLayoutOrientation.Portrait)).toBe(false);
  });

  it('runs can/will/apply/did in order', async () => {
    const calls: string[] = [];
    const adapter = makeAdapter({
      applyOrientationChange: vi.fn().mockImplementation(() => new HsPromise<boolean>((resolve) => {
        calls.push('apply');
        resolve(true);
      })),
    });
    const app = makeApp({
      canChangeOrientation: vi.fn().mockImplementation(() => {
        calls.push('can');
        return true;
      }),
      handleOrientationWillChange: vi.fn().mockImplementation(() => calls.push('will')),
      handleOrientationDidChange: vi.fn().mockImplementation(() => calls.push('did')),
    });
    const controller = new OrientationController();
    (controller as unknown as { orientationPlatformAdapter: IOrientationPlatformAdapter }).orientationPlatformAdapter = adapter;
    controller.start(app);

    await controller.requestOrientationChange(DeviceLayoutOrientation.Landscape, { source: 'web-emulation' });

    expect(calls).toEqual(['can', 'will', 'apply', 'did']);
    expect(app.handleOrientationWillChange).toHaveBeenCalledWith(expect.objectContaining({
      target: DeviceLayoutOrientation.Landscape,
      source: 'web-emulation',
      isEmulated: true,
    }));
  });

  it('rejects before mutation when the app vetoes the change', async () => {
    const adapter = makeAdapter();
    const app = makeApp({ canChangeOrientation: vi.fn().mockReturnValue(false) });
    const controller = new OrientationController();
    (controller as unknown as { orientationPlatformAdapter: IOrientationPlatformAdapter }).orientationPlatformAdapter = adapter;
    controller.start(app);

    const changed = await controller.requestOrientationChange(DeviceLayoutOrientation.Landscape);

    expect(changed).toBe(false);
    expect(adapter.applyOrientationChange).not.toHaveBeenCalled();
    expect(app.handleOrientationWillChange).not.toHaveBeenCalled();
    expect(app.handleOrientationDidChange).not.toHaveBeenCalled();
  });

  it('rejects TV and unsupported adapters', async () => {
    const adapter = makeAdapter({ supportsOrientationChange: vi.fn().mockReturnValue(false) });
    const app = makeApp();
    const controller = new OrientationController();
    (controller as unknown as { orientationPlatformAdapter: IOrientationPlatformAdapter }).orientationPlatformAdapter = adapter;
    controller.start(app);

    const changed = await controller.requestOrientationChange(DeviceLayoutOrientation.Landscape);

    expect(changed).toBe(false);
    expect(adapter.applyOrientationChange).not.toHaveBeenCalled();
  });
});
