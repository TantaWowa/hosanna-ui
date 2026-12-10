import { afterEach, describe, expect, it, vi } from 'vitest';
import { SystemEventType } from '../hosanna-api';
import { sendSystemEventToRenderThread } from './async-utils';

describe('system event transport', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [false, false, 'callFunc'],
    [true, false, 'callFunc'],
    [true, true, 'setField'],
  ] as const)('routes Roku=%s Main=%s through %s', (roku, mainThread, method) => {
    const scene = { callFunc: vi.fn(), setField: vi.fn() };
    const event = { type: SystemEventType.Unknown, data: {} };
    vi.stubGlobal('__ROKU__', roku);
    vi.stubGlobal('__ROKU_RENDER_LOOP_MAIN_THREAD__', mainThread);
    vi.stubGlobal('GetGlobalAA', () => ({ top: { getScene: () => scene } }));

    sendSystemEventToRenderThread(event);

    if (method === 'setField') {
      expect(scene.setField).toHaveBeenCalledWith('systemEvent', event);
      expect(scene.callFunc).not.toHaveBeenCalled();
    } else {
      expect(scene.callFunc).toHaveBeenCalledWith('hs_onSystemEvent', event);
      expect(scene.setField).not.toHaveBeenCalled();
    }
  });
});
