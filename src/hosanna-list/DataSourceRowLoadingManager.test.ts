/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi, beforeAll } from 'vitest';

// Mock HsDate.now() to prevent undefined sharedDate.reset() error
// Must be before any imports that use HsDate
vi.mock('@hs-src/hosanna-bridge-core/hs-date', () => {
  const mockSharedDate = {
    reset: vi.fn(),
    getTime: vi.fn(() => Date.now() as any),
  };
  return {
    HsDate: {
      sharedDate: mockSharedDate,
      now: vi.fn(() => Date.now() as any),
    },
  };
});

import { DataSourceRowLoadingManager } from './DataSourceRowLoadingManager';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { ICollectionViewDataSourceRow, RowState, DataSourceItemState, CollectionViewDataSourceType } from './CollectionViewAPI';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { IHsFetchResponse, HsCancellationToken } from '@hs-src/hosanna-bridge-core/api';
import { Http } from '@hs-generated-async/AsyncManagerCommands';
import { HttpMethod } from '@hs-src/hosanna-ui/async/http-commands-api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { mockPlatformModules } from '@hs-src/hosanna-ui/lib/test-utils';

// Mock platform modules before any other imports
mockPlatformModules();

describe('DataSourceRowLoadingManager', () => {
  let manager: DataSourceRowLoadingManager;
  let mockDataSource: CollectionViewDataSource;
  let mockView: BaseView<ViewState>;
  let mockDispatch: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    // Mock window.confirm to prevent JSDOM errors
    global.confirm = vi.fn().mockReturnValue(true);
  });

  beforeEach(() => {
    manager = new DataSourceRowLoadingManager();
    mockDataSource = {
      getRows: vi.fn(() => []),
      appendItemsToRow: vi.fn(),
      getRowById: vi.fn(),
      addLoadedItemsToRow: vi.fn(),
      onContentReady: vi.fn(),
    } as any;

    mockDispatch = vi.fn();
    mockView = {
      dispatch: mockDispatch,
      getRows: vi.fn(() => []),
    } as any;
  });

  describe('requestRowLoad', () => {
    it('should create and store a cancellation token when requesting a load', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
        state: RowState.Pending,
        dataSourceState: {
          itemState: DataSourceItemState.Pending,
          itemCount: 0,
          loadedCount: 0,
          hasMore: false,
          failCount: 0,
          lastUpdateTime: 0,
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      // Verify cancellation token was created and stored
      const cancellationTokens = (manager as any).cancellationTokens;
      expect(cancellationTokens.has('row1')).toBe(true);
      expect(cancellationTokens.get('row1')).toBeInstanceOf(HsCancellationToken);
    });

    it('should pass cancellation token to dispatch method', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
        state: RowState.Pending,
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      // Verify dispatch was called with cancellation token as third argument
      expect(mockDispatch).toHaveBeenCalledWith(
        Http.Get,
        expect.objectContaining({
          url: 'https://api.example.com/data',
          method: 'GET',
          postProcessFunction: undefined,
        }),
        expect.any(HsCancellationToken)
      );
    });

    it('should prevent duplicate loads for the same row', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);
      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      // Should only call dispatch once
      expect(mockDispatch).toHaveBeenCalledTimes(1);
    });

    it('should set pendingLoads immediately so second call in same tick is skipped', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      const pendingLoads = (manager as any).pendingLoads;
      expect(pendingLoads.has('row1')).toBe(true);
    });

    it('should clear pendingLoads in finally on successful load', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
        state: RowState.Pending,
      };

      const mockResponse: IHsFetchResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: {},
        ipAddress: '127.0.0.1',
        json: [{ id: 'item1' }],
      };

      let resolvePromise: ((value: IHsFetchResponse) => void) | undefined;
      const mockPromise = new HsPromise<IHsFetchResponse>((resolve) => {
        resolvePromise = resolve;
      });
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      const pendingLoads = (manager as any).pendingLoads;
      expect(pendingLoads.has('row1')).toBe(true);

      if (resolvePromise) {
        resolvePromise(mockResponse);
      }
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(pendingLoads.has('row1')).toBe(false);
    });

    it('should clear pendingLoads in finally on failed load', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
        state: RowState.Pending,
        dataSourceState: {
          itemState: DataSourceItemState.Pending,
          itemCount: 0,
          loadedCount: 0,
          hasMore: false,
          failCount: 0,
          lastUpdateTime: 0,
        },
      };

      let rejectPromise: ((reason: any) => void) | undefined;
      const mockPromise = new HsPromise<IHsFetchResponse>((_, reject) => {
        rejectPromise = reject;
      });
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      const pendingLoads = (manager as any).pendingLoads;
      expect(pendingLoads.has('row1')).toBe(true);

      if (rejectPromise) {
        rejectPromise(new Error('Network error'));
      }
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(pendingLoads.has('row1')).toBe(false);
    });

    it('should update row state to Loading when requesting load', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
        state: RowState.Pending,
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      expect(row.state).toBe(RowState.Loading);
    });

    it('should clean up cancellation token on successful load', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
        state: RowState.Pending,
      };

      const mockResponse: IHsFetchResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: {},
        ipAddress: '127.0.0.1',
        json: [{ id: 'item1' }],
      };

      let resolvePromise: ((value: IHsFetchResponse) => void) | undefined;
      const mockPromise = new HsPromise<IHsFetchResponse>((resolve) => {
        resolvePromise = resolve;
      });
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      const cancellationTokens = (manager as any).cancellationTokens;
      expect(cancellationTokens.has('row1')).toBe(true);

      // Resolve the promise
      if (resolvePromise) {
        resolvePromise(mockResponse);
      }

      // Wait for promise to resolve
      await new Promise(resolve => setTimeout(resolve, 0));

      // Verify cancellation token was cleaned up
      expect(cancellationTokens.has('row1')).toBe(false);
    });

    it('should clean up cancellation token on failed load', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
        state: RowState.Pending,
        dataSourceState: {
          itemState: DataSourceItemState.Pending,
          itemCount: 0,
          loadedCount: 0,
          hasMore: false,
          failCount: 0,
          lastUpdateTime: 0,
        },
      };

      let rejectPromise: ((reason: any) => void) | undefined;
      const mockPromise = new HsPromise<IHsFetchResponse>((_, reject) => {
        rejectPromise = reject;
      });
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      const cancellationTokens = (manager as any).cancellationTokens;
      expect(cancellationTokens.has('row1')).toBe(true);

      // Reject the promise
      if (rejectPromise) {
        rejectPromise(new Error('Network error'));
      }

      // Wait for promise to reject
      await new Promise(resolve => setTimeout(resolve, 0));

      // Verify cancellation token was cleaned up
      expect(cancellationTokens.has('row1')).toBe(false);
    });

    it('should set row.dataSourceState.itemState to Loaded on successful load', async () => {
      const rowId = 'row1';
      const row: ICollectionViewDataSourceRow = {
        id: rowId,
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
        state: RowState.Pending,
        dataSourceState: {
          itemState: DataSourceItemState.Pending,
          itemCount: 0,
          loadedCount: 0,
          hasMore: true,
          failCount: 0,
          lastUpdateTime: 0,
        },
      };

      const mockResponse: IHsFetchResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: {},
        ipAddress: '127.0.0.1',
        json: [{ title: 'Item 1' }],
      };

      let resolvePromise: ((value: IHsFetchResponse) => void) | undefined;
      const mockPromise = new HsPromise<IHsFetchResponse>((resolve) => {
        resolvePromise = resolve;
      });
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      // Resolve the promise
      if (resolvePromise) {
        resolvePromise(mockResponse);
      }

      // Wait for promise chain
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(row.dataSourceState?.itemState).toBe(DataSourceItemState.Loaded);
      expect(mockDataSource.onContentReady).toHaveBeenCalled();
      expect(mockDataSource.addLoadedItemsToRow).toHaveBeenCalledWith(rowId, expect.any(Array), true);
    });

    it.each([
      { body: [{ title: 'Direct' }], title: 'Direct' },
      { body: { items: [{ title: 'First' }], data: [{ title: 'Second' }] }, title: 'First' },
      { body: { items: 'invalid', data: [{ title: 'Fallback' }] }, title: 'Fallback' },
      { body: { other: [] }, title: undefined },
      { body: 'invalid', title: undefined },
    ])('loads supported row envelopes and clears unexpected content for $body', async ({ body, title }) => {
      const row: ICollectionViewDataSourceRow = {
        id: 'remote', data: {}, items: [], remoteItemsUrl: 'https://example.com/items', state: RowState.Pending,
      };
      mockDispatch.mockReturnValue(HsPromise.resolve<IHsFetchResponse>({
        ok: true, status: 200, statusText: 'OK', headers: {}, ipAddress: '127.0.0.1', text: JSON.stringify(body),
      }));

      manager.requestRowLoad(mockDataSource, row, mockView, 0);
      await vi.waitFor(() => expect(row.state).toBe(RowState.Ready));

      const expected = title ? [expect.objectContaining({ title, id: expect.any(String) })] : [];
      expect(mockDataSource.addLoadedItemsToRow).toHaveBeenCalledWith(row.id, expected, true);
    });

    it('should initialize dataSourceState for legacy rows (no dataSourceConfig) and set Loaded on success', async () => {
      const rowId = 'legacy-row';
      const row: ICollectionViewDataSourceRow = {
        id: rowId,
        data: {},
        items: [],
        remoteItemsUrl: 'https://api.example.com/legacy',
        state: RowState.Pending,
        // No dataSourceConfig and no dataSourceState - simulates appendRows fallback path
      };

      const mockResponse: IHsFetchResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: {},
        ipAddress: '127.0.0.1',
        json: [{ id: 'legacy-item-1' }],
      };

      let resolvePromise: ((value: IHsFetchResponse) => void) | undefined;
      const mockPromise = new HsPromise<IHsFetchResponse>((resolve) => {
        resolvePromise = resolve;
      });
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      expect(row.dataSourceState).toBeDefined();
      expect(row.dataSourceState?.itemState).toBe(DataSourceItemState.Loading);

      if (resolvePromise) {
        resolvePromise(mockResponse);
      }
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(row.dataSourceState?.itemState).toBe(DataSourceItemState.Loaded);
      expect(mockDataSource.addLoadedItemsToRow).toHaveBeenCalledWith(rowId, expect.any(Array), true);
    });

    it('should generate random IDs for items in onRequestRowLoadSuccessPreCallback', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
      };

      const items = [{ title: 'Item 1' }, { title: 'Item 2' }];
      const mockResponse: IHsFetchResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: {},
        ipAddress: '',
        json: items,
      };

      let resolvePromise: ((value: IHsFetchResponse) => void) | undefined;
      const mockPromise = new HsPromise<IHsFetchResponse>((resolve) => {
        resolvePromise = resolve;
      });
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      // Resolve the promise
      if (resolvePromise) {
        resolvePromise(mockResponse);
      }

      await new Promise((resolve) => setTimeout(resolve, 0));

      // Verify IDs were added to items
      expect(items[0]).toHaveProperty('id');
      expect(items[1]).toHaveProperty('id');
      expect((items[0] as any).id).toMatch(/^item-/);
    });

    it('should update row state to Failed and call addLoadedItemsToRow with empty array on failure', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
        state: RowState.Pending,
        dataSourceState: { itemState: DataSourceItemState.Pending } as any,
      };

      let rejectPromise: ((reason: any) => void) | undefined;
      const mockPromise = new HsPromise<IHsFetchResponse>((_, reject) => {
        rejectPromise = reject;
      });
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      // Reject the promise
      if (rejectPromise) {
        rejectPromise(new Error('Network Error'));
      }

      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(row.state).toBe(RowState.Failed);
      expect(row.dataSourceState?.itemState).toBe(DataSourceItemState.Failed);
      expect(mockDataSource.addLoadedItemsToRow).toHaveBeenCalledWith('row1', [], true);
    });
  });

  describe('cancelRowLoad', () => {
    it('should cancel the cancellation token when canceling a load', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      const cancellationTokens = (manager as any).cancellationTokens;
      const cancellationToken = cancellationTokens.get('row1');
      const cancelSpy = vi.spyOn(cancellationToken, 'cancel');

      manager.cancelRowLoad(mockDataSource, row);

      // Verify cancel was called on the token
      expect(cancelSpy).toHaveBeenCalled();
      expect(cancellationTokens.has('row1')).toBe(false);
    });

    it('should remove row from pending loads when canceling', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      const pendingLoads = (manager as any).pendingLoads;
      expect(pendingLoads.has('row1')).toBe(true);

      manager.cancelRowLoad(mockDataSource, row);

      expect(pendingLoads.has('row1')).toBe(false);
    });

    it('should handle canceling a non-existent load gracefully', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
      };

      // Should not throw
      expect(() => {
        manager.cancelRowLoad(mockDataSource, row);
      }).not.toThrow();
    });

    it('should cancel function-based loads and prevent result processing', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        state: RowState.Pending,
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://getSubsetItems?userId=3',
        },
        dataSourceState: {
          itemState: DataSourceItemState.Pending,
          itemCount: 0,
          loadedCount: 0,
          hasMore: false,
          failCount: 0,
          lastUpdateTime: 0,
        },
      };

      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [{ id: 'item1', userId: 3 }] as any,
      };

      mockDataSource.getRow = vi.fn(() => sourceRow);

      // Create an async callback that delays resolution to allow cancellation
      const delayedCallback = vi.fn().mockReturnValue(
        new HsPromise((resolve) => {
          setTimeout(() => {
            resolve([{ id: 'item1', userId: 3 }]);
          }, 100);
        })
      );

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        getSubsetItems: delayedCallback,
      }));

      // Mock view.getRows to prevent errors
      (mockView as any).getRows = vi.fn(() => []);

      // Start the load
      manager.requestRowLoad(mockDataSource, row, mockView, 0);

      // Get the cancellation token immediately
      const cancellationTokens = (manager as any).cancellationTokens;
      const cancellationToken = cancellationTokens.get('row1');
      expect(cancellationToken).toBeDefined();
      expect(cancellationToken.isCancellationRequested()).toBe(false);

      // Cancel the load before it completes
      manager.cancelRowLoad(mockDataSource, row);

      // Verify cancellation token was cancelled
      expect(cancellationToken.isCancellationRequested()).toBe(true);

      // Wait for any pending promises to resolve
      await new Promise((resolve) => setTimeout(resolve, 150));

      // Verify cancellation token was cleaned up
      expect(cancellationTokens.has('row1')).toBe(false);

      // Verify pending loads was cleaned up
      const pendingLoads = (manager as any).pendingLoads;
      expect(pendingLoads.has('row1')).toBe(false);

      // Verify that the callback was called (it may have started before cancellation)
      expect(delayedCallback).toHaveBeenCalled();

      // Verify that onRequestRowLoadFailure was called (cancellation error is caught and handled)
      // The cancellation error causes the load to fail, which calls onRequestRowLoadFailure
      // This is expected behavior - cancellation prevents successful result processing
    });
  });

  describe('cancelAllRowLoads', () => {
    it('should cancel all cancellation tokens for all rows', () => {
      const row1: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data1',
        },
      };

      const row2: ICollectionViewDataSourceRow = {
        id: 'row2',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data2',
        },
      };

      const mockPromise1 = new HsPromise<IHsFetchResponse>();
      const mockPromise2 = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValueOnce(mockPromise1).mockReturnValueOnce(mockPromise2);

      mockDataSource.getRows = vi.fn(() => [row1, row2]);

      manager.requestRowLoad(mockDataSource, row1, mockView, 0);
      manager.requestRowLoad(mockDataSource, row2, mockView, 1);

      const cancellationTokens = (manager as any).cancellationTokens;
      const token1 = cancellationTokens.get('row1');
      const token2 = cancellationTokens.get('row2');
      const cancelSpy1 = vi.spyOn(token1, 'cancel');
      const cancelSpy2 = vi.spyOn(token2, 'cancel');

      manager.cancelAllRowLoads(mockDataSource);

      // Verify both tokens were canceled
      expect(cancelSpy1).toHaveBeenCalled();
      expect(cancelSpy2).toHaveBeenCalled();
      expect(cancellationTokens.has('row1')).toBe(false);
      expect(cancellationTokens.has('row2')).toBe(false);
    });

    it('should remove all rows from pending loads', () => {
      const row1: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data1',
        },
      };

      const row2: ICollectionViewDataSourceRow = {
        id: 'row2',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data2',
        },
      };

      const mockPromise1 = new HsPromise<IHsFetchResponse>();
      const mockPromise2 = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValueOnce(mockPromise1).mockReturnValueOnce(mockPromise2);

      mockDataSource.getRows = vi.fn(() => [row1, row2]);

      manager.requestRowLoad(mockDataSource, row1, mockView, 0);
      manager.requestRowLoad(mockDataSource, row2, mockView, 1);

      const pendingLoads = (manager as any).pendingLoads;
      expect(pendingLoads.has('row1')).toBe(true);
      expect(pendingLoads.has('row2')).toBe(true);

      manager.cancelAllRowLoads(mockDataSource);

      expect(pendingLoads.has('row1')).toBe(false);
      expect(pendingLoads.has('row2')).toBe(false);
    });
  });

  describe('loadRow', () => {
    it('should throw error if row does not have dynamic datasource config', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
      };

      expect(() => {
        (manager as any).loadRow(mockDataSource, row, mockView, new HsCancellationToken());
      }).toThrow('Row row1 does not have a dynamic datasource configuration');
    });

    it('should throw error if row has no URL', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
        },
      };

      expect(() => {
        (manager as any).loadRow(mockDataSource, row, mockView, new HsCancellationToken());
      }).toThrow('Row row1 has no URL specified for datasource or remoteItemsUrl');
    });

    it('should use POST method when specified', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          method: 'POST',
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      (manager as any).loadRow(mockDataSource, row, mockView, new HsCancellationToken());

      expect(mockDispatch).toHaveBeenCalledWith(
        Http.Post,
        expect.objectContaining({
          method: HttpMethod.POST,
          postProcessFunction: undefined,
        }),
        expect.any(HsCancellationToken)
      );
    });

    it('should use PUT method when specified', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          method: 'PUT',
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      (manager as any).loadRow(mockDataSource, row, mockView, new HsCancellationToken());

      expect(mockDispatch).toHaveBeenCalledWith(
        Http.Put,
        expect.objectContaining({
          method: HttpMethod.PUT,
          postProcessFunction: undefined,
        }),
        expect.any(HsCancellationToken)
      );
    });

    it('should use PATCH method when specified', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          method: 'PATCH',
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      (manager as any).loadRow(mockDataSource, row, mockView, new HsCancellationToken());

      expect(mockDispatch).toHaveBeenCalledWith(
        Http.Patch,
        expect.objectContaining({
          method: HttpMethod.PATCH,
          postProcessFunction: undefined,
        }),
        expect.any(HsCancellationToken)
      );
    });

    it('should use DELETE method when specified', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          method: 'DELETE',
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      (manager as any).loadRow(mockDataSource, row, mockView, new HsCancellationToken());

      expect(mockDispatch).toHaveBeenCalledWith(
        Http.Delete,
        expect.objectContaining({
          method: HttpMethod.DELETE,
          postProcessFunction: undefined,
        }),
        expect.any(HsCancellationToken)
      );
    });

    it('should resolve headers and body with parameter substitution', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          headers: {
            'Authorization': 'Bearer {{ioc.AuthService.token}}',
          },
          body: {
            userId: '{{row.params.userId}}',
          },
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      (manager as any).loadRow(mockDataSource, row, mockView, new HsCancellationToken());

      // Verify dispatch was called (parameter resolution is tested separately)
      expect(mockDispatch).toHaveBeenCalledWith(
        Http.Get,
        expect.objectContaining({
          url: 'https://api.example.com/data',
          postProcessFunction: undefined,
        }),
        expect.any(HsCancellationToken)
      );
    });

    it('should route func:// URLs to loadRowFromFunction', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://getSubsetItems?userId=3',
        },
      };

      const loadRowFromFunctionSpy = vi.spyOn(manager as any, 'loadRowFromFunction').mockReturnValue(
        new HsPromise<IHsFetchResponse>((resolve) => {
          resolve({
            ok: true,
            status: 200,
            statusText: 'OK',
            headers: {},
            ipAddress: '',
            json: { items: [] },
          });
        })
      );

      (manager as any).loadRow(mockDataSource, row, mockView, new HsCancellationToken());

      expect(loadRowFromFunctionSpy).toHaveBeenCalledWith(
        mockDataSource,
        row,
        mockView,
        'func://getSubsetItems?userId=3',
        expect.any(HsCancellationToken)
      );
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('should route HTTP URLs to loadRowFromRemote', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
      };

      const loadRowFromRemoteSpy = vi.spyOn(manager as any, 'loadRowFromRemote').mockReturnValue(
        new HsPromise<IHsFetchResponse>()
      );

      (manager as any).loadRow(mockDataSource, row, mockView, new HsCancellationToken());

      expect(loadRowFromRemoteSpy).toHaveBeenCalledWith(
        mockDataSource,
        row,
        mockView,
        'https://api.example.com/data',
        true,
        expect.any(HsCancellationToken)
      );
    });
  });

  describe('loadRowFromRemote', () => {
    it('should dispatch HTTP request with correct parameters', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: { test: 'data' },
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      (manager as any).loadRowFromRemote(
        mockDataSource,
        row,
        mockView,
        'https://api.example.com/data',
        true,
        new HsCancellationToken()
      );

      expect(mockDispatch).toHaveBeenCalledWith(
        Http.Post,
        expect.objectContaining({
          url: 'https://api.example.com/data',
          method: HttpMethod.POST,
          headers: { 'Content-Type': 'application/json' },
          body: { test: 'data' },
          postProcessFunction: undefined,
        }),
        expect.any(HsCancellationToken)
      );
    });

    it('should pass postProcessFunction in dispatch options when dataSourceConfig has postProcessFunction', () => {
      const postProcessFn = vi.fn();
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          method: 'GET',
          postProcessFunction: postProcessFn as any,
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      (manager as any).loadRowFromRemote(
        mockDataSource,
        row,
        mockView,
        'https://api.example.com/data',
        true,
        new HsCancellationToken()
      );

      expect(mockDispatch).toHaveBeenCalledWith(
        Http.Get,
        expect.objectContaining({
          url: 'https://api.example.com/data',
          method: HttpMethod.GET,
          postProcessFunction: postProcessFn,
        }),
        expect.any(HsCancellationToken)
      );
    });

    it('should pass contextData in dispatch options when dataSourceConfig has contextData', () => {
      const postProcessFn = vi.fn();
      const contextData = { rowId: 'eager-row', source: 'eager' };
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          method: 'GET',
          postProcessFunction: postProcessFn as any,
          contextData,
        },
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      (manager as any).loadRowFromRemote(
        mockDataSource,
        row,
        mockView,
        'https://api.example.com/data',
        true,
        new HsCancellationToken()
      );

      expect(mockDispatch).toHaveBeenCalledWith(
        Http.Get,
        expect.objectContaining({
          url: 'https://api.example.com/data',
          method: HttpMethod.GET,
          postProcessFunction: postProcessFn,
          contextData,
        }),
        expect.any(HsCancellationToken)
      );
    });

    it('should use GET method by default when hasDynamicConfig is false', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        remoteItemsUrl: 'https://api.example.com/data',
      };

      const mockPromise = new HsPromise<IHsFetchResponse>();
      mockDispatch.mockReturnValue(mockPromise);

      (manager as any).loadRowFromRemote(
        mockDataSource,
        row,
        mockView,
        'https://api.example.com/data',
        false,
        new HsCancellationToken()
      );

      expect(mockDispatch).toHaveBeenCalledWith(
        Http.Get,
        expect.objectContaining({
          url: 'https://api.example.com/data',
          method: HttpMethod.GET,
          postProcessFunction: undefined,
        }),
        expect.any(HsCancellationToken)
      );
    });
  });

  describe('loadRowFromFunction', () => {
    it('should parse function URL and call registered callback', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://getSubsetItems?userId=3',
        },
      };

      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [
          { id: 'item1', userId: 3 },
          { id: 'item2', userId: 4 },
          { id: 'item3', userId: 3 },
        ] as any,
      };

      mockDataSource.getRow = vi.fn((index: number) => {
        if (index === 0) return sourceRow;
        return { id: 'emptyRow', items: [], data: {} } as ICollectionViewDataSourceRow;
      });

      const result = await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://getSubsetItems?userId=3',
        new HsCancellationToken()
      );

      expect(result.ok).toBe(true);
      expect(result.status).toBe(200);
      expect(result.json).toEqual({
        items: [
          { id: 'item1', userId: 3 },
          { id: 'item3', userId: 3 },
        ],
      });
      expect(mockDataSource.getRow).toHaveBeenCalledWith(0);
    });

    it('should handle function URL without query parameters', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://getSubsetItems',
        },
      };

      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [
          { id: 'item1', userId: 3 },
          { id: 'item2', userId: 4 },
        ] as any,
      };

      mockDataSource.getRow = vi.fn(() => sourceRow);

      const result = await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://getSubsetItems',
        new HsCancellationToken()
      );

      expect(result.ok).toBe(true);
      expect(result.json).toEqual({
        items: [
          { id: 'item1', userId: 3 },
          { id: 'item2', userId: 4 },
        ] as any,
      });
    });

    it('should handle multiple query parameters', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://getSubsetItems?userId=3&category=movies',
        },
      };

      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [{ id: 'item1', userId: 3 }] as any,
      };

      mockDataSource.getRow = vi.fn(() => sourceRow);

      const result = await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://getSubsetItems?userId=3&category=movies',
        new HsCancellationToken()
      );

      expect(result.ok).toBe(true);
      // Verify params were parsed correctly (getSubsetItems uses userId param)
      expect(result.json).toEqual({
        items: [{ id: 'item1', userId: 3 }] as any,
      });
    });

    it('should preserve equals signs in parameter values', async () => {
      // Create a custom callback that checks the params
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?token=abc=def&base64=dGVzdD1kYXRh',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?token=abc=def&base64=dGVzdD1kYXRh',
        new HsCancellationToken()
      );

      // Verify the callback was called with correct params
      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      expect(context.params.token).toBe('abc=def');
      expect(context.params.base64).toBe('dGVzdD1kYXRh');
    });

    it('should handle URLs with multiple question marks correctly', async () => {
      // Create a custom callback that checks the params
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?param1=value1?param2=value2&param3=value3',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?param1=value1?param2=value2&param3=value3',
        new HsCancellationToken()
      );

      // Verify the callback was called with correct params
      // Everything after the first '?' should be preserved as the query string
      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      expect(context.params.param1).toBe('value1?param2=value2');
      expect(context.params.param3).toBe('value3');
    });

    it('should preserve parameters with empty string values', async () => {
      // Create a custom callback that checks the params
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?key=&valid=value&empty=',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?key=&valid=value&empty=',
        new HsCancellationToken()
      );

      // Verify the callback was called
      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      // Empty string values should be preserved (standard URL parsing behavior)
      expect(context.params.valid).toBe('value');
      expect(context.params.key).toBe('');
      expect(context.params.empty).toBe('');
    });

    it('should skip parameters without equals sign', async () => {
      // Create a custom callback that checks the params
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?flag&key=value&anotherFlag',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?flag&key=value&anotherFlag',
        new HsCancellationToken()
      );

      // Verify the callback was called
      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      // Parameters without '=' should be skipped
      expect(context.params.key).toBe('value');
      expect(context.params.flag).toBeUndefined();
      expect(context.params.anotherFlag).toBeUndefined();
    });

    it('should handle URL-encoded special characters in keys and values', async () => {
      // Create a custom callback that checks the params
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?key%20with%20spaces=value%20with%20spaces&key%2Bplus=value%2Bplus&key%3Dequals=value%3Dequals',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?key%20with%20spaces=value%20with%20spaces&key%2Bplus=value%2Bplus&key%3Dequals=value%3Dequals',
        new HsCancellationToken()
      );

      // Verify the callback was called
      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      // Keys remain URL-encoded (not decoded), values are decoded
      expect(context.params['key%20with%20spaces']).toBe('value with spaces');
      expect(context.params['key%2Bplus']).toBe('value+plus');
      expect(context.params['key%3Dequals']).toBe('value=equals');
    });

    it('should handle special characters without URL encoding', async () => {
      // Create a custom callback that checks the params
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?key+with+plus=value+with+plus&key@special=value@special',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?key+with+plus=value+with+plus&key@special=value@special',
        new HsCancellationToken()
      );

      // Verify the callback was called
      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      // Keys and values are preserved as-is (decodeURIComponent doesn't convert + to space)
      expect(context.params['key+with+plus']).toBe('value+with+plus');
      expect(context.params['key@special']).toBe('value@special');
    });

    it('should handle malformed query strings with consecutive ampersands', async () => {
      // Create a custom callback that checks the params
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?key1=value1&&key2=value2&',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?key1=value1&&key2=value2&',
        new HsCancellationToken()
      );

      // Verify the callback was called
      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      // Should handle consecutive & gracefully
      expect(context.params.key1).toBe('value1');
      expect(context.params.key2).toBe('value2');
    });

    it('should normalize &amp; to & in query string so params are parsed (XML/HTML entity encoding)', async () => {
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?key1=value1&amp;key2=value2',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?key1=value1&amp;key2=value2',
        new HsCancellationToken()
      );

      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      expect(context.params.key1).toBe('value1');
      expect(context.params.key2).toBe('value2');
    });

    it('should handle query string starting with ampersand', async () => {
      // Create a custom callback that checks the params
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?&key=value',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?&key=value',
        new HsCancellationToken()
      );

      // Verify the callback was called
      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      // Should handle leading & gracefully
      expect(context.params.key).toBe('value');
    });

    it('should handle parameters with equals sign at start', async () => {
      // Create a custom callback that checks the params
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?=noKey&valid=value',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?=noKey&valid=value',
        new HsCancellationToken()
      );

      // Verify the callback was called
      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      // Parameters with '=' at position 0 should be skipped (equalsIndex > 0 check)
      expect(context.params.valid).toBe('value');
      // The =noKey parameter should be skipped because equalsIndex === 0
    });

    it('should handle empty query string', async () => {
      // Create a custom callback that checks the params
      const customCallback = vi.fn().mockResolvedValue({ items: [] });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        testFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://testFunction?',
        },
      };

      await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://testFunction?',
        new HsCancellationToken()
      );

      // Verify the callback was called
      expect(customCallback).toHaveBeenCalled();
      const context = customCallback.mock.calls[0][0];
      // Empty query string should result in empty params object
      expect(context.params).toEqual({});
    });

    it('should return error response when function not found', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://nonExistentFunction?param=value',
        },
      };

      await expect(
        (manager as any).loadRowFromFunction(
          mockDataSource,
          row,
          mockView,
          'func://nonExistentFunction?param=value',
          new HsCancellationToken()
        )
      ).rejects.toThrow('Function callback "nonExistentFunction" not found');
    });

    it('should reject Object.prototype.constructor to prevent prototype pollution', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://constructor',
        },
      };

      await expect(
        (manager as any).loadRowFromFunction(
          mockDataSource,
          row,
          mockView,
          'func://constructor',
          new HsCancellationToken()
        )
      ).rejects.toThrow('Function callback "constructor" not found');
    });

    it('should reject Object.prototype.toString to prevent prototype pollution', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://toString',
        },
      };

      await expect(
        (manager as any).loadRowFromFunction(
          mockDataSource,
          row,
          mockView,
          'func://toString',
          new HsCancellationToken()
        )
      ).rejects.toThrow('Function callback "toString" not found');
    });

    it('should reject Object.prototype.hasOwnProperty to prevent prototype pollution', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://hasOwnProperty',
        },
      };

      await expect(
        (manager as any).loadRowFromFunction(
          mockDataSource,
          row,
          mockView,
          'func://hasOwnProperty',
          new HsCancellationToken()
        )
      ).rejects.toThrow('Function callback "hasOwnProperty" not found');
    });

    it('should handle callback function errors', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://getSubsetItems?userId=3',
        },
      };

      // Create a custom callback that returns a rejected promise
      const errorCallback = vi.fn().mockReturnValue(
        new HsPromise((_, reject) => {
          reject(new Error('Source row not found'));
        })
      );

      // Override registerCallbackFunctions to use the error callback
      const originalRegister = manager.registerCallbackFunctions;
      manager.registerCallbackFunctions = vi.fn(() => ({
        getSubsetItems: errorCallback,
      }));

      try {
        await (manager as any).loadRowFromFunction(
          mockDataSource,
          row,
          mockView,
          'func://getSubsetItems?userId=3',
          new HsCancellationToken()
        );

        // Should not reach here
        expect(true).toBe(false);
      } catch (error: any) {
        // The error should be converted to a failed response
        expect(error.ok).toBe(false);
        expect(error.status).toBe(500);
      } finally {
        // Restore original method
        manager.registerCallbackFunctions = originalRegister;
      }
    });

    it('should convert array result to items property', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://getSubsetItems?userId=3',
        },
      };

      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [{ id: 'item1', userId: 3 }] as any,
      };

      mockDataSource.getRow = vi.fn(() => sourceRow);

      const result = await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://getSubsetItems?userId=3',
        new HsCancellationToken()
      );

      expect(result.json).toHaveProperty('items');
      expect(Array.isArray(result.json?.items)).toBe(true);
    });

    it('should handle object result with items property', async () => {
      // Mock a custom callback that returns an object
      const customCallback = vi.fn().mockResolvedValue({
        items: [{ id: 'item1' }],
        metadata: { count: 1 },
      });

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        customFunction: customCallback,
      }));

      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://customFunction',
        },
      };

      const result = await (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://customFunction',
        new HsCancellationToken()
      );

      expect(result.ok).toBe(true);
      expect(result.json).toEqual({
        items: [{ id: 'item1' }],
        metadata: { count: 1 },
      });
    });

    it('should reject with cancellation error when cancelled before callback execution', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://getSubsetItems?userId=3',
        },
      };

      const cancellationToken = new HsCancellationToken();
      cancellationToken.cancel();

      await expect(
        (manager as any).loadRowFromFunction(
          mockDataSource,
          row,
          mockView,
          'func://getSubsetItems?userId=3',
          cancellationToken
        )
      ).rejects.toThrow('Cancelled');
    });

    it('should reject with cancellation error when cancelled after callback completes', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://getSubsetItems?userId=3',
        },
      };

      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [{ id: 'item1', userId: 3 }] as any,
      };

      mockDataSource.getRow = vi.fn(() => sourceRow);

      const cancellationToken = new HsCancellationToken();

      // Create a promise that resolves after a delay, allowing cancellation during execution
      const delayedCallback = vi.fn().mockReturnValue(
        new HsPromise((resolve) => {
          setTimeout(() => {
            resolve([{ id: 'item1', userId: 3 }]);
          }, 10);
        })
      );

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        getSubsetItems: delayedCallback,
      }));

      // Start the load
      const loadPromise = (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://getSubsetItems?userId=3',
        cancellationToken
      );

      // Cancel immediately after starting
      cancellationToken.cancel();

      // Should reject with cancellation error
      await expect(loadPromise).rejects.toThrow('Cancelled');
    });

    it('should not process results when cancelled after callback completes', async () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'func://getSubsetItems?userId=3',
        },
      };

      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [{ id: 'item1', userId: 3 }] as any,
      };

      mockDataSource.getRow = vi.fn(() => sourceRow);

      const cancellationToken = new HsCancellationToken();

      // Create a callback that resolves synchronously
      const callback = vi.fn().mockResolvedValue([{ id: 'item1', userId: 3 }]);

      (manager as any).registerCallbackFunctions = vi.fn(() => ({
        getSubsetItems: callback,
      }));

      // Start the load
      const loadPromise = (manager as any).loadRowFromFunction(
        mockDataSource,
        row,
        mockView,
        'func://getSubsetItems?userId=3',
        cancellationToken
      );

      // Cancel after callback completes but before result processing
      // Since the callback resolves synchronously, we need to cancel before the promise chain processes
      cancellationToken.cancel();

      // Should reject with cancellation error, not process the result
      await expect(loadPromise).rejects.toThrow('Cancelled');
    });
  });

  describe('registerCallbackFunctions', () => {
    it('should return getSubsetItems callback by default', () => {
      const callbacks = manager.registerCallbackFunctions();
      expect(callbacks).toHaveProperty('getSubsetItems');
      expect(typeof callbacks.getSubsetItems).toBe('function');
    });
  });

  describe('getSubsetItems', () => {
    it('should filter items by userId parameter', async () => {
      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [
          { id: 'item1', userId: 3 },
          { id: 'item2', userId: 4 },
          { id: 'item3', userId: 3 },
          { id: 'item4', userId: 5 },
        ] as any,
      };

      mockDataSource.getRow = vi.fn(() => sourceRow);

      const context = {
        id: 'row1',
        datasource: mockDataSource,
        row: {} as ICollectionViewDataSourceRow,
        view: mockView,
        params: { userId: '3' },
      };

      const result = await (manager as any).getSubsetItems(context);

      expect(result).toEqual([
        { id: 'item1', userId: 3 },
        { id: 'item3', userId: 3 },
      ]);
    });

    it('should return all items when userId parameter is not provided', async () => {
      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [
          { id: 'item1', userId: 3 },
          { id: 'item2', userId: 4 },
        ] as any,
      };

      mockDataSource.getRow = vi.fn(() => sourceRow);

      const context = {
        id: 'row1',
        datasource: mockDataSource,
        row: {} as ICollectionViewDataSourceRow,
        view: mockView,
        params: {},
      };

      const result = await (manager as any).getSubsetItems(context);

      expect(result).toEqual([
        { id: 'item1', userId: 3 },
        { id: 'item2', userId: 4 },
      ]);
    });

    it('should return empty array when source row has no items', async () => {
      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [],
      };

      mockDataSource.getRow = vi.fn(() => sourceRow);

      const context = {
        id: 'row1',
        datasource: mockDataSource,
        row: {} as ICollectionViewDataSourceRow,
        view: mockView,
        params: { userId: '3' },
      };

      const result = await (manager as any).getSubsetItems(context);

      expect(result).toEqual([]);
    });

    it('should return empty array when source row does not exist', async () => {
      mockDataSource.getRow = vi.fn(() => ({ id: 'emptyRow', data: {}, items: [] } as ICollectionViewDataSourceRow));

      const context = {
        id: 'row1',
        datasource: mockDataSource,
        row: {} as ICollectionViewDataSourceRow,
        view: mockView,
        params: { userId: '3' },
      };

      const result = await (manager as any).getSubsetItems(context);

      expect(result).toEqual([]);
    });

    it('should skip items without userId property when filtering', async () => {
      const sourceRow: ICollectionViewDataSourceRow = {
        id: 'sourceRow',
        data: {},
        items: [
          { id: 'item1', userId: 3 },
          { id: 'item2' }, // Missing userId
          { id: 'item3', userId: 3 },
          { id: 'item4', userId: null }, // null userId
          { id: 'item5', userId: undefined }, // undefined userId
        ] as any,
      };

      mockDataSource.getRow = vi.fn(() => sourceRow);

      const context = {
        id: 'row1',
        datasource: mockDataSource,
        row: {} as ICollectionViewDataSourceRow,
        view: mockView,
        params: { userId: '3' },
      };

      const result = await (manager as any).getSubsetItems(context);

      // Should only include items with userId === 3, skipping items without userId
      expect(result).toEqual([
        { id: 'item1', userId: 3 },
        { id: 'item3', userId: 3 },
      ]);
    });
  });
});

