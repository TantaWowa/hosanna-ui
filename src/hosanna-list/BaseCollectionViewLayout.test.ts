/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
// These do not exist in the web test environment and must be mocked BEFORE any imports execute
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-src/hosanna-ui/lib/FragmentUtils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hs-src/hosanna-ui/lib/FragmentUtils')>();
  return { applyDataMap: vi.fn(), getPath: actual.getPath };
});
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

import { describe, it, beforeEach, beforeAll, expect } from 'vitest';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { GridRowLayout } from './GridRowLayout';
import { HorizontalRowLayout } from './HorizontalRowLayout';
import { ListRowLayout } from './ListRowLayout';
import { CollectionViewReadingDirection, CollectionViewRowFocusStrategy, IBaseCollectionViewRow, ICollectionViewCell, RenderEvent, RenderEventReason } from './CollectionViewAPI';
import { DynamicCell } from './DynamicCell';
import { RowState } from './CollectionViewAPI';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { IInstancePool } from '@hs-src/hosanna-ui/hosanna-api';
import { ISGNLabel, ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ComputedFunctionName, IViewFragment } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { applyDataMap } from '@hs-src/hosanna-ui/lib/FragmentUtils';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';

describe('BaseCollectionViewLayout', () => {
  let mockRow: any;
  let layout: BaseCollectionViewLayout;
  let mockCell: any;
  let mockInstancePool: IInstancePool;

  let cell1: any;
  let cell2: any;
  let cell3: any;
  let cell4: any;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        fontManager: { getFontWithKey: vi.fn() },
        viewFragmentProvider: { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() },
      },
    });
    (global as any).SetGlobalAA = vi.fn();

    // Mock AsyncCommand to avoid TypeError
    vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  beforeEach(() => {
    mockRow = {
      focusedIndex: 0,
      selectedIndex: -1,
      showSelectedStyles: false,
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
      id: '0',
      _hid: '0',
      targetIndex: 0,
      content: { items: [], data: { title: 'title' } } as any,
      viewportWidth: 1000,
      floatingFocusAreaWidth: 1000,
      renderedListPosition: 250,
      lastRenderedY: 0,
      index: 3,
      isOnScreen: true,
      isHidden: false,
      calculatedHeight: 50,
      rowState: RowState.None,
      container: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
        sceneBoundingRect: vi.fn().mockReturnValue([0, 0]),
        children: [],
      },
      overlaysContainer: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
        sceneBoundingRect: vi.fn().mockReturnValue([0, 0]),
        children: [],
      },
      canPeekInto: false,
      peekAheadHeight: 0,
      cellSize: [0, 0],
      numCols: 1,
      cellPadding: 0,
      headerHeight: 0,
      xOffset: 0,
      screenYPosition: 0,
      headerSettings: {},
      focusSettings: {},
      loadingCellStyleKey: 'cells.regular',
      cellSettingsKey: 'cells.regular',
      useMixedCellStyleKeys: false,
      useMixedFocusSettings: false,
      readingDirection: 'ltr',
      horizontalDirectionMultiplier: 1,
      getLogicalIndexForPhysicalIndex(index: number, itemCount: number) {
        return this.horizontalDirectionMultiplier === 1 ? index : itemCount - 1 - index;
      },
      getPhysicalIndexForLogicalIndex(index: number, itemCount: number) {
        return this.horizontalDirectionMultiplier === 1 ? index : itemCount - 1 - index;
      },
      getLogicalHorizontalDirection(direction: number) {
        return direction * this.horizontalDirectionMultiplier;
      },
      getPhysicalHorizontalDirection(direction: number) {
        return direction * this.horizontalDirectionMultiplier;
      },
      getFocusInfo: vi.fn(),
      getCellForIndex: vi.fn(),
      updateCellsViewStatus: vi.fn(),
      updateConfiguration: vi.fn(),
    };
    layout = new BaseCollectionViewLayout();
    // @ts-expect-error - private property
    layout['fontManager'] = {
      getFontWithKey: vi.fn().mockReturnValue({}),
      fontLabel: {} as ISGNLabel,
      getFont: vi.fn().mockReturnValue({}),
      cachedFonts: {},
    };
    layout['nodePool'] = {
      get: vi.fn().mockImplementation((_type: string) => ({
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
      release: vi.fn(),
      cleanupRetainedNodesForParent: vi.fn(),
      prepopulate: vi.fn(),
      hydratePristineDefaultsFromLoadedConfig: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    };
    layout.assignRow(mockRow);

    // Mock cell and InstancePool
    mockCell = {
      setVisible: vi.fn(),
      setContent: vi.fn(),
      renderAt: vi.fn(),
      reset: vi.fn(),
      applyViewStatus: vi.fn(),
      applyScale: vi.fn(),
      getFocusHolder: vi.fn(),
      item: undefined,
      row: {} as any,
      viewStatus: ViewStatus.Normal,
      index: 0,
      _cacheKey: '',
      _hid: '',
    } as ICollectionViewCell;
    mockInstancePool = {
      get: vi.fn().mockReturnValue(mockCell),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getClassDefaults: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    };
    layout.instancePool = mockInstancePool;
    mockRow.cellSize = [100, 100];
    mockRow.cellPadding = 10;
    mockRow.numCols = 4;

    // Mock ViewFragmentProvider
    const mockViewFragmentProvider: any = {
      getFragmentCounts: vi.fn(),
      getViewFragmentForRow: vi.fn(),
      getViewFragmentByStyleKey: vi.fn(),
      createViewFragmentsWithStyleKey: vi.fn(),
      releaseFragment: vi.fn(),
      markFragmentForRemoval: vi.fn(),
      appendChild: vi.fn(),
      applyViewStatus: vi.fn(),
      synchronizeRemovedViews: vi.fn(),
      registerViewFragmentCallback: vi.fn(),
    };
    layout.viewFragmentProvider = mockViewFragmentProvider;
  });

  describe('Initialization', () => {
    it('should initialize with default values', () => {
      expect(layout.renderedCells).toEqual([]);
      expect(Object.keys(layout.cellsByIndex).length).toBe(0);
      expect(layout.row).toBe(mockRow);
    });
  });

  describe('calculateVisibleCells', () => {
    beforeEach(() => {
      cell1 = createMockCell();
      cell2 = createMockCell();
      cell3 = createMockCell();
      cell4 = createMockCell();
      mockInstancePool = {
        get: vi.fn().mockReturnValueOnce(cell1).mockReturnValueOnce(cell2).mockReturnValueOnce(cell3).mockReturnValueOnce(cell4),
        release: vi.fn(),
        prepopulate: vi.fn(),
        getClassDefaults: vi.fn(),
        getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
      };
      layout.instancePool = mockInstancePool;
    });

    describe('scrolling a fixed-width window', () => {
      // Keep real BaseCell binding/version checks and DynamicCell parenting, without creating a scene.
      function createCell() {
        const cell = new DynamicCell();
        cell.viewFragment = {
          view: { visible: false, getParent: () => mockRow.container },
          viewStatus: ViewStatus.Normal,
        } as unknown as IViewFragment;
        vi.spyOn(cell, 'applyViewStatus').mockImplementation(status => {
          cell.viewStatus = status;
          cell.viewFragment!.viewStatus = status;
        });
        vi.spyOn(cell as any, 'changeRowHidden').mockImplementation(() => {});
        vi.spyOn(cell, 'setContent');
        return cell;
      }

      beforeEach(() => {
        mockRow.viewportWidth = 220;
        mockRow.content.items = Array.from({ length: 12 }, (_, i) => ({ id: String(i), __hsVersion: 1 }));
        layout.instancePool.get = vi.fn().mockImplementation(createCell);
      });

      it.each([1, -1])('keeps the overlap in logical order and retires just the departing edge (direction %i)', direction => {
        mockRow.horizontalDirectionMultiplier = direction;
        layout.calculateVisibleCells(330, 0);
        const previous = layout.renderedCells.slice();
        const retained = layout.cellsByIndex[5];
        const leaving = direction === 1 ? previous[0] : previous[6];
        layout.calculateVisibleCells(440, 0);
        const start = direction === 1 ? 2 : 3;
        expect(layout.renderedCells.map(cell => cell.index)).toEqual(Array.from({ length: 7 }, (_, i) => start + i));
        expect(layout.cellsByIndex[5]).toBe(retained);
        expect(retained.setContent).toHaveBeenCalledTimes(1);
        expect(mockInstancePool.release).toHaveBeenCalledTimes(1);
        expect(mockInstancePool.release).toHaveBeenCalledWith(leaving);
        expect((leaving as DynamicCell).viewFragment!.view.visible).toBe(false);
        expect(layout.renderedCells.map(cell => cell.item)).toEqual(mockRow.content.items.slice(start, start + 7));
        layout.calculateVisibleCells(330, 0);
        expect(layout.cellsByIndex[5]).toBe(retained);
        expect(Object.keys(layout.cellsByIndex)).toHaveLength(7);
      });

      it('fully binds buffered resizes and vertical re-entry, then reuses only on a horizontal move', () => {
        layout.calculateVisibleCells(330, 0);
        const retained = layout.cellsByIndex[5] as DynamicCell;
        const canReuse = vi.spyOn(retained, 'canReuseForScroll');

        // A new range alone is not horizontal motion. Re-entry also requests a buffer.
        mockRow.viewportWidth = 330;
        layout.calculateVisibleCells(330, 120);
        expect(layout.renderedCells.map(cell => cell.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        layout.onExitScreen();
        layout.virtualPosition = 440;
        layout.onEnterScreen();
        expect(retained.viewFragment!.view.visible).toBe(true);
        expect(retained.setContent).toHaveBeenCalledTimes(3);
        expect(canReuse).not.toHaveBeenCalled();

        layout.calculateVisibleCells(330, 120);
        expect(canReuse).toHaveBeenCalledOnce();
        expect(retained.setContent).toHaveBeenCalledTimes(3);
      });

      it('uses the unbuffered path for vertical changes and rebuilds the first buffered window in full', () => {
        layout.calculateVisibleCells(330, 0);
        const retained = layout.cellsByIndex[5] as DynamicCell;
        const canReuse = vi.spyOn(retained, 'canReuseForScroll');
        layout.calculateVisibleCells(440, 120, false);
        expect(layout.renderedCells.map(cell => cell.index)).toEqual([4, 5, 6]);
        expect(mockInstancePool.release).toHaveBeenCalledTimes(4);
        layout.calculateVisibleCells(330, 120, true);
        expect(retained.setContent).toHaveBeenCalledTimes(3);
        expect(canReuse).not.toHaveBeenCalled();
      });

      it.each([1, -1])('reuses unchanged mixed cells and rebinds only a changed style in the overlap (direction %i)', direction => {
        mockRow.horizontalDirectionMultiplier = direction;
        mockRow.useMixedCellStyleKeys = true;
        const items = mockRow.content.items;
        items[4].cellSettingsKey = 'cells.poster';
        items[5].cellSettingsKey = 'cells.collection';
        layout.calculateVisibleCells(330, 0);
        const previous = layout.renderedCells.slice() as DynamicCell[];
        for (const cell of previous) {
          cell.currentStyle = items[cell.index].cellSettingsKey ?? mockRow.cellSettingsKey;
          cell.viewFragment!.styleKey = cell.currentStyle;
        }
        const changed = layout.cellsByIndex[4];
        const stable = layout.cellsByIndex[5];
        const fallback = layout.cellsByIndex[6];
        items[4].cellSettingsKey = 'cells.cover';
        layout.calculateVisibleCells(440, 0);
        expect(changed['changeRowHidden']).toHaveBeenCalledTimes(2);
        expect(layout.cellsByIndex[5]).toBe(stable);
        expect(stable.setContent).toHaveBeenCalledTimes(1);
        expect(fallback.setContent).toHaveBeenCalledTimes(1);
        expect(layout.renderedCells.map(cell => cell.index)).toEqual(
          direction === 1 ? [2, 3, 4, 5, 6, 7, 8] : [3, 4, 5, 6, 7, 8, 9]);
        expect(mockInstancePool.release).toHaveBeenCalledWith(direction === 1 ? previous[0] : previous[6]);
      });

      it('rechecks the version, size, parent, selection and focus of retained cells', () => {
        layout.calculateVisibleCells(330, 0);
        const cells = layout.cellsByIndex;
        mockRow.content.items[2].__hsVersion++;
        mockRow.getCellHeightForIndex = (index: number) => index === 3 ? 120 : 100;
        (cells[4] as DynamicCell).viewFragment!.view.getParent = vi.fn().mockReturnValue({ id: 'detached' });
        mockRow.showSelectedStyles = true;
        mockRow.selectedIndex = 5;
        mockRow.parent = { isInFocusChain: () => true, focusedIndices: [3, 6] };
        cells[7].viewStatus = ViewStatus.Focused;
        layout.calculateVisibleCells(440, 0);
        for (const i of [2, 3, 4]) expect(cells[i]['changeRowHidden']).toHaveBeenCalledTimes(2);
        expect(cells[5].viewStatus).toBe(ViewStatus.Selected);
        expect(cells[6].viewStatus).toBe(ViewStatus.Focused);
        expect(cells[7].viewStatus).toBe(ViewStatus.Normal);
      });

      it('reads the next item after an entering cell replaces the data synchronously', () => {
        layout.calculateVisibleCells(440, 0);
        const nextItems = mockRow.content.items.slice();
        nextItems[4] = { id: 'loaded' };
        const entering = createCell();
        vi.mocked(entering.setContent).mockImplementationOnce(() => { mockRow.content.items = nextItems; });
        vi.mocked(layout.instancePool.get).mockReturnValueOnce(entering);
        layout.calculateVisibleCells(330, 0);
        expect(layout.cellsByIndex[4].item).toBe(nextItems[4]);
      });

      it('heals hidden cells and preserves a footprint only while its index is remembered', () => {
        layout.calculateVisibleCells(330, 0);
        const cell = layout.cellsByIndex[4] as DynamicCell;
        mockRow.showFocusFootprint = true;
        mockRow.focusedIndex = 4;
        cell.applyViewStatus(ViewStatus.FocusFootprint);
        cell.setVisible(false);
        layout.calculateVisibleCells(440, 0);
        expect(cell.viewFragment!.view.visible).toBe(true);
        expect(cell.viewStatus).toBe(ViewStatus.FocusFootprint);
        mockRow.focusedIndex = 3;
        layout.calculateVisibleCells(330, 0);
        expect(cell.viewStatus).toBe(ViewStatus.Normal);

        layout.onExitScreen();
        expect(cell.viewFragment!.view.visible).toBe(false);
        layout.calculateVisibleCells(440, 0);
        expect(cell.viewFragment!.view.visible).toBe(true);
        expect(cell.setContent).toHaveBeenCalledTimes(4);
      });

      it('keeps the narrower window when a newly bound cell synchronously refreshes the row', () => {
        layout.calculateVisibleCells(330, 0);
        const entering = createCell();
        const bind = entering.setContent.bind(entering);
        vi.mocked(entering.setContent).mockImplementationOnce((row, item) => {
          bind(row, item);
          mockRow.content.items = mockRow.content.items.slice(0, 7);
          layout.calculateVisibleCells(440, 0, false);
        });
        vi.mocked(layout.instancePool.get).mockReturnValueOnce(entering);
        layout.calculateVisibleCells(440, 0);
        expect(layout.renderedCells.map(cell => cell.index)).toEqual([4, 5, 6]);
        expect(Object.keys(layout.cellsByIndex)).toEqual(['4', '5', '6']);
        expect(entering.viewFragment!.view.visible).toBe(false);
        expect(mockInstancePool.release).toHaveBeenCalledWith(entering);
      });

      it('retires a departing cell only once when a nested content refresh has already released it', () => {
        layout.calculateVisibleCells(110, 0, false);
        const departing = layout.cellsByIndex[1];
        const entering = createCell();
        vi.mocked(entering.setContent).mockImplementationOnce(() => {
          layout.calculateVisibleCells(220, 0, false);
          expect(mockInstancePool.release).toHaveBeenCalledWith(departing);
        });
        vi.mocked(layout.instancePool.get).mockReturnValueOnce(entering);
        layout.calculateVisibleCells(220, 0, false);
        expect(mockInstancePool.release).toHaveBeenCalledTimes(1);
        expect(mockInstancePool.release).toHaveBeenCalledWith(departing);
        expect(layout.renderedCells.map(cell => cell.index)).toEqual([2, 3, 4]);
      });

      it('keeps the full path for explicit refreshes, custom factories and opted-in focus progress', () => {
        layout.calculateVisibleCells(330, 0);
        const cell = layout.cellsByIndex[5] as DynamicCell;
        cell.supportsRowFocusPercent = true;
        layout.calculateVisibleCells(440, 0);
        cell.supportsRowFocusPercent = false;
        mockRow.parent = { getCellFactory: () => createCell, isInFocusChain: () => false };
        layout.calculateVisibleCells(330, 0);
        mockRow.parent = undefined;
        layout.calculateVisibleCells(440, 0, false);
        expect(cell.setContent).toHaveBeenCalledTimes(4);
      });
    });

    it.each([
      { Layout: BaseCollectionViewLayout },
      { Layout: GridRowLayout },
      { Layout: HorizontalRowLayout },
      { Layout: ListRowLayout },
    ])(
      '$Layout.name keeps loaded cells after a synchronous placeholder refresh',
      ({ Layout }) => {
        const placeholders = [
          { id: 'loading0', isLoadingItem: true },
          { id: 'loading1', isLoadingItem: true },
        ];
        const loaded = [{ id: 'real0' }, { id: 'real1' }];
        mockRow.content = { id: 'row', items: placeholders };
        mockRow.cellSize = [90, 90];
        mockRow.cellPadding = 10;
        mockRow.numCols = 2;
        mockRow.isVariableWidth = Layout === HorizontalRowLayout;
        const source = new CollectionViewDataSource([mockRow.content]);
        const subject = new Layout();
        subject.row = mockRow;
        subject.instancePool = mockInstancePool;
        if (subject instanceof HorizontalRowLayout) {
          subject.setCellWidthsAndPositions([90, 120], [0, 100]);
        }

        const refresh = () => subject.calculateVisibleCells(0, 0, false);
        source.onDataSourceChanged(refresh);
        cell1.setContent.mockImplementationOnce(() => {
          source.addLoadedItemsToRow('row', loaded, true);
        });

        refresh();

        expect(cell1.setContent).toHaveBeenNthCalledWith(1, mockRow, placeholders[0]);
        expect(cell1.setContent).toHaveBeenLastCalledWith(mockRow, loaded[0]);
        expect(cell2.setContent).toHaveBeenLastCalledWith(mockRow, loaded[1]);
      }
    );

    it('should calculate visible cells based on virtual position', () => {
      mockRow.content = {
        data: {},
        id: 'r3',
        items: new Array(10).fill({ id: 'item' }),
      };
      layout.calculateVisibleCells(0, 0);

      expect(layout.renderedCells.length).toBe(4);
      expect(layout.renderedCells[0].index).toBe(0);
      expect(layout.renderedCells[1].index).toBe(1);
      expect(layout.renderedCells[2].index).toBe(2);
      expect(layout.renderedCells[3].index).toBe(3);
    });

    // TODO:
    it.skip('should calculate visible cells based on virtual position and viewport width', () => {
      mockRow.content = {
        data: {},
        id: 'r3',
        items: new Array(10).fill({ id: 'item' }),
      };

      //cell padding is 10, cell size is 100
      layout.calculateVisibleCells(110, 0);

      expect(layout.renderedCells.length).toBe(4);
      expect(layout.renderedCells[0].index).toBe(1);
      expect(layout.renderedCells[1].index).toBe(2);
      expect(layout.renderedCells[2].index).toBe(3);
      expect(layout.renderedCells[3].index).toBe(4);
    });

    it('should handle zero items gracefully', () => {
      mockRow.content = { data: {}, id: 'r3', items: [] };

      layout.calculateVisibleCells(0, 0);

      expect(layout.renderedCells.length).toBe(0);
    });

    // TODO:
    it.skip('should handle zero cell size and padding gracefully', () => {
      mockRow.cellSize = [0, 0];
      mockRow.cellPadding = 0;
      mockRow.content = {
        data: {},
        id: 'r3',
        items: new Array(10).fill({ id: 'item' }),
      };

      layout.calculateVisibleCells(0, 0);

      expect(layout.renderedCells.length).toBe(0);
    });

    // TODO:
    it.skip('should handle very small cell size and padding', () => {
      mockRow.cellSize = [1, 1];
      mockRow.cellPadding = 1;
      mockRow.content = {
        data: {},
        id: 'r3',
        items: new Array(10).fill({ id: 'item' }),
      };

      layout.calculateVisibleCells(3, 0);

      expect(layout.renderedCells.length).toBe(4);
      expect(layout.renderedCells[0].index).toBe(1);
      expect(layout.renderedCells[1].index).toBe(2);
      expect(layout.renderedCells[2].index).toBe(3);
      expect(layout.renderedCells[3].index).toBe(4);
    });
  });

  describe('getCell', () => {
    it('should get or create a cell at a specific index', () => {
      const cell = layout.getCell(0);
      expect(cell).toBe(mockCell);
      expect(layout.cellsByIndex[0]).toBe(cell);
      expect(layout.instancePool.get).toHaveBeenCalled();
    });

    it('uses row cellSettingsKey for the pool when useMixedCellStyleKeys is false', () => {
      mockRow.useMixedCellStyleKeys = false;
      mockRow.cellSettingsKey = 'cells.regular';
      mockRow.content.items = [{ id: 'a' }];
      layout.getCell(0);
      expect(mockInstancePool.get).toHaveBeenCalledWith('cells.regular', DynamicCell);
    });

    it('uses per-item cellSettingsKey for the pool when useMixedCellStyleKeys is true', () => {
      mockRow.useMixedCellStyleKeys = true;
      mockRow.cellSettingsKey = 'cells.default';
      mockRow.content.items = [{ id: 'a', cellSettingsKey: 'cells.hero' }];
      layout.getCell(0);
      expect(mockInstancePool.get).toHaveBeenCalledWith('cells.hero', DynamicCell);
    });

    it('falls back to row cellSettingsKey when useMixedCellStyleKeys is true but the item omits cellSettingsKey', () => {
      mockRow.useMixedCellStyleKeys = true;
      mockRow.cellSettingsKey = 'cells.default';
      mockRow.content.items = [{ id: 'a' }];
      layout.getCell(0);
      expect(mockInstancePool.get).toHaveBeenCalledWith('cells.default', DynamicCell);
    });

    it('uses loadingCellStyleKey for loading placeholder items even when useMixedCellStyleKeys is true', () => {
      mockRow.useMixedCellStyleKeys = true;
      mockRow.cellSettingsKey = 'cells.default';
      mockRow.loadingCellStyleKey = 'cells.loading';
      mockRow.content.items = [{ id: 'loading', isLoadingItem: true }];
      layout.getCell(0);
      expect(mockInstancePool.get).toHaveBeenCalledWith('cells.loading', DynamicCell);
    });

    describe('view status healing on materialization', () => {
      beforeEach(() => {
        // mockRow.index is 3; parent focus points at this row, cell 1
        mockRow.parent = {
          isInFocusChain: vi.fn().mockReturnValue(true),
          focusedIndices: [3, 1],
        };
        mockRow.content.items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
      });

      it('applies Focused to the focused cell when the collection view is in the focus chain', () => {
        layout.getCell(1);
        expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Focused);
      });

      it('applies FocusSelected when the focused cell is also the selected cell', () => {
        mockRow.selectedIndex = 1;
        mockRow.showSelectedStyles = true;
        layout.getCell(1);
        expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.FocusSelected);
      });

      it('applies Normal to the focused index when the collection view is not in the focus chain', () => {
        mockRow.parent.isInFocusChain.mockReturnValue(false);
        layout.getCell(1);
        expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Normal);
      });

      it('applies Normal to a non-focused cell even when the collection view is focused', () => {
        layout.getCell(2);
        expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Normal);
      });

      it('applies Normal when the focused indices point at a different row', () => {
        mockRow.parent.focusedIndices = [4, 1];
        layout.getCell(1);
        expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Normal);
      });

      it('applies Selected to the selected cell when showSelectedStyles is on', () => {
        mockRow.selectedIndex = 2;
        mockRow.showSelectedStyles = true;
        layout.getCell(2);
        expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Selected);
      });

      it('heals a retained cell that kept a stale Focused status after focus left', () => {
        mockRow.parent.isInFocusChain.mockReturnValue(false);
        mockCell.viewStatus = ViewStatus.Focused;
        layout.cellsByIndex['1'] = mockCell;
        layout.getCell(1);
        expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Normal);
      });

      it('preserves FocusFootprint on a retained cell while the row remembers the index', () => {
        mockRow.parent.isInFocusChain.mockReturnValue(false);
        mockRow.showFocusFootprint = true;
        mockRow.focusedIndex = 1;
        mockCell.viewStatus = ViewStatus.FocusFootprint;
        layout.cellsByIndex['1'] = mockCell;
        layout.getCell(1);
        expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.FocusFootprint);
      });

      it('does not paint a footprint on a fresh cell for a row that was never focused', () => {
        mockRow.parent.isInFocusChain.mockReturnValue(false);
        mockRow.showFocusFootprint = true;
        mockRow.focusedIndex = 0;
        layout.getCell(0);
        expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Normal);
      });

      it('derives status without a parent collection view', () => {
        mockRow.parent = undefined;
        layout.getCell(1);
        expect(mockCell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Normal);
      });
    });
  });

  describe('render', () => {
    it('positions effects without changing the event or arity of existing row callbacks', () => {
      const positioned = vi.fn();
      const finish = vi.fn();
      layout.onRowCellsPositioned = positioned;
      layout.onRowRenderFinish = finish;
      layout.virtualPosition = 48;
      layout.row.headerHeight = 12;
      const event: RenderEvent = Object.freeze({ delta: 0, isForced: false, reason: RenderEventReason.None, position: 10 });
      layout.render(event);
      expect(positioned).toHaveBeenCalledExactlyOnceWith(48, 22);
      expect(finish).toHaveBeenCalledExactlyOnceWith(event);
      expect(finish.mock.calls[0][0]).toBe(event);
      const reset = { ...event, virtualX: 0, position: 0 };
      layout.render(reset);
      expect(positioned).toHaveBeenLastCalledWith(0, 12);
      expect(finish).toHaveBeenLastCalledWith(reset);
      layout.onWillRelease();
      expect(layout.onRowCellsPositioned).toBeUndefined();
      expect(layout.onRowRenderFinish).toBeUndefined();
    });

    beforeEach(() => {
      cell1 = createMockCell();
      cell2 = createMockCell();
      cell3 = createMockCell();
      cell4 = createMockCell();
      mockInstancePool = {
        get: vi.fn().mockReturnValueOnce(cell1).mockReturnValueOnce(cell2).mockReturnValueOnce(cell3).mockReturnValueOnce(cell4),
        release: vi.fn(),
        prepopulate: vi.fn(),
        getClassDefaults: vi.fn(),
        getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
      };
      layout.instancePool = mockInstancePool;
    });

    // TODO:
    it.skip('should render cells based on the event position', () => {
      mockRow.content.items = new Array(3).fill({});
      layout.calculateVisibleCells(0, 0);

      const event = { position: 100, virtualX: 0 } as RenderEvent;
      layout.render(event);

      expect(cell1.renderAt).toHaveBeenCalledWith(0, 100);
      expect(cell2.renderAt).toHaveBeenCalledWith(110, 100);
      expect(cell3.renderAt).toHaveBeenCalledWith(220, 100);
    });

    it('should handle zero items gracefully', () => {
      layout.calculateVisibleCells(0, 0);

      const event = { position: 100, virtualX: 0 } as RenderEvent;
      layout.render(event);

      expect(mockCell.renderAt).not.toHaveBeenCalled();
    });

    // TODO:
    it.skip('should handle zero cell size and padding gracefully', () => {
      mockRow.cellSize = [0, 0];
      mockRow.cellPadding = 0;
      mockRow.content.items = new Array(3).fill({});
      layout.calculateVisibleCells(0, 0);

      const event = { position: 100, virtualX: 0 } as RenderEvent;
      layout.render(event);

      expect(layout.renderedCells.length).toBe(0);
    });
  });

  describe('getCellIndexAtVirtualPosition', () => {
    it('should return the correct cell index for a given virtual position', () => {
      mockRow.cellSize = [100, 100];
      mockRow.cellPadding = 10;

      expect(layout.getCellIndexAtVirtualPosition(0)).toBe(0);
      expect(layout.getCellIndexAtVirtualPosition(110)).toBe(1);
      expect(layout.getCellIndexAtVirtualPosition(220)).toBe(2);
      expect(layout.getCellIndexAtVirtualPosition(330)).toBe(3);
    });

    it('should handle virtual positions that are not exact multiples of cell size and padding', () => {
      mockRow.cellSize = [100, 100];
      mockRow.cellPadding = 10;

      expect(layout.getCellIndexAtVirtualPosition(115)).toBe(1);
      expect(layout.getCellIndexAtVirtualPosition(225)).toBe(2);
      expect(layout.getCellIndexAtVirtualPosition(335)).toBe(3);
    });

    it('should return 0 for negative virtual positions', () => {
      mockRow.cellSize = [100, 100];
      mockRow.cellPadding = 10;

      expect(layout.getCellIndexAtVirtualPosition(-50)).toBe(0);
    });

    it('should return the correct index for large virtual positions', () => {
      mockRow.cellSize = [100, 100];
      mockRow.cellPadding = 10;

      expect(layout.getCellIndexAtVirtualPosition(10000)).toBe(90);
    });

    it('should handle zero cell size and padding gracefully', () => {
      mockRow.cellSize = [0, 0];
      mockRow.cellPadding = 0;

      expect(layout.getCellIndexAtVirtualPosition(100)).toBe(-1);
    });

    it('should handle very small cell size and padding', () => {
      mockRow.cellSize = [1, 1];
      mockRow.cellPadding = 1;

      expect(layout.getCellIndexAtVirtualPosition(3)).toBe(1);
      expect(layout.getCellIndexAtVirtualPosition(5)).toBe(2);
    });
  });

  describe('getHorizontalVirtualPositionForIndex', () => {
    it('should return the correct virtual position for a given index', () => {
      mockRow.cellSize = [100, 100];
      mockRow.cellPadding = 10;

      expect(layout.getHorizontalVirtualPositionForIndex(0)).toBe(0);
      expect(layout.getHorizontalVirtualPositionForIndex(1)).toBe(110);
      expect(layout.getHorizontalVirtualPositionForIndex(2)).toBe(220);
      expect(layout.getHorizontalVirtualPositionForIndex(3)).toBe(330);
    });

    it('should handle zero cell size and padding gracefully', () => {
      mockRow.cellSize = [0, 0];
      mockRow.cellPadding = 0;

      expect(layout.getHorizontalVirtualPositionForIndex(10)).toBe(0);
    });

    it('mirrors stable logical indices into physical RTL slots', () => {
      mockRow.content.items = new Array(4).fill({});
      mockRow.horizontalDirectionMultiplier = -1;

      expect(layout.getHorizontalVirtualPositionForIndex(0)).toBe(330);
      expect(layout.getHorizontalVirtualPositionForIndex(1)).toBe(220);
      expect(layout.getHorizontalVirtualPositionForIndex(3)).toBe(0);
      expect(layout.getCellIndexAtVirtualPosition(0)).toBe(3);
      expect(layout.getCellIndexAtVirtualPosition(330)).toBe(0);
    });
  });

  describe('getRenderedCellAtVirtualPosition', () => {
    it('should return the cell at the given virtual position', () => {
      mockRow.cellSize = [100, 100];
      mockRow.cellPadding = 10;
      mockRow.content = {
        data: {},
        id: 'r3',
        items: new Array(10).fill({ id: 'item' }),
      };
      layout.calculateVisibleCells(0, 0);

      const cell = layout.getRenderedCellAtVirtualPosition(0);
      expect(cell).toBe(mockCell);
    });
  });

  describe('assignRow', () => {
    it('should assign the row and calculate cell size, padding, and numCols', () => {
      const row: IBaseCollectionViewRow = {
        focusedIndex: 0,
        selectedIndex: -1,
        showSelectedStyles: false,
        focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
        id: '0',
        _hid: '0',
        targetIndex: 0,
        content: { items: [], data: { title: 'title' } } as any,
        viewportWidth: 1000,
        floatingFocusAreaWidth: 1000,
        renderedListPosition: 0,
        lastRenderedY: 0,
        index: 0,
        isOnScreen: true,
        isHidden: false,
        calculatedHeight: 50,
        rowState: RowState.None,
        container: {} as any,
        overlaysContainer: {} as any,
        canPeekInto: false,
        peekAheadHeight: 0,
        cellSize: [0, 0],
        numCols: 1,
        cellPadding: 0,
        headerHeight: 0,
        xOffset: 0,
        screenYPosition: 0,
        headerSettings: {},
        focusSettings: {},
        loadingCellStyleKey: 'cells.regular',
        cellSettingsKey: 'cells.regular',
        tabGroupSelector: false,
        tabGroupName: '',
        parentTabGroupName: '',
        sectionName: '',
        parentSectionName: '',
        sectionHeader: false,
        clippingRect: [0, 0, 0, 0],
        getFocusInfo: vi.fn(),
        getCellForIndex: vi.fn(),
        getCellWidthForIndex: vi.fn().mockReturnValue(100),
        updateCellsViewStatus: vi.fn(),
        updateConfiguration: vi.fn(),
      };

      layout.assignRow(row);

      expect(layout.row).toBe(row);
      expect(layout.row.cellSize).toEqual([0, 0]);
      expect(layout.row.cellPadding).toBe(0);
      // numCols is now always at least 1 (Math.max(1, ...))
      expect(layout.row.numCols).toBe(1);
      expect(layout.row.readingDirection).toBe(CollectionViewReadingDirection.LeftToRight);
      expect(layout.row.horizontalDirectionMultiplier).toBe(1);
      expect(layout.row.getLogicalIndexForPhysicalIndex(2, 4)).toBe(2);
      expect(layout.row.getPhysicalIndexForLogicalIndex(2, 4)).toBe(2);
      expect(layout.row.getLogicalHorizontalDirection(-1)).toBe(-1);
      expect(layout.row.getPhysicalHorizontalDirection(1)).toBe(1);
    });

    it('normalizes a legacy multiplier outside the supported directions', () => {
      const row = { ...mockRow, horizontalDirectionMultiplier: 0 };
      layout.assignRow(row);
      expect(layout.row.horizontalDirectionMultiplier).toBe(1);
      layout.refreshHorizontalReadingDirection(CollectionViewReadingDirection.RightToLeft);
      expect(layout.row.horizontalDirectionMultiplier).toBe(-1);
    });

    it('normalizes legacy RTL rows without adding the new conversion members', () => {
      const row = {
        ...mockRow,
        readingDirection: CollectionViewReadingDirection.RightToLeft,
        horizontalDirectionMultiplier: undefined,
        getLogicalIndexForPhysicalIndex: undefined,
        getPhysicalIndexForLogicalIndex: undefined,
        getLogicalHorizontalDirection: undefined,
        getPhysicalHorizontalDirection: undefined,
      };

      layout.assignRow(row);

      expect(layout.row.horizontalDirectionMultiplier).toBe(-1);
      expect(layout.row.getLogicalIndexForPhysicalIndex(0, 4)).toBe(3);
      expect(layout.row.getPhysicalIndexForLogicalIndex(3, 4)).toBe(0);
      expect(layout.row.getLogicalHorizontalDirection(-1)).toBe(1);
      expect(layout.row.getPhysicalHorizontalDirection(1)).toBe(-1);

      layout.refreshHorizontalReadingDirection(CollectionViewReadingDirection.LeftToRight);

      expect(layout.row.readingDirection).toBe(CollectionViewReadingDirection.LeftToRight);
      expect(layout.row.horizontalDirectionMultiplier).toBe(1);
      expect(layout.row.getLogicalIndexForPhysicalIndex(0, 4)).toBe(0);
      expect(layout.row.getPhysicalIndexForLogicalIndex(3, 4)).toBe(3);
      expect(layout.row.getLogicalHorizontalDirection(-1)).toBe(-1);
      expect(layout.row.getPhysicalHorizontalDirection(1)).toBe(1);
    });

    it('should handle missing cell settings gracefully', () => {
      const row: IBaseCollectionViewRow = {
        focusedIndex: 0,
        selectedIndex: -1,
        showSelectedStyles: false,
        focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
        id: '0',
        _hid: '0',
        targetIndex: 0,
        content: { items: [], data: { title: 'title' } } as any,
        viewportWidth: 1000,
        floatingFocusAreaWidth: 1000,
        renderedListPosition: 0,
        lastRenderedY: 0,
        index: 0,
        isOnScreen: true,
        isHidden: false,
        calculatedHeight: 50,
        rowState: RowState.None,
        container: {} as any,
        overlaysContainer: {} as any,
        canPeekInto: false,
        peekAheadHeight: 0,
        cellSize: [0, 0],
        numCols: 1,
        cellPadding: 0,
        headerHeight: 0,
        xOffset: 0,
        screenYPosition: 0,
        headerSettings: {},
        focusSettings: {},
        loadingCellStyleKey: 'cells.regular',
        cellSettingsKey: 'cells.regular',
        tabGroupSelector: false,
        tabGroupName: '',
        parentTabGroupName: '',
        sectionName: '',
        parentSectionName: '',
        sectionHeader: false,
        clippingRect: [0, 0, 0, 0],
        getFocusInfo: vi.fn(),
        getCellForIndex: vi.fn(),
        getCellWidthForIndex: vi.fn().mockReturnValue(100),
        updateCellsViewStatus: vi.fn(),
        updateConfiguration: vi.fn(),
      };

      layout.assignRow(row);

      expect(layout.row).toBe(row);
      expect(layout.row.cellSize).toEqual([0, 0]);
      expect(layout.row.cellPadding).toBe(0);
      // numCols is now always at least 1 (Math.max(1, ...))
      expect(layout.row.numCols).toBe(1);
    });

    it('should handle zero viewport width gracefully', () => {
      const row: IBaseCollectionViewRow = {
        focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
        focusedIndex: 0,
        selectedIndex: -1,
        showSelectedStyles: false,
        id: '0',
        renderedListPosition: 0,
        lastRenderedY: 0,
        _hid: '0',
        targetIndex: 0,
        index: 0,
        isOnScreen: true,
        calculatedHeight: 50,
        rowState: RowState.None,
        cellSize: [100, 100],
        cellPadding: 10,
        numCols: 1,
        headerHeight: 0,
        xOffset: 0,
        screenYPosition: 0,
        headerSettings: {},
        focusSettings: {},
        loadingCellStyleKey: 'cells.regular',
        cellSettingsKey: 'cells.regular',
        tabGroupSelector: false,
        tabGroupName: '',
        parentTabGroupName: '',
        sectionName: '',
        parentSectionName: '',
        sectionHeader: false,
        clippingRect: [0, 0, 0, 0],
        canPeekInto: false,
        peekAheadHeight: 0,
        content: {
          settings: {
            cellSize: [100, 100],
            spacing: 10,
          },
          id: '',
          data: {},
          items: [],
        },
        viewportWidth: 0,
        floatingFocusAreaWidth: 0,
        container: {} as any,
        overlaysContainer: {} as any,
        getFocusInfo: vi.fn(),
        getCellForIndex: vi.fn(),
        getCellWidthForIndex: vi.fn().mockReturnValue(100),
        updateCellsViewStatus: vi.fn(),
        updateConfiguration: vi.fn(),
      };

      layout.assignRow(row);

      expect(layout.row).toBe(row);
      expect(layout.row.cellSize).toEqual([100, 100]);
      expect(layout.row.cellPadding).toBe(10);
      // numCols is now always at least 1 (Math.max(1, ...))
      // With cellSize[0] = 100 > 0, it calculates: floor(0 / (100 + 10)) = 0, but Math.max(1, 0) = 1
      expect(layout.row.numCols).toBe(1);
    });

    it('should use explicit numCols from settings when provided', () => {
      const row: IBaseCollectionViewRow = {
        canPeekInto: false,
        peekAheadHeight: 0,
        headerHeight: 0,
        xOffset: 0,
        screenYPosition: 0,
        headerSettings: {},
        focusSettings: {},
        loadingCellStyleKey: 'cells.regular',
        cellSettingsKey: 'cells.regular',
        tabGroupSelector: false,
        tabGroupName: '',
        parentTabGroupName: '',
        sectionName: '',
        parentSectionName: '',
        sectionHeader: false,
        clippingRect: [0, 0, 0, 0],
        focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
        focusedIndex: 0,
        selectedIndex: -1,
        showSelectedStyles: false,
        id: '0',
        renderedListPosition: 0,
        lastRenderedY: 0,
        _hid: '0',
        targetIndex: 0,
        index: 0,
        isOnScreen: true,
        calculatedHeight: 50,
        rowState: RowState.None,
        cellSize: [100, 100],
        cellPadding: 10,
        numCols: 5,
        content: {
          settings: {
            cellSize: [100, 100],
            spacing: 10,
            numCols: 5,
          },
          id: '',
          data: {},
          items: [],
        },
        viewportWidth: 1000,
        floatingFocusAreaWidth: 1000,
        container: {} as any,
        overlaysContainer: {} as any,
        getFocusInfo: vi.fn(),
        getCellForIndex: vi.fn(),
        getCellWidthForIndex: vi.fn().mockReturnValue(100),
        updateCellsViewStatus: vi.fn(),
        updateConfiguration: vi.fn(),
      };

      layout.assignRow(row);

      expect(layout.row.numCols).toBe(5);
    });

    it('should calculate numCols from viewportWidth when not explicitly set', () => {
      const row: IBaseCollectionViewRow = {
        canPeekInto: false,
        peekAheadHeight: 0,
        headerHeight: 0,
        xOffset: 0,
        screenYPosition: 0,
        headerSettings: {},
        focusSettings: {},
        loadingCellStyleKey: 'cells.regular',
        cellSettingsKey: 'cells.regular',
        tabGroupSelector: false,
        tabGroupName: '',
        parentTabGroupName: '',
        sectionName: '',
        parentSectionName: '',
        sectionHeader: false,
        clippingRect: [0, 0, 0, 0],
        focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
        focusedIndex: 0,
        selectedIndex: -1,
        showSelectedStyles: false,
        id: '0',
        renderedListPosition: 0,
        lastRenderedY: 0,
        _hid: '0',
        targetIndex: 0,
        index: 0,
        isOnScreen: true,
        calculatedHeight: 50,
        rowState: RowState.None,
        cellSize: [100, 100],
        cellPadding: 10,
        numCols: 9, // floor(1000 / (100 + 10)) = floor(1000 / 110) = 9
        content: {
          settings: {
            cellSize: [100, 100],
            spacing: 10,
            // numCols not set - should calculate from viewportWidth
          },
          id: '',
          data: {},
          items: [],
        },
        viewportWidth: 1000,
        floatingFocusAreaWidth: 1000,
        container: {} as any,
        overlaysContainer: {} as any,
        getFocusInfo: vi.fn(),
        getCellForIndex: vi.fn(),
        getCellWidthForIndex: vi.fn().mockReturnValue(100),
        updateCellsViewStatus: vi.fn(),
        updateConfiguration: vi.fn(),
      };

      layout.assignRow(row);

      // viewportWidth 1000, cellSize[0] 100, spacing 10
      // Expected: floor(1000 / (100 + 10)) = floor(1000 / 110) = 9
      expect(layout.row.numCols).toBe(9);
    });

    it('should enforce minimum numCols of 1 even when calculated value is 0', () => {
      const row: IBaseCollectionViewRow = {
        canPeekInto: false,
        peekAheadHeight: 0,
        headerHeight: 0,
        xOffset: 0,
        screenYPosition: 0,
        headerSettings: {},
        focusSettings: {},
        loadingCellStyleKey: 'cells.regular',
        cellSettingsKey: 'cells.regular',
        tabGroupSelector: false,
        tabGroupName: '',
        parentTabGroupName: '',
        sectionName: '',
        parentSectionName: '',
        sectionHeader: false,
        clippingRect: [0, 0, 0, 0],
        focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
        focusedIndex: 0,
        selectedIndex: -1,
        showSelectedStyles: false,
        id: '0',
        renderedListPosition: 0,
        lastRenderedY: 0,
        _hid: '0',
        targetIndex: 0,
        index: 0,
        isOnScreen: true,
        calculatedHeight: 50,
        rowState: RowState.None,
        cellSize: [200, 100],
        cellPadding: 10,
        numCols: 1, // floor(100 / (200 + 10)) = 0, but clamped to minimum 1
        content: {
          settings: {
            cellSize: [200, 100],
            spacing: 10,
            // numCols not set - should calculate from viewportWidth
          },
          id: '',
          data: {},
          items: [],
        },
        viewportWidth: 100, // Too small for even one cell (200 + 10 = 210 needed)
        floatingFocusAreaWidth: 100,
        container: {} as any,
        overlaysContainer: {} as any,
        getFocusInfo: vi.fn(),
        getCellForIndex: vi.fn(),
        getCellWidthForIndex: vi.fn().mockReturnValue(100),
        updateCellsViewStatus: vi.fn(),
        updateConfiguration: vi.fn(),
      };

      layout.assignRow(row);

      // Calculated: floor(100 / (200 + 10)) = floor(100 / 210) = 0
      // But Math.max(1, 0) = 1
      expect(layout.row.numCols).toBe(1);
    });

    it('should clamp explicit numCols to minimum of 1', () => {
      const row: IBaseCollectionViewRow = {
        canPeekInto: false,
        peekAheadHeight: 0,
        headerHeight: 0,
        xOffset: 0,
        screenYPosition: 0,
        headerSettings: {},
        focusSettings: {},
        loadingCellStyleKey: 'cells.regular',
        cellSettingsKey: 'cells.regular',
        tabGroupSelector: false,
        tabGroupName: '',
        parentTabGroupName: '',
        sectionName: '',
        parentSectionName: '',
        sectionHeader: false,
        clippingRect: [0, 0, 0, 0],
        focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
        focusedIndex: 0,
        selectedIndex: -1,
        showSelectedStyles: false,
        id: '0',
        renderedListPosition: 0,
        lastRenderedY: 0,
        _hid: '0',
        targetIndex: 0,
        index: 0,
        isOnScreen: true,
        calculatedHeight: 50,
        rowState: RowState.None,
        cellSize: [100, 100],
        cellPadding: 10,
        numCols: 1, // Explicitly set to 0 in settings, but clamped to minimum 1
        content: {
          settings: {
            cellSize: [100, 100],
            spacing: 10,
            numCols: 0, // Explicitly set to 0
          },
          id: '',
          data: {},
          items: [],
        },
        viewportWidth: 1000,
        floatingFocusAreaWidth: 1000,
        container: {} as any,
        overlaysContainer: {} as any,
        getFocusInfo: vi.fn(),
        getCellForIndex: vi.fn(),
        getCellWidthForIndex: vi.fn().mockReturnValue(100),
        updateCellsViewStatus: vi.fn(),
        updateConfiguration: vi.fn(),
      };

      layout.assignRow(row);

      // numCols is clamped to minimum of 1
      expect(layout.row.numCols).toBe(1);
    });
  });

  describe('configureHeader / renderHeader', () => {
    it('hides header if appearance is none', () => {
      mockRow.content = {
        data: { label: 'Hidden' },
        id: 'row',
        items: [],
        settings: { headerSettings: { headerAppearance: 'none' } },
      };
      mockRow.headerSettings = { headerAppearance: 'none' };
      layout.assignRow(mockRow);
      expect(layout.hasHeader).toBe(false);
      expect(layout.headerLabel?.visible).toBe(false);
    });

    it('creates and updates header label when visible', () => {
      mockRow.content = {
        data: { label: 'Label A' },
        id: 'row',
        items: [],
        settings: {
          headerSettings: {
            height: 60,
            fontKey: 'MediumBold, 30',
            textColor: '#fff',
            labelOffset: [5, 10],
          },
        },
      };
      mockRow.headerSettings = {
        height: 60,
        fontKey: 'MediumBold, 30',
        textColor: '#fff',
        labelOffset: [5, 10],
      };
      mockRow.headerHeight = 60;
      layout.assignRow(mockRow);
      layout.renderHeader(100);
      expect(layout.headerLabel).toBeTruthy();
      expect(layout.headerLabel!.translation).toEqual([5, 110]); // offset y + render y
      expect(layout.row.headerHeight).toBe(60);
      expect(layout.headerLabel!.text).toBe('Label A');
    });

    it('clears a reused header when the next row omits its label or data', () => {
      mockRow.content = { id: 'row', items: [], data: { label: 'Previous' } };
      layout.assignRow(mockRow);
      const header = layout.headerLabel;
      expect(header?.text).toBe('Previous');

      for (const data of [{ title: 'Other' }, undefined]) {
        mockRow.content.data = data;
        layout.configureHeader();
        expect(layout.headerLabel).toBe(header);
        expect(header?.text).toBeUndefined();
      }
    });

    it('preserves labelOffset for legacy title labels when positionOffset is also configured', () => {
      mockRow.content = {
        data: { label: 'Inset title' },
        id: 'row',
        items: [],
        settings: {
          headerSettings: {
            height: 60,
            positionOffset: [0, 0],
            labelOffset: [255, 10],
          },
        },
      };
      mockRow.headerSettings = {
        height: 60,
        positionOffset: [0, 0],
        labelOffset: [255, 10],
      };

      layout.assignRow(mockRow);
      layout.renderHeader(100);

      expect(layout.headerLabel!.translation).toEqual([255, 110]);
    });

    it('writes legacy header visibility only when the effective value changes', () => {
      mockRow.content = {
        data: { label: 'Visibility guard' },
        id: 'row',
        items: [],
        settings: { headerSettings: { height: 60 } },
      };
      mockRow.headerSettings = { height: 60 };
      layout.assignRow(mockRow);

      const writes: boolean[] = [];
      let currentVisibility = true;
      Object.defineProperty(layout.headerLabel!, 'visible', {
        configurable: true,
        get: () => currentVisibility,
        set: (value: boolean) => {
          currentVisibility = value;
          writes.push(value);
        },
      });

      (layout as any).setSupplementaryViewsVisible(false);
      (layout as any).setSupplementaryViewsVisible(false);
      (layout as any).setSupplementaryViewsVisible(true);
      (layout as any).setSupplementaryViewsVisible(true);

      expect(writes).toEqual([false, true]);
    });

    describe('component-based headers', () => {
      let mockFragment: IViewFragment;

      beforeEach(() => {
        mockFragment = {
          id: 'headerFragment',
          styleKey: 'headerComponents.withBackground',
          view: {
            translation: [0, 0],
            visible: true,
            appendChild: vi.fn(),
            getParent: vi.fn().mockReturnValue(mockRow.container),
          } as any,
          viewStatus: 'normal' as any,
          dataMap: { view: {}, data: {}, fn: {} },
          dataMapViewsById: {},
          viewsById: {},
          $supportsDataMap: false,
        };
      });

      it('creates component-based header when headerComponent is specified', () => {
        mockRow.content = {
          data: { label: 'Component Header', customData: 'test' },
          id: 'row',
          items: [],
          settings: {
            headerSettings: {
              headerComponent: 'header.style',
              height: 80,
            },
          },
        };
        mockRow.headerSettings = {
          headerComponent: 'header.style',
          height: 80,
        };

        const viewFragmentProvider = layout.viewFragmentProvider;
        vi.mocked(viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFragment);
        vi.mocked(viewFragmentProvider.appendChild).mockImplementation(() => { });

        layout.assignRow(mockRow);

        expect(layout.hasHeader).toBe(true);
        expect(layout.headerFragment).toBe(mockFragment);
        expect(layout.currentHeaderStyle).toBe('header.style');
        expect(viewFragmentProvider.getViewFragmentByStyleKey).toHaveBeenCalledWith('header.style');
        expect(viewFragmentProvider.appendChild).toHaveBeenCalledWith(mockRow.container, mockFragment.view);
      });

      it('applies data map when fragment supports it and data is available', () => {
        mockFragment.$supportsDataMap = true;
        mockRow.content = {
          data: { label: 'Data Mapped Header', customData: 'test' },
          id: 'row',
          items: [],
          settings: {
            headerSettings: {
              headerComponent: 'header.style',
            },
          },
        };
        mockRow.headerSettings = {
          headerComponent: 'header.style',
        };

        const viewFragmentProvider = layout.viewFragmentProvider;
        vi.mocked(viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFragment);
        vi.mocked(viewFragmentProvider.appendChild).mockImplementation(() => { });

        layout.assignRow(mockRow);

        expect(applyDataMap).toHaveBeenCalledWith(mockFragment, mockRow.content.data);
      });

      it('does not rebind an unchanged component header when its row re-enters the screen', () => {
        mockRow.content = {
          data: { label: 'Retained Header' },
          id: 'row',
          items: [],
          settings: {
            headerSettings: {
              headerComponent: 'header.style',
            },
          },
        };
        mockRow.headerSettings = {
          headerComponent: 'header.style',
        };
        vi.mocked(layout.viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFragment);

        layout.assignRow(mockRow);
        const supplementary = layout.headerSupplementaryView!;
        const updateContent = vi.spyOn(supplementary, 'updateContent');
        vi.mocked(layout.viewFragmentProvider.getViewFragmentByStyleKey).mockClear();
        vi.mocked(layout.viewFragmentProvider.appendChild).mockClear();
        vi.mocked(layout.viewFragmentProvider.markFragmentForRemoval).mockClear();
        vi.mocked(layout.viewFragmentProvider.releaseFragment).mockClear();
        vi.mocked(mockRow.container.removeChild).mockClear();
        vi.mocked(applyDataMap).mockClear();

        layout.onEnterScreen();

        expect(updateContent).not.toHaveBeenCalled();
        expect(layout.viewFragmentProvider.getViewFragmentByStyleKey).not.toHaveBeenCalled();
        expect(layout.viewFragmentProvider.appendChild).not.toHaveBeenCalled();
        expect(layout.viewFragmentProvider.markFragmentForRemoval).not.toHaveBeenCalled();
        expect(layout.viewFragmentProvider.releaseFragment).not.toHaveBeenCalled();
        expect(mockRow.container.removeChild).not.toHaveBeenCalled();
        expect(applyDataMap).not.toHaveBeenCalled();
        expect(layout.headerSupplementaryView).toBe(supplementary);
        expect(layout.headerFragment).toBe(mockFragment);
      });

      it('forwards component header visibility only when it changes', () => {
        mockRow.content = {
          data: { label: 'Component visibility guard' },
          id: 'row',
          items: [],
          settings: {
            headerSettings: {
              headerComponent: 'header.style',
            },
          },
        };
        mockRow.headerSettings = {
          headerComponent: 'header.style',
        };
        vi.mocked(layout.viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFragment);
        layout.assignRow(mockRow);
        const setVisible = vi.spyOn(layout.headerSupplementaryView!, 'setVisible');

        (layout as any).setSupplementaryViewsVisible(true);
        (layout as any).setSupplementaryViewsVisible(true);
        (layout as any).setSupplementaryViewsVisible(false);
        (layout as any).setSupplementaryViewsVisible(false);

        expect(setVisible.mock.calls).toEqual([[true], [false]]);
      });

      it('still rebinds an existing component header for an explicit configuration refresh', () => {
        mockRow.content = {
          data: { label: 'Updated Header' },
          id: 'row',
          items: [],
          settings: {
            headerSettings: {
              headerComponent: 'header.style',
            },
          },
        };
        mockRow.headerSettings = {
          headerComponent: 'header.style',
        };
        vi.mocked(layout.viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFragment);

        layout.assignRow(mockRow);
        const supplementary = layout.headerSupplementaryView!;
        const updateContent = vi.spyOn(supplementary, 'updateContent');

        layout.configureSupplementaryViews();

        expect(updateContent).toHaveBeenCalledWith(mockRow.headerSettings);
        expect(layout.headerSupplementaryView).toBe(supplementary);
      });

      it('cleans up old fragment when header component changes', () => {
        const oldFragment = { ...mockFragment, id: 'oldFragment' };
        layout.headerFragment = oldFragment as any;
        layout.currentHeaderStyle = 'old.style';

        mockRow.content = {
          data: { label: 'New Header' },
          id: 'row',
          items: [],
          settings: {
            headerSettings: {
              headerComponent: 'new.style',
            },
          },
        };
        mockRow.headerSettings = {
          headerComponent: 'new.style',
        };

        const viewFragmentProvider = layout.viewFragmentProvider;
        vi.mocked(viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFragment);
        vi.mocked(viewFragmentProvider.markFragmentForRemoval).mockImplementation(() => { });
        vi.mocked(viewFragmentProvider.releaseFragment).mockImplementation(() => { });
        vi.mocked(viewFragmentProvider.appendChild).mockImplementation(() => { });

        layout.assignRow(mockRow);

        expect(viewFragmentProvider.markFragmentForRemoval).toHaveBeenCalledWith(oldFragment);
        expect(viewFragmentProvider.releaseFragment).toHaveBeenCalledWith(oldFragment);
        expect(layout.headerFragment).toBe(mockFragment);
        expect(layout.currentHeaderStyle).toBe('new.style');
      });

      it('cleans up legacy label when switching to component header', () => {
        layout.headerLabel = { visible: true } as any;

        mockRow.content = {
          data: { label: 'Component Header' },
          id: 'row',
          items: [],
          settings: {
            headerSettings: {
              headerComponent: 'header.style',
            },
          },
        };
        mockRow.headerSettings = {
          headerComponent: 'header.style',
        };

        const viewFragmentProvider = layout.viewFragmentProvider;
        vi.mocked(viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFragment);
        vi.mocked(viewFragmentProvider.appendChild).mockImplementation(() => { });

        layout.assignRow(mockRow);

        expect(layout.headerLabel!.visible).toBe(false);
      });

      it('hides component-based header when headerAppearance is none', () => {
        layout.headerFragment = mockFragment as any;
        mockRow.content = {
          data: { label: 'Hidden Component Header' },
          id: 'row',
          items: [],
          settings: {
            headerSettings: {
              headerAppearance: 'none',
              headerComponent: 'header.style',
            },
          },
        };
        mockRow.headerSettings = {
          headerAppearance: 'none',
          headerComponent: 'header.style',
        };

        const viewFragmentProvider = layout.viewFragmentProvider;
        vi.mocked(viewFragmentProvider.markFragmentForRemoval).mockImplementation(() => { });
        vi.mocked(viewFragmentProvider.releaseFragment).mockImplementation(() => { });

        layout.assignRow(mockRow);

        expect(layout.hasHeader).toBe(false);
        expect(viewFragmentProvider.markFragmentForRemoval).toHaveBeenCalledWith(mockFragment);
        expect(viewFragmentProvider.releaseFragment).toHaveBeenCalledWith(mockFragment);
        expect(layout.headerFragment).toBeUndefined();
      });

      it('positions component-based header correctly in renderHeader', () => {
        layout.headerFragment = mockFragment as any;
        mockRow.content.settings = {
          headerSettings: {
            labelOffset: [15, 25],
          },
        };
        mockRow.headerSettings = {
          labelOffset: [15, 25],
        };

        layout.renderHeader(200);

        expect(mockFragment.view.translation).toEqual([15, 225]); // offset + y position
      });

      it('prefers positionOffset for component-based headers', () => {
        layout.headerFragment = mockFragment as any;
        mockRow.headerSettings = {
          positionOffset: [20, 30],
          labelOffset: [255, 25],
        };

        layout.renderHeader(200);

        expect(mockFragment.view.translation).toEqual([20, 230]);
      });

      it('sets component header visibility based on rendered cells in render', () => {
        layout.headerFragment = mockFragment as any;
        layout.hasHeader = true;

        // Test with cells present
        layout.renderedCells = [mockCell];
        layout.render({ position: 100 } as RenderEvent);

        expect(mockFragment.view.visible).toBe(true);

        // Test without cells
        layout.renderedCells = [];
        layout.render({ position: 100 } as RenderEvent);

        expect(mockFragment.view.visible).toBe(false);
      });
    });
  });

  describe('fragment-backed footers', () => {
    let mockFooterFragment: IViewFragment;

    beforeEach(() => {
      mockFooterFragment = {
        id: 'footerFragment',
        styleKey: 'footer.pageIndicator',
        view: {
          translation: [0, 0],
          visible: true,
          getParent: vi.fn().mockReturnValue(mockRow.container),
        } as any,
        viewStatus: 'normal' as any,
        dataMap: { view: {}, data: {}, fn: {} },
        viewsById: {},
        $supportsDataMap: false,
      };
      mockRow.footerHeight = 0;
      mockRow.footerSettings = {};
    });

    it('creates a lightweight footer through the default controller', () => {
      mockRow.footerSettings = {
        footerComponent: 'footer.pageIndicator',
        height: 40,
      };
      vi.mocked(layout.viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFooterFragment);

      layout.assignRow(mockRow);

      expect(layout.footerSupplementaryView).toBeTruthy();
      expect(layout.footerFragment).toBe(mockFooterFragment);
      expect(layout.hasSupplementaryPresentationControllers).toBe(false);
      expect(mockRow.footerHeight).toBe(40);
      expect(layout.viewFragmentProvider.appendChild).toHaveBeenCalledWith(mockRow.container, mockFooterFragment.view);
    });

    it('does not rebind an unchanged component footer when its row re-enters the screen', () => {
      mockRow.footerSettings = {
        footerComponent: 'footer.pageIndicator',
        height: 40,
      };
      vi.mocked(layout.viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFooterFragment);
      layout.assignRow(mockRow);
      const supplementary = layout.footerSupplementaryView!;
      const updateContent = vi.spyOn(supplementary, 'updateContent');
      vi.mocked(layout.viewFragmentProvider.getViewFragmentByStyleKey).mockClear();
      vi.mocked(layout.viewFragmentProvider.appendChild).mockClear();
      vi.mocked(layout.viewFragmentProvider.markFragmentForRemoval).mockClear();
      vi.mocked(layout.viewFragmentProvider.releaseFragment).mockClear();
      vi.mocked(mockRow.container.removeChild).mockClear();
      vi.mocked(applyDataMap).mockClear();

      layout.onEnterScreen();

      expect(updateContent).not.toHaveBeenCalled();
      expect(layout.viewFragmentProvider.getViewFragmentByStyleKey).not.toHaveBeenCalled();
      expect(layout.viewFragmentProvider.appendChild).not.toHaveBeenCalled();
      expect(layout.viewFragmentProvider.markFragmentForRemoval).not.toHaveBeenCalled();
      expect(layout.viewFragmentProvider.releaseFragment).not.toHaveBeenCalled();
      expect(mockRow.container.removeChild).not.toHaveBeenCalled();
      expect(applyDataMap).not.toHaveBeenCalled();
      expect(layout.footerSupplementaryView).toBe(supplementary);
      expect(layout.footerFragment).toBe(mockFooterFragment);
    });

    it('positions the footer at the measured row bottom with its configured offset', () => {
      mockRow.calculatedHeight = 300;
      mockRow.footerHeight = 40;
      mockRow.footerSettings = {
        footerComponent: 'footer.pageIndicator',
        height: 40,
        positionOffset: [12, 5],
      };
      vi.mocked(layout.viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFooterFragment);
      layout.assignRow(mockRow);

      layout.renderFooter(100);

      expect(mockFooterFragment.view.translation).toEqual([12, 365]);
    });

    it('resolves footerClass through the instance pool', () => {
      const customFooter = {
        fragment: undefined,
        configure: vi.fn(),
        getMeasuredHeight: vi.fn().mockReturnValue(28),
        getShouldDisplay: vi.fn().mockReturnValue(true),
        updateContent: vi.fn(),
        updatePresentation: vi.fn(),
        renderAt: vi.fn(),
        setVisible: vi.fn(),
      } as any;
      vi.mocked(mockInstancePool.get).mockReturnValue(customFooter);
      mockRow.footerSettings = {
        footerClass: 'PageIndicatorFooter',
      };

      layout.assignRow(mockRow);

      expect(mockInstancePool.get).toHaveBeenCalledWith('PageIndicatorFooter');
      expect(customFooter.configure).toHaveBeenCalled();
      expect(layout.hasSupplementaryPresentationControllers).toBe(true);
      expect(mockRow.footerHeight).toBe(28);
    });

    it('clears reserved footer height when the footer is removed', () => {
      mockRow.footerSettings = {
        footerComponent: 'footer.pageIndicator',
        height: 40,
      };
      vi.mocked(layout.viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFooterFragment);
      layout.assignRow(mockRow);

      mockRow.footerSettings = {};
      layout.configureFooter();

      expect(layout.footerSupplementaryView).toBeUndefined();
      expect(mockRow.footerHeight).toBe(0);
    });
  });

  describe('getCellWidth', () => {
    it('returns row cellSize width for any index', () => {
      mockRow.cellSize = [175, 90];
      layout.assignRow(mockRow);

      expect(layout.getCellWidth(0)).toBe(175);
      expect(layout.getCellWidth(3)).toBe(175);
    });
  });

  describe('getVerticalCorrectedPositionForItemIndex', () => {
    it('returns base xOffset and y from renderedListPosition', () => {
      mockRow.content.settings = { contentOffset: [30, 0], screenPosition: [0, 20] } as any;
      mockRow.xOffset = 30;
      mockRow.screenYPosition = 20;
      layout.assignRow(mockRow);
      const y = layout.getVerticalCorrectedPositionForItemIndex(0);
      expect(y).toBe(mockRow.renderedListPosition - mockRow.screenYPosition);
    });
  });

  describe('getVerticalPositionForItemIndex', () => {
    it('returns renderedListPosition in list space', () => {
      mockRow.renderedListPosition = 120;
      layout.assignRow(mockRow);
      expect(layout.getVerticalPositionForItemIndex(0)).toBe(120);
    });
  });

  describe('getVerticalTopEdgePositionForItemIndex', () => {
    it('defaults to renderedListPosition for base horizontal layout', () => {
      mockRow.renderedListPosition = 120;
      layout.assignRow(mockRow);
      expect(layout.getVerticalTopEdgePositionForItemIndex(3)).toBe(120);
    });
  });

  describe('Navigation helpers', () => {
    beforeEach(() => {
      mockRow.content.items = new Array(10).fill({});
      mockRow.focusedIndex = 5;
    });

    it('getTargetItemIndexInHorizontalDirection respects long press', () => {
      expect(layout.getTargetItemIndexInHorizontalDirection(1, true)).toBe(9);
      expect(layout.getTargetItemIndexInHorizontalDirection(-1, true)).toBe(0);
    });

    it('getTargetItemIndexInHorizontalDirection clamps normally', () => {
      mockRow.focusedIndex = 0;
      expect(layout.getTargetItemIndexInHorizontalDirection(-1, false)).toBe(0);
      mockRow.focusedIndex = 9;
      expect(layout.getTargetItemIndexInHorizontalDirection(1, false)).toBe(9);
    });

    it('inverts physical Left/Right movement and long-press boundaries in RTL', () => {
      mockRow.horizontalDirectionMultiplier = -1;
      mockRow.focusedIndex = 5;

      expect(layout.getTargetItemIndexInHorizontalDirection(-1, false)).toBe(6);
      expect(layout.getTargetItemIndexInHorizontalDirection(1, false)).toBe(4);
      expect(layout.getTargetItemIndexInHorizontalDirection(-1, true)).toBe(9);
      expect(layout.getTargetItemIndexInHorizontalDirection(1, true)).toBe(0);
    });

    it('getNextItemIndexWhenMovingVerticallyWithinRow returns -1', () => {
      expect(layout.getNextItemIndexWhenMovingVerticallyWithinRow(1)).toBe(-1);
    });

    it('getNextPageItemIndexWhenMovingHorizontallyWithinRow steps by ±2 and clamps', () => {
      mockRow.focusedIndex = 1;
      expect(layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow(-1)).toBe(0);
      mockRow.focusedIndex = 8;
      expect(layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow(1)).toBe(9);
    });
  });

  describe('getItemIndexWhileScrollToIndices', () => {
    it('returns the row focused index regardless of the requested item index', () => {
      mockRow.content.items = new Array(10).fill({});
      mockRow.focusedIndex = 4;
      layout.assignRow(mockRow);

      expect(layout.getItemIndexWhileScrollToIndices(0)).toBe(4);
      expect(layout.getItemIndexWhileScrollToIndices(7)).toBe(4);
    });
  });

  describe('isIndexInModifiedFloatingFocusAreaAtPosition', () => {
    it('evaluates visibility against floating focus area width', () => {
      mockRow.cellSize = [100, 100];
      mockRow.cellPadding = 10;
      mockRow.xOffset = 0;
      mockRow.floatingFocusAreaWidth = 500;
      mockRow.content.items = new Array(10).fill({});
      expect(layout.isIndexInModifiedFloatingFocusAreaAtPosition(0, 0)).toBe(true);
      expect(layout.isIndexInModifiedFloatingFocusAreaAtPosition(5, 0)).toBe(false);
    });
  });

  describe('releaseAllCells', () => {
    it('hides and releases a focused data-dependent cell, then tracks and rebinds its pooled fragment', () => {
      const pool = new InstancePool();
      const cell = pool.get<DynamicCell>('cells.regular', DynamicCell);
      const fill = { width: 0, update: vi.fn(function (this: any, fields: any) { Object.assign(this, fields); }) };
      const fragment = {
        id: 'pooled-fragment',
        styleKey: 'cells.regular',
        viewStatus: ViewStatus.Normal,
        view: { visible: true, getParent: () => mockRow.container },
        dataMap: {
          view: { fill: { width: 'computed.fillWidth' } },
          computed: [{ name: 'fillWidth', fn: ComputedFunctionName.Multiply, args: ['cell.width', 'data.ratio'] }],
        },
        dataMapViewsById: { fill },
        viewsById: {},
        callbacks: {},
      } as unknown as IViewFragment;
      vi.mocked(layout.viewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(fragment);
      vi.mocked(layout.viewFragmentProvider.applyViewStatus).mockImplementation((viewFragment, status) => {
        viewFragment.viewStatus = status;
      });
      cell['viewFragmentProvider'] = layout.viewFragmentProvider;
      cell['appConfig'] = { get: vi.fn().mockReturnValue({}) } as any;
      pool.release(cell);
      layout.instancePool = pool;
      mockRow.parent = { isInFocusChain: () => true, focusedIndices: [mockRow.index, 0] };
      mockRow.content.items = [{ id: 'first', ratio: 0.25 }];

      layout.calculateVisibleCells(0, 0);

      expect(layout.renderedCells).toEqual([cell]);
      expect(fragment.viewStatus).toBe(ViewStatus.Focused);
      expect(fill.width).toBe(25);

      layout.releaseAllCells();

      expect(fragment.view.visible).toBe(false);
      expect(layout.cellsByIndex).toEqual({});
      expect(layout.renderedCells).toEqual([]);
      expect(pool.getPoolCounts()['cells.regular']).toEqual({ free: 1, total: 1 });

      const nextItem = { id: 'second', ratio: 0.75 };
      mockRow.cellSize = [200, 100];
      mockRow.content.items = [nextItem];
      const reused = layout.getCell(0);

      expect(reused).toBe(cell);
      expect(layout.cellsByIndex['0']).toBe(reused);
      expect(reused.item).toBeUndefined();
      expect(fragment.view.visible).toBe(true);
      expect(fragment.viewStatus).toBe(ViewStatus.Normal);

      reused.setContent(mockRow, nextItem);

      expect(reused.item).toBe(nextItem);
      expect(reused.viewStatus).toBe(ViewStatus.Focused);
      expect(fragment.viewStatus).toBe(ViewStatus.Focused);
      expect(fill.width).toBe(150);
      expect(pool.getPoolCounts()['cells.regular']).toEqual({ free: 0, total: 1 });
    });

    it('releases all cached cells', () => {
      mockRow.content.items = [{ id: 'a' }, { id: 'b' }] as any;
      layout.calculateVisibleCells(0, 0);
      expect(Object.keys(layout.cellsByIndex).length).toBeGreaterThan(0);
      layout.releaseAllCells();
      expect(layout.renderedCells.length).toBe(0);
      expect(Object.keys(layout.cellsByIndex).length).toBe(0);
    });

    it('calls reset on each cell before releasing', () => {
      mockRow.content.items = [{ id: 'a' }, { id: 'b' }] as any;
      layout.calculateVisibleCells(0, 0);
      vi.mocked(mockCell.reset).mockClear();

      layout.releaseAllCells();

      expect(mockCell.reset).toHaveBeenCalled();
    });

    it('synchronizes removed view fragments after releasing cells', () => {
      mockRow.content.items = [{ id: 'a' }, { id: 'b' }] as any;
      layout.calculateVisibleCells(0, 0);
      vi.mocked(layout.viewFragmentProvider.synchronizeRemovedViews).mockClear();

      layout.releaseAllCells();

      expect(layout.viewFragmentProvider.synchronizeRemovedViews).toHaveBeenCalled();
    });
  });

  describe('onEnterScreen', () => {
    it('marks row on screen and prepares cells', () => {
      mockRow.isOnScreen = false;
      mockRow.content = {
        data: { label: 'Enter' },
        id: 'row',
        items: new Array(3).fill({ id: 'x' }),
        settings: { cellSize: [100, 100], spacing: 10, headerSettings: { height: 40 } },
      };
      layout.assignRow(mockRow);
      layout.onEnterScreen();
      expect(mockRow.isOnScreen).toBe(true);
      expect(layout.renderedCells.length).toBeGreaterThan(0);
    });

    it('retains unchanged legacy header and empty footer configuration', () => {
      mockRow.isOnScreen = false;
      mockRow.content = {
        data: { label: 'Retained legacy header' },
        id: 'row',
        items: [],
        settings: { headerSettings: { height: 40, fontKey: 'MediumBold, 30' } },
      };
      mockRow.headerSettings = { height: 40, fontKey: 'MediumBold, 30' };
      mockRow.footerSettings = undefined;
      layout.assignRow(mockRow);

      const label = layout.headerLabel!;
      vi.mocked(label.update).mockClear();
      vi.mocked(layout.fontManager.getFontWithKey).mockClear();
      const releaseHeader = vi.spyOn(layout as any, 'releaseHeaderSupplementaryView');
      const releaseFooter = vi.spyOn(layout as any, 'releaseFooterSupplementaryView');

      layout.onEnterScreen();

      expect(label.update).not.toHaveBeenCalled();
      expect(layout.fontManager.getFontWithKey).not.toHaveBeenCalled();
      expect(releaseHeader).not.toHaveBeenCalled();
      expect(releaseFooter).not.toHaveBeenCalled();
      expect(mockRow.isOnScreen).toBe(true);
    });
  });

  describe('onExitScreen', () => {
    it('hides retained cells and headers without releasing the row cache', () => {
      mockRow.content = {
        data: { label: 'Exit' },
        id: 'row',
        items: new Array(2).fill({ id: 'x' }),
        settings: { cellSize: [100, 100], spacing: 10 },
      };
      layout.assignRow(mockRow);
      layout.calculateVisibleCells(0, 0);

      const mockFragment = {
        view: { visible: true },
      } as IViewFragment;
      layout.headerFragment = mockFragment;

      vi.mocked(mockCell.setVisible).mockClear();
      vi.mocked(mockCell.reset).mockClear();
      vi.mocked(mockInstancePool.release).mockClear();

      layout.onExitScreen();

      expect(layout.renderedCells.length).toBe(2);
      expect(Object.keys(layout.cellsByIndex)).toEqual(['0', '1']);
      expect(mockCell.setVisible).toHaveBeenCalledWith(false);
      expect(mockCell.reset).not.toHaveBeenCalled();
      expect(mockInstancePool.release).not.toHaveBeenCalled();
      expect((layout as any).lastConfiguredVisibleRangeKey).toBe('');
      expect(mockRow.isOnScreen).toBe(false);
      expect(mockFragment.view.visible).toBe(false);
      expect(layout.viewFragmentProvider.synchronizeRemovedViews).toHaveBeenCalled();
    });
  });

  describe('renderAsHiddenRow', () => {
    it('releases cells and hides header', () => {
      mockRow.content = {
        data: { label: 'HiddenRow' },
        id: 'row',
        items: new Array(2).fill({ id: 'x' }),
        settings: { cellSize: [100, 100], spacing: 10 },
      };
      layout.assignRow(mockRow);
      layout.calculateVisibleCells(0, 0);
      layout.configureHeader();
      expect(Object.keys(layout.cellsByIndex).length).toBeGreaterThan(0);
      layout.renderAsHiddenRow();
      expect(layout.renderedCells.length).toBe(0);
      expect(layout.headerLabel?.visible).toBe(false);
    });

    it('hides component-based header when rendering as hidden row', () => {
      mockRow.content = {
        data: { label: 'Hidden Component Header Row' },
        id: 'row',
        items: new Array(2).fill({ id: 'x' }),
        settings: { cellSize: [100, 100], spacing: 10 },
      };
      layout.assignRow(mockRow);
      layout.calculateVisibleCells(0, 0);

      // Set up a component-based header
      const mockFragment = {
        view: { visible: true },
      } as IViewFragment;
      layout.headerFragment = mockFragment;

      layout.renderAsHiddenRow();

      expect(layout.renderedCells.length).toBe(0);
      expect(mockFragment.view.visible).toBe(false);
    });
  });

  describe('onWillRelease / onWillReuse', () => {
    it('resets internal state', () => {
      mockRow.content.items = new Array(5).fill({ id: 'x' });
      layout.calculateVisibleCells(0, 0);
      layout.virtualPosition = 123;
      layout.onWillRelease();
      expect(layout.virtualPosition).toBe(0);
      expect(layout.renderedCells.length).toBe(0);
      layout.virtualPosition = 456;
      layout.onWillReuse();
      expect(layout.virtualPosition).toBe(0);
    });

    it('cleans up header fragments on release', () => {
      const mockFragment = {
        view: { visible: true },
      } as IViewFragment;
      layout.headerFragment = mockFragment;

      const viewFragmentProvider = layout.viewFragmentProvider;
      vi.mocked(viewFragmentProvider.markFragmentForRemoval).mockImplementation(() => { });
      vi.mocked(viewFragmentProvider.releaseFragment).mockImplementation(() => { });

      layout.onWillRelease();

      expect(viewFragmentProvider.markFragmentForRemoval).toHaveBeenCalledWith(mockFragment);
      expect(viewFragmentProvider.releaseFragment).toHaveBeenCalledWith(mockFragment);
      expect(layout.headerFragment).toBeUndefined();
    });

    it('hides header fragments on reuse', () => {
      const mockFragment = {
        view: { visible: true },
      } as IViewFragment;
      layout.headerFragment = mockFragment;

      layout.onWillReuse();

      expect(mockFragment.view.visible).toBe(false);
    });

    it('releases header label back to node pool on release', () => {
      const mockLabel = { visible: true } as any;
      layout.headerLabel = mockLabel;

      layout.onWillRelease();

      expect(mockLabel.visible).toBe(false);
      expect(layout.nodePool.release).toHaveBeenCalledWith(mockLabel);
      expect(layout.headerLabel).toBeUndefined();
    });

    it('hides header labels on reuse when no fragment', () => {
      layout.headerLabel = { visible: true } as any;

      layout.onWillReuse();

      expect(layout.headerLabel!.visible).toBe(false);
    });

    it('calls onReleaseFinish callback when set', () => {
      const onReleaseFinishCallback = vi.fn();
      layout.onReleaseFinish = onReleaseFinishCallback;

      layout.onWillRelease();

      expect(onReleaseFinishCallback).toHaveBeenCalledTimes(1);
      expect(onReleaseFinishCallback).toHaveBeenCalledWith(layout);
    });

    it('sets onReleaseFinish to undefined after calling it', () => {
      const onReleaseFinishCallback = vi.fn();
      layout.onReleaseFinish = onReleaseFinishCallback;

      layout.onWillRelease();

      expect(layout.onReleaseFinish).toBeUndefined();
    });

    it('does not throw error when onReleaseFinish is undefined', () => {
      layout.onReleaseFinish = undefined;

      expect(() => layout.onWillRelease()).not.toThrow();
    });

    it('does not call onReleaseFinish callback on subsequent onWillRelease calls', () => {
      const onReleaseFinishCallback = vi.fn();
      layout.onReleaseFinish = onReleaseFinishCallback;

      layout.onWillRelease();
      expect(onReleaseFinishCallback).toHaveBeenCalledTimes(1);

      // Call again - callback should not be called since it was cleared
      layout.onWillRelease();
      expect(onReleaseFinishCallback).toHaveBeenCalledTimes(1);
    });

    it('calls onReleaseFinish even when other cleanup operations occur', () => {
      const onReleaseFinishCallback = vi.fn();
      layout.onReleaseFinish = onReleaseFinishCallback;

      // Set up some state that will be cleaned up
      mockRow.content.items = new Array(5).fill({ id: 'x' });
      layout.calculateVisibleCells(0, 0);
      layout.virtualPosition = 123;
      const mockFragment = {
        view: { visible: true },
      } as IViewFragment;
      layout.headerFragment = mockFragment;

      layout.onWillRelease();

      // Verify callback was called
      expect(onReleaseFinishCallback).toHaveBeenCalledTimes(1);
      expect(onReleaseFinishCallback).toHaveBeenCalledWith(layout);
      // Verify cleanup happened
      expect(layout.virtualPosition).toBe(0);
      expect(layout.renderedCells.length).toBe(0);
      expect(layout.row).toBeUndefined();
    });
  });

  describe('convertPlaceholderCells', () => {
    it('throws not implemented error', () => {
      expect(() => layout.convertPlaceholderCells()).toThrow('Method not implemented.');
    });
  });

  describe('getRenderedCell', () => {
    it('returns created cell by index', () => {
      mockRow.content.items = [{ id: 'a' }] as any;
      layout.calculateVisibleCells(0, 0);
      const c = layout.getRenderedCell(0);
      expect(c).toBeTruthy();
    });
  });
});

function createMockCell(): ICollectionViewCell {
  return {
    setVisible: vi.fn(),
    setContent: vi.fn(),
    renderAt: vi.fn(),
    applyViewStatus: vi.fn(),
    applyScale: vi.fn(),
    getFocusHolder: vi.fn(),
    item: undefined,
    row: {} as any,
    viewStatus: ViewStatus.Normal,
    index: 0,
    _cacheKey: '',
    _hid: '',
    reset: vi.fn(),
  } as ICollectionViewCell;
}

describe('Focus Strategy - FocusOnClosestItem', () => {
  let mockCollectionView: any;
  let rowWithClosestItemStrategy: IBaseCollectionViewRow;
  let layout: BaseCollectionViewLayout;

  beforeEach(() => {
    mockCollectionView = {
      getFocusedCellXPosition: vi.fn(() => 0),
    };

    rowWithClosestItemStrategy = {
      focusedIndex: 0,
      selectedIndex: -1,
      showSelectedStyles: false,
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnClosestItem,
      content: { items: Array(3).fill({ id: 'item' }), data: { title: 'title' } } as any,
      viewportWidth: 1000,
      floatingFocusAreaWidth: 1000,
      renderedListPosition: 0,
      lastRenderedY: 0,
      index: 0,
      targetIndex: 0,
      isOnScreen: true,
      calculatedHeight: 100,
      rowState: RowState.Ready,
      container: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
        sceneBoundingRect: vi.fn().mockReturnValue([0, 0]),
        children: [],
        id: 'mock-container',
      } as any,
      overlaysContainer: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
        sceneBoundingRect: vi.fn().mockReturnValue([0, 0]),
        children: [],
      } as any,
      canPeekInto: false,
      peekAheadHeight: 0,
      cellSize: [100, 100],
      numCols: 1,
      cellPadding: 10,
      headerHeight: 0,
      xOffset: 0,
      screenYPosition: 0,
      headerSettings: {},
      focusSettings: {},
      loadingCellStyleKey: 'cells.regular',
      cellSettingsKey: 'cells.regular',
      tabGroupSelector: false,
      tabGroupName: '',
      parentTabGroupName: '',
      sectionName: '',
      parentSectionName: '',
      sectionHeader: false,
      clippingRect: [0, 0, 0, 0],
      readingDirection: 'ltr',
      horizontalDirectionMultiplier: 1,
      getLogicalIndexForPhysicalIndex: (index: number) => index,
      getPhysicalIndexForLogicalIndex: (index: number) => index,
      getLogicalHorizontalDirection: (direction: number) => direction,
      getPhysicalHorizontalDirection: (direction: number) => direction,
      getFocusInfo: vi.fn(),
      getCellForIndex: vi.fn(),
      getCellWidthForIndex: vi.fn().mockReturnValue(100),
      updateCellsViewStatus: vi.fn(),
      updateConfiguration: vi.fn(),
      id: '0',
      _hid: '0',
    } as IBaseCollectionViewRow;
    rowWithClosestItemStrategy.parent = mockCollectionView;

    layout = new BaseCollectionViewLayout();
    // @ts-expect-error - private properties
    layout['instancePool'] = {
      get: vi.fn(),
      release: vi.fn(),
    };
    layout['nodePool'] = {
      get: vi.fn().mockImplementation(() => ({
        id: '',
        visible: true,
        update: vi.fn(),
        appendChild: vi.fn(),
        translation: [0, 0],
        text: '',
        width: 0,
        height: 0,
      })),
      release: vi.fn(),
      cleanupRetainedNodesForParent: vi.fn(),
      prepopulate: vi.fn(),
      hydratePristineDefaultsFromLoadedConfig: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    };
    layout['fontManager'] = {
      getFontWithKey: vi.fn().mockReturnValue({}),
      fontLabel: {} as ISGNLabel,
      getFont: vi.fn().mockReturnValue({}),
      cachedFonts: {},
    } as any;
    layout['viewFragmentProvider'] = {
      getViewFragmentByStyleKey: vi.fn(),
      appendChild: vi.fn(),
      markFragmentForRemoval: vi.fn(),
      releaseFragment: vi.fn(),
    } as any;
    layout.assignRow(rowWithClosestItemStrategy);
  });

  describe('getClosestItemIndexToXPosition', () => {
    it('should find the item whose center is closest to the stored X position', () => {
      // Set up layout with known item positions
      layout.row.cellSize = [100, 50];
      layout.row.cellPadding = 10;
      layout.row.xOffset = 20;
      layout.virtualPosition = 0;

      // Item 0: center at x = 20 + 50 = 70
      // Item 1: center at x = 20 + 100 + 10 + 50 = 180
      // Item 2: center at x = 20 + 200 + 20 + 50 = 290

      mockCollectionView.getFocusedCellXPosition = vi.fn(() => 75); // Closest to item 0

      const result = layout.getClosestItemIndexToXPosition(1);
      expect(result).toBe(0);
    });

    it('should fall back to focused index when no collection view is available', () => {
      rowWithClosestItemStrategy.parent = undefined;
      const result = layout.getClosestItemIndexToXPosition(1);
      expect(result).toBe(rowWithClosestItemStrategy.focusedIndex);
    });

    it('should find the item closest to X position 0', () => {
      layout.row.cellSize = [100, 50];
      layout.row.cellPadding = 10;
      layout.row.xOffset = 20;
      layout.virtualPosition = 0;

      mockCollectionView.getFocusedCellXPosition = vi.fn(() => 0);

      const result = layout.getClosestItemIndexToXPosition(1);
      expect(result).toBe(0);
    });

    it('should find item closest to stored X position', () => {
      layout.row.cellSize = [100, 50];
      layout.row.cellPadding = 10;
      layout.row.xOffset = 20;
      layout.virtualPosition = 0;

      // X position 185 is closest to item 1 (center at 180)
      mockCollectionView.getFocusedCellXPosition = vi.fn(() => 185);

      const result = layout.getClosestItemIndexToXPosition(1);
      expect(result).toBe(1);
    });
  });
});
