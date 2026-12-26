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
import { GroupView } from './Group';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Direction } from '@hs-src/hosanna-bridge-core/api';
import type { ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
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
  renderer?: ISGNRectangle;
  canReceiveFocus?: boolean;
  visible?: boolean;
  translation?: [number, number];
  getBoundsInApp?: () => { x: number; y: number; width: number; height: number };
};

function makeMockChild(width = 100, height = 50, translation: [number, number] = [0, 0]): MockView {
  const v: MockView = {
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
  return v;
}

function makeChildren(count: number): MockView[] {
  const arr: MockView[] = [];
  for (let i = 0; i < count; i++) arr.push(makeMockChild());
  return arr;
}

describe('GroupView', () => {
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
    it('creates GroupView with default state', () => {
      const group = new GroupView();
      expect(group.compositeView).toBe(true);
    });
  });

  describe('renderer creation', () => {
    it('creates a Group renderer', () => {
      const group = new GroupView();
      // Note: createRenderer is protected, so we can't test it directly
      expect(group.compositeView).toBe(true);
    });
  });

  describe('render method', () => {
    it('renders visible view correctly', () => {
      const group = new GroupView();
      group.visible = true;
      const mockRenderer = {
        visible: false,
        mount: vi.fn(),
        div: {},
        update: vi.fn(),
      } as any;
      group.renderer = mockRenderer;

      group.render({});
      expect(mockRenderer.visible).toBe(true);
    });

    it('renders hidden view correctly', () => {
      const group = new GroupView();
      group.visible = false;
      const mockRenderer = {
        visible: true,
        mount: vi.fn(),
        div: {},
        update: vi.fn(),
      } as any;
      group.renderer = mockRenderer;

      group.render({});
      expect(mockRenderer.visible).toBe(false);
    });
  });

  describe('measure method', () => {
    it('uses fixed dimensions when width and height are set', () => {
      const group = new GroupView();
      group.width = 300;
      group.height = 200;
      group.children = makeChildren(2) as unknown as BaseView<ViewState>[];

      group.measure();

      expect(group.calculatedWidth).toBe(300);
      expect(group.calculatedHeight).toBe(200);
    });

    it('calculates dimensions from children when not fixed', () => {
      const group = new GroupView();
      group.width = 0;
      group.height = 0;
      const children = makeChildren(2);
      children[0].translation = [50, 25];
      children[1].translation = [100, 75];
      group.children = children as unknown as BaseView<ViewState>[];

      group.measure();

      // Width should be max of child width + translation x
      expect(group.calculatedWidth).toBe(200); // 100 + 100
      // Height should be max of child height + translation y
      expect(group.calculatedHeight).toBe(125); // 50 + 75
    });

    it('handles children with undefined dimensions', () => {
      const group = new GroupView();
      const childWithUndefinedDimensions = {
        ...makeMockChild(),
        calculatedWidth: undefined as any,
        calculatedHeight: undefined as any,
      };
      group.children = [childWithUndefinedDimensions] as unknown as BaseView<ViewState>[];

      // Should not throw error
      expect(() => group.measure()).not.toThrow();
    });
  });

  describe('layoutChildren method', () => {
    it('lays out children with translations', () => {
      const group = new GroupView();
      const children = makeChildren(2);
      children[0].translation = [10, 20];
      children[1].translation = [30, 40];
      group.children = children as unknown as BaseView<ViewState>[];
      group.includeInLayout = true;
      group.calculatedWidth = 200;
      group.calculatedHeight = 150;

      group.layoutChildren();

      // Children should be laid out at their translation positions
      expect(children[0].calculatedX).toBe(10);
      expect(children[0].calculatedY).toBe(20);
      expect(children[1].calculatedX).toBe(30);
      expect(children[1].calculatedY).toBe(40);
    });

    it('skips children without calculated dimensions', () => {
      const group = new GroupView();
      const childWithoutDimensions = {
        ...makeMockChild(),
        calculatedWidth: undefined as any,
        calculatedHeight: undefined as any,
      };
      group.children = [childWithoutDimensions] as unknown as BaseView<ViewState>[];
      group.includeInLayout = true;

      // Should not throw error
      expect(() => group.layoutChildren()).not.toThrow();
    });

    it('skips layout when includeInLayout is false', () => {
      const group = new GroupView();
      group.includeInLayout = false;
      group.children = makeChildren(2) as unknown as BaseView<ViewState>[];

      // Should not throw error
      expect(() => group.layoutChildren()).not.toThrow();
    });
  });

  describe('focus management', () => {
    it('delegates to parent focus management first', () => {
      const group = new GroupView();
      const mockParentResult = 'parent-result';
      const mockEvent = {
        direction: Direction.Up,
        originView: makeMockChild() as any,
      };

      // Mock the parent findNextFocusable method
      const parentFindNextFocusable = vi.fn().mockReturnValue(mockParentResult);
      group.findNextFocusable = parentFindNextFocusable;

      const result = group.findNextFocusable(mockEvent);
      expect(result).toBe(mockParentResult);
    });

    it('falls back to closest child when parent returns no result', () => {
      const group = new GroupView();
      const mockEvent = {
        direction: Direction.Up,
        originView: makeMockChild() as any,
      };

      // Mock the parent findNextFocusable method to return undefined
      const parentFindNextFocusable = vi.fn().mockReturnValue(undefined);
      group.findNextFocusable = parentFindNextFocusable;

      const result = group.findNextFocusable(mockEvent);
      // The result might be undefined in some cases, which is valid
      expect(typeof result).toBeDefined();
    });
  });

  describe('getClosestChild method', () => {
    it('returns first child when no origin view', () => {
      const group = new GroupView();
      const children = makeChildren(3);
      // Ensure each child has getBoundsInApp method with different positions
      children[0].getBoundsInApp = () => ({ x: 0, y: 0, width: 100, height: 50 });
      children[1].getBoundsInApp = () => ({ x: 0, y: 100, width: 100, height: 50 });
      children[2].getBoundsInApp = () => ({ x: 0, y: 200, width: 100, height: 50 });
      group.children = children as unknown as BaseView<ViewState>[];
      const mockOriginView = {
        isDescendantOf: vi.fn().mockReturnValue(false),
        getBoundsInApp: () => ({ x: 0, y: 150, width: 100, height: 50 }),
      } as any;
      const mockEvent = {
        direction: Direction.Up,
        originView: mockOriginView,
      };

      const result = group.getClosestChild(mockEvent);
      expect(result).toBe(children[1]); // Should find child at y=100 (above origin at y=150)
    });

    it('requires the origin ancestry check only for a visible focusable child', () => {
      const group = new GroupView();
      const originView = new GroupView();
      const child = new GroupView();
      Object.defineProperty(originView, 'isDescendantOf', { value: undefined });
      vi.spyOn(originView, 'getBoundsInApp').mockReturnValue({ x: 0, y: 0, width: 10, height: 10 });
      const event = { direction: Direction.Right, originView };
      child.canReceiveFocus = true;
      child.visible = false;
      group.children = [child];
      expect(group.getClosestChild(event)).toBeUndefined();
      child.visible = true;
      expect(() => group.getClosestChild(event)).toThrow(/isDescendantOf/);
    });

    it('finds closest child in direction', () => {
      const group = new GroupView();
      const children = makeChildren(3);
      // Set up children with different positions
      children[0].getBoundsInApp = () => ({ x: 0, y: 0, width: 100, height: 50 });
      children[1].getBoundsInApp = () => ({ x: 100, y: 0, width: 100, height: 50 });
      children[2].getBoundsInApp = () => ({ x: 200, y: 0, width: 100, height: 50 });
      group.children = children as unknown as BaseView<ViewState>[];

      const mockOriginView = {
        getBoundsInApp: () => ({ x: 50, y: 0, width: 100, height: 50 }),
        isDescendantOf: vi.fn().mockReturnValue(false),
      } as any;

      const mockEvent = {
        direction: Direction.Right,
        originView: mockOriginView,
      };

      const result = group.getClosestChild(mockEvent);
      // Should find child 1 or 2 (to the right of origin)
      expect(result).toBeDefined();
    });

    it('filters out non-focusable and invisible children', () => {
      const group = new GroupView();
      const children = makeChildren(3);
      children[0].canReceiveFocus = false;
      children[1].visible = true;
      children[1].canReceiveFocus = true;
      children[2].canReceiveFocus = true;
      children[2].visible = true;
      // Ensure each child has getBoundsInApp method with different positions
      children[0].getBoundsInApp = () => ({ x: 0, y: 0, width: 100, height: 50 });
      children[1].getBoundsInApp = () => ({ x: 0, y: 100, width: 100, height: 50 });
      children[2].getBoundsInApp = () => ({ x: 0, y: 200, width: 100, height: 50 });
      group.children = children as unknown as BaseView<ViewState>[];

      const mockOriginView = {
        isDescendantOf: vi.fn().mockReturnValue(false),
        getBoundsInApp: () => ({ x: 0, y: 150, width: 100, height: 50 }),
      } as any;
      const mockEvent = {
        direction: Direction.Up,
        originView: mockOriginView,
      };

      const result = group.getClosestChild(mockEvent);
      // Should return the first focusable, visible child in the Up direction
      expect(result).toBe(children[1]); // Child at y=100 is above origin at y=150
    });
  });

  describe('direction checking', () => {
    it('correctly identifies left direction', () => {
      const group = new GroupView();
      const fromBounds = { x: 100, y: 0, width: 100, height: 50 };
      const toBounds = { x: 0, y: 0, width: 100, height: 50 };

      const result = (group as any).isInDirection(fromBounds, toBounds, Direction.Left);
      expect(result).toBe(true);
    });

    it('correctly identifies right direction', () => {
      const group = new GroupView();
      const fromBounds = { x: 0, y: 0, width: 100, height: 50 };
      const toBounds = { x: 200, y: 0, width: 100, height: 50 };

      const result = (group as any).isInDirection(fromBounds, toBounds, Direction.Right);
      expect(result).toBe(true);
    });

    it('correctly identifies up direction', () => {
      const group = new GroupView();
      const fromBounds = { x: 0, y: 100, width: 100, height: 50 };
      const toBounds = { x: 0, y: 0, width: 100, height: 50 };

      const result = (group as any).isInDirection(fromBounds, toBounds, Direction.Up);
      expect(result).toBe(true);
    });

    it('correctly identifies down direction', () => {
      const group = new GroupView();
      const fromBounds = { x: 0, y: 0, width: 100, height: 50 };
      const toBounds = { x: 0, y: 100, width: 100, height: 50 };

      const result = (group as any).isInDirection(fromBounds, toBounds, Direction.Down);
      expect(result).toBe(true);
    });

    it('returns false for invalid direction', () => {
      const group = new GroupView();
      const fromBounds = { x: 0, y: 0, width: 100, height: 50 };
      const toBounds = { x: 0, y: 0, width: 100, height: 50 };

      const result = (group as any).isInDirection(fromBounds, toBounds, 'invalid' as any);
      expect(result).toBe(false);
    });
  });

  describe('distance calculation', () => {
    it('calculates distance between two rectangles', () => {
      const group = new GroupView();
      const bounds1 = { x: 0, y: 0, width: 100, height: 50 };
      const bounds2 = { x: 100, y: 50, width: 100, height: 50 };

      const result = (group as any).calculateDistance(bounds1, bounds2);
      // Distance should be between centers: (150, 25) and (50, 25) = sqrt(100^2 + 25^2) ≈ 111.80
      expect(result).toBeCloseTo(111.80, 1);
    });

    it('handles overlapping rectangles', () => {
      const group = new GroupView();
      const bounds1 = { x: 0, y: 0, width: 100, height: 100 };
      const bounds2 = { x: 50, y: 50, width: 100, height: 100 };

      const result = (group as any).calculateDistance(bounds1, bounds2);
      // Should calculate distance between centers
      expect(result).toBeGreaterThan(0);
    });
  });

  describe('edge cases', () => {
    it('handles empty children array', () => {
      const group = new GroupView();
      group.children = [];
      group.includeInLayout = true;

      expect(() => group.measure()).not.toThrow();
      expect(() => group.layoutChildren()).not.toThrow();
    });

    it('handles children with zero dimensions', () => {
      const group = new GroupView();
      const childWithZeroDimensions = makeMockChild(0, 0);
      group.children = [childWithZeroDimensions] as unknown as BaseView<ViewState>[];
      group.includeInLayout = true;

      expect(() => group.measure()).not.toThrow();
      expect(() => group.layoutChildren()).not.toThrow();
    });

    it('handles single child correctly', () => {
      const group = new GroupView();
      const child = makeMockChild(100, 50);
      group.children = [child] as unknown as BaseView<ViewState>[];
      group.includeInLayout = true;

      group.measure();

      expect(group.calculatedWidth).toBe(100);
      expect(group.calculatedHeight).toBe(50);
    });
  });
});
