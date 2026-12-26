import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextToSpeechManager } from './TextToSpeechManager';

describe('TextToSpeechManager debug state', () => {
  beforeEach(() => {
    vi.stubGlobal('GetGlobalAA', () => ({
      __hs_container: { hosannaDevice: { deviceInfo: { IsAudioGuideEnabled: () => true } } },
    }));
    vi.stubGlobal('CreateObject', () => ({ IsPaused: () => false }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('copies only speech fields and preserves false and zero', () => {
    const manager = new TextToSpeechManager();
    const currentItem = { text: 'Next', priority: 0, dontRepeat: false, flushPrevious: true, origin: manager };
    const state = manager.getDebugState({ currentItem });

    expect(state.currentItem).toEqual({ text: 'Next', priority: 0, dontRepeat: false, flushPrevious: true });
    expect(state.currentItem).not.toBe(currentItem);
    expect(state.hasCurrentItem).toBe(true);
    expect(manager.getDebugState().currentItem).toBeNull();
  });

  it.each([{}, { currentItem: undefined }, { currentItem: null }])('uses the empty state for %j', data => {
    const manager = new TextToSpeechManager();
    expect(manager.getDebugState(data)).toMatchObject({ currentItem: null, hasCurrentItem: false });
  });
});
