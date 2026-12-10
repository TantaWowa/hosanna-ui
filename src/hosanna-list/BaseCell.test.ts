/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform modules before any other imports
import { mockPlatformModules } from '@hs-src/hosanna-ui/lib/test-utils';
mockPlatformModules();

import { describe, it, beforeEach, beforeAll, expect, vi } from 'vitest';
import { BaseCell } from './BaseCell';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { ICollectionViewDataSourceRow, IBaseCollectionViewRow, CollectionViewRowFocusStrategy } from './CollectionViewAPI';
import { RowState } from './CollectionViewAPI';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IViewManager } from '@hs-src/hosanna-ui/lib/IViewManager';

// TODO:
describe('BaseCell', () => {
  let cell: BaseCell;
  let mockItem: IIdentifiable;
  let mockContent: ICollectionViewDataSourceRow;
  let mockContainer: ISGNGroup;
  const mockViewManager = { registerForCleanup: vi.fn() } as any as IViewManager;
  let row: IBaseCollectionViewRow;

  beforeAll(() => {
    addWebGlobals();
    // Access instance to ensure singleton is created, then configure it
    const appUtils = AppUtils.instance;
    (appUtils as any).__hs_global = {
      __hs_container: {
        viewManager: mockViewManager,
      },
    };

    // Mock AsyncCommand to avoid TypeError
    // vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
    //   AsyncCommand: {
    //     inject: vi.fn(),
    //   },
    // }));
  });

  beforeEach(() => {
    mockContent = {
      id: 'testContent',
      data: {},
      items: [],
      settings: { cellSize: [800, 600] },
      cell: {} as any,
    } as IIdentifiable & ICollectionViewDataSourceRow;
    mockContainer = {
      appendChild: vi.fn(),
      removeChild: vi.fn(),
      children: [],
    } as unknown as ISGNGroup;

    mockItem = {
      id: 'testItem',
    };
    row = {
      content: mockContent,
      renderedListPosition: 0,
      lastRenderedY: 0,
      id: '0',
      _hid: '0',
      focusedIndex: 0,
      selectedIndex: -1,
      showSelectedStyles: false,
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
      index: 0,
      targetIndex: 0,
      isOnScreen: true,
      calculatedHeight: 100,
      viewportWidth: 200,
      floatingFocusAreaWidth: 1920,
      rowState: RowState.Ready,
      container: {} as any,
      overlaysContainer: {} as any,
      canPeekInto: false,
      peekAheadHeight: 0,
      cellSize: [800, 600],
      numCols: 1,
      cellPadding: 15,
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
      updateCellsViewStatus: vi.fn(),
      updateConfiguration: vi.fn(),
      isVariableWidth: false,
      getCellWidthForIndex: vi.fn().mockReturnValue(800),
    };

    cell = new BaseCell();
    (cell as any).container = mockContainer;
  });

  describe('constructor', () => {
    it('should initialize with default values', () => {
      expect(cell.index).toBe(-1);
      // @ts-expect-error private
      expect(cell.cellSize).toEqual([640, 480]);
      // @ts-expect-error private
      expect(cell.container).toBe(mockContainer);
    });
  });

  describe('setContent', () => {
    it('should update the content and cell size', () => {
      const item = {};
      // @ts-expect-error private
      cell.setContent(row, item);

      expect(cell.item).toBe(item);
      // @ts-expect-error private
      expect(cell.cellSize).toEqual([800, 600]);
    });

    it('should not update the content if it is the same', () => {
      const item = { id: 'sameItem', cellSettingsKey: 'cells.default' };
      const sameIdItem = { id: 'sameItem', cellSettingsKey: 'cells.selected' };
      const changeRowHidden = vi.spyOn(cell as any, 'changeRowHidden');
      cell.setContent(row, item);
      changeRowHidden.mockClear();

      cell.setContent(row, sameIdItem);

      expect(cell.item).toBe(item);
      expect(changeRowHidden).not.toHaveBeenCalled();
    });

    it('should refresh same-id content when its internal version changes', () => {
      const originalItem = { id: 'sameItem' };
      const updatedItem = { id: 'sameItem', __hsVersion: 0 };
      const changeRowHidden = vi.spyOn(cell as any, 'changeRowHidden');
      cell.setContent(row, originalItem);
      changeRowHidden.mockClear();

      cell.setContent(row, updatedItem);

      expect(cell.item).toBe(updatedItem);
      expect(changeRowHidden).toHaveBeenCalledOnce();
      expect(changeRowHidden).toHaveBeenCalledWith(updatedItem);
    });

    it('should not refresh same-id content when its internal version is unchanged', () => {
      const originalItem = { id: 'sameItem', __hsVersion: 2 };
      const updatedItem = { id: 'sameItem', __hsVersion: 2 };
      const changeRowHidden = vi.spyOn(cell as any, 'changeRowHidden');
      cell.setContent(row, originalItem);
      changeRowHidden.mockClear();

      cell.setContent(row, updatedItem);

      expect(cell.item).toBe(originalItem);
      expect(changeRowHidden).not.toHaveBeenCalled();
    });

    it('should set content and row correctly', () => {
      cell.setContent(row, mockItem);
      expect(cell.row).toBe(row);
      expect(cell.item).toBe(mockItem);
    });

    it('should reset content and row', () => {
      cell.setContent(row, mockItem);
      cell.reset();
      expect(cell.item).toBeUndefined();
      expect(cell.row).toBeUndefined();
    });

    it('should use variable width when row.isVariableWidth is true and index >= 0', () => {
      const variableWidthRow = {
        ...row,
        isVariableWidth: true,
        getCellWidthForIndex: vi.fn().mockReturnValue(500),
      };
      cell.index = 2;

      cell.setContent(variableWidthRow, mockItem);

      expect(variableWidthRow.getCellWidthForIndex).toHaveBeenCalledWith(2);
      // @ts-expect-error private
      expect(cell.cellSize).toEqual([500, 600]); // width from getCellWidthForIndex, height from row.cellSize[1]
    });

    it('should fall back to row.cellSize when variable width is not available', () => {
      const variableWidthRow = {
        ...row,
        isVariableWidth: true,
        getCellWidthForIndex: vi.fn().mockReturnValue(800),
      };
      cell.index = -1; // Negative index means variable width won't be used

      cell.setContent(variableWidthRow, mockItem);

      // @ts-expect-error private
      expect(cell.cellSize).toEqual([800, 600]); // Falls back to row.cellSize
      expect(variableWidthRow.getCellWidthForIndex).not.toHaveBeenCalled();
    });

    it('should use row.cellSize when isVariableWidth is false', () => {
      const nonVariableWidthRow = {
        ...row,
        isVariableWidth: false,
        getCellWidthForIndex: vi.fn(),
      };
      cell.index = 2;

      cell.setContent(nonVariableWidthRow, mockItem);

      // @ts-expect-error private
      expect(cell.cellSize).toEqual([800, 600]); // Uses row.cellSize
      expect(nonVariableWidthRow.getCellWidthForIndex).not.toHaveBeenCalled();
    });

    it('should refresh content when the same item receives a new variable cell size', () => {
      const variableWidthRow = {
        ...row,
        isVariableWidth: true,
        getCellWidthForIndex: vi.fn()
          .mockReturnValueOnce(500)
          .mockReturnValueOnce(320),
        getCellHeightForIndex: vi.fn()
          .mockReturnValueOnce(120)
          .mockReturnValueOnce(160),
      };
      const changeRowHidden = vi.spyOn(cell as any, 'changeRowHidden');
      cell.index = 0;

      cell.setContent(variableWidthRow, mockItem);
      cell.setContent(variableWidthRow, mockItem);

      expect(changeRowHidden).toHaveBeenCalledTimes(2);
      // @ts-expect-error private
      expect(cell.cellSize).toEqual([320, 160]);
    });
  });

  describe('recycle', () => {
    it('should be defined', () => {
      expect(cell.recycle).toBeDefined();
    });
  });

  describe('setVisible', () => {
    it('should be defined', () => {
      expect(cell.setVisible).toBeDefined();
    });
  });

  describe('renderAt', () => {
    it('should be defined', () => {
      expect(cell.renderAt).toBeDefined();
    });
  });

  describe('changeRowHidden', () => {
    it('should be defined', () => {
      expect(cell['changeRowHidden']).toBeDefined();
    });

    describe('reset', () => {
      it('should reset content and index', () => {
        cell.item = mockContent;
        cell.index = 5;

        cell.reset();

        expect(cell.item).toBeUndefined();
        expect(cell.index).toBe(-1);
      });

      it('should set viewStatus to Normal', () => {
        (cell as any).viewStatus = ViewStatus.Focused;

        cell.reset();

        expect(cell.viewStatus).toBe(ViewStatus.Normal);
      });
    });

    describe('onWillRelease', () => {
      it('clears item, row, list, and index back-references immediately on release', () => {
        cell.item = mockContent;
        (cell as any).itemVersion = 3;
        cell.row = { id: 'row-1' } as any;
        (cell as any).list = { id: 'list' };
        cell.index = 4;

        cell.onWillRelease();

        expect(cell.item).toBeUndefined();
        expect((cell as any).itemVersion).toBeUndefined();
        expect(cell.row).toBeUndefined();
        expect((cell as any).list).toBeUndefined();
        expect(cell.index).toBe(-1);
      });
    });
  });
});
