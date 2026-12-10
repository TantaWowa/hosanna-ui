/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
import { vi, describe, it, beforeAll, beforeEach, expect } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
// Mock decorators to ensure @inject exists and is a no-op in unit tests
vi.mock('@hs-src/hosanna-bridge-lib/decorators', () => ({
  inject: () => (target: any, _key: string) => void 0,
  injectObservable: vi.fn(),
  injectState: vi.fn(),
  injectFlag: vi.fn(),
  sgField: vi.fn(),
  sgFieldReadOnly: vi.fn(),
  platformGlobal: vi.fn(),
  platformAppGlobal: vi.fn(),
}));

import { addWebGlobals } from '../hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { ListRow } from './ListRow';
import { ListRowLayout } from './ListRowLayout';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { CollectionViewRowFocusStrategy, ICollectionViewDataSourceRow, RenderEvent, RenderEventReason, RowFocusAnimationStrategy } from './CollectionViewAPI';
import { HorizontalFixedFocusAnimationStrategy } from './focusStrategies/HorizontalFixedFocusAnimationStrategy';
import { HorizontalFloatingFocusAnimationStrategy } from './focusStrategies/HorizontalFloatingFocusAnimationStrategy';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseHosannaDevice } from '@hs-src/hosanna-bridge-targets/common/device/HosannaDevice';

describe('ListRow', () => {
  let row: ListRow;
  let mockView: any;
  let mockContent: ICollectionViewDataSourceRow;

  beforeAll(() => {
    addWebGlobals();

    const container: Record<string, unknown> = {
        sharedHosannaDevicePlaybackInfo: {},
        deviceLayout: { sync: vi.fn(), configure: vi.fn() },
        deviceRegistry: { read: vi.fn(), write: vi.fn(), delete: vi.fn() },
        instancePool: {
          acquire: vi.fn(() => ({})),
          release: vi.fn(),
          get: vi.fn(() => ({ update: vi.fn() })),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({ total: 0, available: 0 })),
        },
        viewFragmentProvider: {
          getViewFragmentForRow: vi.fn(() => ({
            view: {
              id: 'vf',
              translation: [0, 0],
              visible: true,
              update: vi.fn(),
              appendChild: vi.fn(),
              removeChild: vi.fn(),
              getParent: vi.fn(() => undefined)
            },
            viewStatus: 0
          })),
          applyViewStatus: vi.fn((fragment, status) => { fragment.viewStatus = status; })
        },
        nodePool: {
          get: vi.fn(() => ({ update: vi.fn() })),
          acquire: vi.fn(),
          release: vi.fn(),
          forEach: vi.fn(),
          size: 0
        },
        fontManager: {
          getFontWithKey: vi.fn(() => ({})),
          fontLabel: {} as any,
          getFont: vi.fn(() => ({})),
          cachedFonts: {}
        }
    };
    prepareUITestEnv({
      __hs_container: container,
    });
    container.hosannaDevice = new BaseHosannaDevice();

    // Mock AsyncCommand to avoid TypeError if imported transitively
    vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: { inject: vi.fn() },
    }));
  });

  beforeEach(() => {
    row = new ListRow();

    const mockDataSource = {
      onContentReady: vi.fn(),
    };

    mockView = {
      container: {},
      overlaysContainer: {},
      nodePool: {
        acquire: vi.fn(() => ({
          node: {},
          setData: vi.fn(),
          setFocused: vi.fn(),
          setIndex: vi.fn()
        })),
        release: vi.fn(),
        forEach: vi.fn(),
        size: 0
      },
      getFocusManager: () => ({
        renderWhileMovingBetweenItems: vi.fn(),
        setNextFocusInfo: vi.fn()
      }),
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      dispatchItemFocusEvent: vi.fn(),
      getCachedNextRowVirtualY: vi.fn(() => 0),
      getVerticalFocusAnimationStrategy: vi.fn(() => ({
        getRowYPositionForItemIndex: vi.fn((mountedRow: any) => mountedRow.screenYPosition),
      })),
    };

    mockContent = {
      id: 'row-0',
      data: { label: 'Test Row' },
      items: [
        { id: 'item-0' },
        { id: 'item-1' },
        { id: 'item-2' }
      ],
      settings: {
        cellSize: [200, 120],
        spacing: 10,
        headerSettings: { headerAppearance: 'none', height: 50 }
      }
    };
  });

  describe('createLayout()', () => {
    it('should create a ListRowLayout instance', () => {
      row['createLayout']();
      expect(row.layout).toBeInstanceOf(ListRowLayout);
    });
  });

  describe('mount()', () => {
    it('should call super.mount and configure with content', () => {
      const superMountSpy = vi.spyOn(BaseCollectionViewRow.prototype, 'mount');
      const configureSpy = vi.spyOn(row, 'configure' as any);

      row.mount(mockView, mockContent);

      expect(superMountSpy).toHaveBeenCalledWith(mockView, mockContent);
      expect(configureSpy).toHaveBeenCalledWith(mockContent);

      superMountSpy.mockRestore();
      configureSpy.mockRestore();
    });
  });

  describe('updateLayoutConstants()', () => {
    it('should update height based on content', () => {
      // Initialize layout first
      row['createLayout']();
      row.content = mockContent;
      // Initialize properties from content settings (normally done by configure())
      row.cellSize = mockContent.settings?.cellSize ?? [640, 480];
      row.cellPadding = mockContent.settings?.spacing ?? 10;
      row.headerHeight = mockContent.settings?.headerSettings?.height ?? 0;
      row.container = { id: 'container', appendChild: vi.fn(), removeChild: vi.fn() } as any;
      // Set up nodePool and fontManager since @inject is mocked
      row.layout['nodePool'] = {
        get: vi.fn().mockImplementation(() => ({
          id: '',
          visible: true,
          update: vi.fn(),
          appendChild: vi.fn(),
          removeChild: vi.fn(),
          setData: vi.fn(),
          setFocused: vi.fn(),
          setIndex: vi.fn()
        })),
        release: vi.fn(),
      } as any;
      row.layout['fontManager'] = {
        getFontWithKey: vi.fn().mockImplementation((key: string) => ({
          id: '',
          visible: true,
          update: vi.fn(function (this: any, props: any) {
            Object.assign(this, props);
          }),
          appendChild: vi.fn(),
          translation: [0, 0],
          text: '',
          width: 0,
          height: 0,
        })),
        fontLabel: {} as any,
        getFont: vi.fn().mockImplementation((nameOrPath: string, size?: number | undefined) => ({
          id: '',
          visible: true,
          update: vi.fn(function (this: any, props: any) {
            Object.assign(this, props);
          }),
          appendChild: vi.fn(),
          translation: [0, 0],
          text: '',
          width: 0,
          height: 0,
        })),
        cachedFonts: {}
      } as any;
      row.layout.assignRow(row);
      // Reset initialHeight so calculateRowHeight can compute it (it returns early if initialHeight is already set)
      row.initialHeight = undefined;
      row.updateLayoutConstants();

      // Expected height: headerHeight (50) + items.length (3) * (itemHeight (120) + spacing (10)) - spacing (10)
      // = 50 + 3 * 130 - 10 = 50 + 390 - 10 = 430
      expect(row.calculatedHeight).toBe(430);
    });
  });

  describe('configure()', () => {
    it('should call super.configure and update height', () => {
      const superConfigureSpy = vi.spyOn(BaseCollectionViewRow.prototype, 'configure' as any);

      // Initialize layout first
      row['createLayout']();
      row.content = mockContent;
      row.container = { id: 'container', appendChild: vi.fn(), removeChild: vi.fn() } as any;
      // Set up nodePool and fontManager since @inject is mocked
      row.layout['nodePool'] = {
        get: vi.fn().mockImplementation(() => ({
          id: '',
          visible: true,
          update: vi.fn(),
          appendChild: vi.fn(),
          removeChild: vi.fn(),
          setData: vi.fn(),
          setFocused: vi.fn(),
          setIndex: vi.fn()
        })),
        release: vi.fn(),
      } as any;
      row.layout['fontManager'] = {
        getFontWithKey: vi.fn().mockImplementation((key: string) => ({
          id: '',
          visible: true,
          update: vi.fn(function (this: any, props: any) {
            Object.assign(this, props);
          }),
          appendChild: vi.fn(),
          translation: [0, 0],
          text: '',
          width: 0,
          height: 0,
        })),
        fontLabel: {} as any,
        getFont: vi.fn().mockImplementation((nameOrPath: string, size?: number | undefined) => ({
          id: '',
          visible: true,
          update: vi.fn(function (this: any, props: any) {
            Object.assign(this, props);
          }),
          appendChild: vi.fn(),
          translation: [0, 0],
          text: '',
          width: 0,
          height: 0,
        })),
        cachedFonts: {}
      } as any;
      row.layout.assignRow(row);

      (row as any).configure(mockContent);

      expect(superConfigureSpy).toHaveBeenCalledWith(mockContent);
      // Note: configure() calls super.configure() which sets initialHeight from content.settings?.height.
      // Since mockContent doesn't have settings.height, initialHeight will be undefined.
      // The height calculation logic itself is tested in calculateRowHeight() tests.
      expect(row.initialHeight).toBeUndefined();

      superConfigureSpy.mockRestore();
    });
  });

  describe('calculateRowHeight()', () => {
    it('should calculate height correctly with default header height', () => {
      row.layout = new ListRowLayout();
      row.cellSize = mockContent.settings?.cellSize ?? [640, 480];
      row.cellPadding = mockContent.settings?.spacing ?? 10;
      row.headerHeight = mockContent.settings?.headerSettings?.height ?? 0;
      row.initialHeight = undefined; // Reset so calculateRowHeight computes it

      const height = row['calculateRowHeight'](mockContent);

      // headerHeight (50) + items.length (3) * (itemHeight (120) + spacing (10)) - spacing (10)
      // = 50 + 3 * (120 + 10) - 10 = 50 + 3 * 130 - 10 = 50 + 390 - 10 = 430
      expect(height).toBe(430);
    });

    it('should calculate height correctly with custom header height', () => {
      const contentWithCustomHeader = {
        ...mockContent,
        settings: {
          ...mockContent.settings,
          headerSettings: { headerAppearance: 'onTop', height: 80 }
        }
      };

      row.layout = new ListRowLayout();
      row.cellSize = contentWithCustomHeader.settings?.cellSize ?? [640, 480];
      row.cellPadding = contentWithCustomHeader.settings?.spacing ?? 10;
      row.headerHeight = contentWithCustomHeader.settings?.headerSettings?.height ?? 0;
      row.initialHeight = undefined; // Reset so calculateRowHeight computes it

      const height = row['calculateRowHeight'](contentWithCustomHeader as any);

      // headerHeight (80) + items.length (3) * (itemHeight (120) + spacing (10)) - spacing (10)
      // = 80 + 3 * 130 - 10 = 80 + 390 - 10 = 460
      expect(height).toBe(460);
    });

    it('adds footer height for an auto-sized list row', () => {
      row.layout = new ListRowLayout();
      row.cellSize = mockContent.settings?.cellSize ?? [640, 480];
      row.cellPadding = mockContent.settings?.spacing ?? 10;
      row.headerHeight = mockContent.settings?.headerSettings?.height ?? 0;
      row.footerHeight = 30;
      row.initialHeight = undefined;

      const height = row['calculateRowHeight'](mockContent);

      expect(height).toBe(460);
    });

    it('should handle empty items array', () => {
      const emptyContent = {
        ...mockContent,
        items: []
      };

      row.layout = new ListRowLayout();
      row.cellSize = emptyContent.settings?.cellSize ?? [640, 480];
      row.cellPadding = emptyContent.settings?.spacing ?? 10;
      row.headerHeight = emptyContent.settings?.headerSettings?.height ?? 0;
      row.initialHeight = undefined; // Reset so calculateRowHeight computes it

      const height = row['calculateRowHeight'](emptyContent);

      // headerHeight (50) + 0 * itemHeight - spacing (10) = 50 - 10 = 40
      expect(height).toBe(40);
    });

    it('should handle missing settings gracefully', () => {
      const contentWithoutSettings = {
        ...mockContent,
        settings: undefined
      };

      row.layout = new ListRowLayout();
      // Use default values when settings are missing
      row.cellSize = [640, 480]; // default
      row.cellPadding = 0;
      row.headerHeight = 0; // default
      row.initialHeight = undefined; // Reset so calculateRowHeight computes it

      const height = row['calculateRowHeight'](contentWithoutSettings);
      // Should use defaults: 0 + 3 * (480 + 0) - 0 = 1440
      expect(height).toBe(1440);
    });
  });

  describe('jumpToItemIndex()', () => {
    beforeEach(() => {
      row['createLayout']();
      row.content = mockContent; // This will make numberOfItems = 3
      row.container = { id: 'container', appendChild: vi.fn(), removeChild: vi.fn() } as any;
      // Set up nodePool and fontManager since @inject is mocked
      row.layout['nodePool'] = {
        get: vi.fn().mockImplementation(() => ({
          id: '',
          visible: true,
          update: vi.fn(),
          appendChild: vi.fn(),
          removeChild: vi.fn(),
          setData: vi.fn(),
          setFocused: vi.fn(),
          setIndex: vi.fn()
        })),
        release: vi.fn(),
      } as any;
      row.layout['fontManager'] = {
        getFontWithKey: vi.fn().mockImplementation((key: string) => ({
          id: '',
          visible: true,
          update: vi.fn(function (this: any, props: any) {
            Object.assign(this, props);
          }),
          appendChild: vi.fn(),
          translation: [0, 0],
          text: '',
          width: 0,
          height: 0,
        })),
        fontLabel: {} as any,
        getFont: vi.fn().mockImplementation((nameOrPath: string, size?: number | undefined) => ({
          id: '',
          visible: true,
          update: vi.fn(function (this: any, props: any) {
            Object.assign(this, props);
          }),
          appendChild: vi.fn(),
          translation: [0, 0],
          text: '',
          width: 0,
          height: 0,
        })),
        cachedFonts: {}
      } as any;
      row.layout.assignRow(row); // This sets the row reference in the layout
      row.focusedIndex = 0;
    });

    it('should jump to valid index within bounds', () => {
      row.jumpToItemIndex(1);

      expect(row.focusedIndex).toBe(1);
      expect(row.startIndex).toBe(1);
      expect(row.targetIndex).toBe(1);
      expect(row.layout.virtualPosition).toBe(0);
      expect(row['direction']).toBe(0);
      expect(row['currentTime']).toBe(0);
      expect(row['isAnimating']).toBe(false);
    });

    it('should clamp negative index to 0', () => {
      row.jumpToItemIndex(-5);

      expect(row.focusedIndex).toBe(0);
      expect(row.startIndex).toBe(0);
      expect(row.targetIndex).toBe(0);
    });

    it('should clamp index beyond numberOfItems to last item', () => {
      row.jumpToItemIndex(10);

      expect(row.focusedIndex).toBe(2); // numberOfItems - 1
      expect(row.startIndex).toBe(2);
      expect(row.targetIndex).toBe(2);
    });

    it('should handle jumping to first item', () => {
      row.focusedIndex = 2; // Start at last item
      row.jumpToItemIndex(0);

      expect(row.focusedIndex).toBe(0);
      expect(row.startIndex).toBe(0);
      expect(row.targetIndex).toBe(0);
    });

    it('should handle jumping to last item', () => {
      row.jumpToItemIndex(2);

      expect(row.focusedIndex).toBe(2);
      expect(row.startIndex).toBe(2);
      expect(row.targetIndex).toBe(2);
    });

    it('should handle empty row (numberOfItems = 0)', () => {
      const emptyContent = { ...mockContent, items: [] };
      row.content = emptyContent;
      row.jumpToItemIndex(0);

      expect(row.focusedIndex).toBe(0);
      expect(row.startIndex).toBe(0);
      expect(row.targetIndex).toBe(0);
    });

    it('should reset animation state', () => {
      // Set up some animation state
      row.isAnimating = true;
      row['direction'] = 1;
      row['currentTime'] = 100;
      row.layout.virtualPosition = 50;

      row.jumpToItemIndex(1);

      expect(row.isAnimating).toBe(false);
      expect(row['direction']).toBe(0);
      expect(row['currentTime']).toBe(0);
      expect(row.layout.virtualPosition).toBe(0);
    });
  });

  describe('integration with layout', () => {
    it('should work with ListRowLayout for height calculations', () => {
      row.layout = new ListRowLayout();
      row.cellSize = mockContent.settings?.cellSize ?? [640, 480];
      row.cellPadding = mockContent.settings?.spacing ?? 10;
      row.headerHeight = mockContent.settings?.headerSettings?.height ?? 0;
      row.initialHeight = undefined; // Reset so calculateRowHeight computes it

      const height = row['calculateRowHeight'](mockContent);

      expect(height).toBe(430); // Verified calculation
    });
  });

  describe('getFocusInfo()', () => {
    const navigationContent: ICollectionViewDataSourceRow = {
      id: 'list-row',
      index: 0,
      data: { label: 'List' },
      items: new Array(20).fill(0).map((_, i) => ({ id: `i${i}`, title: `Item ${i}` })),
      settings: {
        cellSize: [200, 120],
        spacing: 10,
        contentOffset: [20, 30],
        headerSettings: { headerAppearance: 'none' },
        focusSettings: {
          indicatorImageUri: 'focus.png',
          indicatorBlendColor: '#ff0000',
          hideFocusIndicator: false,
          focusedScale: 1.1,
          feedbackOffsets: [5, 10, 15, 20],
        },
      },
    } as any;

    beforeEach(() => {
      row.mount(mockView, navigationContent);
      row.index = 0;
      row.xOffset = 20;
      row.screenYPosition = 30;
      row.headerHeight = 0;
    });

    it('uses fixed focus animation strategy by default', () => {
      expect(row.getFocusAnimationStrategy()).toBeInstanceOf(HorizontalFixedFocusAnimationStrategy);
    });

    it('returns focus info for valid index via base class', () => {
      const focusInfo = row.getFocusInfo(2);

      expect(focusInfo.rowIndex).toBe(0);
      expect(focusInfo.itemIndex).toBe(2);
      expect(focusInfo.size).toEqual([200, 120]);
      expect(focusInfo.imageUri).toBe('focus.png');
      expect(focusInfo.color).toBe('#ff0000');
      expect(focusInfo.hideFocusIndicator).toBe(false);
      expect(focusInfo.focusedScale).toBe(1.1);
      expect(focusInfo.feedbackOffsets).toEqual([5, 10, 30, 40]);
    });

    it('uses focusedIndex when index is -1', () => {
      row.focusedIndex = 5;

      expect(row.getFocusInfo(-1).itemIndex).toBe(5);
    });

    it('clamps negative index to 0', () => {
      expect(row.getFocusInfo(-5).itemIndex).toBe(0);
    });

    it('clamps index beyond numberOfItems to last item', () => {
      expect(row.getFocusInfo(25).itemIndex).toBe(19);
    });

    it('uses offset as targetTranslation with fixed focus strategy', () => {
      const focusInfo = row.getFocusInfo(1);

      expect(focusInfo.targetTranslation).toEqual([20, 30]);
    });

    it('uses floating strategy targetTranslation when configured in focus settings', () => {
      const floatingContent = {
        ...navigationContent,
        settings: {
          ...navigationContent.settings,
          focusSettings: {
            ...navigationContent.settings?.focusSettings,
            horizAnimSettings: RowFocusAnimationStrategy.Floating,
          },
        },
      } as ICollectionViewDataSourceRow;

      row.mount(mockView, floatingContent);
      row.layout.getHorizontalVirtualPositionForIndex = vi.fn().mockReturnValue(220);
      row.layout.virtualPosition = 50;
      row.layout.getCellWidth = vi.fn().mockReturnValue(100);

      expect(row.getFocusAnimationStrategy()).toBeInstanceOf(HorizontalFloatingFocusAnimationStrategy);
      // screenX = virtualX - virtualPosition + xOffset; Y from content offset
      expect(row.getFocusInfo(2).targetTranslation).toEqual([190, 30]);
      expect(row.layout.getHorizontalVirtualPositionForIndex).toHaveBeenCalledWith(2);
    });
  });

  describe('getBoundaryItemIndexWhenMovingVertically()', () => {
    beforeEach(() => {
      row.mount(mockView, {
        ...mockContent,
        items: new Array(20).fill(0).map((_, i) => ({ id: `i${i}` })),
      } as ICollectionViewDataSourceRow);
    });

    it('returns last item when moving down', () => {
      expect(row.getBoundaryItemIndexWhenMovingVertically(1)).toBe(19);
    });

    it('returns first item when moving up', () => {
      expect(row.getBoundaryItemIndexWhenMovingVertically(-1)).toBe(0);
    });
  });

  describe('getItemIndexWhenEnteringRowVertically()', () => {
    beforeEach(() => {
      row.mount(mockView, {
        ...mockContent,
        items: new Array(20).fill(0).map((_, i) => ({ id: `i${i}` })),
      } as ICollectionViewDataSourceRow);
    });

    it('returns first item when entering from above', () => {
      expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(0);
    });

    it('returns last item when entering from below', () => {
      expect(row.getItemIndexWhenEnteringRowVertically(-1)).toBe(19);
    });
  });

  describe('getRowTargetItemIndexForVerticalSingleMove()', () => {
    beforeEach(() => {
      row.mount(mockView, {
        ...mockContent,
        items: new Array(20).fill(0).map((_, i) => ({ id: `i${i}` })),
      } as ICollectionViewDataSourceRow);
      row.focusedIndex = 5;
    });

    it('returns focusedIndex for FocusOnPreviousItem strategy', () => {
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnPreviousItem;

      expect(row.getRowTargetItemIndexForVerticalSingleMove(1)).toBe(5);
    });

    it('returns selectedIndex when FocusOnSelectedItem and selectedIndex is set', () => {
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnSelectedItem;
      row.selectedIndex = 8;

      expect(row.getRowTargetItemIndexForVerticalSingleMove(-1)).toBe(8);
    });

    it('falls back to focusedIndex when FocusOnSelectedItem and selectedIndex is -1', () => {
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnSelectedItem;
      row.selectedIndex = -1;

      expect(row.getRowTargetItemIndexForVerticalSingleMove(1)).toBe(5);
    });
  });

  describe('animateBetweenIndexesUsingTime()', () => {
    it('is a no-op for ListRow', () => {
      row.mount(mockView, mockContent);
      row.targetIndex = 1;
      row.startIndex = 0;

      const event: RenderEvent = {
        reason: RenderEventReason.None,
        delta: 16,
        isForced: false,
      } as RenderEvent;

      expect(() => row.animateBetweenIndexesUsingTime(event)).not.toThrow();
      expect(row.layout.virtualPosition).toBe(0);
    });
  });
});
