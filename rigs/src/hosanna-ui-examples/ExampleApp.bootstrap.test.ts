import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { ExampleApp } from './ExampleApp';

const beforePlatformLaunch = vi.fn();

vi.mock('@hs-platform/PlatformAppInitializer', () => ({
  PlatformAppInitializer: class {
    beforePlatformLaunch(app: unknown): void {
      beforePlatformLaunch(app);
    }
  },
}));

vi.mock('@hs-generated-async/AsyncManager-generated-map', () => ({
  __hosanna_integrateGeneratedInfo: vi.fn(),
}));

describe('ExampleApp native bootstrap', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    beforePlatformLaunch.mockClear();
  });

  it('runs the base platform initializer before launch', () => {
    const app = Object.create(ExampleApp.prototype) as InstanceType<typeof ExampleApp>;

    (app as unknown as { beforeLaunch: () => void }).beforeLaunch();

    expect(beforePlatformLaunch).toHaveBeenCalledWith(app);
  });

  it('does not auto-launch a rig for a plain app launch', () => {
    const app = Object.create(ExampleApp.prototype) as InstanceType<typeof ExampleApp>;

    (app as unknown as { beforeLaunch: () => void }).beforeLaunch();

    expect((app as unknown as { launchArgs: Record<string, unknown> }).launchArgs.defaultSpringboardRig).toBeUndefined();
  });

  it('preserves an explicit default springboard rig launch arg', () => {
    const app = Object.create(ExampleApp.prototype) as InstanceType<typeof ExampleApp> & {
      launchArgs: Record<string, unknown>;
    };
    app.launchArgs = { defaultSpringboardRig: 'CollectionViewStickyRowsRig' };

    (app as unknown as { beforeLaunch: () => void }).beforeLaunch();

    expect(app.launchArgs.defaultSpringboardRig).toBe('CollectionViewStickyRowsRig');
  });

  it('opens an exact rendering-certification rig through the test event', () => {
    const openRigForRenderingCertification = vi.fn().mockReturnValue(true);
    const app = Object.create(ExampleApp.prototype) as InstanceType<typeof ExampleApp> & {
      getNavController: () => { currentView: { openRigForRenderingCertification: typeof openRigForRenderingCertification } };
    };
    app.getNavController = () => ({
      currentView: { openRigForRenderingCertification },
    });

    const result = app.onSystemEvent({
      type: 'hsRenderingCertificationOpenRig' as never,
      data: { rig: 'Rendering Text' },
    });

    expect(result).toBe(true);
    expect(openRigForRenderingCertification).toHaveBeenCalledWith('Rendering Text');
  });

  it('uses the compiled Roku app config for a plain Roku launch', () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Roku);
    const app = Object.create(ExampleApp.prototype) as InstanceType<typeof ExampleApp>;

    (app as unknown as { beforeLaunch: () => void }).beforeLaunch();

    expect((app as unknown as { launchArgs: Record<string, unknown> }).launchArgs.appConfig).toBe('roku');
  });

  it('preserves an explicit Roku app config override', () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Roku);
    const app = Object.create(ExampleApp.prototype) as InstanceType<typeof ExampleApp> & {
      launchArgs: Record<string, unknown>;
    };
    app.launchArgs = { appConfig: 'custom' };

    (app as unknown as { beforeLaunch: () => void }).beforeLaunch();

    expect(app.launchArgs.appConfig).toBe('custom');
  });
});
