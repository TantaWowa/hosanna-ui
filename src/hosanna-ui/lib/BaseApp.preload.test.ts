import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseApp } from './BaseApp';

class TestReusable {}

function preloadInstancePool() {
  const app = Object.create(BaseApp.prototype) as BaseApp;
  return BaseApp.prototype.preloadInstancePool.call(app);
}

describe('BaseApp preloadInstancePool', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preloads configured cell fragments before instance pools', async () => {
    const createViewFragmentsWithStyleKey = vi.fn();
    const prepopulate = vi.fn();

    vi.spyOn(AppUtils, 'resolve').mockImplementation(((key: string) => {
      if (key === 'instancePool') {
        return { prepopulate };
      }
      if (key === 'viewFragmentProvider') {
        return { createViewFragmentsWithStyleKey };
      }
      if (key === 'performanceSettings') {
        return {
          forceHDGraphics: false,
          animationsEnabled: true,
          cellPoolSettings: [
            { styleKey: 'cells.titlecard', clazz: TestReusable, count: 7 },
          ],
          instancePoolSettings: [
            { styleKey: 'ListRow', clazz: TestReusable, count: 1 },
          ],
        };
      }
      return undefined;
    }) as typeof AppUtils.resolve);

    await preloadInstancePool();

    expect(createViewFragmentsWithStyleKey).toHaveBeenCalledWith('cells.titlecard', 7);
    expect(prepopulate).toHaveBeenCalledWith('ListRow', TestReusable, 1);
  });
});


describe('BaseApp required fragment preload', () => {
  let previousGlobalAA: ReturnType<typeof GetGlobalAA>;
  let providerInstances: RecordingProvider[];
  let createdFragments: number;
  let order: string[];
  let prepopulate: ReturnType<typeof vi.fn>;

  class RecordingProvider {
    createViewFragmentsWithStyleKey = vi.fn((styleKey: string, count: number) => {
      order.push(styleKey);
      createdFragments += count;
    });

    constructor() {
      providerInstances.push(this);
    }
  }

  function configure(cellPoolSettings: { styleKey: string; count: number }[], hasProvider = true) {
    const container = new IoCContainer(hasProvider
      ? [{ key: 'viewFragmentProvider', clazz: RecordingProvider }]
      : []);
    container.register('instancePool', { prepopulate });
    container.register('performanceSettings', {
      cellPoolSettings: cellPoolSettings.map(item => ({ ...item, clazz: TestReusable })),
      instancePoolSettings: [{ styleKey: 'ListRow', clazz: TestReusable, count: 1 }],
    });
    return container;
  }

  beforeEach(() => {
    previousGlobalAA = GetGlobalAA();
    SetGlobalAA({});
    providerInstances = [];
    createdFragments = 0;
    order = [];
    prepopulate = vi.fn(() => order.push('ListRow'));
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    SetGlobalAA(previousGlobalAA);
  });

  it('realizes the registered lazy provider and preloads the configured counts before controllers', async () => {
    configure([{ styleKey: 'cells.titlecard', count: 7 }, { styleKey: 'cells.banner', count: 1 }]);
    expect(AppUtils.resolve('viewFragmentProvider', false)).toBeUndefined();

    await preloadInstancePool();

    expect(providerInstances).toHaveLength(1);
    expect(createdFragments).toBe(8);
    expect(providerInstances[0].createViewFragmentsWithStyleKey.mock.calls).toEqual([
      ['cells.titlecard', 7], ['cells.banner', 1],
    ]);
    expect(order).toEqual(['cells.titlecard', 'cells.banner', 'ListRow']);
    expect(prepopulate).toHaveBeenCalledWith('ListRow', TestReusable, 1);
  });

  it('uses the existing provider without constructing a replacement', async () => {
    const container = configure([{ styleKey: 'cells.titlecard', count: 7 }]);
    const existingProvider = container.resolve<RecordingProvider>('viewFragmentProvider');

    await preloadInstancePool();

    expect(providerInstances).toEqual([existingProvider]);
    expect(existingProvider.createViewFragmentsWithStyleKey).toHaveBeenCalledExactlyOnceWith('cells.titlecard', 7);
  });

  it('does not realize a provider for an empty cell preload list', async () => {
    configure([]);

    await preloadInstancePool();

    expect(providerInstances).toHaveLength(0);
    expect(AppUtils.resolve('viewFragmentProvider', false)).toBeUndefined();
    expect(prepopulate).toHaveBeenCalledExactlyOnceWith('ListRow', TestReusable, 1);
  });

  it.each([PlatformType.Web, PlatformType.Roku])(
    'reports a preload error when the required provider is missing on %s', async platform => {
      vi.mocked(AppUtils.getPlatform).mockReturnValue(platform);
      const reportError = vi.spyOn(console, 'error').mockImplementation(() => {});
      configure([{ styleKey: 'cells.titlecard', count: 7 }], false);

      await preloadInstancePool();

      expect(reportError).toHaveBeenCalledWith(
        '[BaseApp] Error during instance pool preload:',
        expect.objectContaining({ message: expect.stringContaining('Service viewFragmentProvider not found') }),
      );
      expect(createdFragments).toBe(0);
      expect(prepopulate).not.toHaveBeenCalled();
    },
  );

  it.each([PlatformType.Web, PlatformType.Roku])(
    'realizes the required lazy provider on %s', async platform => {
      vi.mocked(AppUtils.getPlatform).mockReturnValue(platform);
      configure([{ styleKey: 'cells.titlecard', count: 7 }]);

      await preloadInstancePool();

      expect(providerInstances).toHaveLength(1);
      expect(providerInstances[0].createViewFragmentsWithStyleKey).toHaveBeenCalledExactlyOnceWith('cells.titlecard', 7);
      expect(prepopulate).toHaveBeenCalledExactlyOnceWith('ListRow', TestReusable, 1);
    },
  );

  it.each([PlatformType.Web, PlatformType.Roku])(
    'preserves preloading with an existing provider on %s', async platform => {
      vi.mocked(AppUtils.getPlatform).mockReturnValue(platform);
      const container = configure([{ styleKey: 'cells.titlecard', count: 7 }]);
      const existingProvider = container.resolve<RecordingProvider>('viewFragmentProvider');

      await preloadInstancePool();

      expect(providerInstances).toEqual([existingProvider]);
      expect(existingProvider.createViewFragmentsWithStyleKey).toHaveBeenCalledExactlyOnceWith('cells.titlecard', 7);
      expect(prepopulate).toHaveBeenCalledExactlyOnceWith('ListRow', TestReusable, 1);
    },
  );

  it('creates 36 fragments when zero-count startup settings precede the final configured preload', async () => {
    const cells = ['titlecard', 'regular', 'poster', 'top-10', 'portrait', 'banner'];
    const container = configure(cells.map(style => ({ styleKey: `cells.${style}`, count: 0 })));
    await preloadInstancePool();
    expect(createdFragments).toBe(0);

    container.register('performanceSettings', {
      cellPoolSettings: cells.map(style => ({ styleKey: `cells.${style}`, count: style === 'banner' ? 1 : 7 })),
      instancePoolSettings: [],
    });
    await preloadInstancePool();

    expect(providerInstances).toHaveLength(1);
    expect(createdFragments).toBe(36);
    expect(providerInstances[0].createViewFragmentsWithStyleKey).toHaveBeenCalledTimes(12);
  });

  it('continues later styles and controller preloading after one fragment style fails', async () => {
    const container = configure([{ styleKey: 'cells.titlecard', count: 7 }, { styleKey: 'cells.banner', count: 1 }]);
    const provider = container.resolve<RecordingProvider>('viewFragmentProvider');
    provider.createViewFragmentsWithStyleKey.mockImplementationOnce(() => { throw new Error('missing style'); });

    await preloadInstancePool();

    expect(provider.createViewFragmentsWithStyleKey).toHaveBeenNthCalledWith(2, 'cells.banner', 1);
    expect(createdFragments).toBe(1);
    expect(prepopulate).toHaveBeenCalledExactlyOnceWith('ListRow', TestReusable, 1);
  });
});
