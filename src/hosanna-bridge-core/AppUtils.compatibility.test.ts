import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
import type { IAudioGuideItem } from '@hs-src/hosanna-ui/hosanna-api';
import { AsyncCommand, AsyncCommandState } from '@hs-src/hosanna-ui/async/AsyncApi';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { AppUtils as CoreAppUtils } from './AppUtils';
import { IoCContainer } from './IocContainer';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';

describe('legacy AppUtils compatibility', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shares the command constructor and pool across legacy and current helpers', () => {
    const pool = new InstancePool();
    const handleCommand = vi.fn();
    const callback = vi.fn();
    vi.spyOn(CoreAppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'instancePool') return pool;
      if (key === 'asyncCommandHandler') return { handleCommand };
      throw new Error(`Unexpected key: ${key}`);
    });

    expect(AppUtils).toBe(CoreAppUtils);
    const command = AppUtils.getAsyncCommand();
    expect(command).toBeInstanceOf(AsyncCommand);
    command.dispatch('test.load', { page: 1 }, callback);
    expect(handleCommand).toHaveBeenCalledExactlyOnceWith(command);
    expect(command.callback).toBe(callback);
    expect(command.getTaskCommand()).toEqual({
      id: command.id, scope: 'test', handler: 'load', args: { page: 1 }, taskId: 'default',
    });

    pool.release(command);
    expect(command.state).toBe(AsyncCommandState.Terminated);
    const reused = HosannaAppUtils.getAsyncCommand();
    expect(reused).toBe(command);
    expect(reused.callback).toBeUndefined();
    expect(reused.state).toBe(AsyncCommandState.Initializing);
    expect(pool.getPoolCounts()).toEqual({ asyncCommand: { free: 0, total: 1 } });
  });

  it('keeps UI-dependent helpers available through the legacy import', () => {
    const app = { id: 'app' } as unknown as BaseApp;
    const item = { text: 'Selected' } as IAudioGuideItem;
    const sayAudioItem = vi.fn();
    const addMessage = vi.fn();
    const get = vi.fn().mockReturnValue({ id: 'command' });

    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'rootView') return app;
      if (key === 'textToSpeechManager') return { sayAudioItem };
      if (key === 'systemMessageManager') return { addMessage };
      if (key === 'instancePool') return { get };
      throw new Error(`Unexpected key: ${key}`);
    });

    expect(AppUtils.getApp()).toBe(app);
    expect(AppUtils.getAsyncCommand()).toEqual({ id: 'command' });
    expect(get).toHaveBeenCalledExactlyOnceWith('asyncCommand', AsyncCommand);

    AppUtils.sayAudioGuideItem(item);
    expect(sayAudioItem).toHaveBeenCalledWith(item);

    AppUtils.sayText('Selected', 3, undefined, true);
    expect(sayAudioItem).toHaveBeenCalledWith({
      text: 'Selected',
      priority: 3,
      flushPrevious: true,
    });

    AppUtils.sendSystemMessage(SystemMessageLevel.Warn, 'Warning');
    expect(addMessage).toHaveBeenCalledWith(SystemMessageLevel.Warn, 'Warning');
  });
});

describe('AppUtils optional dependency resolution', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shares registrations and lazy construction with the installed IoC container', () => {
    const globals = {};
    vi.stubGlobal('GetGlobalAA', () => globals);
    const service = { id: 'lazy' };
    const create = vi.fn(() => service);
    const ioc = new IoCContainer([{ key: 'extension', func: create }]);

    expect(AppUtils.resolve('extension')).toBe(service);
    expect(AppUtils.resolveOptional('extension')).toBe(service);
    expect(create).toHaveBeenCalledOnce();
    AppUtils.register('extension', false);
    expect(AppUtils.resolve('extension', false)).toBe(false);
    AppUtils.register('extension', service);
    expect(ioc.resolve('extension')).toBe(service);
  });

  it.each([
    [new Error('failed'), 'failed'],
    [{ message: 'unavailable' }, 'unavailable'],
    ['missing', 'missing'],
    [undefined, 'undefined'],
    [null, 'null'],
  ])('reports a lazy lookup failure and still throws the service error for %j', (reason, expected) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const ioc = { resolve() { throw reason; } };
    vi.stubGlobal('GetGlobalAA', () => ({ __hs_container: {}, __hs_ioc: ioc }));

    expect(() => AppUtils.resolve('extension')).toThrow('Service extension not found in the container');
    expect(error).toHaveBeenCalledExactlyOnceWith('[AppUtils.resolve] IoC.resolve(extension) failed:', expected);
  });

  it('returns a registered service before consulting lazy IoC', () => {
    const service = { id: 'registered' };
    const resolveOptional = vi.fn();
    vi.stubGlobal('GetGlobalAA', () => ({
      __hs_container: { extension: service },
      __hs_ioc: { resolveOptional },
    }));

    expect(AppUtils.resolveOptional('extension')).toBe(service);
    expect(resolveOptional).not.toHaveBeenCalled();
  });

  it('resolves a lazy service when it is not registered', () => {
    const service = { id: 'lazy' };
    const resolveOptional = vi.fn().mockReturnValue(service);
    vi.stubGlobal('GetGlobalAA', () => ({
      __hs_container: {},
      __hs_ioc: { resolveOptional },
    }));

    expect(AppUtils.resolveOptional('extension')).toBe(service);
    expect(resolveOptional).toHaveBeenCalledExactlyOnceWith('extension');
  });

  it('returns undefined without logging for a missing optional service', () => {
    const resolveOptional = vi.fn().mockReturnValue(undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('GetGlobalAA', () => ({
      __hs_container: {},
      __hs_ioc: { resolveOptional },
    }));

    expect(AppUtils.resolveOptional('missing')).toBeUndefined();
    expect(resolveOptional).toHaveBeenCalledExactlyOnceWith('missing');
    expect(error).not.toHaveBeenCalled();
  });

  it.each([{}, { __hs_container: {} }])('returns undefined when optional lookup is unavailable: %j', platformGlobal => {
    vi.stubGlobal('GetGlobalAA', () => platformGlobal);

    expect(AppUtils.resolveOptional('missing')).toBeUndefined();
  });
});
