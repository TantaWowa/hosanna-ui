/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, beforeEach, afterEach, expect, vi } from 'vitest';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { ApplyChangesRenderEvent, CollectionEventType, CollectionViewDirection, CollectionViewReadingDirection, ICollectionViewDataSourceRow, RenderEvent, RenderEventReason, RowState, CollectionViewDataSourceType, CollectionViewDataSourceLoadingStrategy, RowCallbackType, DataSourceItemState, RowFocusAnimationStrategy } from './CollectionViewAPI';
import { ViewStatus } from '../hosanna-ui/hosanna-api';
import { addWebGlobals } from '../hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { HorizontalFixedFocusAnimationStrategy } from './focusStrategies/HorizontalFixedFocusAnimationStrategy';
import { HorizontalFloatingFocusAnimationStrategy } from './focusStrategies/HorizontalFloatingFocusAnimationStrategy';
import { HorizontalHybridFocusAnimationStrategy } from './focusStrategies/HorizontalHybridFocusAnimationStrategy';

function easedPercentToNextItem(percentToNextItem: number): number {
  return 1 - (1 - percentToNextItem) ** 2.5;
}

class TestRow extends BaseCollectionViewRow<BaseCollectionViewLayout> {
  protected override createLayout(): void {
    this.layout = new BaseCollectionViewLayout();
  }
}

function addFocusInfoParentStubs(parent: any): any {
  parent.getFocusManager = vi.fn(() => ({}));
  parent.getCachedNextRowVirtualY = vi.fn(() => 0);
  parent.getVerticalFocusAnimationStrategy = vi.fn(() => ({
    getRowYPositionForItemIndex: vi.fn((row: BaseCollectionViewRow<BaseCollectionViewLayout>) => row.screenYPosition),
  }));
  return parent;
}

function createMockNodePool() {
  return {
    get: vi.fn((_type: string) => ({
      update: vi.fn(),
      text: '',
      translation: [0, 0],
      size: [0, 0],
      visible: true,
    })),
    release: vi.fn(),
    prepopulate: vi.fn(),
    getPoolCounts: vi.fn(() => ({})),
  };
}

function createMockFontManager() {
  return {
    getFontWithKey: vi.fn(() => undefined),
  };
}

beforeEach(() => {
  const globalAA = GetGlobalAA() as any;
  if (!globalAA.__hs_container) {
    globalAA.__hs_container = {};
  }
  const container = globalAA.__hs_container;
  if (!container.instancePool) container.instancePool = { get: vi.fn(), release: vi.fn(), prepopulate: vi.fn(), getPoolCounts: vi.fn(() => ({})) };
  if (!container.nodePool) container.nodePool = createMockNodePool();
  if (!container.fontManager) container.fontManager = createMockFontManager();
  if (!container.viewFragmentProvider) container.viewFragmentProvider = { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() };
});

describe('BaseCollectionViewRow item focus events', () => {
  beforeAll(() => {
    addWebGlobals();
    // Provide minimal dependency injection container entries used by @inject decorators
    const mockInstancePool = {
      get: vi.fn((_key: string) => {
        // Return a very small stub implementing the needed cell interface
        return {
          _cacheKey: 'cells.default',
          index: -1,
          row: undefined,
          item: undefined,
          setContent(row: any, item: any) { this.row = row; this.item = item; },
          applyViewStatus: vi.fn(),
          renderAt: vi.fn(),
          setVisible: vi.fn(),
          applyScale: vi.fn(),
          getFocusHolder: vi.fn(),
          onWillReuse: vi.fn(),
          onWillRelease: vi.fn()
        };
      }),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getPoolCounts: vi.fn(() => ({}))
    };

    const mockViewFragmentProvider = {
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
        viewStatus: ViewStatus.Normal
      })),
      applyViewStatus: vi.fn((fragment, status) => { fragment.viewStatus = status; }),
      synchronizeRemovedViews: vi.fn(),
    };

    SetGlobalAA({ __hs_container: { instancePool: mockInstancePool, viewFragmentProvider: mockViewFragmentProvider }, __hs_ioc: { resolve: () => undefined } });
  });

  it('emits only ItemBlurred at start and ItemFocused at end across multiple deltas', () => {
    const row = new TestRow();
    const events: any[] = [];

    // Minimal parent view stub
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const parent: any = {
      container: {},
      isInFocusChain: vi.fn(() => false),
      focusedIndices: [0, 0],
      // MOCK nodePool to prevent "Cannot read properties of undefined (reading 'nodePool')"
      nodePool: {
        acquire: vi.fn(() => ({
          // minimal node wrapper used by layout / row
          node: {},
          setData: vi.fn(),
          setFocused: vi.fn(),
          setIndex: vi.fn()
        })),
        release: vi.fn(),
        forEach: vi.fn(),
        size: 0
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      getFocusManager: () => ({
        renderWhileMovingBetweenItems: (_p: number) => {
          // noop in this test; Row handles completion events itself
        },
        setNextFocusInfo: () => { }
      }),
      dispatchItemFocusEvent: (
        eventType: CollectionEventType,
        rowIndex: number,
        itemIndex?: number,
        percent?: number,
        direction?: CollectionViewDirection
      ) => {
        events.push(['item', eventType, rowIndex, itemIndex, percent, direction]);
      },
      dispatchItemFocusProgressEvent: vi.fn(),
      getCachedNextRowVirtualY: vi.fn(() => 0),
      getVerticalFocusAnimationStrategy: vi.fn(() => ({
        getRowYPositionForItemIndex: vi.fn((mountedRow: BaseCollectionViewRow<BaseCollectionViewLayout>) => mountedRow.screenYPosition),
      })),
    };

    // Content with 3 items
    const content: ICollectionViewDataSourceRow = {
      id: 'row-0',
      data: {},
      items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] as any,
      // Disable header to avoid requiring nodePool/fontManager injection during configureHeader
      settings: { height: 400, cellSize: [100, 100], spacing: 10, headerSettings: { headerAppearance: 'none' } }
    };

    // Mount and configure row
    row.mount(parent, content);
    // Avoid layout.render calls during animation by enabling floating focus and reporting on-screen
    // Monkey-patch layout helpers for on-screen detection
    (row.layout as any).isIndexInModifiedFloatingFocusAreaAtPosition = () => true;

    // Animate to next item
    row.prepareForAnimationToItemIndex(1, false);

    // First render will configure for next item
    const renderEvent: RenderEvent = {
      reason: RenderEventReason.None,
      delta: 50,
      isForced: false
    } as RenderEvent;
    row.render(renderEvent);

    // Multiple deltas: 0(no-op), 0.3(start), 0.6(mid), 1.0(end)
    renderEvent.delta = 0; // no-op
    row.render(renderEvent);
    renderEvent.delta = 50; // start
    row.render(renderEvent);
    renderEvent.delta = 50; // mid
    row.render(renderEvent);

    // Complete movement to trigger ItemFocused
    renderEvent.delta = 200; // ensure completion
    row.render(renderEvent as ApplyChangesRenderEvent);

    const itemBlurredCount = events.filter((e: any[]) => e[0] === 'item' && e[1] === CollectionEventType.ItemBlurred).length;
    const itemFocusedCount = events.filter((e: any[]) => e[0] === 'item' && e[1] === CollectionEventType.ItemFocused).length;
    const noRowEvents = events.every((e: any[]) => e[0] === 'item');

    expect(itemBlurredCount).toBe(1);
    expect(itemFocusedCount).toBe(1);
    expect(noRowEvents).toBe(true);
    expect(parent.dispatchItemFocusProgressEvent).not.toHaveBeenCalled();
  });

  it('caches the high-fidelity opt-in at mount and dispatches progress for both items', () => {
    const row = new TestRow();
    const hasHighFidelityItemFocusHandlers = vi.fn(() => true);
    const dispatchItemFocusProgressEvent = vi.fn();
    const mockDataSource = { onContentReady: vi.fn() };
    const parent: any = {
      container: {},
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      hasHighFidelityItemFocusHandlers,
      dispatchItemFocusProgressEvent,
      getFocusManager: () => ({
        renderWhileMovingBetweenItems: vi.fn(),
        setNextFocusInfo: vi.fn(),
      }),
      getCachedNextRowVirtualY: vi.fn(() => 0),
      getVerticalFocusAnimationStrategy: vi.fn(() => ({
        getRowYPositionForItemIndex: vi.fn(() => 0),
      })),
    };
    const content: ICollectionViewDataSourceRow = {
      id: 'hero-row',
      index: 0,
      data: {},
      items: [{ id: 'a' }, { id: 'b' }] as any,
      settings: {
        height: 400,
        cellSize: [100, 100],
        headerSettings: { headerAppearance: 'none' },
      },
    };

    row.mount(parent, content);
    row.startIndex = 0;
    row.nextItemIndex = 1;
    (row as any).updateFocusTracker(0.4);

    expect(hasHighFidelityItemFocusHandlers).toHaveBeenCalledTimes(1);
    expect(dispatchItemFocusProgressEvent).toHaveBeenNthCalledWith(
      1,
      CollectionEventType.ItemBlurring,
      0,
      0,
      0.4,
      CollectionViewDirection.Forward
    );
    expect(dispatchItemFocusProgressEvent).toHaveBeenNthCalledWith(
      2,
      CollectionEventType.ItemFocusing,
      0,
      1,
      0.4,
      CollectionViewDirection.Forward
    );

    hasHighFidelityItemFocusHandlers.mockReturnValue(false);
    (row as any).updateFocusTracker(0.7);
    expect(hasHighFidelityItemFocusHandlers).toHaveBeenCalledTimes(1);
    expect(dispatchItemFocusProgressEvent).toHaveBeenCalledTimes(4);
  });
});

describe('BaseCollectionViewRow constructor and initialization', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  it('should initialize with default values', () => {
    const row = new TestRow();

    expect(row.rowState).toBe(RowState.None);
    expect(row.isFocusable).toBe(true);
    expect(row.focusTarget).toBeUndefined();
    expect(row.isHidden).toBe(false);
    expect(row.calculatedHeight).toBe(0);
    expect(row.initialHeight).toBeUndefined();
    expect(row.id).toBe('');
    expect(row._hid).toBeDefined();
    expect(row.isOnScreen).toBe(false);
    expect(row.index).toBe(0);
    expect(row.content).toBeUndefined();
    expect(row.parent).toBeUndefined();
    expect(row.renderedListPosition).toBe(0);
    expect(row.lastRenderedY).toBe(0);
    expect(row.container).toBeUndefined();
    expect(row.canReceiveFocus).toBe(false);
    expect(row.viewportWidth).toBe(1920);
    expect(row.focusedIndex).toBe(0);
    expect(row.speed).toBe(150);
    expect(row.baseAnimationDuration).toBe(200);
    expect(row.fastScrollDuration).toBe(100);
    expect(row.startIndex).toBe(-1);
    expect(row.targetIndex).toBe(0);
  });

  it('should create a layout instance', () => {
    const row = new TestRow();
    expect(row.layout).toBeInstanceOf(BaseCollectionViewLayout);
  });

  it('should generate unique hid', () => {
    const row1 = new TestRow();
    const row2 = new TestRow();
    expect(row1._hid).not.toBe(row2._hid);
    expect(typeof row1._hid).toBe('string');
    expect(row1._hid.length).toBeGreaterThan(0);
  });
});

describe('BaseCollectionViewRow getHeight', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  it('should return height when not hidden and has items', () => {
    const row = new TestRow();
    row.calculatedHeight = 500;
    row.isHidden = false;

    // Mock layout to have items
    Object.defineProperty(row.layout, 'numberOfItems', { value: 5 });

    expect(row.getHeight()).toBe(500);
  });

  it('should return 0 when hidden', () => {
    const row = new TestRow();
    row.calculatedHeight = 500;
    row.isHidden = true;

    Object.defineProperty(row.layout, 'numberOfItems', { value: 5 });

    expect(row.getHeight()).toBe(0);
  });

  it('should return 0 when no items', () => {
    const row = new TestRow();
    row.calculatedHeight = 500;
    row.isHidden = false;

    Object.defineProperty(row.layout, 'numberOfItems', { value: 0 });

    expect(row.getHeight()).toBe(0);
  });
});

describe('BaseCollectionViewRow mount', () => {
  beforeAll(() => {
    addWebGlobals();
    SetGlobalAA({
      __hs_container: {
        instancePool: {},
        viewFragmentProvider: { synchronizeRemovedViews: vi.fn() },
        nodePool: {
          get: vi.fn(() => ({
            update: vi.fn(),
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          acquire: vi.fn(() => ({
            node: {
              update: vi.fn()
            },
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          release: vi.fn(),
          forEach: vi.fn(),
          size: 0
        },
        fontManager: {
          getFontWithKey: vi.fn(() => ({}))
        }
      },
      __hs_ioc: { resolve: () => undefined }
    });
  });

  it('should mount row with content and parent', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        type: 'container',
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    const mockFocusManager = { type: 'focusManager' };
    mockParent.getFocusManager = vi.fn(() => mockFocusManager);

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: { title: 'Test' },
      items: [{ id: 'item1' }, { id: 'item2' }],
      settings: { height: 300, cellSize: [100, 100] }
    };

    row.mount(mockParent, content);

    expect(row.parent).toBe(mockParent);
    expect(row.container).toBe(mockParent.container);
    expect(row.index).toBeUndefined(); // content.index is undefined
    expect(row.content).toBe(content);
    expect(row.initialHeight).toBe(300);
    expect(row.focusManager).toBe(mockFocusManager);
    expect(mockParent.getFocusManager).toHaveBeenCalled();
    expect(mockDataSource.onContentReady).toHaveBeenCalledWith(content, content.items, undefined);
  });

  it('inherits horizontal animation durations from its collection view', () => {
    const row = new TestRow();
    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [{ id: 'item1' }],
      settings: { height: 300, cellSize: [100, 100] },
    };
    const mockParent = {
      baseAnimationDuration: 260,
      fastScrollDuration: 130,
      container: { appendChild: vi.fn() },
      getDataSource: vi.fn(() => ({ onContentReady: vi.fn() })),
      getFocusManager: vi.fn(() => ({})),
      rowCallbacksProvider: undefined,
    } as any;

    row.mount(mockParent, content);

    expect(row.baseAnimationDuration).toBe(260);
    expect(row.fastScrollDuration).toBe(130);
  });

  it('should use default height when not specified in content', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    addFocusInfoParentStubs(mockParent);

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: []
    };

    row.mount(mockParent, content);
    expect(row.initialHeight).toBeUndefined(); // no height specified in content
  });

  it('should set useMixedCellStyleKeys from row settings when provided', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    addFocusInfoParentStubs(mockParent);

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [],
      settings: {
        useMixedCellStyleKeys: true,
        headerSettings: { headerAppearance: 'none' },
      }
    };

    row.mount(mockParent, content);
    expect(row.useMixedCellStyleKeys).toBe(true);
  });

  it('should set useMixedFocusSettings from row settings when provided', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    addFocusInfoParentStubs(mockParent);

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [],
      settings: {
        useMixedFocusSettings: true,
        headerSettings: { headerAppearance: 'none' },
      }
    };

    row.mount(mockParent, content);
    expect(row.useMixedFocusSettings).toBe(true);
  });

  it('should leave useMixedCellStyleKeys false when omitted in settings', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    addFocusInfoParentStubs(mockParent);

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [],
      settings: { headerSettings: { headerAppearance: 'none' } },
    };

    row.mount(mockParent, content);
    expect(row.useMixedCellStyleKeys).toBe(false);
  });

  it('should leave useMixedFocusSettings false when omitted in settings', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    addFocusInfoParentStubs(mockParent);

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [],
      settings: { headerSettings: { headerAppearance: 'none' } },
    };

    row.mount(mockParent, content);
    expect(row.useMixedFocusSettings).toBe(false);
  });

  it('should leave isFocusable true when omitted in settings', () => {
    const row = new TestRow();
    const mockDataSource = { onContentReady: vi.fn() };
    const mockParent = {
      container: { appendChild: vi.fn() },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    addFocusInfoParentStubs(mockParent);

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [{ id: 'i1' }],
      settings: {},
    };

    row.mount(mockParent, content);
    expect(row.isFocusable).toBe(true);
  });

  it('should set isFocusable from settings when provided', () => {
    const row = new TestRow();
    const mockDataSource = { onContentReady: vi.fn() };
    const mockParent = {
      container: { appendChild: vi.fn() },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    addFocusInfoParentStubs(mockParent);

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [{ id: 'i1' }],
      settings: { isFocusable: false },
    };

    row.mount(mockParent, content);
    expect(row.isFocusable).toBe(false);
  });
});

describe('BaseCollectionViewRow animation methods', () => {
  beforeAll(() => {
    addWebGlobals();
    SetGlobalAA({
      __hs_container: {
        instancePool: {},
        viewFragmentProvider: { synchronizeRemovedViews: vi.fn() },
        nodePool: {
          get: vi.fn(() => ({
            update: vi.fn(),
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          acquire: vi.fn(() => ({
            node: {
              update: vi.fn()
            },
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          release: vi.fn(),
          forEach: vi.fn(),
          size: 0
        },
        fontManager: {
          getFontWithKey: vi.fn(() => ({}))
        }
      },
      __hs_ioc: { resolve: () => undefined }
    });
  });

  it('should animate to item index', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    addFocusInfoParentStubs(mockParent);

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
    };

    row.mount(mockParent, content);

    // Mock layout methods
    row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index) => index * 100);
    Object.defineProperty(row.layout, 'numberOfItems', { value: 4, configurable: true });
    Object.defineProperty(row.layout, 'virtualPosition', { value: 0, writable: true, configurable: true });

    row.prepareForAnimationToItemIndex(2, false);

    expect(row.targetIndex).toBe(2);
    expect(row.startIndex).toBe(0); // current focusedIndex
    expect((row as any).direction).toBe(1); // forward
    expect((row as any).isFastScroll).toBe(false);
  });

  it('should clamp prepareForAnimationToItemIndex to valid range', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    addFocusInfoParentStubs(mockParent);

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [{ id: 'a' }, { id: 'b' }]
    };

    row.mount(mockParent, content);
    row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index) => index * 100);
    Object.defineProperty(row.layout, 'numberOfItems', { value: 2 });
    Object.defineProperty(row.layout, 'virtualPosition', { value: 0, writable: true });

    // Test upper bound
    row.prepareForAnimationToItemIndex(10, false);
    expect(row.targetIndex).toBe(1);

    // Test lower bound
    row.prepareForAnimationToItemIndex(-5, false);
    expect(row.targetIndex).toBe(0);
  });

  it('should jump to item index without animation', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    mockParent.getFocusManager = vi.fn(() => ({}));
    mockParent.updateFocusedCellXPosition = vi.fn();

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    };

    row.mount(mockParent, content);

    // Mock layout methods
    row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index) => index * 100);
    row.layout.calculateVisibleCells = vi.fn();
    row.layout.render = vi.fn();
    Object.defineProperty(row.layout, 'numberOfItems', { value: 3 });
    Object.defineProperty(row.layout, 'virtualPosition', { value: 0, writable: true });

    row.jumpToItemIndex(2);

    expect(row.targetIndex).toBe(2);
    expect(row.startIndex).toBe(2);
    expect(row.focusedIndex).toBe(2);
    expect(row.isAnimating).toBe(false);
    expect(row.layout.virtualPosition).toBe(200); // 2 * 100
    expect(row.layout.calculateVisibleCells).toHaveBeenCalledWith(200, 0, true);
    expect(row.layout.render).toHaveBeenCalled();
  });

  it('should no-op jumpToItemIndex when target is already focused', () => {
    const row = new TestRow();
    const mockDataSource = { onContentReady: vi.fn() };
    const mockParent = {
      container: { appendChild: vi.fn() },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    mockParent.getFocusManager = vi.fn(() => ({}));
    mockParent.updateFocusedCellXPosition = vi.fn();

    row.mount(mockParent, {
      id: 'test-row',
      data: {},
      items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    });
    row.focusedIndex = 2;
    row.layout.calculateVisibleCells = vi.fn();
    row.layout.render = vi.fn();

    row.jumpToItemIndex(2);

    expect(row.layout.calculateVisibleCells).not.toHaveBeenCalled();
    expect(row.layout.render).not.toHaveBeenCalled();
  });

  it('should handle jumpToItemIndex with backward direction', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    mockParent.getFocusManager = vi.fn(() => ({}));
    mockParent.updateFocusedCellXPosition = vi.fn();

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    };

    row.mount(mockParent, content);
    row.focusedIndex = 2; // Start at index 2

    row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index) => index * 100);
    row.layout.calculateVisibleCells = vi.fn();
    row.layout.render = vi.fn();
    Object.defineProperty(row.layout, 'numberOfItems', { value: 3 });
    Object.defineProperty(row.layout, 'virtualPosition', { value: 200, writable: true });

    row.jumpToItemIndex(0);

    expect((row as any).direction).toBe(-1); // backward
    expect(row.targetIndex).toBe(0);
    expect(row.focusedIndex).toBe(0);
  });
});

describe('BaseCollectionViewRow focus methods', () => {
  beforeAll(() => {
    addWebGlobals();
    SetGlobalAA({
      __hs_container: {
        instancePool: {},
        viewFragmentProvider: { synchronizeRemovedViews: vi.fn() },
        nodePool: createMockNodePool(),
        fontManager: createMockFontManager(),
      },
      __hs_ioc: { resolve: () => undefined },
    });
  });

  it('should build focus info for the requested item index', () => {
    const row = new TestRow();
    const mockDataSource = { onContentReady: vi.fn() };
    const mockParent = {
      container: { appendChild: vi.fn() },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      getFocusManager: vi.fn(() => ({})),
      getCachedNextRowVirtualY: vi.fn(() => 0),
      getVerticalFocusAnimationStrategy: vi.fn(() => ({
        getRowYPositionForItemIndex: vi.fn((mountedRow: BaseCollectionViewRow<BaseCollectionViewLayout>) => mountedRow.screenYPosition),
      })),
    } as any;

    row.mount(mockParent, {
      id: 'test-row',
      index: 3,
      data: {},
      items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      settings: {
        cellSize: [150, 80],
        contentOffset: [20, 0],
        headerSettings: { height: 60 },
        focusSettings: {
          indicatorImageUri: 'pkg:/row-focus.9.png',
          indicatorBlendColor: '#ffffff',
          feedbackOffsets: [1, 2, 3, 4],
        },
      },
    });

    const result = row.getFocusInfo(2);

    expect(result.rowIndex).toBe(3);
    expect(result.itemIndex).toBe(2);
    expect(result.size).toEqual([150, 80]);
    expect(result.imageUri).toBe('pkg:/row-focus.9.png');
    expect(result.color).toBe('#ffffff');
    expect(result.targetTranslation).toEqual([20, 60]);
    expect(result.feedbackOffsets).toEqual([1, 2, 6, 8]);
  });

  it('should use focusedIndex when no index is provided', () => {
    const row = new TestRow();
    const mockDataSource = { onContentReady: vi.fn() };
    const mockParent = {
      container: { appendChild: vi.fn() },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      getFocusManager: vi.fn(() => ({})),
      getCachedNextRowVirtualY: vi.fn(() => 0),
      getVerticalFocusAnimationStrategy: vi.fn(() => ({
        getRowYPositionForItemIndex: vi.fn((mountedRow: BaseCollectionViewRow<BaseCollectionViewLayout>) => mountedRow.screenYPosition),
      })),
    } as any;

    row.mount(mockParent, {
      id: 'test-row',
      index: 0,
      data: {},
      items: [{ id: 'a' }, { id: 'b' }],
      settings: { cellSize: [100, 50] },
    });
    row.focusedIndex = 1;

    const result = row.getFocusInfo();

    expect(result.itemIndex).toBe(1);
  });

  it('should clamp focus info index to valid bounds', () => {
    const row = new TestRow();
    const mockDataSource = { onContentReady: vi.fn() };
    const mockParent = {
      container: { appendChild: vi.fn() },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      getFocusManager: vi.fn(() => ({})),
      getCachedNextRowVirtualY: vi.fn(() => 0),
      getVerticalFocusAnimationStrategy: vi.fn(() => ({
        getRowYPositionForItemIndex: vi.fn((mountedRow: BaseCollectionViewRow<BaseCollectionViewLayout>) => mountedRow.screenYPosition),
      })),
    } as any;

    row.mount(mockParent, {
      id: 'test-row',
      index: 0,
      data: {},
      items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      settings: { cellSize: [100, 50] },
    });

    expect(row.getFocusInfo(-5).itemIndex).toBe(0);
    expect(row.getFocusInfo(10).itemIndex).toBe(2);
  });

  it('should return cell width from cellSize', () => {
    const row = new TestRow();
    row.cellSize = [175, 90];
    expect(row.getCellWidthForIndex(2)).toBe(175);
  });

  it('should delegate horizontal navigation to layout', () => {
    const row = new TestRow();
    row.layout.getTargetItemIndexInHorizontalDirection = vi.fn().mockReturnValue(5);

    expect(row.getNextItemIndexWhenMovingHorizontallyWithinRow(1)).toBe(5);
    expect(row.layout.getTargetItemIndexInHorizontalDirection).toHaveBeenCalledWith(1, false);
  });

  it('should return focused index for vertical single move with fixed focus strategy', () => {
    const row = new TestRow();
    row.focusedIndex = 4;

    expect(row.getRowTargetItemIndexForVerticalSingleMove(1)).toBe(4);
    expect(row.getBoundaryItemIndexWhenMovingVertically(-1)).toBe(4);
    expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(4);
  });

  it('should get focus percent when distance is valid', () => {
    const row = new TestRow();

    // Set up valid focus tracking state
    (row as any).distanceToTravel = 200;
    (row as any).direction = 1;
    Object.defineProperty(row.layout, 'virtualPosition', { value: 50 });
    (row as any).nextVirtualPosition = 150;
    (row as any).lastFocusedVirtualPosition = 0;

    const result = row.getFocusPercent();
    expect(result).toBe(0.5); // 1.0 - ((150 - 50) / 200) = 1.0 - 0.5 = 0.5
  });

  it('should return 1 when distance to travel is 0', () => {
    const row = new TestRow();
    (row as any).distanceToTravel = 0;

    const result = row.getFocusPercent();
    expect(result).toBe(1);
  });

  it('should return 1 when virtual positions are invalid', () => {
    const row = new TestRow();
    (row as any).distanceToTravel = 100;
    (row as any).nextVirtualPosition = -1;
    (row as any).lastFocusedVirtualPosition = -1;

    const result = row.getFocusPercent();
    expect(result).toBe(1);
  });

  it('should update cells view status on focus change', () => {
    const row = new TestRow();

    const mockCell0 = { applyViewStatus: vi.fn() };
    const mockCell1 = { applyViewStatus: vi.fn() };

    row.getCellForIndex = vi.fn((index) => {
      if (index === 0) return mockCell0 as any;
      if (index === 1) return mockCell1 as any;
      return undefined;
    });

    row.updateCellsViewStatus(0, 1);

    expect(mockCell0.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Normal);
    expect(mockCell1.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Focused);
  });

  it('should handle undefined cells in updateCellsViewStatus', () => {
    const row = new TestRow();

    row.getCellForIndex = vi.fn(() => undefined);

    // Should not throw when cells are undefined
    expect(() => row.updateCellsViewStatus(0, 1)).not.toThrow();
  });
});

describe('BaseCollectionViewRow determineNumberOfColumns', () => {
  beforeAll(() => {
    addWebGlobals();
    SetGlobalAA({
      __hs_container: {
        instancePool: {},
        viewFragmentProvider: { synchronizeRemovedViews: vi.fn() },
        nodePool: createMockNodePool(),
        fontManager: createMockFontManager(),
      },
      __hs_ioc: { resolve: () => undefined },
    });
  });

  function mountRowWithSettings(settings: Record<string, unknown>) {
    const row = new TestRow();
    const mockParent = {
      container: { appendChild: vi.fn() },
      getDataSource: vi.fn(() => ({ onContentReady: vi.fn() })),
      rowCallbacksProvider: undefined,
    } as any;
    mockParent.getFocusManager = vi.fn(() => ({}));

    row.mount(mockParent, {
      id: 'num-cols-row',
      index: 0,
      data: {},
      items: [{ id: 'a' }],
      settings,
    });
    return row;
  }

  it('uses explicit numCols from settings', () => {
    const row = mountRowWithSettings({
      cellSize: [100, 50],
      spacing: 10,
      numCols: 5,
    });

    expect(row.numCols).toBe(5);
  });

  it('clamps explicit numCols below 1 to 1', () => {
    const row = mountRowWithSettings({
      cellSize: [100, 50],
      spacing: 10,
      numCols: 0,
    });

    expect(row.numCols).toBe(1);
  });

  it('calculates numCols from floatingFocusAreaWidth and xOffset when numCols omitted', () => {
    const row = mountRowWithSettings({
      cellSize: [100, 50],
      spacing: 10,
      floatingFocusAreaWidth: 1920,
      contentOffset: [200, 0],
    });

    expect(row.numCols).toBe(Math.floor((1920 - 200) / 110));
    expect(row.numCols).toBe(15);
  });

  it('returns 1 when cell width is zero', () => {
    const row = mountRowWithSettings({
      cellSize: [0, 50],
      spacing: 10,
      floatingFocusAreaWidth: 1920,
    });

    expect(row.numCols).toBe(1);
  });
});

describe('BaseCollectionViewRow focus animation strategy', () => {
  beforeAll(() => {
    addWebGlobals();
    SetGlobalAA({
      __hs_container: { instancePool: {}, viewFragmentProvider: { synchronizeRemovedViews: vi.fn() } },
      __hs_ioc: { resolve: () => undefined },
    });
  });

  function mountTestRow(focusSettings?: { horizAnimSettings?: RowFocusAnimationStrategy }) {
    const row = new TestRow();
    const mockDataSource = { onContentReady: vi.fn() };
    const setNextFocusInfo = vi.fn();
    const mockParent = {
      container: { appendChild: vi.fn() },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      updateFocusedCellXPosition: vi.fn(),
    } as any;
    mockParent.getFocusManager = vi.fn(() => ({
      setNextFocusInfo,
      renderWhileMovingBetweenItems: vi.fn(),
    }));
    mockParent.getCachedNextRowVirtualY = vi.fn(() => 0);
    mockParent.getVerticalFocusAnimationStrategy = vi.fn(() => ({
      getRowYPositionForItemIndex: vi.fn((mountedRow: BaseCollectionViewRow<BaseCollectionViewLayout>) => mountedRow.screenYPosition),
    }));

    row.mount(mockParent, {
      id: 'test-row',
      index: 0,
      data: {},
      items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
      settings: {
        cellSize: [100, 50],
        spacing: 10,
        contentOffset: [20, 0],
        headerSettings: { headerAppearance: 'none' },
        focusSettings,
      },
    });

    row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 110);
    row.layout.calculateVisibleCells = vi.fn();
    row.layout.render = vi.fn();
    row.layout.isIndexInModifiedFloatingFocusAreaAtPosition = vi.fn().mockReturnValue(false);

    return { row, mockParent, setNextFocusInfo };
  }

  it('uses HorizontalFixedFocusAnimationStrategy by default', () => {
    const { row } = mountTestRow();

    expect(row.getFocusAnimationStrategy()).toBeInstanceOf(HorizontalFixedFocusAnimationStrategy);
  });

  it('uses HorizontalFloatingFocusAnimationStrategy when horizAnimSettings is floating', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Floating });

    expect(row.getFocusAnimationStrategy()).toBeInstanceOf(HorizontalFloatingFocusAnimationStrategy);
  });

  it('uses HorizontalHybridFocusAnimationStrategy when horizAnimSettings is hybrid', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Hybrid });

    expect(row.getFocusAnimationStrategy()).toBeInstanceOf(HorizontalHybridFocusAnimationStrategy);
  });

  it('uses offset as targetTranslation with fixed focus strategy', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Fixed });
    row.headerHeight = 40;
    row.screenYPosition = 10;

    expect(row.getFocusInfo(1).targetTranslation).toEqual([20, 50]);
  });

  it('computes targetTranslation from virtual position with floating focus strategy', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Floating });
    row.layout.virtualPosition = 0;

    // index 1 → virtualX 110, screenX = 110 - 0 + xOffset(20) = 130
    expect(row.getFocusInfo(1).targetTranslation).toEqual([130, 0]);
  });

  it('clamps floating targetTranslation X to floating focus area bounds', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Floating });
    row.floatingFocusAreaWidth = 200;
    row.layout.virtualPosition = 0;

    // index 1 → screenX 130, cellWidth 100 → clamp to 200 - 100 = 100
    expect(row.getFocusInfo(1).targetTranslation).toEqual([100, 0]);
  });

  it('hybrid getFocusInfo returns offset when item virtual X is at or before max scroll position', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Hybrid });
    row.floatingFocusAreaWidth = 450;
    row.xOffset = 20;

    // maxVirtualPosition = 330 + 100 - 450 + 20 = 0; index 0 virtualX = 0
    expect(row.getFocusInfo(0).targetTranslation).toEqual([20, 0]);
  });

  it('hybrid getFocusInfo shifts screen X when item is past max scroll position', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Hybrid });
    row.floatingFocusAreaWidth = 460;
    row.xOffset = 20;

    // maxVirtualPosition = 0; index 1 virtualX = 110, delta = -110
    expect(row.getFocusInfo(1).targetTranslation).toEqual([130, 0]);
  });

  it('jumpToItemIndex updates focus without scrolling when target is on screen with floating focus', () => {
    const { row, mockParent, setNextFocusInfo } = mountTestRow({
      horizAnimSettings: RowFocusAnimationStrategy.Floating,
    });
    row.layout.isIndexInModifiedFloatingFocusAreaAtPosition = vi.fn().mockReturnValue(true);
    row.focusedIndex = 0;

    row.jumpToItemIndex(2);

    expect(row.focusedIndex).toBe(2);
    expect(setNextFocusInfo).toHaveBeenCalled();
    expect(row.layout.calculateVisibleCells).not.toHaveBeenCalled();
    expect(row.layout.render).not.toHaveBeenCalled();
    expect(mockParent.updateFocusedCellXPosition).toHaveBeenCalled();
  });

  it('jumpToItemIndex updates focus without scrolling when target capped position equals virtualPosition', () => {
    const { row, mockParent, setNextFocusInfo } = mountTestRow({
      horizAnimSettings: RowFocusAnimationStrategy.Hybrid,
    });
    Object.defineProperty(row.layout, 'numberOfItems', { value: 4, configurable: true });
    row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 110);
    row.floatingFocusAreaWidth = 400;
    row.xOffset = 0;
    row.layout.virtualPosition = 30;
    row.focusedIndex = 0;

    row.jumpToItemIndex(3);

    expect(row.focusedIndex).toBe(3);
    expect(setNextFocusInfo).toHaveBeenCalled();
    expect(row.layout.calculateVisibleCells).not.toHaveBeenCalled();
    expect(row.layout.render).not.toHaveBeenCalled();
    expect(mockParent.updateFocusedCellXPosition).toHaveBeenCalled();
  });

  it('jumpToItemIndex scrolls when target item is off screen with hybrid focus', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Hybrid });
    Object.defineProperty(row.layout, 'numberOfItems', { value: 4, configurable: true });
    row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 110);
    row.floatingFocusAreaWidth = 400;
    row.xOffset = 0;
    row.layout.virtualPosition = 0;
    row.focusedIndex = 0;

    row.jumpToItemIndex(3);

    expect(row.layout.virtualPosition).toBe(30);
    expect(row.focusedIndex).toBe(3);
    expect(row.layout.calculateVisibleCells).toHaveBeenCalled();
    expect(row.layout.render).toHaveBeenCalled();
  });

  it('jumpToItemIndex uses getVirtualPositionAtJumpTo when scrolling with floating focus', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Floating });
    row.layout.isIndexInModifiedFloatingFocusAreaAtPosition = vi.fn().mockReturnValue(false);
    Object.defineProperty(row.layout, 'numberOfItems', { value: 4, configurable: true });
    row.focusedIndex = 0;
    row.floatingFocusAreaWidth = 400;
    row.xOffset = 0;

    row.jumpToItemIndex(3);

    expect(row.layout.virtualPosition).toBe(30);
    expect(row.focusedIndex).toBe(3);
  });

  it('keeps a short RTL floating row anchored to the right leading edge on jumpToItemIndex(0)', () => {
    const { row } = mountTestRow({
      horizAnimSettings: RowFocusAnimationStrategy.Floating,
    });
    row.updateConfiguration({ readingDirection: CollectionViewReadingDirection.RightToLeft });
    row.layout.refreshHorizontalReadingDirection(CollectionViewReadingDirection.RightToLeft);
    row.layout.isIndexInModifiedFloatingFocusAreaAtPosition = vi.fn().mockReturnValue(false);
    Object.defineProperty(row.layout, 'numberOfItems', { value: 2, configurable: true });
    row.cellSize = [100, 100];
    row.cellPadding = 10;
    row.floatingFocusAreaWidth = 600;
    row.xOffset = 40;
    row.focusedIndex = 1;

    row.jumpToItemIndex(0);

    expect(row.layout.virtualPosition).toBe(row.layout.getInitialHorizontalVirtualPosition());
    expect(row.layout.getItemBoundsForIndex(0)?.x).toBe(500);
  });

  it('floating focus strategy scrolls when next item right edge is past floating focus area', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Floating });
    const strategy = row.getFocusAnimationStrategy() as HorizontalFloatingFocusAnimationStrategy;
    row.floatingFocusAreaWidth = 200;
    row.xOffset = 0;
    row.layout.virtualPosition = 0;
    row.nextItemIndex = 1;
    vi.spyOn(row, 'getCellWidthForIndex').mockReturnValue(100);

    strategy.configureForNextItem({} as RenderEvent, 1);

    expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBeCloseTo(
      10 * easedPercentToNextItem(0.5),
    );
  });

  it('floating focus strategy scrolls when next item left edge is before scroll position', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Floating });
    const strategy = row.getFocusAnimationStrategy() as HorizontalFloatingFocusAnimationStrategy;
    row.layout.virtualPosition = 50;
    row.nextItemIndex = 0;
    vi.spyOn(row, 'getCellWidthForIndex').mockReturnValue(100);

    strategy.configureForNextItem({} as RenderEvent, 0);

    expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBeCloseTo(
      50 - 50 * easedPercentToNextItem(0.5),
    );
  });

  it('hybrid focus strategy interpolates toward next item capped at max virtual position', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Hybrid });
    const strategy = row.getFocusAnimationStrategy() as HorizontalHybridFocusAnimationStrategy;
    row.floatingFocusAreaWidth = 400;
    row.xOffset = 0;
    row.startIndex = 0;
    row.nextItemIndex = 1;
    row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 110);
    vi.spyOn(row, 'getCellWidthForIndex').mockReturnValue(100);

    strategy.prepareForAnimationToItemIndex(2, false);
    strategy.configureForNextItem({} as RenderEvent, 1);

    // maxVirtualPosition = 30; lerp from 0 toward 110 at 50% => 55, capped to 30
    expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime( 0.5)).toBe(30);
  });

  it('hybrid focus strategy returns capped position when animation completes', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Hybrid });
    const strategy = row.getFocusAnimationStrategy() as HorizontalHybridFocusAnimationStrategy;
    row.floatingFocusAreaWidth = 400;
    row.xOffset = 0;
    row.startIndex = 0;
    row.nextItemIndex = 3;
    row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 110);
    vi.spyOn(row, 'getCellWidthForIndex').mockReturnValue(100);

    strategy.prepareForAnimationToItemIndex(3, false);
    strategy.configureForNextItem({} as RenderEvent, 3);

    // nextItemPosition = 330, maxVirtualPosition = 30
    expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime( 1)).toBe(30);
  });

  it('clamps first-item animation to the safe-left minimum and reports the applied offset', () => {
    const { row, mockParent } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Hybrid });
    mockParent.getFocusAreaLeft = vi.fn().mockReturnValue(16);
    row.xOffset = 0;
    row.startIndex = 1;
    row.targetIndex = 0;
    row.timeToNextItem = 100;
    (row as any).currentTime = 0;
    (row as any).isNextItemAtTargetPosition = true;
    (row as any).updateFocusTracker = vi.fn();
    vi.spyOn(
      row.getFocusAnimationStrategy(),
      'getVirtualPositionWhileAnimateBetweenIndexesUsingTime'
    ).mockReturnValue(-30);
    const event = {
      reason: RenderEventReason.None,
      delta: 50,
      isForced: false,
    } as RenderEvent;

    row.animateBetweenIndexesUsingTime(event);

    expect(row.layout.virtualPosition).toBe(-16);
    expect(event.virtualX).toBe(-16);
  });

  it('preserves a valid negative RTL animation offset down to the right-anchored trailing item', () => {
    const { row, mockParent } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Fixed });
    mockParent.getFocusAreaLeft = vi.fn().mockReturnValue(60);
    mockParent.getFocusAreaRight = vi.fn().mockReturnValue(380);
    row.horizontalDirectionMultiplier = -1;
    row.xOffset = 20;
    row.startIndex = 2;
    row.targetIndex = 3;
    row.timeToNextItem = 100;
    (row as any).currentTime = 0;
    (row as any).isNextItemAtTargetPosition = true;
    (row as any).updateFocusTracker = vi.fn();
    vi.spyOn(row.layout, 'getHorizontalVirtualPositionForIndex')
      .mockImplementation((index: number) => (3 - index) * 110);
    vi.spyOn(
      row.getFocusAnimationStrategy(),
      'getVirtualPositionWhileAnimateBetweenIndexesUsingTime'
    ).mockReturnValue(-260);
    const event = {
      reason: RenderEventReason.None,
      delta: 50,
      isForced: false,
    } as RenderEvent;

    row.animateBetweenIndexesUsingTime(event);

    expect(row.layout.virtualPosition).toBe(-260);
    expect(event.virtualX).toBe(-260);
  });

  it('configureForNextItem delegates to strategy and updates focus info', () => {
    const { row, setNextFocusInfo } = mountTestRow();
    row.focusedIndex = 0;
    row.targetIndex = 2;
    row.startIndex = 0;
    const getFocusInfoSpy = vi.spyOn(row, 'getFocusInfo');
    const configureStrategySpy = vi.spyOn(row.getFocusAnimationStrategy(), 'configureForNextItem');
    const isNextAtTargetSpy = vi
      .spyOn(row.getFocusAnimationStrategy(), 'isNextItemAtTargetPosition')
      .mockReturnValue(false);

    (row as any).configureForNextItem({
      reason: RenderEventReason.None,
      delta: 0,
      isForced: false,
      position: 100,
    } as RenderEvent);

    expect(configureStrategySpy).toHaveBeenCalledWith(expect.objectContaining({ position: 100 }), 1);
    expect(isNextAtTargetSpy).toHaveBeenCalledWith(1);
    expect(getFocusInfoSpy).toHaveBeenCalledWith(1);
    expect(setNextFocusInfo).toHaveBeenCalled();
    expect(row.isAnimating).toBe(true);
  });

  it('onWillRelease clears focus animation strategy without allocating a fresh helper', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Floating });
    row.layout.onWillRelease = vi.fn();

    row.onWillRelease();

    expect(row.getFocusAnimationStrategy()).toBeUndefined();
  });

  it('onWillReuse resets animation, layout, and focus strategy state to defaults', () => {
    const { row } = mountTestRow({ horizAnimSettings: RowFocusAnimationStrategy.Hybrid });
    row.layout.onWillReuse = vi.fn();

    row.isSticky = true;
    row.isAnimating = true;
    row.focusedIndex = 5;
    row.startIndex = 3;
    row.targetIndex = 7;
    (row as any).currentTime = 500;
    row.timeToNextItem = 200;
    row.timeToTargetItem = 400;
    row.direction = 1;
    row.isFastScroll = true;
    row.viewportWidth = 800;
    row.floatingFocusAreaWidth = 600;
    row.cellSize = [100, 200];
    row.cellPadding = 12;
    row.xOffset = 40;
    row.headerHeight = 50;
    row.screenYPosition = 300;
    row.headerSettings = { title: 'stale' } as any;
    row.focusSettings = { hideFocusIndicator: true };
    row.useMixedCellStyleKeys = true;
    row.useMixedFocusSettings = true;
    row.isFocusable = false;

    row.onWillReuse();

    expect(row.layout.onWillReuse).toHaveBeenCalled();
    expect(row.isSticky).toBe(false);
    expect(row.isAnimating).toBe(false);
    expect(row.focusedIndex).toBe(0);
    expect(row.startIndex).toBe(-1);
    expect(row.targetIndex).toBe(0);
    expect((row as any).currentTime).toBe(0);
    expect(row.timeToNextItem).toBe(0);
    expect(row.timeToTargetItem).toBe(0);
    expect(row.direction).toBe(0);
    expect(row.isFastScroll).toBe(false);
    expect(row.viewportWidth).toBe(1920);
    expect(row.floatingFocusAreaWidth).toBe(1920);
    expect(row.cellSize).toEqual([640, 480]);
    expect(row.cellPadding).toBe(0);
    expect(row.xOffset).toBe(0);
    expect(row.headerHeight).toBe(0);
    expect(row.screenYPosition).toBe(0);
    expect(row.headerSettings).toEqual({});
    expect(row.focusSettings).toEqual({});
    expect(row.useMixedCellStyleKeys).toBe(false);
    expect(row.useMixedFocusSettings).toBe(false);
    expect(row.isFocusable).toBe(true);
    expect(row.getFocusAnimationStrategy()).toBeInstanceOf(HorizontalFixedFocusAnimationStrategy);
  });

  it('setFocusAnimationStrategy replaces the active strategy', () => {
    const { row } = mountTestRow();
    const customStrategy = new HorizontalFloatingFocusAnimationStrategy(row, row.layout);

    row.setFocusAnimationStrategy(customStrategy);

    expect(row.getFocusAnimationStrategy()).toBe(customStrategy);
  });
});

describe('BaseCollectionViewRow lifecycle methods', () => {
  beforeAll(() => {
    addWebGlobals();
    SetGlobalAA({
      __hs_container: {
        instancePool: {},
        viewFragmentProvider: { synchronizeRemovedViews: vi.fn() },
        nodePool: {
          get: vi.fn(() => ({
            update: vi.fn(),
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          acquire: vi.fn(() => ({
            node: {
              update: vi.fn()
            },
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          release: vi.fn(),
          forEach: vi.fn(),
          size: 0
        },
        fontManager: {
          getFontWithKey: vi.fn(() => ({}))
        }
      },
      __hs_ioc: { resolve: () => undefined }
    });
  });

  it('should handle onEnterScreen', () => {
    const row = new TestRow();
    row.layout.onEnterScreen = vi.fn();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn(),
        nodePool: {
          get: vi.fn(() => ({
            update: vi.fn(),
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          acquire: vi.fn(() => ({
            node: { update: vi.fn() },
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          release: vi.fn(),
          forEach: vi.fn(),
          size: 0
        },
        fontManager: {
          getFontWithKey: vi.fn(() => ({}))
        }
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      getFocusManager: vi.fn(() => ({
        setFocus: vi.fn(),
        focusedView: {
          isDescendantOf: vi.fn().mockReturnValue(false),
        },
      })),
    };
    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [],
    };
    row.mount(mockParent as any, content);

    row.onEnterScreen();

    expect(row.isOnScreen).toBe(true);
    expect(row.layout.onEnterScreen).toHaveBeenCalled();
  });

  it('should handle onExitScreen', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    mockParent.getFocusManager = vi.fn(() => ({}));

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: { title: 'Test Row' },
      items: []
    };

    row.mount(mockParent, content);
    row.layout.onExitScreen = vi.fn();

    row.onExitScreen();

    expect(row.isOnScreen).toBe(false);
    expect(row.layout.onExitScreen).toHaveBeenCalled();
  });

  it('should handle onWillRelease', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      overlaysContainer: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    mockParent.getFocusManager = vi.fn(() => ({}));

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: []
    };

    row.mount(mockParent, content);
    const layoutOnWillReleaseSpy = vi.spyOn(row.layout, 'onWillRelease');

    row.onWillRelease();

    expect(layoutOnWillReleaseSpy).toHaveBeenCalled();
    expect(row.layout.row).toBeUndefined();
    expect(row.content).toBeUndefined();
    expect(row.parent).toBeUndefined();
    expect(row.container).toBeUndefined();
    expect(row.overlaysContainer).toBeUndefined();
    expect(row.focusManager).toBeUndefined();
    expect(row.headerSettings).toBeUndefined();
    expect(row.footerSettings).toBeUndefined();
    expect(row.focusSettings).toBeUndefined();
    expect(row.getFocusAnimationStrategy()).toBeUndefined();
  });

  it('should reset pooled row state on onWillReuse', () => {
    const row = new TestRow();
    row.layout.onWillReuse = vi.fn();
    row.setFocusAnimationStrategy(new HorizontalFloatingFocusAnimationStrategy(row, row.layout));

    row.isAnimating = true;
    row.focusedIndex = 4;
    row.viewportWidth = 1280;
    row.useMixedCellStyleKeys = true;
    row.isFocusable = false;

    row.onWillReuse();

    expect(row.layout.onWillReuse).toHaveBeenCalled();
    expect(row.isAnimating).toBe(false);
    expect(row.focusedIndex).toBe(0);
    expect(row.viewportWidth).toBe(1920);
    expect(row.useMixedCellStyleKeys).toBe(false);
    expect(row.isFocusable).toBe(true);
    expect(row.getFocusAnimationStrategy()).toBeInstanceOf(HorizontalFixedFocusAnimationStrategy);
  });
});

describe('BaseCollectionViewRow time calculation methods', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  it('should get time to next item with base time', () => {
    const row = new TestRow();

    (row as any).isFastScroll = false;

    const result = row.getTimeToNextItem();
    expect(result).toBe(200); // baseAnimationDuration
  });

  it('should get time to next item with fast scroll', () => {
    const row = new TestRow();

    (row as any).isFastScroll = true;

    const result = row.getTimeToNextItem();
    expect(result).toBe(100); // fastScrollDuration
  });

  it('should get time to next item with previous animation time', () => {
    const row = new TestRow();

    (row as any).isFastScroll = false;

    const result = row.getTimeToNextItem();
    expect(result).toBe(200); // baseAnimationDuration (no fractional remainder blending in getTimeToNextItem)
  });

  it('should get time to target item', () => {
    const row = new TestRow();

    row.startIndex = 0;
    row.targetIndex = 3;

    // Mock getTimeToNextItem to return 100
    row.getTimeToNextItem = vi.fn(() => 100);

    const result = row.getTimeToTargetItem();
    expect(result).toBe(300); // getTimeToNextItem() * |startIndex - targetIndex| = 100 * 3
    expect(row.getTimeToNextItem).toHaveBeenCalled();
  });

  it('should return 0 for time to target item when indices are same', () => {
    const row = new TestRow();

    row.startIndex = 2;
    row.targetIndex = 2;

    const result = row.getTimeToTargetItem();
    expect(result).toBe(0);
  });

  it('should return 0 for time to target item when target is invalid', () => {
    const row = new TestRow();

    row.startIndex = 0;
    row.targetIndex = -1;

    const result = row.getTimeToTargetItem();
    expect(result).toBe(0);
  });
});

describe('BaseCollectionViewRow cell and layout methods', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  it('should get cell for index from layout', () => {
    const row = new TestRow();
    const mockCell = { id: 'cell-1' };

    row.layout.getRenderedCell = vi.fn(() => mockCell as any);

    const result = row.getCellForIndex(1);
    expect(row.layout.getRenderedCell).toHaveBeenCalledWith(1);
    expect(result).toBe(mockCell);
  });

  it('should return rendered cells from layout', () => {
    const row = new TestRow();
    const mockCells = [{ id: 'cell-1' }, { id: 'cell-2' }];

    Object.defineProperty(row.layout, 'renderedCells', { value: mockCells });

    const result = row.getLayoutRenderedCells();
    expect(result).toBe(mockCells);
  });
});

describe('BaseCollectionViewRow render method', () => {
  beforeAll(() => {
    addWebGlobals();
    SetGlobalAA({
      __hs_container: {
        instancePool: {},
        viewFragmentProvider: { synchronizeRemovedViews: vi.fn() },
        nodePool: {
          get: vi.fn(() => ({
            update: vi.fn(),
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          acquire: vi.fn(() => ({
            node: {
              update: vi.fn()
            },
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          release: vi.fn(),
          forEach: vi.fn(),
          size: 0
        },
        fontManager: {
          getFontWithKey: vi.fn(() => ({}))
        }
      },
      __hs_ioc: { resolve: () => undefined }
    });
  });

  it('should handle ApplyContentChanges render event', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    mockParent.getFocusManager = vi.fn(() => ({}));

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: [{ id: 'a' }, { id: 'b' }]
    };

    row.mount(mockParent, content);

    row.layout.calculateVisibleCells = vi.fn(() => {
      // Simulate cells changing from 1 to 0 items
      Object.defineProperty(row.layout, 'renderedCells', {
        value: [],
        writable: true
      });
    });
    row.layout.render = vi.fn();
    Object.defineProperty(row.layout, 'renderedCells', {
      value: [{ id: 'cell1' }],
      writable: true
    });

    const event = {
      reason: RenderEventReason.ApplyContentChanges,
      isForced: false,
      isLayoutRequiredAfterChange: false
    } as ApplyChangesRenderEvent;

    row.render(event);

    expect(row.layout.calculateVisibleCells).toHaveBeenCalledWith(row.layout.virtualPosition, 0, false);
    expect(row.layout.render).toHaveBeenCalledWith(event);
    expect((event as any).isLayoutRequiredAfterChange).toBe(true);
  });

  it('should handle forced render', () => {
    const row = new TestRow();
    const mockDataSource = {
      onContentReady: vi.fn(),
    };
    const mockParent = {
      container: {
        appendChild: vi.fn()
      },
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
    } as any;
    mockParent.getFocusManager = vi.fn(() => ({}));

    const content: ICollectionViewDataSourceRow = {
      id: 'test-row',
      data: {},
      items: []
    };

    row.mount(mockParent, content);

    row.layout.calculateVisibleCells = vi.fn();
    row.layout.render = vi.fn();

    const event = {
      reason: RenderEventReason.None,
      isForced: true,
      position: 100
    } as RenderEvent;

    row.render(event);

    expect(row.layout.calculateVisibleCells).toHaveBeenCalledWith(row.layout.virtualPosition, 100, true);
    expect(row.layout.render).toHaveBeenCalledWith(event);
  });

  it('calculates visible cells from the destination virtualX during a forced horizontal jump', () => {
    const row = new TestRow();
    const mockParent = {
      container: { appendChild: vi.fn() },
      getDataSource: vi.fn(() => ({ onContentReady: vi.fn() })),
      rowCallbacksProvider: undefined,
      getFocusManager: vi.fn(() => ({})),
    } as any;

    row.mount(mockParent, {
      id: 'forced-horizontal-jump-row',
      data: {},
      items: [],
    });

    row.layout.virtualPosition = 4500;
    row.layout.calculateVisibleCells = vi.fn();
    row.layout.render = vi.fn();

    const event = {
      reason: RenderEventReason.None,
      isForced: true,
      position: 0,
      virtualX: 0,
    } as RenderEvent;

    row.render(event);

    expect(row.layout.calculateVisibleCells).toHaveBeenCalledWith(0, 0, true);
    expect(row.layout.render).toHaveBeenCalledWith(event);
  });
});

describe('BaseCollectionViewRow easing function', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  it('should ease in out cubic correctly', () => {
    const row = new TestRow();

    // Test at t=0 (start)
    const result1 = (row as any).easeInOutCubic(0, 0, 100, 1000);
    expect(result1).toBe(0);

    // Test at t=500 (middle)
    const result2 = (row as any).easeInOutCubic(500, 0, 100, 1000);
    expect(result2).toBeCloseTo(50, 0); // Should be around 50

    // Test at t=1000 (end)
    const result3 = (row as any).easeInOutCubic(1000, 0, 100, 1000);
    expect(result3).toBe(100);
  });

  it('should handle edge cases in easing', () => {
    const row = new TestRow();

    // Test with zero duration (results in Infinity due to division by zero)
    const result = (row as any).easeInOutCubic(50, 0, 100, 0);
    expect(result).toBe(Infinity); // Division by zero in t /= d/2
  });
});

describe('BaseCollectionViewRow updateLayoutConstants', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  it('should have empty implementation by default', () => {
    const row = new TestRow();

    // Should not throw and should be callable
    expect(() => row.updateLayoutConstants()).not.toThrow();
  });
});

describe('BaseCollectionViewRow updateConfiguration', () => {
  let row: TestRow;
  let consoleDebugSpy: ReturnType<typeof vi.spyOn>;

  beforeAll(() => {
    addWebGlobals();
  });

  beforeEach(() => {
    row = new TestRow();
    row.id = 'test-row-1';
    consoleDebugSpy = vi.spyOn(console, 'debug').mockImplementation(() => { });
  });

  afterEach(() => {
    consoleDebugSpy.mockRestore();
  });

  it('should update cellSize when provided', () => {
    const newCellSize: [number, number] = [200, 150];
    row.updateConfiguration({ cellSize: newCellSize });

    expect(row.cellSize).toEqual(newCellSize);
    expect(consoleDebugSpy).toHaveBeenCalledWith('update row configuration for row:', 'test-row-1', 'data: ', { cellSize: newCellSize });
  });

  it('should update cellPadding when provided', () => {
    const newCellPadding = 15;
    row.updateConfiguration({ cellPadding: newCellPadding });

    expect(row.cellPadding).toBe(newCellPadding);
  });

  it('should update numCols when provided', () => {
    const newNumCols = 3;
    row.updateConfiguration({ numCols: newNumCols });

    expect(row.numCols).toBe(newNumCols);
  });

  it('should update headerHeight when provided', () => {
    const newHeaderHeight = 80;
    row.updateConfiguration({ headerHeight: newHeaderHeight });

    expect(row.headerHeight).toBe(newHeaderHeight);
  });

  it('should update xOffset when provided', () => {
    const newXOffset = 50;
    row.updateConfiguration({ xOffset: newXOffset });

    expect(row.xOffset).toBe(newXOffset);
  });

  it('should update screenYPosition when provided', () => {
    const newScreenYPosition = 200;
    row.updateConfiguration({ screenYPosition: newScreenYPosition });

    expect(row.screenYPosition).toBe(newScreenYPosition);
  });

  it('should update headerSettings when provided', () => {
    const newHeaderSettings = { headerAppearance: 'onTop' as const, height: 60 };
    row.updateConfiguration({ headerSettings: newHeaderSettings });

    expect(row.headerSettings).toEqual(newHeaderSettings);
  });

  it('should update focusSettings when provided', () => {
    const newFocusSettings = { horizAnimSettings: RowFocusAnimationStrategy.Floating };
    row.updateConfiguration({ focusSettings: newFocusSettings });

    expect(row.focusSettings).toEqual(newFocusSettings);
  });

  it('should update useMixedCellStyleKeys when provided', () => {
    expect(row.useMixedCellStyleKeys).toBe(false);
    row.updateConfiguration({ useMixedCellStyleKeys: true });

    expect(row.useMixedCellStyleKeys).toBe(true);
  });

  it('should update useMixedFocusSettings when provided', () => {
    expect(row.useMixedFocusSettings).toBe(false);
    row.updateConfiguration({ useMixedFocusSettings: true });

    expect(row.useMixedFocusSettings).toBe(true);
  });

  it('should update viewportWidth when provided', () => {
    const newViewportWidth = 1280;
    row.updateConfiguration({ viewportWidth: newViewportWidth });

    expect(row.viewportWidth).toBe(newViewportWidth);
  });

  it('should update the cached horizontal direction multiplier with readingDirection', () => {
    row.updateConfiguration({ readingDirection: 'rtl' as any });
    expect(row.readingDirection).toBe('rtl');
    expect(row.horizontalDirectionMultiplier).toBe(-1);

    row.updateConfiguration({ readingDirection: 'ltr' as any });
    expect(row.horizontalDirectionMultiplier).toBe(1);
  });

  it('should update multiple properties at once', () => {
    const config = {
      cellSize: [300, 200] as [number, number],
      cellPadding: 20,
      headerHeight: 100,
      numCols: 2
    };

    row.updateConfiguration(config);

    expect(row.cellSize).toEqual(config.cellSize);
    expect(row.cellPadding).toBe(config.cellPadding);
    expect(row.headerHeight).toBe(config.headerHeight);
    expect(row.numCols).toBe(config.numCols);
  });

  it('should ignore properties that do not exist on the row', () => {
    const originalCellSize = row.cellSize;
    const originalCellPadding = row.cellPadding;

    // Try to update with a property that doesn't exist
    row.updateConfiguration({
      cellSize: [100, 100],
      nonExistentProperty: 'test',
      cellPadding: 5
    } as any);

    expect(row.cellSize).toEqual([100, 100]);
    expect(row.cellPadding).toBe(5);
    // Verify non-existent property wasn't added
    expect((row as any).nonExistentProperty).toBeUndefined();
  });

  it('should handle empty configuration object', () => {
    const originalCellSize = row.cellSize;
    const originalCellPadding = row.cellPadding;

    row.updateConfiguration({});

    expect(row.cellSize).toEqual(originalCellSize);
    expect(row.cellPadding).toBe(originalCellPadding);
    expect(consoleDebugSpy).toHaveBeenCalledWith('update row configuration for row:', 'test-row-1', 'data: ', {});
  });

  it('should only update properties that exist in the row instance', () => {
    // Set initial values
    row.cellSize = [100, 100];
    row.cellPadding = 10;
    row.calculatedHeight = 0;
    row.initialHeight = undefined;

    // Try to update with mix of valid properties
    const config = {
      cellSize: [200, 200] as [number, number],
      cellPadding: 20,
      calculatedHeight: 500,
      initialHeight: 400
    };

    row.updateConfiguration(config as any);

    // All properties that exist on the instance should be updated
    expect(row.cellSize).toEqual([200, 200]);
    expect(row.cellPadding).toBe(20);
    expect(row.calculatedHeight).toBe(500);
    expect(row.initialHeight).toBe(400);
  });

  it('should ignore properties that do not exist on the row instance', () => {
    // Set initial values
    row.cellSize = [100, 100];
    row.cellPadding = 10;

    // Try to update with a property that doesn't exist
    const config = {
      cellSize: [200, 200] as [number, number],
      cellPadding: 20,
      nonExistentProperty: 'test-value'
    };

    row.updateConfiguration(config as any);

    // Valid properties should be updated
    expect(row.cellSize).toEqual([200, 200]);
    expect(row.cellPadding).toBe(20);

    // Non-existent property should not be added
    expect((row as any).nonExistentProperty).toBeUndefined();
  });

  it('should log debug message with row id and data', () => {
    row.id = 'custom-row-id';
    const config = { cellSize: [150, 150] as [number, number] };

    row.updateConfiguration(config);

    expect(consoleDebugSpy).toHaveBeenCalledWith(
      'update row configuration for row:',
      'custom-row-id',
      'data: ',
      config
    );
  });
});

describe('BaseCollectionViewRow remote data loading', () => {
  let mockParent: any;
  let mockDataSource: any;
  let mockDispatchRequestRowLoadEvent: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    addWebGlobals();
    const mockNodePool = {
      get: vi.fn(() => ({
        update: vi.fn(),
        setData: vi.fn(),
        setFocused: vi.fn(),
        setIndex: vi.fn()
      })),
      acquire: vi.fn(() => ({
        node: {
          update: vi.fn()
        },
        setData: vi.fn(),
        setFocused: vi.fn(),
        setIndex: vi.fn()
      })),
      release: vi.fn(),
      forEach: vi.fn(),
      size: 0
    };
    const mockFontManager = {
      getFontWithKey: vi.fn(() => ({}))
    };
    SetGlobalAA({
      __hs_container: {
        instancePool: {},
        viewFragmentProvider: { synchronizeRemovedViews: vi.fn() },
        nodePool: mockNodePool,
        fontManager: mockFontManager
      },
      __hs_ioc: {
        resolve: (key: string) => {
          if (key === 'nodePool') return mockNodePool;
          if (key === 'fontManager') return mockFontManager;
          return undefined;
        }
      }
    });
  });

  beforeEach(() => {
    mockDispatchRequestRowLoadEvent = vi.fn();
    mockDataSource = {
      getRows: vi.fn(() => []),
      onContentReady: vi.fn(),
    };

    mockParent = {
      getDataSource: vi.fn(() => mockDataSource),
      dispatchRequestRowLoadEvent: mockDispatchRequestRowLoadEvent,
      getFocusManager: vi.fn(() => ({
        setFocus: vi.fn(),
        focusedView: {
          isDescendantOf: vi.fn().mockReturnValue(false),
        },
      })),
      container: {
        nodePool: {
          get: vi.fn(() => ({
            update: vi.fn(),
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          acquire: vi.fn(() => ({
            node: {
              update: vi.fn()
            },
            setData: vi.fn(),
            setFocused: vi.fn(),
            setIndex: vi.fn()
          })),
          release: vi.fn(),
          forEach: vi.fn(),
          size: 0
        },
      },
    };
  });

  describe('content ready callback', () => {
    it('should call dataSource.onContentReady when content does not need remote loading', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        index: 0,
        data: {},
        items: [{ id: 'item1' }],
        settings: { headerSettings: { headerAppearance: 'none' } },
        // No dataSourceConfig or remoteItemsUrl - content is ready
      };

      row.mount(mockParent, content);

      expect(mockDataSource.onContentReady).toHaveBeenCalledWith(
        content,
        content.items,
        0 // row index
      );
      expect(mockDispatchRequestRowLoadEvent).not.toHaveBeenCalled();
    });

    it('should not call dataSource.onContentReady when content needs remote loading', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        index: 0,
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          loadingStrategy: CollectionViewDataSourceLoadingStrategy.Eager,
        },
      };

      row.mount(mockParent, content);

      // onContentReady should not be called when remote loading is needed
      expect(mockDataSource.onContentReady).not.toHaveBeenCalled();
    });
  });

  describe('eager loading strategy', () => {
    it('should trigger loadRemoteData on mount when loadingStrategy is eager', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        index: 0,
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          loadingStrategy: CollectionViewDataSourceLoadingStrategy.Eager,
        },
      };

      row.mount(mockParent, content);

      expect(mockDispatchRequestRowLoadEvent).toHaveBeenCalledWith(
        mockDataSource,
        content,
        0
      );
    });

    it('should not trigger loadRemoteData if already loaded', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        index: 0,
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          loadingStrategy: CollectionViewDataSourceLoadingStrategy.Eager,
        },
        dataSourceState: {
          itemState: DataSourceItemState.Loaded,
          itemCount: 0,
          loadedCount: 0,
          hasMore: false,
          failCount: 0,
          lastUpdateTime: 0,
        },
      };

      row.mount(mockParent, content);

      expect(mockDispatchRequestRowLoadEvent).not.toHaveBeenCalled();
    });
  });

  describe('lazy loading strategy', () => {
    it('should trigger loadRemoteData on onEnterScreen when loadingStrategy is lazy', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        index: 0,
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
        },
      };

      row.mount(mockParent, content);
      mockDispatchRequestRowLoadEvent.mockClear();

      row.onEnterScreen();

      expect(mockDispatchRequestRowLoadEvent).toHaveBeenCalledWith(
        mockDataSource,
        content,
        0
      );
    });

    it('should trigger loadRemoteData on onEnterScreen when loadingStrategy is not set (defaults to lazy)', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        index: 0,
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
      };

      row.mount(mockParent, content);
      mockDispatchRequestRowLoadEvent.mockClear();

      row.onEnterScreen();

      expect(mockDispatchRequestRowLoadEvent).toHaveBeenCalledWith(
        mockDataSource,
        content,
        0
      );
    });

    it('should not trigger loadRemoteData on onEnterScreen if already loaded', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
        },
        dataSourceState: {
          itemState: DataSourceItemState.Loaded,
          itemCount: 0,
          loadedCount: 0,
          hasMore: false,
          failCount: 0,
          lastUpdateTime: 0,
        },
      };

      row.mount(mockParent, content);
      mockDispatchRequestRowLoadEvent.mockClear();

      row.onEnterScreen();

      expect(mockDispatchRequestRowLoadEvent).not.toHaveBeenCalled();
    });

    it('should not trigger loadRemoteData on onEnterScreen if loadingStrategy is eager', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          loadingStrategy: CollectionViewDataSourceLoadingStrategy.Eager,
        },
      };

      row.mount(mockParent, content);
      mockDispatchRequestRowLoadEvent.mockClear();

      row.onEnterScreen();

      // Should not be called again since it was already called on mount
      expect(mockDispatchRequestRowLoadEvent).not.toHaveBeenCalled();
    });
  });

  describe('loadRemoteData conditions', () => {
    it('should not load if dataSourceConfig type is not Dynamic', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Static,
          url: 'https://api.example.com/data',
        },
      };

      row.mount(mockParent, content);
      mockDispatchRequestRowLoadEvent.mockClear();

      row.onEnterScreen();

      expect(mockDispatchRequestRowLoadEvent).not.toHaveBeenCalled();
    });

    it('should not load if no URL is provided', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
        },
      };

      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      row.mount(mockParent, content);
      mockDispatchRequestRowLoadEvent.mockClear();

      row.onEnterScreen();

      expect(mockDispatchRequestRowLoadEvent).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('has dynamic datasource but no URL specified')
      );

      consoleWarnSpy.mockRestore();
    });

    it('should use remoteItemsUrl as fallback if dataSourceConfig.url is not provided', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        index: 0,
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        remoteItemsUrl: 'https://api.example.com/fallback',
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
        },
      };

      row.mount(mockParent, content);
      mockDispatchRequestRowLoadEvent.mockClear();

      row.onEnterScreen();

      expect(mockDispatchRequestRowLoadEvent).toHaveBeenCalledWith(
        mockDataSource,
        content,
        0
      );
    });

    it('should prefer dataSourceConfig.url over remoteItemsUrl', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        index: 0,
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        remoteItemsUrl: 'https://api.example.com/fallback',
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/primary',
          loadingStrategy: CollectionViewDataSourceLoadingStrategy.Eager,
        },
      };

      row.mount(mockParent, content);

      expect(mockDispatchRequestRowLoadEvent).toHaveBeenCalledWith(
        mockDataSource,
        content,
        0
      );
    });
  });

  describe('hasLoadedRemoteData (derived from dataSourceState.itemState)', () => {
    it('should return false when content has no dataSourceState or itemState is not Loaded', () => {
      const row = new TestRow();
      expect(row.hasLoadedRemoteData).toBe(false);
    });

    it('should prevent loading when content.dataSourceState.itemState is Loaded', () => {
      const row = new TestRow();
      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          loadingStrategy: CollectionViewDataSourceLoadingStrategy.Eager,
        },
        dataSourceState: {
          itemState: DataSourceItemState.Loaded,
          itemCount: 0,
          loadedCount: 0,
          hasMore: false,
          failCount: 0,
          lastUpdateTime: 0,
        },
      };

      row.mount(mockParent, content);

      expect(mockDispatchRequestRowLoadEvent).not.toHaveBeenCalled();
    });
  });
});
