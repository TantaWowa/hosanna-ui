/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { addWebGlobals } from '../hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { CustomViewRow } from './CustomViewRow';
import { ICollectionViewDataSourceRow } from './CollectionViewAPI';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';

beforeEach(() => {
  prepareUITestEnv({
    __hs_container: {
      fontManager: { getFontWithKey: vi.fn() },
      viewFragmentProvider: { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() },
    },
  });
});

describe('CustomViewRow mount hardening', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  it('mount completes without throwing when customView.onMount throws (rendering does not break)', () => {
    let parentAtOnMount: unknown;
    const insertChildSpy = vi.fn();
    const mockContainer = {
      appendChild: vi.fn(),
      insertChild: insertChildSpy,
      isSameNode(other: unknown) {
        return other === this;
      },
    };

    const mockCustomView = {
      setState: vi.fn(),
      onMount: vi.fn().mockImplementation(() => {
        // Do not assert here: production code wraps onMount in try/catch and would swallow AssertionError.
        parentAtOnMount = mockCustomView.parent;
        throw new Error('Simulated customView.onMount failure');
      }),
      parent: undefined as any,
      renderer: {
        visible: true,
        getParent: vi.fn(() => undefined),
      },
    };

    const mockInstancePool = {
      get: vi.fn().mockReturnValue(mockCustomView),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getPoolCounts: vi.fn(() => ({})),
    };

    const mockDataSource = { onContentReady: vi.fn() };
    const mockParent = {
      container: mockContainer,
      overlaysContainer: {},
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      getFocusManager: vi.fn(() => ({
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
      })),
      getCachedNextRowVirtualY: vi.fn(() => 0),
      getVerticalFocusAnimationStrategy: vi.fn(() => ({
        getRowYPositionForItemIndex: vi.fn((mountedRow: CustomViewRow) => mountedRow.screenYPosition),
      })),
    };

    const content: ICollectionViewDataSourceRow = {
      id: 'row-with-throwing-onmount',
      data: {},
      items: [],
      settings: { customViewType: 'TestCustomView', height: 100 },
    };

    const row = new CustomViewRow();
    (row as any).instancePool = mockInstancePool;

    row.mount(mockParent as any, content);
    expect(() => row.onEnterScreen()).not.toThrow();

    expect(parentAtOnMount).toBe(mockParent);
    expect(row.parent).toBe(mockParent);
    expect(row.focusTarget).toBe(mockCustomView);
    expect(mockCustomView.parent).toBe(mockParent);
    expect(insertChildSpy).toHaveBeenCalledWith(mockCustomView.renderer, 0);
  });

  it('sets customView.parent before onMount when mount succeeds', () => {
    let parentAtOnMount: unknown;
    const insertChildSpy = vi.fn();
    const mockContainer = {
      appendChild: vi.fn(),
      insertChild: insertChildSpy,
      isSameNode(other: unknown) {
        return other === this;
      },
    };

    const mockCustomView = {
      setState: vi.fn(),
      onMount: vi.fn().mockImplementation((_parent: unknown, _index: number) => {
        parentAtOnMount = mockCustomView.parent;
      }),
      parent: undefined as any,
      renderer: {
        visible: true,
        getParent: vi.fn(() => undefined),
      },
    };

    const mockInstancePool = {
      get: vi.fn().mockReturnValue(mockCustomView),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getPoolCounts: vi.fn(() => ({})),
    };

    const mockDataSource = { onContentReady: vi.fn() };
    const mockParent = {
      container: mockContainer,
      overlaysContainer: {},
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      getFocusManager: vi.fn(() => ({
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
      })),
    };

    const content: ICollectionViewDataSourceRow = {
      id: 'row-successful-mount',
      data: {},
      items: [],
      settings: { customViewType: 'TestCustomView', height: 100 },
    };

    const row = new CustomViewRow();
    (row as any).instancePool = mockInstancePool;

    row.mount(mockParent as any, content);
    row.onEnterScreen();

    expect(parentAtOnMount).toBe(mockParent);
    expect(mockCustomView.onMount).toHaveBeenCalledTimes(1);
    expect(mockCustomView.onMount).toHaveBeenCalledWith(mockParent, 0);
    expect(mockCustomView.parent).toBe(mockParent);
    expect(insertChildSpy).toHaveBeenCalledWith(mockCustomView.renderer, 0);
  });
});

describe('CustomViewRow wake behavior', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  function createMountedRow(content: ICollectionViewDataSourceRow) {
    const row = new CustomViewRow();
    const mockParent = {
      container: {
        insertChild: vi.fn(),
        appendChild: vi.fn(),
        isSameNode(other: unknown) {
          return other === this;
        },
      },
      overlaysContainer: {},
      getDataSource: vi.fn(() => ({ onContentReady: vi.fn() })),
      rowCallbacksProvider: undefined,
      getFocusManager: vi.fn(() => ({
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
      })),
    };
    row.mount(mockParent as any, content);
    return row;
  }

  it('onEnterScreen calls wakeView when custom view is hibernating', () => {
    const row = createMountedRow({
      id: 'row-wake-hibernating',
      data: {},
      items: [],
      settings: { customViewType: 'TestCustomView', height: 100 },
    });

    const wakeView = vi.fn();
    row.customView = {
      renderer: { visible: true, getParent: vi.fn(() => undefined) },
      setState: vi.fn(),
      onMount: vi.fn(),
      parent: undefined,
      id: '',
      viewPhase: ViewPhase.Hibernating,
      wakeView,
    } as any;

    row.onEnterScreen();
    expect(wakeView).toHaveBeenCalledTimes(1);
  });

  it('onEnterScreen does not call wakeView when custom view is not hibernating', () => {
    const row = createMountedRow({
      id: 'row-wake-not-hibernating',
      data: {},
      items: [],
      settings: { customViewType: 'TestCustomView', height: 100 },
    });

    const wakeView = vi.fn();
    row.customView = {
      renderer: { visible: true, getParent: vi.fn(() => undefined) },
      setState: vi.fn(),
      onMount: vi.fn(),
      parent: undefined,
      id: '',
      viewPhase: ViewPhase.Mounted,
      wakeView,
    } as any;

    row.onEnterScreen();
    expect(wakeView).not.toHaveBeenCalled();
  });
});

describe('CustomViewRow pooled lifecycle', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  it('releases its nested custom view when the row is released', () => {
    const row = new CustomViewRow();
    const release = vi.fn();
    const customView = { release, isInFocusChain: vi.fn(() => false) } as any;
    const releaseLayout = vi.spyOn(row.layout, 'onWillRelease').mockImplementation(() => {});

    row.customView = customView;
    row.focusTarget = customView;

    row.onWillRelease();

    expect(release).toHaveBeenCalledTimes(1);
    expect(releaseLayout).toHaveBeenCalledTimes(1);
    expect(row.customView).toBeUndefined();
    expect(row.focusTarget).toBeUndefined();

    row.onWillReuse();
    expect(release).toHaveBeenCalledTimes(1);
  });
});

describe('CustomViewRow jumpToItemIndex', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  it('clears animation state, resets currentTime, applies row focus info, and updates parent cell X', () => {
    const row = new CustomViewRow();
    const mockFocusInfo = { rowIndex: 1, itemIndex: 0 };
    const getFocusInfo = vi.spyOn(row, 'getFocusInfo').mockReturnValue(mockFocusInfo as any);
    const setNextFocusInfo = vi.fn();
    const updateFocusedCellXPosition = vi.fn();

    row.focusManager = { setNextFocusInfo } as any;
    row.parent = { updateFocusedCellXPosition } as any;
    row.isAnimating = true;
    (row as any).currentTime = 99;

    row.jumpToItemIndex(2);

    expect(row.isAnimating).toBe(false);
    expect((row as any).currentTime).toBe(0);
    expect(getFocusInfo).toHaveBeenCalledWith(2);
    expect(setNextFocusInfo).toHaveBeenCalledExactlyOnceWith(mockFocusInfo);
    expect(updateFocusedCellXPosition).toHaveBeenCalledTimes(1);
  });

  it('does not throw when parent is missing', () => {
    const row = new CustomViewRow();
    const mockFocusInfo = {};
    vi.spyOn(row, 'getFocusInfo').mockReturnValue(mockFocusInfo as any);
    row.focusManager = { setNextFocusInfo: vi.fn() } as any;
    row.parent = undefined as any;

    expect(() => row.jumpToItemIndex(0)).not.toThrow();
  });
});

describe('CustomViewRow focus and navigation', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  function createConfiguredRow() {
    const row = new CustomViewRow();
    const mockParent = {
      container: { appendChild: vi.fn(), insertChild: vi.fn(), isSameNode: vi.fn().mockReturnValue(false) },
      overlaysContainer: {},
      getDataSource: vi.fn(() => ({ onContentReady: vi.fn() })),
      rowCallbacksProvider: undefined,
      getFocusManager: vi.fn(() => ({
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
      })),
    };

    row.mount(mockParent as any, {
      id: 'custom-row',
      index: 2,
      data: {},
      items: [{ id: 'only-item' }],
      settings: {
        customViewType: 'TestCustomView',
        height: 120,
        cellSize: [800, 120],
        contentOffset: [40, 0],
        headerSettings: { height: 30 },
        focusSettings: {
          indicatorImageUri: 'pkg:/custom-focus.9.png',
          indicatorBlendColor: '#cccccc',
        },
      },
    });

    row.screenYPosition = 500;
    return row;
  }

  it('getFocusInfo always targets item 0 with row offset and size', () => {
    const row = createConfiguredRow();

    const focusInfo = row.getFocusInfo(5);

    expect(focusInfo.rowIndex).toBe(2);
    expect(focusInfo.itemIndex).toBe(0);
    expect(focusInfo.size).toEqual([800, 120]);
    expect(focusInfo.targetTranslation).toEqual([40, 530]);
    expect(focusInfo.imageUri).toBe('pkg:/custom-focus.9.png');
    expect(focusInfo.color).toBe('#cccccc');
  });

  it('getBoundaryItemIndexWhenMovingVertically always returns 0', () => {
    const row = createConfiguredRow();

    expect(row.getBoundaryItemIndexWhenMovingVertically(1)).toBe(0);
    expect(row.getBoundaryItemIndexWhenMovingVertically(-1)).toBe(0);
  });
});
