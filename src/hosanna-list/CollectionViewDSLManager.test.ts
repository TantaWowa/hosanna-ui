/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules and decorators
// These must be mocked BEFORE any imports execute
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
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
vi.mock('@hs-src/hosanna-ui/views/dialogs/Dialog', () => ({
  Dialog: vi.fn(() => ({ title: 'Dialog', message: 'This is a dialog created via DSL' })),
}));
vi.mock('@hs-src/hosanna-bridge-core/AppUtils', () => ({
  AppUtils: {
    resolve: vi.fn(),
  },
}));
vi.mock('@hs-src/hosanna-ui/lib/HosannaAppUtils', () => ({
  HosannaAppUtils: {
    sendSystemMessage: vi.fn(),
  },
}));

import { describe, it, beforeEach, expect } from 'vitest';

declare global {
  function hs_resolveAsyncFunctionPointer<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>): T;
}
global.hs_resolveAsyncFunctionPointer = vi.fn((ptr: any) => {
  return typeof ptr === 'function' ? ptr : () => { };
}) as typeof globalThis.hs_resolveAsyncFunctionPointer;

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
import { CollectionViewDSLManager } from './CollectionViewDSLManager';
import { ICollectionViewDataSourceRow } from './CollectionViewAPI';
import { CollectionViewEvent } from './CollectionView';
import { CollectionEventType, CollectionViewDirection } from './CollectionViewAPI';
import { DataSourceRowLoadingManager } from './DataSourceRowLoadingManager';
import { DSLCommandNames, DSLTriggerType, RowRelativePosition } from './CollectionViewDSLManagerAPI';

// Mock the data source
const mockDataSource = {
  getRows: vi.fn(),
  ChangeRowHidden: vi.fn(),
};

// Mock the collection view with error registration methods
const mockCollectionView = {
  getDataSource: vi.fn(() => mockDataSource),
  getDataSourceRowForIndex: vi.fn(),
  getDataSourceItemForIndex: vi.fn(),
  getRowForIndex: vi.fn(),
  getRows: vi.fn().mockReturnValue([]),
  scrollToRow: vi.fn(),
  jumpToRow: vi.fn(),
  setFocusToRow: vi.fn(),
  showDialog: vi.fn(),
  initializeTabGroup: vi.fn(),
  renderForIndices: vi.fn(),
  container: {
    clippingRect: [0, 0, 1920, 1080],
  },
  registerControlWithKnownError: vi.fn(),
} as any;

describe('CollectionViewDSLManager', () => {
  let dslManager: CollectionViewDSLManager;
  let mockDataSourceRowLoadingManager: DataSourceRowLoadingManager;

  beforeEach(() => {
    vi.clearAllMocks();
    dslManager = new CollectionViewDSLManager();
    // Mock the injected DataSourceRowLoadingManager
    mockDataSourceRowLoadingManager = {
      requestRowLoad: vi.fn(),
    } as any;
    dslManager.dataSourceRowLoadingManager = mockDataSourceRowLoadingManager;

    vi.spyOn(global, 'hs_resolveAsyncFunctionPointer').mockImplementation(<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>) => {
      return (typeof ptr === 'function' ? ptr : () => { }) as T;
    });
  });

  describe('DSL Parsing', () => {
    it('should parse valid DSL commands', () => {
      const testCases = [
        {
          dsl: 'ds://selectTabItem',
          expected: { context: 'ds', verb: 'selectTabItem', args: [] },
        },
        {
          dsl: 'cv://scrollToIndices:1:2',
          expected: { context: 'cv', verb: 'scrollToIndices', args: [1, 2] },
        },
        {
          dsl: 'app://play',
          expected: { context: 'app', verb: 'play', args: [] },
        },
      ];

      testCases.forEach(({ dsl, expected }) => {
        const result = (dslManager as any).parseDSL(dsl, mockCollectionView);
        expect(result).toEqual(expected);
      });
    });

    it('should return null for invalid DSL format and register errors', () => {
      const result1 = (dslManager as any).parseDSL('invalid', mockCollectionView);
      expect(result1).toBeNull();
      expect(mockCollectionView.registerControlWithKnownError).toHaveBeenCalledWith(
        'Invalid DSL format: invalid. Expected "context://verb:args"',
        { Hosanna: 'dataSource', SG: 'dataSource' }
      );
    });
  });

  describe('DSL Execution', () => {
    it('should execute ds:selectTabItem command', () => {
      // Tab row with select trigger
      const tabRow: ICollectionViewDataSourceRow = {
        id: 'tabRow',
        data: {},
        items: [{ id: 'content1' }, { id: 'content2' }],
        selectTriggers: ['ds://selectTabItem:testGroup'],
      };

      // Tab selector row
      const tabSelectorRow: ICollectionViewDataSourceRow = {
        id: 'tabSelector',
        data: {},
        items: [],
        settings: {
          tabGroupSelector: true,
          tabGroupName: 'testGroup',
          defaultSelectedTab: 'content1'
        },
        isHidden: false,
      };

      // Content rows with tab group (content rows have parentTabGroupName)
      const contentRow1: ICollectionViewDataSourceRow = {
        id: 'content1',
        data: {},
        items: [],
        settings: { parentTabGroupName: 'testGroup' },
        isHidden: false,
      };

      const contentRow2: ICollectionViewDataSourceRow = {
        id: 'content2',
        data: {},
        items: [],
        settings: { parentTabGroupName: 'testGroup' },
        isHidden: false,
      };

      const allRows = [tabRow, tabSelectorRow, contentRow1, contentRow2];

      mockDataSource.getRows.mockReturnValue(allRows);
      // Mock getRows to return row instances with content property and row properties
      mockCollectionView.getRows.mockReturnValue(allRows.map((row) => ({
        id: row.id,
        content: { id: row.id, settings: row.settings },
        tabGroupSelector: row.settings?.tabGroupSelector || false,
        tabGroupName: row.settings?.tabGroupName || '',
        parentTabGroupName: row.settings?.parentTabGroupName || '',
        currentSelectedTab: undefined
      })));
      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(tabRow);
      mockCollectionView.getDataSourceItemForIndex.mockReturnValue({ id: 'content1', tabId: 'content1' });

      // Set up previous selection so that selecting content1 will hide content2
      (dslManager as any).selectedRowsByTabGroup.set('testGroup', 'content2');

      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      dslManager.onItemSelected(event);

      // Should hide content2 (content1 is already not hidden)
      expect(mockDataSource.ChangeRowHidden).toHaveBeenCalledWith('content2', true, true);
      expect(mockDataSource.ChangeRowHidden).not.toHaveBeenCalledWith('content1', expect.anything(), expect.anything());
    });

    it('should execute cv:jumpToIndices command', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      // Mock row with DSL trigger
      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['cv://jumpToIndices:1:2'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      dslManager.onItemSelected(event);

      expect(mockCollectionView.jumpToRow).toHaveBeenCalledWith(1, 2);
    });

    it('should execute cv:scrollToIndices command', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      // Mock row with DSL trigger
      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['cv://scrollToIndices:2:3'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      dslManager.onItemSelected(event);

      expect(mockCollectionView.scrollToRow).toHaveBeenCalledWith(2, 3);
    });

    it('should execute cv:setContainerClippingRect command', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      // Mock row with DSL trigger
      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['cv://setContainerClippingRect:10:20:30:40'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      dslManager.onItemSelected(event);

      expect(mockCollectionView.container.clippingRect).toEqual([10, 20, 30, 40]);
    });

    it('should execute ds:setRowHidden command', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      // Mock row with DSL trigger
      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['ds://setRowHidden:true:row1'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      dslManager.onItemSelected(event);

      expect(mockDataSource.ChangeRowHidden).toHaveBeenCalledWith('row1', true, true);
    });
  });

  describe('Command validation', () => {
    it('should validate and reject invalid app command, show toast, and return early', () => {
      // app://play with no args - parseDSL may still produce command with empty args in some edge cases
      // We test by directly invoking executeCommand with invalid args
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['app://play'], // No mediaId arg
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      dslManager.onItemSelected(event);

      expect(HosannaAppUtils.sendSystemMessage).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('DSL validation failed')
      );
      expect(HosannaAppUtils.sendSystemMessage).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('app://play')
      );
    });

    it('should validate and reject invalid cv command with wrong arg types', () => {
      // parseDSL fails on non-numeric args, so we test validator directly via executeCommand
      (dslManager as any).executeCommand(
        { context: 'cv' as any, verb: DSLCommandNames.ScrollToIndices, args: ['foo', 'bar'] },
        mockCollectionView,
        undefined,
        0,
        0
      );

      expect(HosannaAppUtils.sendSystemMessage).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('DSL validation failed')
      );
      expect(mockCollectionView.scrollToRow).not.toHaveBeenCalled();
    });

    it('should validate and reject unknown verb with log and toast', () => {
      // parseDSL rejects unknown verbs before execution, so we test validator directly
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      (dslManager as any).executeCommand(
        { context: 'app' as any, verb: 'unknownVerb' as any, args: ['arg1'] },
        mockCollectionView,
        undefined,
        undefined,
        0
      );

      expect(HosannaAppUtils.sendSystemMessage).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('Unknown app DSL verb')
      );
      expect(consoleWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Unknown app verb'));

      consoleWarnSpy.mockRestore();
    });

    it('should validate and reject invalid ds command when selectTabItem has no args', () => {
      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['ds://selectTabItem'], // No tabGroupName - parseDSL returns command with args: []
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      dslManager.onItemSelected(event);

      expect(HosannaAppUtils.sendSystemMessage).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('DSL validation failed')
      );
    });
  });

  describe('Tab Selection', () => {
    it('should select tab by item ID and show corresponding content', () => {
      // Tab selector row
      const tabSelectorRow: ICollectionViewDataSourceRow = {
        id: 'tabSelector',
        data: {},
        items: [],
        settings: {
          tabGroupSelector: true,
          tabGroupName: 'testGroup',
          defaultSelectedTab: 'content1'
        },
        isHidden: false,
      };

      // Content rows (content rows have parentTabGroupName, not tabGroupName)
      const rows: ICollectionViewDataSourceRow[] = [
        {
          id: 'content1',
          data: {},
          items: [],
          settings: { parentTabGroupName: 'testGroup' },
          isHidden: false,
        },
        {
          id: 'content2',
          data: {},
          items: [],
          settings: { parentTabGroupName: 'testGroup' },
          isHidden: false,
        },
        {
          id: 'content3',
          data: {},
          items: [],
          settings: { parentTabGroupName: 'otherGroup' },
          isHidden: false,
        },
      ];

      const allRows = [tabSelectorRow, ...rows];
      mockDataSource.getRows.mockReturnValue(allRows);
      // Mock getRows to return row instances with content property and row properties
      mockCollectionView.getRows.mockReturnValue(allRows.map((row) => ({
        id: row.id,
        content: {
          id: row.id,
          settings: row.settings
        },
        tabGroupSelector: row.settings?.tabGroupSelector || false,
        tabGroupName: row.settings?.tabGroupName || '',
        parentTabGroupName: row.settings?.parentTabGroupName || '',
        currentSelectedTab: undefined
      })));

      // Set up previous selection so that selecting content1 will hide content2
      (dslManager as any).selectedRowsByTabGroup.set('testGroup', 'content2');

      // Mock getRowForIndex to return a row with currentSelectedTab set to content2 (previous selection)
      const mockRowInstance = {
        currentSelectedTab: 'content2', // Currently selected is content2
        content: { id: 'content1', settings: { parentTabGroupName: 'testGroup' } },
        tabGroupSelector: false,
        tabGroupName: '',
        parentTabGroupName: 'testGroup'
      };
      mockCollectionView.getRowForIndex.mockReturnValue(mockRowInstance);
      mockCollectionView.getDataSourceItemForIndex.mockReturnValue({ id: 'content1', tabId: 'content1' });
      mockCollectionView.getDataSourceRowForIndex.mockReturnValue({
        id: 'content1',
        settings: { parentTabGroupName: 'testGroup', defaultSelectedTab: 'content1' }
      });

      // Simulate selecting content1 - call with rowIndex, itemIndex, and tabGroupName
      (dslManager as any).selectTabByItemId(mockCollectionView, 0, 0, 'testGroup');

      // content1 is already not hidden, so only content2 should be hidden
      expect(mockDataSource.ChangeRowHidden).toHaveBeenCalledWith('content2', true, true);
      expect(mockDataSource.ChangeRowHidden).not.toHaveBeenCalledWith('content1', expect.anything(), expect.anything());
      expect(mockDataSource.ChangeRowHidden).not.toHaveBeenCalledWith('content3', expect.anything(), expect.anything());
    });

    it('should call initializeTabGroup when selecting a tab selector row that is also a content row', () => {
      // Tab selector row that is also a content row of 'parentGroup'
      // This row acts as a tab selector for 'dependentGroup'
      const tabSelectorRow: ICollectionViewDataSourceRow = {
        id: 'tabSelector',
        data: {},
        items: [{ id: 'tab1', tabId: 'tabSelector' }] as any,
        settings: {
          parentTabGroupName: 'parentGroup', // It's a content row of parentGroup
          tabGroupSelector: true, // But also a tab selector
          tabGroupName: 'dependentGroup', // For dependentGroup
          defaultSelectedTab: 'content1'
        },
        isHidden: true, // Initially hidden
      };

      // Content rows for the dependent tab group
      const contentRow1: ICollectionViewDataSourceRow = {
        id: 'content1',
        data: {},
        items: [],
        settings: { parentTabGroupName: 'dependentGroup' },
        isHidden: true,
      };

      const contentRow2: ICollectionViewDataSourceRow = {
        id: 'content2',
        data: {},
        items: [],
        settings: { parentTabGroupName: 'dependentGroup' },
        isHidden: true,
      };

      const allRows = [tabSelectorRow, contentRow1, contentRow2];

      mockDataSource.getRows.mockReturnValue(allRows);
      // Mock getRows to return row instances with content property and row properties
      mockCollectionView.getRows.mockReturnValue(allRows.map((row, index) => ({
        id: row.id,
        content: {
          id: row.id,
          settings: row.settings
        },
        tabGroupSelector: row.settings?.tabGroupSelector || false,
        tabGroupName: row.settings?.tabGroupName || '',
        parentTabGroupName: row.settings?.parentTabGroupName || '',
        index: index,
        isHidden: row.isHidden,
        focusedIndex: 0,
        currentSelectedTab: undefined
      })));

      // Mock getRowForIndex to return the tab selector row instance
      const tabSelectorRowInstance = {
        id: 'tabSelector',
        content: {
          id: 'tabSelector',
          settings: {
            parentTabGroupName: 'parentGroup',
            tabGroupSelector: true,
            tabGroupName: 'dependentGroup',
            defaultSelectedTab: 'content1'
          }
        },
        tabGroupSelector: true,
        tabGroupName: 'dependentGroup',
        parentTabGroupName: 'parentGroup',
        index: 0,
        isHidden: true, // Initially hidden
        focusedIndex: 0,
        currentSelectedTab: undefined
      };
      mockCollectionView.getRowForIndex.mockReturnValue(tabSelectorRowInstance);

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(tabSelectorRow);
      mockCollectionView.getDataSourceItemForIndex.mockReturnValue({ id: 'tab1', tabId: 'tabSelector' });

      // Set up previous selection tracking for parentGroup
      (dslManager as any).selectedRowsByTabGroup.set('parentGroup', 'otherRow');
      // Set up selection for dependentGroup
      (dslManager as any).selectedRowsByTabGroup.set('dependentGroup', 'content1');

      // Simulate selecting the tab selector row (which is a content row of parentGroup)
      (dslManager as any).selectTabByItemId(mockCollectionView, 0, 0, 'parentGroup');

      // Should show the tab selector row (it's hidden initially, so ChangeRowHidden should be called)
      expect(mockDataSource.ChangeRowHidden).toHaveBeenCalledWith('tabSelector', false, true);
      expect(mockCollectionView.renderForIndices).toHaveBeenCalled();

      // Should call initializeTabGroup for the dependent tab group
      expect(mockCollectionView.initializeTabGroup).toHaveBeenCalledWith('dependentGroup');
    });
  });

  describe('Event Handling', () => {
    it('should handle item selection events with DSL triggers', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['app://play'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      // Should not throw
      expect(() => dslManager.onItemSelected(event)).not.toThrow();
    });

    it('should handle item focus events (no-op)', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemFocused,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      // Should not throw
      expect(() => dslManager.onItemFocused(event)).not.toThrow();
    });

    it('should handle long press events with DSL triggers', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemLongPressSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        longPressSelectTriggers: ['app://play'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      // Should not throw
      expect(() => dslManager.onItemLongPressSelected(event)).not.toThrow();
    });

    it('should handle options key pressed events with DSL triggers', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemOptionsKeyPressed,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        optionsTriggers: ['app://play'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      // Should not throw
      expect(() => dslManager.onOptionsKeyPressed(event)).not.toThrow();
    });

    it('should execute item-level DSL triggers when item has selectTriggers', () => {
      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        // No row-level selectTriggers
      };

      const mockItem = {
        id: 'item1',
        selectTriggers: ['cv://jumpToIndices:2:0'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);
      mockCollectionView.getDataSourceItemForIndex.mockReturnValueOnce(mockItem);

      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 1,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      dslManager.onItemSelected(event);

      expect(mockCollectionView.jumpToRow).toHaveBeenCalledWith(2, 0);
    });

    it('should handle rows without DSL triggers', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        // No selectTriggers
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      // Should not throw
      expect(() => dslManager.onItemSelected(event)).not.toThrow();
    });

    it('should handle events with null collection view', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: null as any,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      // Should not throw
      expect(() => dslManager.onItemSelected(event)).not.toThrow();
      expect(() => dslManager.onItemLongPressSelected(event)).not.toThrow();
      expect(() => dslManager.onOptionsKeyPressed(event)).not.toThrow();
      expect(() => dslManager.onItemFocused(event)).not.toThrow();
    });

    it('should handle events with invalid DSL triggers gracefully', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['invalid dsl command'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      // Should not throw even with invalid DSL
      expect(() => dslManager.onItemSelected(event)).not.toThrow();
      expect(mockCollectionView.registerControlWithKnownError).toHaveBeenCalled();
    });
  });

  describe('Row Loading', () => {
    it('should handle onRowLoadFailed event', () => {
      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
      };

      const event: CollectionViewEvent = {
        type: CollectionEventType.RowLoadFailed,
        view: mockCollectionView,
        rowIndex: 0,
        row: mockRow,
        percent: 0,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const consoleSpy = vi.spyOn(console, 'debug').mockImplementation(() => { });

      // Should not throw
      expect(() => dslManager.onRowLoadFailed(event)).not.toThrow();

      // Should log debug information
      expect(consoleSpy).toHaveBeenCalledWith('DSL: onRowLoadFailed called for row', 0, 'row1');

      consoleSpy.mockRestore();
    });

    it('should handle onRowLoadFailed event with undefined row', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.RowLoadFailed,
        view: mockCollectionView,
        rowIndex: 0,
        row: undefined,
        percent: 0,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const consoleSpy = vi.spyOn(console, 'debug').mockImplementation(() => { });

      // Should not throw
      expect(() => dslManager.onRowLoadFailed(event)).not.toThrow();

      // Should log debug information with undefined row
      expect(consoleSpy).toHaveBeenCalledWith('DSL: onRowLoadFailed called for row', 0, undefined);

      consoleSpy.mockRestore();
    });

    it('should handle onRequestRowLoad event with valid dataSource and row', () => {
      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
      };

      const event: CollectionViewEvent = {
        type: CollectionEventType.RequestRowLoad,
        view: mockCollectionView,
        rowIndex: 0,
        dataSource: mockDataSource as any,
        row: mockRow,
        percent: 0,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      // Should not throw
      expect(() => dslManager.onRequestRowLoad(event)).not.toThrow();

      // Should delegate to DataSourceRowLoadingManager
      expect(mockDataSourceRowLoadingManager.requestRowLoad).toHaveBeenCalledWith(
        mockDataSource,
        mockRow,
        mockCollectionView,
        0 // rowIndex
      );
    });

    it('should handle onRequestRowLoad event with missing dataSource', () => {
      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
      };

      const event: CollectionViewEvent = {
        type: CollectionEventType.RequestRowLoad,
        view: mockCollectionView,
        rowIndex: 0,
        dataSource: undefined,
        row: mockRow,
        percent: 0,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

      // Should not throw
      expect(() => dslManager.onRequestRowLoad(event)).not.toThrow();

      // Should log error
      expect(consoleSpy).toHaveBeenCalledWith('DSL: onRequestRowLoad called with no dataSource or row');

      // Should not call requestRowLoad
      expect(mockDataSourceRowLoadingManager.requestRowLoad).not.toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    it('should handle onRequestRowLoad event with missing row', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.RequestRowLoad,
        view: mockCollectionView,
        rowIndex: 0,
        dataSource: mockDataSource as any,
        row: undefined,
        percent: 0,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

      // Should not throw
      expect(() => dslManager.onRequestRowLoad(event)).not.toThrow();

      // Should log error
      expect(consoleSpy).toHaveBeenCalledWith('DSL: onRequestRowLoad called with no dataSource or row');

      // Should not call requestRowLoad
      expect(mockDataSourceRowLoadingManager.requestRowLoad).not.toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    it('should handle onRequestRowLoad event with both dataSource and row missing', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.RequestRowLoad,
        view: mockCollectionView,
        rowIndex: 0,
        dataSource: undefined,
        row: undefined,
        percent: 0,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

      // Should not throw
      expect(() => dslManager.onRequestRowLoad(event)).not.toThrow();

      // Should log error
      expect(consoleSpy).toHaveBeenCalledWith('DSL: onRequestRowLoad called with no dataSource or row');

      // Should not call requestRowLoad
      expect(mockDataSourceRowLoadingManager.requestRowLoad).not.toHaveBeenCalled();

      consoleSpy.mockRestore();
    });
  });

  describe('onItemBlurred', () => {
    it('should handle item blur events with DSL triggers', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemBlurred,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        blurTriggers: ['app://play'],
      } as any;

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      // Should not throw
      expect(() => dslManager.onItemBlurred(event)).not.toThrow();
    });

    it('should handle blur events without triggers', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemBlurred,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      // Should not throw
      expect(() => dslManager.onItemBlurred(event)).not.toThrow();
    });
  });

  describe('onInputEvent', () => {
    it('should handle key events and return true if triggers were handled', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemFocused,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        focusTriggers: ['cv://focusRow:current'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      const result = dslManager.onInputEvent(event, DSLTriggerType.Focus);

      expect(result).toBe(true);
    });

    it('should return false if triggers were not handled', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemFocused,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      const result = dslManager.onInputEvent(event, DSLTriggerType.Focus);

      expect(result).toBe(false);
    });
  });

  describe('focusRow command', () => {
    it('should execute cv:focusRow:previous command', () => {
      const previousRowInstance = {
        isHidden: false,
        index: 0,
      };

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['cv://focusRow:previous'],
      };

      // Setup mocks: defineValidFocusableRow starts at rowIndex - 1 = 0, finds previousRowInstance
      mockCollectionView.getRowForIndex
        .mockReturnValueOnce(previousRowInstance); // For defineValidFocusableRow at index 0
      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);
      mockDataSource.getRows.mockReturnValue([mockRow, { id: 'row2' }]); // 2 rows total

      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 1,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      dslManager.onItemSelected(event);

      expect(mockCollectionView.setFocusToRow).toHaveBeenCalledWith(previousRowInstance);
    });

    it('should execute cv:focusRow:next command', () => {
      const nextRowInstance = {
        isHidden: false,
        index: 1,
      };

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['cv://focusRow:next'],
      };

      // Setup mocks: defineValidFocusableRow starts at rowIndex + 1 = 1, finds nextRowInstance
      mockCollectionView.getRowForIndex
        .mockReturnValueOnce(nextRowInstance); // For defineValidFocusableRow at index 1
      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);
      mockDataSource.getRows.mockReturnValue([mockRow, { id: 'row2' }]); // 2 rows total

      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      dslManager.onItemSelected(event);

      expect(mockCollectionView.setFocusToRow).toHaveBeenCalledWith(nextRowInstance);
    });

    it('should execute cv:focusRow:current command', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['cv://focusRow:current'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      const result = dslManager.onInputEvent(event, DSLTriggerType.Select);

      // Should return true because focusRow:current sets keyEventTriggersWasHandled
      expect(result).toBe(true);
    });

    it('should handle focusRow when no valid row is found', () => {
      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['cv://focusRow:previous'],
      };

      // Setup mocks: defineValidFocusableRow will not find a valid row
      // It starts at rowIndex - 1 = -1, which is out of bounds, so it returns undefined
      mockCollectionView.getRowForIndex.mockReturnValue(null);
      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);
      mockDataSource.getRows.mockReturnValue([mockRow]); // Only 1 row, so index -1 is out of bounds

      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      // Should not throw
      expect(() => dslManager.onItemSelected(event)).not.toThrow();
      expect(mockCollectionView.setFocusToRow).not.toHaveBeenCalled();
    });
  });

  describe('setRowFocusable command', () => {
    it('should execute ds:setRowFocusable command', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['ds://setRowFocusable:row1:true'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      const consoleSpy = vi.spyOn(console, 'debug').mockImplementation(() => { });

      // Should not throw
      expect(() => dslManager.onItemSelected(event)).not.toThrow();

      // Should log debug message
      expect(consoleSpy).toHaveBeenCalledWith('DSL: Setting row row1 focusable=true');

      consoleSpy.mockRestore();
    });
  });

  describe('showDialog command', () => {
    it('should execute app:showDialog command', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['app://showDialog:TestDialog'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);
      vi.clearAllMocks();

      // Should not throw
      expect(() => dslManager.onItemSelected(event)).not.toThrow();

      // Should call showDialog
      expect(mockCollectionView.showDialog).toHaveBeenCalled();
    });
  });

  describe('showScreen command', () => {
    it('should execute app:showScreen command', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['app://showScreen:TestScreen'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      const consoleSpy = vi.spyOn(console, 'debug').mockImplementation(() => { });

      // Should not throw
      expect(() => dslManager.onItemSelected(event)).not.toThrow();

      // Should log debug message
      expect(consoleSpy).toHaveBeenCalledWith('DSL: Showing screen', 'TestScreen');

      consoleSpy.mockRestore();
    });
  });

  describe('customAction command', () => {
    it('should execute app:customAction and invoke executeCustomAction with expected actionName', () => {
      const executeCustomActionSpy = vi.fn();
      class TestableCollectionViewDSLManager extends CollectionViewDSLManager {
        override executeCustomAction(actionName: string, _collectionView: any, _row?: any, _itemIndex?: number): void {
          executeCustomActionSpy(actionName);
        }
      }

      const testManager = new TestableCollectionViewDSLManager();
      testManager.dataSourceRowLoadingManager = mockDataSourceRowLoadingManager;

      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['app://customAction:myCustomAction'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      testManager.onItemSelected(event);

      expect(executeCustomActionSpy).toHaveBeenCalledTimes(1);
      expect(executeCustomActionSpy).toHaveBeenCalledWith('myCustomAction');
    });
  });

  describe('playMedia command', () => {
    it('should execute app:play command', () => {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: mockCollectionView,
        rowIndex: 0,
        itemIndex: 0,
        percent: 1,
        direction: CollectionViewDirection.None,
      } as CollectionViewEvent;

      const mockRow: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['app://play:media123'],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(mockRow);

      const consoleSpy = vi.spyOn(console, 'debug').mockImplementation(() => { });

      // Should not throw
      expect(() => dslManager.onItemSelected(event)).not.toThrow();

      // Should log debug message
      expect(consoleSpy).toHaveBeenCalledWith('DSL: Playing media', 'media123');

      consoleSpy.mockRestore();
    });
  });

  describe('showAllTabGroupRows', () => {
    it('should show all rows in a tab group when no tab is selected', () => {
      const rows: ICollectionViewDataSourceRow[] = [
        {
          id: 'content1',
          data: {},
          items: [],
          settings: { tabGroupName: 'testGroup' },
          isHidden: true,
        },
        {
          id: 'content2',
          data: {},
          items: [],
          settings: { tabGroupName: 'testGroup' },
          isHidden: true,
        },
        {
          id: 'content3',
          data: {},
          items: [],
          settings: { tabGroupName: 'otherGroup' },
          isHidden: true,
        },
      ];

      mockDataSource.getRows.mockReturnValue(rows);

      // Set up tracking to show we have a selected row
      (dslManager as any).selectedRowsByTabGroup.set('testGroup', 'content1');

      // Call showAllTabGroupRows
      (dslManager as any).showAllTabGroupRows(mockCollectionView, 'testGroup');

      // Should show rows in testGroup
      expect(mockDataSource.ChangeRowHidden).toHaveBeenCalledWith('content1', false, true);
      expect(mockDataSource.ChangeRowHidden).toHaveBeenCalledWith('content2', false, true);
      // Should not show rows in otherGroup
      expect(mockDataSource.ChangeRowHidden).not.toHaveBeenCalledWith('content3', expect.anything(), expect.anything());

      // Should clear tracking
      expect((dslManager as any).selectedRowsByTabGroup.has('testGroup')).toBe(false);
    });
  });

  describe('rowBelongsToTabGroup', () => {
    it('should return true if row belongs to tab group', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        settings: { tabGroupName: 'testGroup' },
      };

      const result = (dslManager as any).rowBelongsToTabGroup(row, 'testGroup');
      expect(result).toBe(true);
    });

    it('should return true if row belongs to parent tab group', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        settings: { parentTabGroupName: 'testGroup' },
      };

      const result = (dslManager as any).rowBelongsToTabGroup(row, 'testGroup');
      expect(result).toBe(true);
    });

    it('should return false if row does not belong to tab group', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        settings: { tabGroupName: 'otherGroup' },
      };

      const result = (dslManager as any).rowBelongsToTabGroup(row, 'testGroup');
      expect(result).toBe(false);
    });
  });

  describe('defineValidFocusableRow', () => {
    it('should return a valid non-hidden row', () => {
      const validRow = {
        isHidden: false,
        index: 1,
      };
      const hiddenRow = {
        isHidden: true,
        index: 0,
      };

      // Mock getRowForIndex to return hiddenRow for index 0, then validRow for index 1
      // The loop will check index 0 (hidden), then index 1 (valid)
      mockCollectionView.getRowForIndex.mockReset();
      mockCollectionView.getRowForIndex.mockImplementation((index: number) => {
        if (index === 0) return hiddenRow;
        if (index === 1) return validRow;
        return null;
      });

      mockDataSource.getRows.mockReturnValue([
        { id: 'row0' },
        { id: 'row1' },
      ]);

      const result = (dslManager as any).defineValidFocusableRow(0, 1, mockCollectionView);

      expect(result).toStrictEqual(validRow);
      expect(mockCollectionView.getRowForIndex).toHaveBeenCalledWith(0);
      expect(mockCollectionView.getRowForIndex).toHaveBeenCalledWith(1);
    });

    it('should return undefined if no valid row found', () => {
      const hiddenRow = {
        isHidden: true,
        index: 0,
      };

      // Mock getRowForIndex to return hiddenRow for index 0, then null for index 1 (out of bounds)
      // The loop will check index 0 (hidden), then index 1 (out of bounds, returns null)
      mockCollectionView.getRowForIndex.mockReset();
      mockCollectionView.getRowForIndex.mockImplementation((index: number) => {
        if (index === 0) return hiddenRow;
        return null; // index 1 is out of bounds
      });

      mockDataSource.getRows.mockReturnValue([{ id: 'row0' }]); // Only 1 row, so index 1 is out of bounds

      const result = (dslManager as any).defineValidFocusableRow(0, 1, mockCollectionView);

      expect(result).toBeUndefined();
    });

    it('should search in negative direction', () => {
      const validRow = {
        isHidden: false,
        index: 0,
      };
      const hiddenRow = {
        isHidden: true,
        index: 1,
      };

      // Mock getRowForIndex to return hiddenRow for index 1, then validRow for index 0
      // The loop will check index 1 (hidden), then index 0 (valid)
      // defineValidFocusableRow(1, -1) starts at index 1, searches backwards
      // The loop: currentIndex=1 -> check index 1 (hiddenRow, isHidden=true) -> continue -> currentIndex=0 -> check index 0 (validRow, isHidden=false) -> return validRow
      mockCollectionView.getRowForIndex.mockReset();
      mockCollectionView.getRowForIndex.mockImplementation((index: number) => {
        // defineValidFocusableRow(1, -1) checks index 1 first, then index 0
        if (index === 1) return hiddenRow;
        if (index === 0) return validRow;
        return null;
      });

      mockDataSource.getRows.mockReturnValue([
        { id: 'row0' },
        { id: 'row1' },
      ]);

      const result = (dslManager as any).defineValidFocusableRow(1, -1, mockCollectionView);

      expect(result).toStrictEqual(validRow);
    });
  });

  describe('AsyncFunctionPointer triggers', () => {
    const makeEvent = (overrides?: Partial<CollectionViewEvent>): CollectionViewEvent => ({
      type: CollectionEventType.ItemSelected,
      view: mockCollectionView,
      rowIndex: 0,
      itemIndex: 0,
      percent: 1,
      direction: CollectionViewDirection.None,
      ...overrides,
    } as CollectionViewEvent);

    it('calls AFP trigger function with (view, row, rowIndex, itemIndex)', () => {
      const triggerFn = vi.fn();
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: [triggerFn as any],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(row);
      mockCollectionView.getDataSourceItemForIndex.mockReturnValue(undefined);

      dslManager.onItemSelected(makeEvent());

      expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(triggerFn);
      expect(triggerFn).toHaveBeenCalledWith(mockCollectionView, row, 0, 0);
    });

    it('executes mixed string and AFP triggers in order', () => {
      const afpFn = vi.fn();
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: ['cv://jumpToIndices:0:0', afpFn as any],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(row);
      mockCollectionView.getDataSourceItemForIndex.mockReturnValue(undefined);

      dslManager.onItemSelected(makeEvent());

      expect(mockCollectionView.jumpToRow).toHaveBeenCalled();
      expect(afpFn).toHaveBeenCalledWith(mockCollectionView, row, 0, 0);
    });

    it('logs error and continues when AFP trigger throws', () => {
      const errorFn = vi.fn(() => { throw new Error('trigger error'); });
      const okFn = vi.fn();
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        selectTriggers: [errorFn as any, okFn as any],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(row);
      mockCollectionView.getDataSourceItemForIndex.mockReturnValue(undefined);

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

      dslManager.onItemSelected(makeEvent());

      expect(consoleErrorSpy).toHaveBeenCalledWith('[DSL] Error in trigger AsyncFunctionPointer:', expect.any(Error));
      expect(okFn).toHaveBeenCalled();

      consoleErrorSpy.mockRestore();
    });

    it('calls AFP trigger on focusTriggers via onItemFocused', () => {
      const triggerFn = vi.fn();
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        focusTriggers: [triggerFn as any],
      };

      mockCollectionView.getDataSourceRowForIndex.mockReturnValue(row);
      mockCollectionView.getDataSourceItemForIndex.mockReturnValue(undefined);

      dslManager.onItemFocused(makeEvent({ type: CollectionEventType.ItemFocused }));

      expect(triggerFn).toHaveBeenCalledWith(mockCollectionView, row, 0, 0);
    });
  });
});
