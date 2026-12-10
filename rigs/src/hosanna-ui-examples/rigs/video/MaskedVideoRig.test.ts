/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Expression } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { MaskedVideoRigView, resolveMaskedVideoRigGeometry } from './MaskedVideoRig';

function flatten(structs: any[]): any[] {
  return structs.flatMap((struct) => [struct, ...flatten(struct._children ?? [])]);
}

describe('MaskedVideoRig', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it('center-crops a landscape native player into the portrait viewport', () => {
    const viewportWidth = 563;
    const viewportHeight = 1000;
    const sourceAspectRatio = 16 / 9;
    const videoWidth = viewportHeight * sourceAspectRatio;
    const cropX = (videoWidth - viewportWidth) / 2;

    expect(resolveMaskedVideoRigGeometry(viewportWidth, viewportHeight, sourceAspectRatio)).toEqual({
      videoWidth,
      videoHeight: viewportHeight,
      cropX,
      clippingRect: [cropX, 0, viewportWidth, viewportHeight],
    });
  });

  it('puts the clipping contract on the real VideoPlayer instead of an ancestor mask', () => {
    const viewportWidth = 563;
    const viewportX = Math.round((1920 - viewportWidth) / 2);
    const geometry = resolveMaskedVideoRigGeometry();
    const views = flatten((new MaskedVideoRigView() as any).getViews());
    const videoPlayer = views.find((struct) => struct.state?.id === 'maskedVideoPlayer');

    expect(videoPlayer?.__viewClassName).toBe('VideoPlayerView');
    expect(videoPlayer?.state).toEqual(expect.objectContaining({
      width: geometry.videoWidth,
      height: geometry.videoHeight,
      translation: [viewportX - geometry.cropX, 40],
      clippingRect: geometry.clippingRect,
    }));
    expect(views.some((struct) => struct.__viewClassName === 'MaskView')).toBe(false);
  });
});
