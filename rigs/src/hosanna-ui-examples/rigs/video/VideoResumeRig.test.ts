/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Expression } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import {
  VIDEO_RESUME_POSITION_SECONDS,
  VIDEO_RESUME_PROGRESS_WIDTH,
  VideoResumeRigView,
  resolveVideoResumeProgressWidth,
} from './VideoResumeRig';

function flatten(structs: any[]): any[] {
  return structs.flatMap((struct) => [struct, ...flatten(struct._children ?? [])]);
}

describe('VideoResumeRig', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.stubGlobal('CreateObject', vi.fn(() => ({})));
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          expression: Expression.TV,
          resolutionInfo: { width: 1920, height: 1080 },
        },
        developerUtils: { getFlag: vi.fn() },
        instancePool: {
          get: vi.fn((_key: string, ctor: new () => unknown) => new ctor()),
          release: vi.fn(),
          getClassDefaults: vi.fn(() => ({})),
        },
        notificationCenter: {
          subscribe: vi.fn(),
          unsubscribe: vi.fn(),
          dispatch: vi.fn(),
        },
        focusManager: {
          setFocus: vi.fn(),
          focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('uses one identified fill rectangle for the full-to-zero reset', () => {
    const rig = new VideoResumeRigView() as any;
    let fill = flatten(rig.getViews()).find((struct) => struct.state?.id === 'videoResumeProgressFill');
    expect(fill?.state.width).toBe(VIDEO_RESUME_PROGRESS_WIDTH);

    rig.resumeSameSource();
    fill = flatten(rig.getViews()).find((struct) => struct.state?.id === 'videoResumeProgressFill');

    expect(fill?.state.width).toBe(0);
    expect(rig.contentNode).toEqual(expect.objectContaining({
      playStart: VIDEO_RESUME_POSITION_SECONDS,
    }));
  });

  it('shows partial progress only after a valid resumed timeline arrives', () => {
    expect(resolveVideoResumeProgressWidth(60, 600, true)).toBe(0);
    expect(resolveVideoResumeProgressWidth(60, 0, false)).toBe(0);
    expect(resolveVideoResumeProgressWidth(60, 600, false)).toBe(156);
    expect(resolveVideoResumeProgressWidth(700, 600, false)).toBe(VIDEO_RESUME_PROGRESS_WIDTH);
  });
});
