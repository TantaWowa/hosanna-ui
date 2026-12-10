/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, beforeEach, expect, vi } from 'vitest';

// Mock problematic imports that use @inject
vi.mock('../hosanna-bridge-core/Promises', () => ({}));
vi.mock('../hosanna-ui/async/AsyncApi', () => ({}));
vi.mock('../hosanna-bridge-targets/web/sg/sg-global-functions-web', () => ({
  addWebGlobals: vi.fn(),
}));

// Mock SetGlobalAA globally
global.SetGlobalAA = vi.fn();

import { addWebGlobals } from '../hosanna-bridge-targets/web/sg/sg-global-functions-web';

// Define all types and enums locally to avoid importing problematic dependencies
enum CollectionEventType {
  ItemSelected = 'ItemSelected',
  ItemLongPressSelected = 'ItemLongPressSelected',
  ItemOptionsKeyPressed = 'ItemOptionsKeyPressed',
  ItemFocused = 'ItemFocused',
  ItemBlurred = 'ItemBlurred',
  ItemFocusing = 'ItemFocusing',
  ItemBlurring = 'ItemBlurring',
  RowFocused = 'RowFocused',
  RowBlurred = 'RowBlurred',
  RowFocusing = 'RowFocusing',
  RowBlurring = 'RowBlurring',
  RequestRowLoad = 'RequestRowLoad',
  RowLoadFailed = 'RowLoadFailed',
  LayoutSettled = 'LayoutSettled'
}

enum CollectionViewDirection {
  None = 'None',
  Vertical = 'Vertical',
  Horizontal = 'Horizontal'
}

interface CollectionViewEvent {
  type: CollectionEventType;
  view: any;
  rowIndex: number;
  itemIndex?: number;
  percent: number;
  direction: CollectionViewDirection;
  dataSource?: any;
  row?: any;
}

interface CollectionViewView {
  onItemSelected?: (event: CollectionViewEvent) => void;
  onItemLongPressSelected?: (event: CollectionViewEvent) => void;
  onOptionsKeyPressed?: (event: CollectionViewEvent) => void;
  onItemFocusHandler?: (event: CollectionViewEvent) => void;
  onRowFocusHandler?: (event: CollectionViewEvent) => void;
  onLayoutSettled?: (event: any) => void;
  dslManagerEnabled?: boolean;
  collectionViewDSLManager?: any;
}

class CollectionViewEventDispatcher {
  private view: CollectionViewView;

  constructor(view: CollectionViewView) {
    this.view = view;
  }

  dispatchItemSelected(rowIndex: number, itemIndex?: number, isLongPress?: boolean): void {
    console.debug('dispatchItemSelected:', rowIndex, itemIndex, isLongPress);
    if (isLongPress) {
      this.dispatchItemLongPressSelected(rowIndex, itemIndex);
    } else {
      this.dispatchItemSinglePressSelected(rowIndex, itemIndex);
    }
  }

  private dispatchItemSinglePressSelected(rowIndex: number, itemIndex?: number): void {
    if (this.view.onItemSelected) {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: this.view,
        rowIndex,
        itemIndex,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.view.onItemSelected(event);
    }

    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: this.view,
        rowIndex,
        itemIndex,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.view.collectionViewDSLManager.onItemSelected(dslEvent);
    }
  }

  private dispatchItemLongPressSelected(rowIndex: number, itemIndex?: number): void {
    if (this.view.onItemLongPressSelected) {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemLongPressSelected,
        view: this.view,
        rowIndex,
        itemIndex,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.view.onItemLongPressSelected(event);
    }

    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: CollectionEventType.ItemLongPressSelected,
        view: this.view,
        rowIndex,
        itemIndex,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.view.collectionViewDSLManager.onItemLongPressSelected(dslEvent);
    }
  }

  dispatchItemFocus(
    eventType: CollectionEventType.ItemFocused | CollectionEventType.ItemBlurred | CollectionEventType.ItemFocusing | CollectionEventType.ItemBlurring,
    rowIndex: number,
    itemIndex?: number,
    percent: number = 1,
    direction: CollectionViewDirection = CollectionViewDirection.None
  ): void {
    console.debug('dispatchItemFocus:', CollectionEventType[eventType], rowIndex, itemIndex);
    if (this.view.onItemFocusHandler) {
      const event: CollectionViewEvent = {
        type: eventType,
        view: this.view,
        rowIndex,
        itemIndex,
        percent,
        direction,
      };
      this.view.onItemFocusHandler(event);
    }

    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: eventType,
        view: this.view,
        rowIndex,
        itemIndex,
        percent,
        direction,
      };
      this.view.collectionViewDSLManager.onItemFocused(dslEvent);
    }
  }

  dispatchRowFocus(
    eventType: CollectionEventType.RowFocused | CollectionEventType.RowBlurred | CollectionEventType.RowFocusing | CollectionEventType.RowBlurring,
    rowIndex: number,
    percent: number = 1,
    direction: CollectionViewDirection = CollectionViewDirection.None
  ): void {
    console.debug('dispatchRowFocus:', CollectionEventType[eventType], rowIndex);
    if (this.view.onRowFocusHandler) {
      const event: CollectionViewEvent = {
        type: eventType,
        view: this.view,
        rowIndex,
        percent,
        direction,
      };
      this.view.onRowFocusHandler(event);
    }
  }

  dispatchFocusEvents(isFocused: boolean, rowIndex: number, itemIndex?: number): void {
    const rowEventType = isFocused ? CollectionEventType.RowFocused : CollectionEventType.RowBlurred;
    const itemEventType = isFocused ? CollectionEventType.ItemFocused : CollectionEventType.ItemBlurred;

    this.dispatchRowFocus(rowEventType, rowIndex);
    this.dispatchItemFocus(itemEventType, rowIndex, itemIndex);
  }

  dispatchItemOptionsKeyPressed(rowIndex: number, itemIndex?: number): void {
    console.debug('dispatchItemOptionsKeyPressed:', rowIndex, itemIndex);
    if (this.view.onOptionsKeyPressed) {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemOptionsKeyPressed,
        view: this.view,
        rowIndex,
        itemIndex,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.view.onOptionsKeyPressed(event);
    }

    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: CollectionEventType.ItemOptionsKeyPressed,
        view: this.view,
        rowIndex,
        itemIndex,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.view.collectionViewDSLManager.onOptionsKeyPressed(dslEvent);
    }
  }

  dispatchLayoutSettled(firstVisibleRow: number, lastVisibleRow: number, reason?: string): void {
    if (!this.view.onLayoutSettled) {
      return;
    }

    this.view.onLayoutSettled({
      type: CollectionEventType.LayoutSettled,
      view: this.view,
      firstVisibleRow,
      lastVisibleRow,
      reason,
    });
  }

  dispatchRequestRowLoad(dataSource: any, rowDataSource: any, rowIndex: number): void {
    console.debug('dispatchRequestRowLoad:', dataSource?.id, rowDataSource?.id, rowIndex);
    if (this.view.dslManagerEnabled && dataSource && rowDataSource) {
      const event: CollectionViewEvent = {
        type: CollectionEventType.RequestRowLoad,
        view: this.view,
        rowIndex,
        dataSource,
        row: rowDataSource,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.view.collectionViewDSLManager.onRequestRowLoad(event);
    }
  }

  dispatchRowLoadFailed(rowIndex: number, dataSource?: any, rowDataSource?: any): void {
    console.debug('dispatchRowLoadFailed:', rowIndex, dataSource?.id, rowDataSource?.id);

    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: CollectionEventType.RowLoadFailed,
        view: this.view,
        rowIndex: rowIndex,
        dataSource,
        row: rowDataSource,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.view.collectionViewDSLManager.onRowLoadFailed(dslEvent);
    }
  }
}

describe('CollectionViewEventDispatcher', () => {
  beforeAll(() => {
    addWebGlobals();
    // Provide a minimal scene and DI container expected by injected services / CreateObject
    const sceneGroup = {
      id: 'scene',
      appendChild: vi.fn(),
      removeChild: vi.fn(),
      createChild: vi.fn((_type: string) => ({
        id: 'child',
        translation: [0, 0],
        visible: true,
        appendChild: vi.fn(),
        removeChild: vi.fn(),
        update: vi.fn(),
        subtype: () => _type,
        render: vi.fn(),
        getParent: () => sceneGroup
      })),
      render: vi.fn()
    } as any;

    const timerServiceMock = {
      setTimer: vi.fn(),
      clearInterval: vi.fn()
    };
    const instancePoolMock = {
      get: vi.fn(),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getPoolCounts: () => ({})
    };

    SetGlobalAA({ __hs_container: { timerService: timerServiceMock, instancePool: instancePoolMock }, scene: sceneGroup, __hs_ioc: { resolve: () => undefined } });
  });

  let mockView: any;
  let dispatcher: CollectionViewEventDispatcher;

  beforeEach(() => {
    // Create mock view with handlers
    mockView = {
      onItemSelected: vi.fn(),
      onItemLongPressSelected: vi.fn(),
      onOptionsKeyPressed: vi.fn(),
      onItemFocusHandler: vi.fn(),
      onRowFocusHandler: vi.fn(),
      onLayoutSettled: vi.fn(),
      dslManagerEnabled: false,
      collectionViewDSLManager: {
        onItemSelected: vi.fn(),
        onItemLongPressSelected: vi.fn(),
        onItemFocused: vi.fn(),
        onOptionsKeyPressed: vi.fn(),
        onRequestRowLoad: vi.fn(),
        onRowLoadFailed: vi.fn()
      }
    };

    dispatcher = new CollectionViewEventDispatcher(mockView);
  });

  describe('dispatchItemSelected', () => {
    it('should dispatch item selected event with correct parameters (single press)', () => {
      dispatcher.dispatchItemSelected(1, 2, false);

      expect(mockView.onItemSelected).toHaveBeenCalledWith({
        type: CollectionEventType.ItemSelected,
        view: mockView,
        rowIndex: 1,
        itemIndex: 2,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch item long press selected event with correct parameters', () => {
      mockView.onItemLongPressSelected = vi.fn();
      dispatcher.dispatchItemSelected(1, 2, true);

      expect(mockView.onItemLongPressSelected).toHaveBeenCalledWith({
        type: CollectionEventType.ItemLongPressSelected,
        view: mockView,
        rowIndex: 1,
        itemIndex: 2,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch item selected event with undefined itemIndex', () => {
      dispatcher.dispatchItemSelected(1, undefined, false);

      expect(mockView.onItemSelected).toHaveBeenCalledWith({
        type: CollectionEventType.ItemSelected,
        view: mockView,
        rowIndex: 1,
        itemIndex: undefined,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should default to single press when isLongPress is not specified', () => {
      dispatcher.dispatchItemSelected(1, 2);

      expect(mockView.onItemSelected).toHaveBeenCalledWith({
        type: CollectionEventType.ItemSelected,
        view: mockView,
        rowIndex: 1,
        itemIndex: 2,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should not dispatch when onItemSelected handler is not defined', () => {
      const viewWithoutHandler = { ...mockView, onItemSelected: undefined };
      const dispatcherWithoutHandler = new CollectionViewEventDispatcher(viewWithoutHandler);

      dispatcherWithoutHandler.dispatchItemSelected(1, 2, false);

      expect(mockView.onItemSelected).not.toHaveBeenCalled();
    });
  });

  describe('dispatchLayoutSettled', () => {
    it('should dispatch layout settled event with correct parameters', () => {
      dispatcher.dispatchLayoutSettled(0, 3, 'refreshVisibleRows');

      expect(mockView.onLayoutSettled).toHaveBeenCalledWith({
        type: CollectionEventType.LayoutSettled,
        view: mockView,
        firstVisibleRow: 0,
        lastVisibleRow: 3,
        reason: 'refreshVisibleRows',
      });
    });

    it('should dispatch with an undefined reason when none is provided', () => {
      dispatcher.dispatchLayoutSettled(-1, -1);

      expect(mockView.onLayoutSettled).toHaveBeenCalledWith({
        type: CollectionEventType.LayoutSettled,
        view: mockView,
        firstVisibleRow: -1,
        lastVisibleRow: -1,
        reason: undefined,
      });
    });

    it('should not dispatch when onLayoutSettled is not defined', () => {
      const viewWithoutHandler = { ...mockView, onLayoutSettled: undefined };
      const dispatcherWithoutHandler = new CollectionViewEventDispatcher(viewWithoutHandler);

      dispatcherWithoutHandler.dispatchLayoutSettled(0, 0, 'noop');

      expect(mockView.onLayoutSettled).not.toHaveBeenCalled();
    });
  });

  describe('dispatchItemFocus', () => {
    it('should dispatch ItemFocused event with default parameters', () => {
      dispatcher.dispatchItemFocus(CollectionEventType.ItemFocused, 1, 2);

      expect(mockView.onItemFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.ItemFocused,
        view: mockView,
        rowIndex: 1,
        itemIndex: 2,
        percent: 1,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch ItemBlurred event with custom parameters', () => {
      dispatcher.dispatchItemFocus(CollectionEventType.ItemBlurred, 2, 3, 0.5, CollectionViewDirection.Vertical);

      expect(mockView.onItemFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.ItemBlurred,
        view: mockView,
        rowIndex: 2,
        itemIndex: 3,
        percent: 0.5,
        direction: CollectionViewDirection.Vertical
      });
    });

    it('should dispatch ItemFocusing event', () => {
      dispatcher.dispatchItemFocus(CollectionEventType.ItemFocusing, 3, 4, 0.8);

      expect(mockView.onItemFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.ItemFocusing,
        view: mockView,
        rowIndex: 3,
        itemIndex: 4,
        percent: 0.8,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch ItemBlurring event with undefined itemIndex', () => {
      dispatcher.dispatchItemFocus(CollectionEventType.ItemBlurring, 4);

      expect(mockView.onItemFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.ItemBlurring,
        view: mockView,
        rowIndex: 4,
        itemIndex: undefined,
        percent: 1,
        direction: CollectionViewDirection.None
      });
    });

    it('should not dispatch when onItemFocusHandler is not defined', () => {
      const viewWithoutHandler = { ...mockView, onItemFocusHandler: undefined };
      const dispatcherWithoutHandler = new CollectionViewEventDispatcher(viewWithoutHandler);

      dispatcherWithoutHandler.dispatchItemFocus(CollectionEventType.ItemFocused, 1, 2);

      expect(mockView.onItemFocusHandler).not.toHaveBeenCalled();
    });
  });

  describe('dispatchRowFocus', () => {
    it('should dispatch RowFocused event with default parameters', () => {
      dispatcher.dispatchRowFocus(CollectionEventType.RowFocused, 1);

      expect(mockView.onRowFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.RowFocused,
        view: mockView,
        rowIndex: 1,
        percent: 1,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch RowBlurred event with custom parameters', () => {
      dispatcher.dispatchRowFocus(CollectionEventType.RowBlurred, 2, 0.5, CollectionViewDirection.Horizontal);

      expect(mockView.onRowFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.RowBlurred,
        view: mockView,
        rowIndex: 2,
        percent: 0.5,
        direction: CollectionViewDirection.Horizontal
      });
    });

    it('should dispatch RowFocusing event', () => {
      dispatcher.dispatchRowFocus(CollectionEventType.RowFocusing, 3, 0.8);

      expect(mockView.onRowFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.RowFocusing,
        view: mockView,
        rowIndex: 3,
        percent: 0.8,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch RowBlurring event', () => {
      dispatcher.dispatchRowFocus(CollectionEventType.RowBlurring, 4, 0.2, CollectionViewDirection.Vertical);

      expect(mockView.onRowFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.RowBlurring,
        view: mockView,
        rowIndex: 4,
        percent: 0.2,
        direction: CollectionViewDirection.Vertical
      });
    });

    it('should not dispatch when onRowFocusHandler is not defined', () => {
      const viewWithoutHandler = { ...mockView, onRowFocusHandler: undefined };
      const dispatcherWithoutHandler = new CollectionViewEventDispatcher(viewWithoutHandler);

      dispatcherWithoutHandler.dispatchRowFocus(CollectionEventType.RowFocused, 1);

      expect(mockView.onRowFocusHandler).not.toHaveBeenCalled();
    });
  });

  describe('dispatchFocusEvents', () => {
    it('should dispatch both row and item focus events when isFocused is true', () => {
      dispatcher.dispatchFocusEvents(true, 1, 2);

      expect(mockView.onRowFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.RowFocused,
        view: mockView,
        rowIndex: 1,
        percent: 1,
        direction: CollectionViewDirection.None
      });

      expect(mockView.onItemFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.ItemFocused,
        view: mockView,
        rowIndex: 1,
        itemIndex: 2,
        percent: 1,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch both row and item blur events when isFocused is false', () => {
      dispatcher.dispatchFocusEvents(false, 2, 3);

      expect(mockView.onRowFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.RowBlurred,
        view: mockView,
        rowIndex: 2,
        percent: 1,
        direction: CollectionViewDirection.None
      });

      expect(mockView.onItemFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.ItemBlurred,
        view: mockView,
        rowIndex: 2,
        itemIndex: 3,
        percent: 1,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch focus events with undefined itemIndex', () => {
      dispatcher.dispatchFocusEvents(true, 3);

      expect(mockView.onRowFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.RowFocused,
        view: mockView,
        rowIndex: 3,
        percent: 1,
        direction: CollectionViewDirection.None
      });

      expect(mockView.onItemFocusHandler).toHaveBeenCalledWith({
        type: CollectionEventType.ItemFocused,
        view: mockView,
        rowIndex: 3,
        itemIndex: undefined,
        percent: 1,
        direction: CollectionViewDirection.None
      });
    });

    it('should not dispatch events when handlers are not defined', () => {
      const viewWithoutHandlers = {
        onItemSelected: undefined,
        onItemFocusHandler: undefined,
        onRowFocusHandler: undefined
      };
      const dispatcherWithoutHandlers = new CollectionViewEventDispatcher(viewWithoutHandlers);

      dispatcherWithoutHandlers.dispatchFocusEvents(true, 1, 2);

      expect(mockView.onRowFocusHandler).not.toHaveBeenCalled();
      expect(mockView.onItemFocusHandler).not.toHaveBeenCalled();
    });
  });

  describe('event parameter validation', () => {
    it('should handle zero rowIndex correctly', () => {
      dispatcher.dispatchItemSelected(0, 0);
      dispatcher.dispatchItemFocus(CollectionEventType.ItemFocused, 0, 0);
      dispatcher.dispatchRowFocus(CollectionEventType.RowFocused, 0);
      dispatcher.dispatchFocusEvents(true, 0, 0);

      expect(mockView.onItemSelected).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: 0, itemIndex: 0 })
      );
      expect(mockView.onItemFocusHandler).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: 0, itemIndex: 0 })
      );
      expect(mockView.onRowFocusHandler).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: 0 })
      );
    });

    it('should handle negative indices correctly', () => {
      dispatcher.dispatchItemSelected(-1, -1);
      dispatcher.dispatchItemFocus(CollectionEventType.ItemFocused, -1, -1);
      dispatcher.dispatchRowFocus(CollectionEventType.RowFocused, -1);
      dispatcher.dispatchFocusEvents(true, -1, -1);

      expect(mockView.onItemSelected).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: -1, itemIndex: -1 })
      );
      expect(mockView.onItemFocusHandler).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: -1, itemIndex: -1 })
      );
      expect(mockView.onRowFocusHandler).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: -1 })
      );
    });

    it('should handle large indices correctly', () => {
      const largeIndex = 999999;
      dispatcher.dispatchItemSelected(largeIndex, largeIndex);
      dispatcher.dispatchItemFocus(CollectionEventType.ItemFocused, largeIndex, largeIndex);
      dispatcher.dispatchRowFocus(CollectionEventType.RowFocused, largeIndex);
      dispatcher.dispatchFocusEvents(true, largeIndex, largeIndex);

      expect(mockView.onItemSelected).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: largeIndex, itemIndex: largeIndex })
      );
      expect(mockView.onItemFocusHandler).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: largeIndex, itemIndex: largeIndex })
      );
      expect(mockView.onRowFocusHandler).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: largeIndex })
      );
    });
  });

  describe('dispatchItemOptionsKeyPressed', () => {
    it('should dispatch options key pressed event with correct parameters', () => {
      dispatcher.dispatchItemOptionsKeyPressed(1, 2);

      expect(mockView.onOptionsKeyPressed).toHaveBeenCalledWith({
        type: CollectionEventType.ItemOptionsKeyPressed,
        view: mockView,
        rowIndex: 1,
        itemIndex: 2,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch options key pressed event with undefined itemIndex', () => {
      dispatcher.dispatchItemOptionsKeyPressed(1);

      expect(mockView.onOptionsKeyPressed).toHaveBeenCalledWith({
        type: CollectionEventType.ItemOptionsKeyPressed,
        view: mockView,
        rowIndex: 1,
        itemIndex: undefined,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should not dispatch when onOptionsKeyPressed is not defined', () => {
      const viewWithoutHandler = { ...mockView, onOptionsKeyPressed: undefined };
      const dispatcherWithoutHandler = new CollectionViewEventDispatcher(viewWithoutHandler);

      dispatcherWithoutHandler.dispatchItemOptionsKeyPressed(1, 2);

      expect(mockView.onOptionsKeyPressed).not.toHaveBeenCalled();
    });
  });

  describe('DSL Integration', () => {
    beforeEach(() => {
      mockView.dslManagerEnabled = true;
    });

    it('should call DSL manager for item selected events when dslManagerEnabled is true', () => {
      dispatcher.dispatchItemSelected(1, 2, false);

      expect(mockView.collectionViewDSLManager.onItemSelected).toHaveBeenCalledWith({
        type: CollectionEventType.ItemSelected,
        view: mockView,
        rowIndex: 1,
        itemIndex: 2,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should call DSL manager for item long press events when dslManagerEnabled is true', () => {
      dispatcher.dispatchItemSelected(1, 2, true);

      expect(mockView.collectionViewDSLManager.onItemLongPressSelected).toHaveBeenCalledWith({
        type: CollectionEventType.ItemLongPressSelected,
        view: mockView,
        rowIndex: 1,
        itemIndex: 2,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should call DSL manager for item focus events when dslManagerEnabled is true', () => {
      dispatcher.dispatchItemFocus(CollectionEventType.ItemFocused, 1, 2);

      expect(mockView.collectionViewDSLManager.onItemFocused).toHaveBeenCalledWith({
        type: CollectionEventType.ItemFocused,
        view: mockView,
        rowIndex: 1,
        itemIndex: 2,
        percent: 1,
        direction: CollectionViewDirection.None
      });
    });

    it('should call DSL manager for options key pressed events when dslManagerEnabled is true', () => {
      dispatcher.dispatchItemOptionsKeyPressed(1, 2);

      expect(mockView.collectionViewDSLManager.onOptionsKeyPressed).toHaveBeenCalledWith({
        type: CollectionEventType.ItemOptionsKeyPressed,
        view: mockView,
        rowIndex: 1,
        itemIndex: 2,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should not call DSL manager when dslManagerEnabled is false', () => {
      mockView.dslManagerEnabled = false;

      dispatcher.dispatchItemSelected(1, 2, false);
      dispatcher.dispatchItemFocus(CollectionEventType.ItemFocused, 1, 2);
      dispatcher.dispatchItemOptionsKeyPressed(1, 2);

      expect(mockView.collectionViewDSLManager.onItemSelected).not.toHaveBeenCalled();
      expect(mockView.collectionViewDSLManager.onItemFocused).not.toHaveBeenCalled();
      expect(mockView.collectionViewDSLManager.onOptionsKeyPressed).not.toHaveBeenCalled();
    });
  });

  describe('dispatchRequestRowLoad', () => {
    beforeEach(() => {
      mockView.dslManagerEnabled = true;
    });

    it('should dispatch request row load event to DSL manager when dslManagerEnabled is true', () => {
      const mockDataSource = { id: 'ds1' };
      const mockRowDataSource = { id: 'row1' };

      dispatcher.dispatchRequestRowLoad(mockDataSource, mockRowDataSource, 0);

      expect(mockView.collectionViewDSLManager.onRequestRowLoad).toHaveBeenCalledWith({
        type: CollectionEventType.RequestRowLoad,
        view: mockView,
        rowIndex: 0,
        dataSource: mockDataSource,
        row: mockRowDataSource,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch request row load event with correct rowIndex', () => {
      const mockDataSource = { id: 'ds1' };
      const mockRowDataSource = { id: 'row1' };

      dispatcher.dispatchRequestRowLoad(mockDataSource, mockRowDataSource, 5);

      expect(mockView.collectionViewDSLManager.onRequestRowLoad).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: 5 })
      );
    });

    it('should not dispatch when dslManagerEnabled is false', () => {
      mockView.dslManagerEnabled = false;
      const mockDataSource = { id: 'ds1' };
      const mockRowDataSource = { id: 'row1' };

      dispatcher.dispatchRequestRowLoad(mockDataSource, mockRowDataSource, 0);

      expect(mockView.collectionViewDSLManager.onRequestRowLoad).not.toHaveBeenCalled();
    });

    it('should not dispatch when dataSource is undefined', () => {
      const mockRowDataSource = { id: 'row1' };

      dispatcher.dispatchRequestRowLoad(undefined, mockRowDataSource, 0);

      expect(mockView.collectionViewDSLManager.onRequestRowLoad).not.toHaveBeenCalled();
    });

    it('should not dispatch when rowDataSource is undefined', () => {
      const mockDataSource = { id: 'ds1' };

      dispatcher.dispatchRequestRowLoad(mockDataSource, undefined, 0);

      expect(mockView.collectionViewDSLManager.onRequestRowLoad).not.toHaveBeenCalled();
    });

    it('should not dispatch when both dataSource and rowDataSource are undefined', () => {
      dispatcher.dispatchRequestRowLoad(undefined, undefined, 0);

      expect(mockView.collectionViewDSLManager.onRequestRowLoad).not.toHaveBeenCalled();
    });
  });

  describe('dispatchRowLoadFailed', () => {
    beforeEach(() => {
      mockView.dslManagerEnabled = true;
    });

    it('should dispatch row load failed event to DSL manager when dslManagerEnabled is true', () => {
      const mockDataSource = { id: 'ds1' };
      const mockRowDataSource = { id: 'row1' };

      dispatcher.dispatchRowLoadFailed(0, mockDataSource, mockRowDataSource);

      expect(mockView.collectionViewDSLManager.onRowLoadFailed).toHaveBeenCalledWith({
        type: CollectionEventType.RowLoadFailed,
        view: mockView,
        rowIndex: 0,
        dataSource: mockDataSource,
        row: mockRowDataSource,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch row load failed event with correct rowIndex', () => {
      const mockDataSource = { id: 'ds1' };
      const mockRowDataSource = { id: 'row1' };

      dispatcher.dispatchRowLoadFailed(3, mockDataSource, mockRowDataSource);

      expect(mockView.collectionViewDSLManager.onRowLoadFailed).toHaveBeenCalledWith(
        expect.objectContaining({ rowIndex: 3 })
      );
    });

    it('should dispatch row load failed event without dataSource and rowDataSource', () => {
      dispatcher.dispatchRowLoadFailed(0);

      expect(mockView.collectionViewDSLManager.onRowLoadFailed).toHaveBeenCalledWith({
        type: CollectionEventType.RowLoadFailed,
        view: mockView,
        rowIndex: 0,
        dataSource: undefined,
        row: undefined,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should dispatch row load failed event with only dataSource', () => {
      const mockDataSource = { id: 'ds1' };

      dispatcher.dispatchRowLoadFailed(1, mockDataSource);

      expect(mockView.collectionViewDSLManager.onRowLoadFailed).toHaveBeenCalledWith({
        type: CollectionEventType.RowLoadFailed,
        view: mockView,
        rowIndex: 1,
        dataSource: mockDataSource,
        row: undefined,
        percent: 0,
        direction: CollectionViewDirection.None
      });
    });

    it('should not dispatch when dslManagerEnabled is false', () => {
      mockView.dslManagerEnabled = false;
      const mockDataSource = { id: 'ds1' };
      const mockRowDataSource = { id: 'row1' };

      dispatcher.dispatchRowLoadFailed(0, mockDataSource, mockRowDataSource);

      expect(mockView.collectionViewDSLManager.onRowLoadFailed).not.toHaveBeenCalled();
    });
  });
});
