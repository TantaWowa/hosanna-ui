/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { SGHorizontalAlignment, SGVerticalAlignment, type ISGNGroup, type ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';

import type { BaseView } from '../lib/BaseView';
import type { ViewState } from '../lib/view-api';

import { GroupView } from './Group';
import { GridGroupView } from './GridGroup';
import { HGroupView } from './HGroup';
import { VGroupView } from './VGroup';

type MockView = Partial<BaseView<ViewState>> & {
  width?: number;
  height?: number;
  calculatedWidth: number;
  calculatedHeight: number;
  calculatedX: number;
  calculatedY: number;
  includeInLayout: boolean;
  layoutAt: (x: number, y: number, _pw: number, _ph: number) => void;
  renderer?: ISGNGroup | ISGNRectangle;
  canReceiveFocus?: boolean;
  visible?: boolean;
  translation?: [number, number];
  getBoundsInApp?: () => { x: number; y: number; width: number; height: number };
};

function makeMockChild(width = 100, height = 50, translation: [number, number] = [0, 0]): MockView {
  return {
    width,
    height,
    calculatedWidth: width,
    calculatedHeight: height,
    calculatedX: 0,
    calculatedY: 0,
    includeInLayout: true,
    canReceiveFocus: true,
    visible: true,
    translation,
    getBoundsInApp: () => ({ x: 0, y: 0, width, height }),
    layoutAt(x: number, y: number) {
      this.calculatedX = x;
      this.calculatedY = y;
    },
  };
}

function makeChildren(count: number): MockView[] {
  return Array.from({ length: count }, () => makeMockChild());
}

describe('hosanna-ui sanity: group layouts', () => {
  beforeAll(() => {
    addWebGlobals();
    (AppUtils.instance as unknown as { __hs_global: { __hs_container: Record<string, unknown> } }).__hs_global = {
      __hs_container: {
        nodePool: {},
        appConfig: {},
        viewManager: {},
        viewBuilder: {},
        focusManager: {},
        instancePool: {},
      },
    };
  });

  it('sanity: Group measures translated children', () => {
    const group = new GroupView();
    const children = [makeMockChild(100, 50, [25, 10]), makeMockChild(120, 60, [180, 90])];
    group.children = children as unknown as BaseView<ViewState>[];

    group.measure();
    group.layoutChildren();

    expect(group.calculatedWidth).toBe(300);
    expect(group.calculatedHeight).toBe(150);
    expect(children[1].calculatedX).toBe(180);
    expect(children[1].calculatedY).toBe(90);
  });

  it('sanity: HGroup applies spacing and vertical alignment', () => {
    const hgroup = new HGroupView();
    hgroup.itemSpacing = 15;
    hgroup.height = 200;
    hgroup.vertAlignment = SGVerticalAlignment.Center;
    hgroup.children = makeChildren(3) as unknown as BaseView<ViewState>[];
    hgroup.includeInLayout = true;

    hgroup.measure();
    hgroup.layoutChildren();

    const children = hgroup.children as unknown as MockView[];
    expect(hgroup.calculatedWidth).toBe(330);
    expect(children[0].calculatedX).toBe(0);
    expect(children[1].calculatedX).toBe(115);
    expect(children[2].calculatedX).toBe(230);
    expect(children[0].calculatedY).toBe(75);
  });

  it('sanity: VGroup applies spacing and horizontal alignment', () => {
    const vgroup = new VGroupView();
    vgroup.itemSpacing = 20;
    vgroup.width = 260;
    vgroup.horizAlignment = SGHorizontalAlignment.Center;
    vgroup.children = makeChildren(3) as unknown as BaseView<ViewState>[];
    vgroup.includeInLayout = true;

    vgroup.measure();
    vgroup.layoutChildren();

    const children = vgroup.children as unknown as MockView[];
    expect(vgroup.calculatedHeight).toBe(190);
    expect(children[0].calculatedY).toBe(0);
    expect(children[1].calculatedY).toBe(70);
    expect(children[2].calculatedY).toBe(140);
    expect(children[0].calculatedX).toBe(80);
  });

  it('sanity: GridGroup handles uneven rows with centered layout', () => {
    const grid = new GridGroupView();
    grid.columns = [1, 3, 2];
    grid.itemSpacing = [10, 20];
    grid.horizAlignment = SGHorizontalAlignment.Center;
    grid.vertAlignment = SGVerticalAlignment.Center;
    (grid as unknown as { width: number }).width = 900;
    (grid as unknown as { height: number }).height = 320;
    grid.children = [
      makeMockChild(100, 50),
      makeMockChild(100, 50),
      makeMockChild(100, 50),
      makeMockChild(100, 50),
      makeMockChild(100, 50),
      makeMockChild(100, 50),
    ] as unknown as BaseView<ViewState>[];

    grid.measure();
    grid.layoutChildren();

    const children = grid.children as unknown as MockView[];
    expect((grid as any).xOffset).toBeGreaterThan(0);
    expect((grid as any).yOffset).toBeGreaterThan(0);
    expect(children[0].calculatedY).toBe((grid as any).yOffset);
    expect(children[1].calculatedY).toBe((grid as any).yOffset + 70);
    expect(children[4].calculatedY).toBe((grid as any).yOffset + 140);
  });
});
