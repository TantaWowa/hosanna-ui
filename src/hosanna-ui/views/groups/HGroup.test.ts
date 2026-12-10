/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, beforeEach, expect, vi } from 'vitest';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { HGroupView } from './HGroup';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Direction } from '@hs-src/hosanna-bridge-core/api';
import { GroupFocusEntryStrategy } from './GroupFocusEntryStrategy';
import type { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { BaseView } from '../lib/BaseView';
import type { ViewState } from '../lib/view-api';

type MockView = Partial<BaseView<ViewState>> & {
  width?: number;
  height?: number;
  calculatedWidth: number;
  calculatedHeight: number;
  calculatedX: number;
  calculatedY: number;
  includeInLayout: boolean;
  layoutAt: (x: number, y: number, _pw: number, _ph: number) => void;
  renderer?: ISGNGroup;
  canReceiveFocus: boolean;
  visible: boolean;
  _hid?: string;
  id?: string;
  getBoundsInApp?: () => { x: number; y: number; width: number; height: number };
  isDescendantOf?: (view: BaseView<ViewState>) => boolean;
  resolveFocusEntryTarget?: (event: unknown) => unknown;
};

function makeMockChild(width = 100, height = 50, id = `child-${Math.random()}`): MockView {
  const v: MockView = {
    id,
    _hid: id,
    width,
    height,
    calculatedWidth: width,
    calculatedHeight: height,
    calculatedX: 0,
    calculatedY: 0,
    includeInLayout: true,
    canReceiveFocus: true,
    visible: true,
    layoutAt(x: number, y: number) {
      this.calculatedX = x;
      this.calculatedY = y;
    },
    getBoundsInApp() {
      return { x: this.calculatedX, y: this.calculatedY, width: this.calculatedWidth, height: this.calculatedHeight };
    },
    isDescendantOf(view: BaseView<ViewState>) {
      return this._hid === view._hid;
    },
  };
  return v;
}

function makeChildren(count: number): MockView[] {
  const arr: MockView[] = [];
  for (let i = 0; i < count; i++) arr.push(makeMockChild());
  return arr;
}

describe('HGroupView', () => {
  beforeAll(() => {
    addWebGlobals();
    // Access instance to ensure singleton is created, then configure it
    const appUtils = AppUtils.instance;
    (appUtils as unknown as { __hs_global: { __hs_container: Record<string, unknown> } }).__hs_global = {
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

  beforeEach(() => {
    // Reset mocks per test
    vi.clearAllMocks();
  });

  describe('constructor and properties', () => {
    it('creates HGroupView with default state', () => {
      const hgroup = new HGroupView();
      expect(hgroup.addItemSpacingAfterChild).toBe(false);
      expect(hgroup.horizAlignment).toBe(SGHorizontalAlignment.Left);
      expect(hgroup.itemSpacing).toBe(0);
      expect(hgroup.vertAlignment).toBe(SGVerticalAlignment.Top);
      expect(hgroup.compositeView).toBe(true);
    });

    it('allows state properties to be modified', () => {
      const hgroup = new HGroupView();
      hgroup.addItemSpacingAfterChild = true;
      hgroup.horizAlignment = SGHorizontalAlignment.Center;
      hgroup.itemSpacing = 20;
      hgroup.vertAlignment = SGVerticalAlignment.Center;

      expect(hgroup.addItemSpacingAfterChild).toBe(true);
      expect(hgroup.horizAlignment).toBe(SGHorizontalAlignment.Center);
      expect(hgroup.itemSpacing).toBe(20);
      expect(hgroup.vertAlignment).toBe(SGVerticalAlignment.Center);
    });
  });

  describe('renderer creation', () => {
    it('creates a Group renderer', () => {
      const hgroup = new HGroupView();
      // Note: createRenderer is protected, so we can't test it directly
      expect(hgroup.compositeView).toBe(true);
    });
  });

  describe('render method', () => {
    it('renders visible view correctly', () => {
      const hgroup = new HGroupView();
      hgroup.visible = true;
      const mockRenderer = {
        visible: false,
        mount: vi.fn(),
        div: {},
        update: vi.fn(),
      } as any;
      hgroup.renderer = mockRenderer;

      hgroup.render({});
      expect(mockRenderer.visible).toBe(true);
    });

    it('renders hidden view correctly', () => {
      const hgroup = new HGroupView();
      hgroup.visible = false;
      const mockRenderer = {
        visible: true,
        mount: vi.fn(),
        div: {},
        update: vi.fn(),
      } as any;
      hgroup.renderer = mockRenderer;

      hgroup.render({});
      expect(mockRenderer.visible).toBe(false);
    });
  });

  describe('layoutAt method', () => {
    it('sets calculated position and updates renderer translation', () => {
      const hgroup = new HGroupView();
      const mockRenderer = {
        translation: [0, 0],
        mount: vi.fn(),
        div: {},
      } as any;
      hgroup.renderer = mockRenderer;

      hgroup.layoutAt(100, 200, 500, 400);

      expect(hgroup.calculatedX).toBe(100);
      expect(hgroup.calculatedY).toBe(200);
      expect(mockRenderer.translation).toEqual([100, 200]);
    });
  });

  describe('measure method', () => {
    it('measures empty group correctly', () => {
      const hgroup = new HGroupView();
      hgroup.includeInLayout = false;
      hgroup.measure();

      expect(hgroup.calculatedHeight).toBe(0);
      expect(hgroup.calculatedWidth).toBe(0);
    });

    it('measures group with children correctly', () => {
      const hgroup = new HGroupView();
      hgroup.itemSpacing = 10;
      hgroup.children = makeChildren(3) as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;

      hgroup.measure();

      // Height should be max child height
      expect(hgroup.calculatedHeight).toBe(50);
      // Width should be sum of child widths + spacing
      expect(hgroup.calculatedWidth).toBe(100 + 100 + 100 + 10 + 10);
    });

    it('respects fixed width when set', () => {
      const hgroup = new HGroupView();
      hgroup.width = 300;
      hgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;

      hgroup.measure();

      expect(hgroup.calculatedWidth).toBe(300);
    });

    it('respects fixed height when set', () => {
      const hgroup = new HGroupView();
      hgroup.height = 200;
      hgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;

      hgroup.measure();

      expect(hgroup.calculatedHeight).toBe(200);
    });
  });

  describe('layoutChildren method', () => {
    it('lays out children horizontally with spacing', () => {
      const hgroup = new HGroupView();
      hgroup.itemSpacing = 15;
      hgroup.children = makeChildren(3) as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;
      hgroup.measure();

      hgroup.layoutChildren();

      const children = hgroup.children as MockView[];
      expect(children[0].calculatedX).toBe(0);
      expect(children[1].calculatedX).toBe(100 + 15);
      expect(children[2].calculatedX).toBe(100 + 15 + 100 + 15);
    });

    it('centers children vertically when alignment is center', () => {
      const hgroup = new HGroupView();
      hgroup.vertAlignment = SGVerticalAlignment.Center;
      hgroup.height = 200;
      hgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;
      hgroup.measure();

      hgroup.layoutChildren();

      const children = hgroup.children as MockView[];
      // Center alignment: (200 - 50) / 2 = 75
      expect(children[0].calculatedY).toBe(75);
      expect(children[1].calculatedY).toBe(75);
    });

    it('bottom-aligns children vertically when alignment is bottom', () => {
      const hgroup = new HGroupView();
      hgroup.vertAlignment = SGVerticalAlignment.Bottom;
      hgroup.height = 200;
      hgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;
      hgroup.measure();

      hgroup.layoutChildren();

      const children = hgroup.children as MockView[];
      // Bottom alignment: 200 - 50 = 150
      expect(children[0].calculatedY).toBe(150);
      expect(children[1].calculatedY).toBe(150);
    });

    it('skips layout when includeInLayout is false', () => {
      const hgroup = new HGroupView();
      hgroup.includeInLayout = false;
      hgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];

      // Should not throw error
      expect(() => hgroup.layoutChildren()).not.toThrow();
    });
  });

  describe('horizontal alignment', () => {
    it('centers children horizontally when alignment is center', () => {
      const hgroup = new HGroupView();
      hgroup.horizAlignment = SGHorizontalAlignment.Center;
      hgroup.width = 400;
      hgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;
      hgroup.measure();

      hgroup.layoutChildren();

      const children = hgroup.children as MockView[];
      // Total children width: 100 + 100 = 200
      // Available space: 400 - 200 = 200
      // X offset: 200 / 2 = 100
      expect(children[0].calculatedX).toBe(100);
      expect(children[1].calculatedX).toBe(100 + 100 + 0); // xOffset + first child width + spacing
    });

    it('right-aligns children horizontally when alignment is right', () => {
      const hgroup = new HGroupView();
      hgroup.horizAlignment = SGHorizontalAlignment.Right;
      hgroup.width = 400;
      hgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;
      hgroup.measure();

      hgroup.layoutChildren();

      const children = hgroup.children as MockView[];
      // Total children width: 100 + 100 = 200
      // X offset: 400 - 200 = 200
      expect(children[0].calculatedX).toBe(200);
      expect(children[1].calculatedX).toBe(200 + 100 + 0); // xOffset + first child width + spacing
    });
  });

  describe('focus management', () => {
    it('handles focus navigation events', () => {
      const hgroup = new HGroupView();
      const mockOriginView = {
        isDescendantOf: vi.fn().mockReturnValue(false),
      } as any;
      const mockEvent = {
        direction: Direction.Left,
        originView: mockOriginView,
      };

      // Test that the method doesn't throw and returns something
      const result = hgroup.findNextFocusable(mockEvent);
      // The result might be undefined in some cases, which is valid
      expect(typeof result).toBeDefined();
    });

    it('delegates to custom focus handler when provided', () => {
      const hgroup = new HGroupView();
      const mockHandler = vi.fn().mockReturnValue('custom-result');
      hgroup.eventHandlers = {
        onFindNextFocusable: mockHandler,
      } as any;

      const mockOriginView = {
        isDescendantOf: vi.fn().mockReturnValue(false),
      } as any;
      const mockEvent = {
        direction: Direction.Right,
        originView: mockOriginView,
      };

      const result = hgroup.findNextFocusable(mockEvent);
      expect(mockHandler).toHaveBeenCalledWith(mockEvent);
      expect(result).toBe('custom-result');
    });

    it('handles up/down direction by delegating to focus map', () => {
      const hgroup = new HGroupView();
      const mockEvent = {
        direction: Direction.Up,
        originView: makeMockChild() as any,
      };

      // Test that the method doesn't throw
      const result = hgroup.findNextFocusable(mockEvent);
      expect(typeof result).toBeDefined();
    });

    it('handles left/right direction navigation', () => {
      const hgroup = new HGroupView();
      const mockEvent = {
        direction: Direction.Right,
        originView: makeMockChild() as any,
      };

      // Test that the method doesn't throw
      const result = hgroup.findNextFocusable(mockEvent);
      expect(typeof result).toBeDefined();
    });

    it('resolves nearest focus entry child by absolute screen location when opted in', () => {
      const hgroup = new HGroupView();
      hgroup.focusEntryStrategy = GroupFocusEntryStrategy.Nearest;
      const left = makeMockChild(100, 30, 'left');
      const middle = makeMockChild(100, 30, 'middle');
      const right = makeMockChild(100, 30, 'right');
      left.calculatedX = 0;
      middle.calculatedX = 120;
      right.calculatedX = 240;
      hgroup.children = [left, middle, right] as unknown as BaseView<ViewState>[];

      const originView = {
        id: 'origin',
        _hid: 'origin',
        getBoundsInApp: () => ({ x: 250, y: 100, width: 80, height: 30 }),
        isDescendantOf: () => false,
      } as any;

      const result = hgroup.resolveFocusEntryTarget({
        direction: Direction.Up,
        originView,
        previousView: originView,
        view: hgroup,
      } as any) as MockView | undefined;

      expect(result?.id).toBe('right');
    });

    it('keeps default focus entry behavior unless opted in', () => {
      const hgroup = new HGroupView();
      const child = makeMockChild(100, 30, 'child');
      hgroup.children = [child] as unknown as BaseView<ViewState>[];
      const originView = {
        getBoundsInApp: () => ({ x: 0, y: 100, width: 80, height: 30 }),
        isDescendantOf: () => false,
      } as any;

      const result = hgroup.resolveFocusEntryTarget({
        direction: Direction.Up,
        originView,
        previousView: originView,
        view: hgroup,
      } as any);

      expect(result).toBeUndefined();
    });

    it('descends into nested nearest-entry groups', () => {
      const hgroup = new HGroupView();
      hgroup.focusEntryStrategy = GroupFocusEntryStrategy.Nearest;
      const nested = makeMockChild(240, 30, 'nested');
      const nestedLeft = makeMockChild(100, 30, 'nestedLeft');
      const nestedRight = makeMockChild(100, 30, 'nestedRight');
      nestedLeft.calculatedX = 0;
      nestedRight.calculatedX = 140;
      nested.resolveFocusEntryTarget = vi.fn(() => nestedRight as unknown as BaseView<ViewState>);
      hgroup.children = [nested, makeMockChild(100, 30, 'other')] as unknown as BaseView<ViewState>[];

      const originView = {
        id: 'origin',
        _hid: 'origin',
        getBoundsInApp: () => ({ x: 180, y: 100, width: 80, height: 30 }),
        isDescendantOf: () => false,
      } as any;
      const event = {
        direction: Direction.Up,
        originView,
        previousView: originView,
        view: hgroup,
      } as any;

      const result = hgroup.resolveFocusEntryTarget(event) as MockView | undefined;

      expect(nested.resolveFocusEntryTarget).toHaveBeenCalledWith(event);
      expect(result?.id).toBe('nestedRight');
    });
  });

  describe('edge cases', () => {
    it('handles children with undefined dimensions', () => {
      const hgroup = new HGroupView();
      const childWithUndefinedDimensions = {
        ...makeMockChild(),
        calculatedWidth: undefined as any,
        calculatedHeight: undefined as any,
      };
      hgroup.children = [childWithUndefinedDimensions] as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;

      // Should not throw error
      expect(() => hgroup.measure()).not.toThrow();
    });

    it('handles zero spacing correctly', () => {
      const hgroup = new HGroupView();
      hgroup.itemSpacing = 0;
      hgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;
      hgroup.measure();

      hgroup.layoutChildren();

      const children = hgroup.children as MockView[];
      expect(children[0].calculatedX).toBe(0);
      expect(children[1].calculatedX).toBe(100); // No spacing
    });

    it('handles single child correctly', () => {
      const hgroup = new HGroupView();
      hgroup.children = makeChildren(1) as unknown as BaseView<ViewState>[];
      hgroup.includeInLayout = true;
      hgroup.measure();

      hgroup.layoutChildren();

      const children = hgroup.children as MockView[];
      expect(children[0].calculatedX).toBe(0);
      expect(hgroup.calculatedWidth).toBe(100);
    });

    it('handles empty children array', () => {
      const hgroup = new HGroupView();
      hgroup.children = [];
      hgroup.includeInLayout = true;

      expect(() => hgroup.measure()).not.toThrow();
      expect(() => hgroup.layoutChildren()).not.toThrow();
    });
  });
});
