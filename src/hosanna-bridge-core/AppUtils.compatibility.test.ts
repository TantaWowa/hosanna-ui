import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
import type { IAudioGuideItem } from '@hs-src/hosanna-ui/hosanna-api';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';

describe('legacy AppUtils compatibility', () => {
  afterEach(() => {
    vi.restoreAllMocks();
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
