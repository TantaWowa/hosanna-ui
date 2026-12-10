import { describe, expect, it } from 'vitest';
import { IHosannaScreenInfo } from '@hs-src/hosanna-bridge-core/api';
import {
  copyHosannaScreenInfo,
  createDefaultHosannaScreenInfo,
} from './HosannaDeviceLayoutInfo';

type ScreenInfoMutation = (screenInfo: IHosannaScreenInfo) => void;

const CHANGED_SCREEN_INFO_FIELDS: Array<[string, ScreenInfoMutation]> = [
  ['viewportWidth', (screenInfo) => { screenInfo.viewportWidth = 1280; }],
  ['viewportHeight', (screenInfo) => { screenInfo.viewportHeight = 720; }],
  ['screenWidth', (screenInfo) => { screenInfo.screenWidth = 3840; }],
  ['screenHeight', (screenInfo) => { screenInfo.screenHeight = 2160; }],
  ['devicePixelRatio', (screenInfo) => { screenInfo.devicePixelRatio = 2; }],
  ['safeAreaInsets.top', (screenInfo) => { screenInfo.safeAreaInsets.top = 1; }],
  ['safeAreaInsets.right', (screenInfo) => { screenInfo.safeAreaInsets.right = 2; }],
  ['safeAreaInsets.bottom', (screenInfo) => { screenInfo.safeAreaInsets.bottom = 3; }],
  ['safeAreaInsets.left', (screenInfo) => { screenInfo.safeAreaInsets.left = 4; }],
  ['interactionInsets.top', (screenInfo) => { screenInfo.interactionInsets!.top = 5; }],
  ['interactionInsets.right', (screenInfo) => { screenInfo.interactionInsets!.right = 6; }],
  ['interactionInsets.bottom', (screenInfo) => { screenInfo.interactionInsets!.bottom = 7; }],
  ['interactionInsets.left', (screenInfo) => { screenInfo.interactionInsets!.left = 8; }],
];

function cloneScreenInfo(screenInfo: IHosannaScreenInfo): IHosannaScreenInfo {
  return {
    ...screenInfo,
    safeAreaInsets: { ...screenInfo.safeAreaInsets },
    interactionInsets: screenInfo.interactionInsets
      ? { ...screenInfo.interactionInsets }
      : undefined,
  };
}

describe('copyHosannaScreenInfo', () => {
  it.each(CHANGED_SCREEN_INFO_FIELDS)(
    'reports and copies a changed %s',
    (_field, mutate) => {
      const target = createDefaultHosannaScreenInfo();
      const source = cloneScreenInfo(target);
      mutate(source);

      expect(copyHosannaScreenInfo(target, source)).toBe(true);
      expect(target).toEqual(source);
      expect(copyHosannaScreenInfo(target, source)).toBe(false);
    }
  );

  it('ignores an absent source', () => {
    const target = createDefaultHosannaScreenInfo();
    const before = cloneScreenInfo(target);

    expect(copyHosannaScreenInfo(target, undefined)).toBe(false);
    expect(target).toEqual(before);
  });

  it('reports creation of absent target interaction insets', () => {
    const target = createDefaultHosannaScreenInfo();
    const source = cloneScreenInfo(target);
    target.interactionInsets = undefined;

    expect(copyHosannaScreenInfo(target, source)).toBe(true);
    expect(target.interactionInsets).toEqual(source.interactionInsets);
    expect(copyHosannaScreenInfo(target, source)).toBe(false);
  });
});
