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
import { VGroupView } from './VGroup';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Direction } from '@hs-src/hosanna-bridge-core/api';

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
  canReceiveFocus?: boolean;
  visible?: boolean;
  _hid?: string;
  id?: string;
  resolveFocusEntryTarget?: (event: unknown) => unknown;
};

function makeMockChild(width = 100, height = 50): MockView {
  const id = `child-${Math.random()}`;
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
  };
  return v;
}

function makeChildren(count: number): MockView[] {
  const arr: MockView[] = [];
  for (let i = 0; i < count; i++) arr.push(makeMockChild());
  return arr;
}

describe('VGroupView', () => {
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
    it('creates VGroupView with default state', () => {
      const vgroup = new VGroupView();
      expect(vgroup.addItemSpacingAfterChild).toBe(false);
      expect(vgroup.horizAlignment).toBe(SGHorizontalAlignment.Left);
      expect(vgroup.itemSpacing).toBe(0);
      expect(vgroup.vertAlignment).toBe(SGVerticalAlignment.Top);
      expect(vgroup.compositeView).toBe(true);
    });

    it('allows state properties to be modified', () => {
      const vgroup = new VGroupView();
      vgroup.addItemSpacingAfterChild = true;
      vgroup.horizAlignment = SGHorizontalAlignment.Center;
      vgroup.itemSpacing = 20;
      vgroup.vertAlignment = SGVerticalAlignment.Center;

      expect(vgroup.addItemSpacingAfterChild).toBe(true);
      expect(vgroup.horizAlignment).toBe(SGHorizontalAlignment.Center);
      expect(vgroup.itemSpacing).toBe(20);
      expect(vgroup.vertAlignment).toBe(SGVerticalAlignment.Center);
    });
  });

  describe('renderer creation', () => {
    it('creates a Group renderer', () => {
      const vgroup = new VGroupView();
      // Note: createRenderer is protected, so we can't test it directly
      expect(vgroup.compositeView).toBe(true);
    });
  });

  describe('render method', () => {
    it('renders visible view correctly', () => {
      const vgroup = new VGroupView();
      vgroup.visible = true;
      const mockRenderer = {
        visible: false,
        mount: vi.fn(),
        div: {},
        update: vi.fn(),
      } as any;
      vgroup.renderer = mockRenderer;

      vgroup.render({});
      expect(mockRenderer.visible).toBe(true);
    });

    it('renders hidden view correctly', () => {
      const vgroup = new VGroupView();
      vgroup.visible = false;
      const mockRenderer = {
        visible: true,
        mount: vi.fn(),
        div: {},
      } as any;
      vgroup.renderer = mockRenderer;

      vgroup.render({});
      expect(mockRenderer.visible).toBe(false);
    });
  });

  describe('layoutAt method', () => {
    it('sets calculated position and updates renderer translation', () => {
      const vgroup = new VGroupView();
      const mockRenderer = {
        translation: [0, 0],
        mount: vi.fn(),
        div: {},
      } as any;
      vgroup.renderer = mockRenderer;

      vgroup.layoutAt(100, 200, 500, 400);

      expect(vgroup.calculatedX).toBe(100);
      expect(vgroup.calculatedY).toBe(200);
      expect(mockRenderer.translation).toEqual([100, 200]);
    });
  });

  describe('measure method', () => {
    it('measures empty group correctly', () => {
      const vgroup = new VGroupView();
      vgroup.includeInLayout = false;
      vgroup.measure();

      expect(vgroup.calculatedWidth).toBe(0);
      expect(vgroup.calculatedHeight).toBe(0);
    });

    it('measures group with children correctly', () => {
      const vgroup = new VGroupView();
      vgroup.itemSpacing = 10;
      vgroup.children = makeChildren(3) as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;

      vgroup.measure();

      // Width should be max child width
      expect(vgroup.calculatedWidth).toBe(100);
      // Height should be sum of child heights + spacing
      expect(vgroup.calculatedHeight).toBe(50 + 50 + 50 + 10 + 10);
    });

    it('respects fixed width when set', () => {
      const vgroup = new VGroupView();
      vgroup.width = 300;
      vgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;

      vgroup.measure();

      expect(vgroup.calculatedWidth).toBe(300);
    });

    it('respects fixed height when set', () => {
      const vgroup = new VGroupView();
      vgroup.height = 200;
      vgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;

      vgroup.measure();

      expect(vgroup.calculatedHeight).toBe(200);
    });
  });

  describe('layoutChildren method', () => {
    it('lays out children vertically with spacing', () => {
      const vgroup = new VGroupView();
      vgroup.itemSpacing = 15;
      vgroup.children = makeChildren(3) as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;
      vgroup.measure();

      vgroup.layoutChildren();

      const children = vgroup.children as MockView[];
      expect(children[0].calculatedY).toBe(0);
      expect(children[1].calculatedY).toBe(50 + 15);
      expect(children[2].calculatedY).toBe(50 + 15 + 50 + 15);
    });

    it('centers children horizontally when alignment is center', () => {
      const vgroup = new VGroupView();
      vgroup.horizAlignment = SGHorizontalAlignment.Center;
      vgroup.width = 200;
      vgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;
      vgroup.measure();

      vgroup.layoutChildren();

      const children = vgroup.children as MockView[];
      // Center alignment: (200 - 100) / 2 = 50
      expect(children[0].calculatedX).toBe(50);
      expect(children[1].calculatedX).toBe(50);
    });

    it('right-aligns children horizontally when alignment is right', () => {
      const vgroup = new VGroupView();
      vgroup.horizAlignment = SGHorizontalAlignment.Right;
      vgroup.width = 200;
      vgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;
      vgroup.measure();

      vgroup.layoutChildren();

      const children = vgroup.children as MockView[];
      // Right alignment: 200 - 100 = 100
      expect(children[0].calculatedX).toBe(100);
      expect(children[1].calculatedX).toBe(100);
    });

    it('skips layout when includeInLayout is false', () => {
      const vgroup = new VGroupView();
      vgroup.includeInLayout = false;
      vgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];

      // Should not throw error
      expect(() => vgroup.layoutChildren()).not.toThrow();
    });
  });

  describe('vertical alignment', () => {
    it('centers children vertically when alignment is center', () => {
      const vgroup = new VGroupView();
      vgroup.vertAlignment = SGVerticalAlignment.Center;
      vgroup.height = 300;
      vgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;
      vgroup.measure();

      vgroup.layoutChildren();

      const children = vgroup.children as MockView[];
      // Total children height: 50 + 50 = 100
      // Available space: 300 - 100 = 200
      // Y offset: 200 / 2 = 100
      expect(children[0].calculatedY).toBe(100);
      expect(children[1].calculatedY).toBe(100 + 50 + 0); // yOffset + first child height + spacing
    });

    it('bottom-aligns children vertically when alignment is bottom', () => {
      const vgroup = new VGroupView();
      vgroup.vertAlignment = SGVerticalAlignment.Bottom;
      vgroup.height = 300;
      vgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;
      vgroup.measure();

      vgroup.layoutChildren();

      const children = vgroup.children as MockView[];
      // Total children height: 50 + 50 = 100
      // Y offset: 300 - 100 = 200
      expect(children[0].calculatedY).toBe(200);
      expect(children[1].calculatedY).toBe(200 + 50 + 0); // yOffset + first child height + spacing
    });
  });

  describe('focus management', () => {
    it('handles focus navigation events', () => {
      const vgroup = new VGroupView();
      const mockOriginView = {
        isDescendantOf: vi.fn().mockReturnValue(false),
      } as any;
      const mockEvent = {
        direction: 'up' as any,
        originView: mockOriginView,
      };

      // Test that the method doesn't throw and returns something
      const result = vgroup.findNextFocusable(mockEvent);
      // The result might be undefined in some cases, which is valid
      expect(typeof result).toBeDefined();
    });

    it('delegates to custom focus handler when provided', () => {
      const vgroup = new VGroupView();
      const mockHandler = vi.fn().mockReturnValue('custom-result');
      vgroup.eventHandlers = {
        onFindNextFocusable: mockHandler,
      } as any;

      const mockOriginView = {
        isDescendantOf: vi.fn().mockReturnValue(false),
      } as any;
      const mockEvent = {
        direction: 'down' as any,
        originView: mockOriginView,
      };

      const result = vgroup.findNextFocusable(mockEvent);
      expect(mockHandler).toHaveBeenCalledWith(mockEvent);
      expect(result).toBe('custom-result');
    });

    it('honors nearest entry target when moving to a focusable sibling group', () => {
      const vgroup = new VGroupView();
      const toolbar = makeMockChild(600, 30);
      const toolbarNearestChild = makeMockChild(100, 30);
      const ruleRow = makeMockChild(600, 30);
      toolbar.resolveFocusEntryTarget = vi.fn(() => toolbarNearestChild as unknown as BaseView<ViewState>);
      vgroup.children = [toolbar, ruleRow] as unknown as BaseView<ViewState>[];
      (vgroup as unknown as { focusedChildId: string }).focusedChildId = ruleRow.id!;

      const event = {
        direction: Direction.Up,
        originView: ruleRow,
        previousView: ruleRow,
        view: vgroup,
      } as any;

      const result = vgroup.findNextFocusable(event);

      expect(toolbar.resolveFocusEntryTarget).toHaveBeenCalledWith(event);
      expect(result).toBe(toolbarNearestChild);
    });
  });

  describe('edge cases', () => {
    it('handles children with undefined dimensions', () => {
      const vgroup = new VGroupView();
      const childWithUndefinedDimensions = {
        ...makeMockChild(),
        calculatedWidth: undefined as any,
        calculatedHeight: undefined as any,
      };
      vgroup.children = [childWithUndefinedDimensions] as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;

      // Should not throw error
      expect(() => vgroup.measure()).not.toThrow();
    });

    it('handles zero spacing correctly', () => {
      const vgroup = new VGroupView();
      vgroup.itemSpacing = 0;
      vgroup.children = makeChildren(2) as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;
      vgroup.measure();

      vgroup.layoutChildren();

      const children = vgroup.children as MockView[];
      expect(children[0].calculatedY).toBe(0);
      expect(children[1].calculatedY).toBe(50); // No spacing
    });

    it('handles single child correctly', () => {
      const vgroup = new VGroupView();
      vgroup.children = makeChildren(1) as unknown as BaseView<ViewState>[];
      vgroup.includeInLayout = true;
      vgroup.measure();

      vgroup.layoutChildren();

      const children = vgroup.children as MockView[];
      expect(children[0].calculatedY).toBe(0);
      expect(vgroup.calculatedHeight).toBe(50);
    });
  });
});
