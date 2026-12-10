/* eslint-disable @typescript-eslint/no-explicit-any */
/* global SpeechSynthesisUtterance */
declare const _SpeechSynthesisUtterance: any;
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Minimal AppUtils + device mocks for emit
vi.mock('../../../hosanna-bridge-core/AppUtils', () => {
  const _listeners: any[] = [];
  return {
    AppUtils: {
      resolve: vi.fn().mockImplementation((key: string) => {
        if (key === 'rootView') return { onSystemEvent: vi.fn() } as any;
        if (key === 'hosannaDevice') return { deviceInfo: { _isAudioGuideEnabled: false } } as any;
        if (key === 'developerUtils') return { getFlag: vi.fn().mockReturnValue(1.0) } as any;
        return {};
      }),
    }
  };
});
vi.mock('@hs-src/hosanna-ui/lib/HosannaAppUtils', () => ({
  HosannaAppUtils: {
    getApp: () => ({ onSystemEvent: vi.fn() }),
  },
}));

import { WebRoAudioGuide } from './WebRoAudioGuide';

describe('WebRoAudioGuide', () => {
  let guide: WebRoAudioGuide;
  let speakSpy: any;
  let cancelSpy: any;

  beforeEach(() => {
    SetGlobalAA({
      __hs_container: {
        rootView: { onSystemEvent: vi.fn() },
        hosannaDevice: { deviceInfo: { _isAudioGuideEnabled: false } },
        developerUtils: { getFlag: vi.fn().mockReturnValue(1.0) },
      },
      __hs_pre_init_commands: [],
    });

    // mock speech synthesis API
    (globalThis as any).window = (globalThis as any).window || {};
    const synth = {
      speak: vi.fn(),
      cancel: vi.fn(),
      speaking: false,
    };
    (globalThis as any).window.speechSynthesis = synth as any;
    speakSpy = synth.speak;
    cancelSpy = synth.cancel;

    // mock SpeechSynthesisUtterance constructor
    (globalThis as any).SpeechSynthesisUtterance = function (this: any, text: string) {
      this.text = text;
    } as any;

    // mock DOM for popup handlers if needed
    (globalThis as any).document = (globalThis as any).document || {
      getElementById: vi.fn().mockReturnValue({ style: {}, innerText: '' })
    };

    guide = new WebRoAudioGuide();
    // Satisfy @inject developerUtils without IoC
    (guide as any).developerUtils = { getFlag: vi.fn().mockReturnValue(1.0) };
  });

  it('Say queues utterance and returns id', () => {
    const id = guide.Say('hello', false, false);
    expect(typeof id).toBe('number');
    expect(speakSpy).toHaveBeenCalled();
  });

  it('Say respects dontRepeat', () => {
    const first = guide.Say('repeat-me', false, false);
    expect(first).toBeGreaterThan(0);
    const second = guide.Say('repeat-me', false, true);
    expect(second).toBe(-1);
  });

  it('Flush cancels speech and clears pending', () => {
    guide.Say('x', false, false);
    guide.Flush();
    expect(cancelSpy).toHaveBeenCalled();
  });

  it('Silence returns duration when speaking', () => {
    (globalThis as any).window.speechSynthesis.speaking = true;
    const dur = guide.Silence(250);
    expect(dur).toBe(250);
  });
});
