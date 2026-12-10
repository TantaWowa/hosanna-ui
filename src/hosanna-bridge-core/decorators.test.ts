import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from './AppUtils';
import { inject } from './decorators';

describe('inject', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('caches resolved services per instance instead of per decorated class', () => {
    const appTimerService = { scope: 'app' };
    const taskTimerService = { scope: 'task' };
    let currentTimerService = appTimerService;
    const resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key !== 'timerService') {
        throw new Error(`Unexpected service key ${key}`);
      }
      return currentTimerService;
    });

    class UsesTimerService {
      @inject('timerService') timerService!: unknown;
    }

    const appScopeInstance = new UsesTimerService();
    expect(appScopeInstance.timerService).toBe(appTimerService);

    currentTimerService = taskTimerService;
    const taskScopeInstance = new UsesTimerService();
    expect(taskScopeInstance.timerService).toBe(taskTimerService);
    expect(appScopeInstance.timerService).toBe(appTimerService);
    expect(resolveSpy).toHaveBeenCalledTimes(2);
  });

  it('resolves @inject eagerly during construction in Vitest and throws when a service is missing', () => {
    const services: Record<string, unknown> = {
      defaultService: { name: 'default' },
      customKey: { name: 'custom' },
      eagerDefault: { name: 'eagerDefault' },
      eagerCustom: { name: 'eagerCustom' },
    };
    const resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (!(key in services)) {
        throw new Error(`Service ${key} not found`);
      }
      return services[key];
    });

    class Consumer {
      @inject() defaultService!: unknown;
      @inject('customKey') customField!: unknown;
      @inject({ eager: true }) eagerDefault!: unknown;
      @inject('eagerCustom', { eager: true }) eagerCustomField!: unknown;
    }

    const instance = new Consumer();
    expect(resolveSpy).toHaveBeenCalledTimes(4);
    expect(resolveSpy).toHaveBeenNthCalledWith(1, 'defaultService');
    expect(resolveSpy).toHaveBeenNthCalledWith(2, 'customKey');
    expect(resolveSpy).toHaveBeenNthCalledWith(3, 'eagerDefault');
    expect(resolveSpy).toHaveBeenNthCalledWith(4, 'eagerCustom');

    const originalDefault = services.defaultService;
    services.defaultService = { name: 'swapped' };
    expect(instance.defaultService).toBe(originalDefault);
    expect(instance.customField).toBe(services.customKey);
    expect(instance.eagerDefault).toBe(services.eagerDefault);
    expect(instance.eagerCustomField).toBe(services.eagerCustom);

    const manual = { name: 'manual' };
    instance.customField = manual;
    expect(instance.customField).toBe(manual);

    class MissingConsumer {
      @inject('missingService') missing!: unknown;
    }
    expect(() => new MissingConsumer()).toThrow('Service missingService not found');
  });

  it('runtime inject decorator resolves lazily per instance and allows assignment before first read', () => {
    const services: Record<string, unknown> = {
      lazyDefault: { name: 'default' },
      customKey: { name: 'custom' },
      preAssigned: { name: 'neverResolved' },
    };
    const resolveSpy = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => services[key]);

    class LazyConsumer {
      lazyDefault!: unknown;
      customField!: unknown;
      preAssigned!: unknown;
    }
    inject({ eager: false })(LazyConsumer.prototype, 'lazyDefault');
    inject('customKey', { eager: false })(LazyConsumer.prototype, 'customField');
    inject()(LazyConsumer.prototype, 'preAssigned');

    const instance = new LazyConsumer();
    expect(resolveSpy).not.toHaveBeenCalled();

    const manual = { name: 'manual' };
    instance.preAssigned = manual;

    expect(instance.lazyDefault).toBe(services.lazyDefault);
    expect(instance.customField).toBe(services.customKey);
    expect(instance.preAssigned).toBe(manual);
    expect(resolveSpy).toHaveBeenCalledTimes(2);
    expect(resolveSpy).toHaveBeenNthCalledWith(1, 'lazyDefault');
    expect(resolveSpy).toHaveBeenNthCalledWith(2, 'customKey');
  });
});
