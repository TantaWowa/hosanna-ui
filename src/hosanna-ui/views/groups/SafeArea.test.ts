/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { prepareUITestEnv } from '../../lib/test-utils';
import { SafeAreaEdge, SafeAreaInsetType, SafeAreaView } from './SafeArea';

const DEVICE = {
  screenInfo: {
    safeAreaInsets: { top: 44, right: 10, bottom: 34, left: 8 },
    interactionInsets: { top: 52, right: 18, bottom: 40, left: 16 },
  },
};

function createSafeArea(): SafeAreaView {
  const view = new SafeAreaView();
  (view as any).safeAreaDevice = DEVICE;
  return view;
}

describe('SafeAreaView', () => {
  beforeAll(() => {
    addWebGlobals();
    prepareUITestEnv({
      __hs_container: {
        viewManager: { invalidateViewLayout: vi.fn() },
        hosannaDevice: DEVICE,
        notificationCenter: {
          subscribe: vi.fn(),
          unsubscribe: vi.fn(),
        },
      },
      __hs_ioc: { resolve: vi.fn().mockReturnValue(undefined) },
    });
  });

  it('defaults to conservative interaction insets on every edge', () => {
    expect(createSafeArea().getEffectiveInsets()).toEqual({
      top: 52,
      right: 18,
      bottom: 40,
      left: 16,
    });
  });

  it('can protect selected drawing-safe edges only', () => {
    const view = createSafeArea();
    view.insetType = SafeAreaInsetType.Drawing;
    view.edges = [SafeAreaEdge.Top, SafeAreaEdge.Bottom];

    expect(view.getEffectiveInsets()).toEqual({
      top: 44,
      right: 0,
      bottom: 34,
      left: 0,
    });
  });

  it('does not apply an edge twice when SafeArea views are nested', () => {
    const outer = createSafeArea();
    outer.edges = [SafeAreaEdge.Top, SafeAreaEdge.Left];
    const inner = createSafeArea();
    (inner as any).parent = outer;

    expect(inner.getEffectiveInsets()).toEqual({
      top: 0,
      right: 18,
      bottom: 40,
      left: 0,
    });
  });

  it('applies the remaining interaction inset after a drawing-safe ancestor', () => {
    const outer = createSafeArea();
    outer.insetType = SafeAreaInsetType.Drawing;
    const inner = createSafeArea();
    (inner as any).parent = outer;

    expect(inner.getEffectiveInsets()).toEqual({
      top: 8,
      right: 8,
      bottom: 6,
      left: 8,
    });
  });
});
