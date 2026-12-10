/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest';
import { RowCallbacksProvider } from './RowCallbacksProvider';
import { RowCallbackType, ICollectionViewDataSourceRow, IBaseCollectionViewRow, VariableWidthRowCallbackHandler } from './CollectionViewAPI';

declare global {
  function hs_resolveAsyncFunctionPointer<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>): T;
}
global.hs_resolveAsyncFunctionPointer = vi.fn((ptr: any) => {
  return typeof ptr === 'function' ? ptr : () => { };
}) as typeof globalThis.hs_resolveAsyncFunctionPointer;

describe('RowCallbacksProvider', () => {
  let provider: RowCallbacksProvider;
  let mockRow: IBaseCollectionViewRow;
  let consoleDebugSpy: any;
  let consoleErrorSpy: any;

  beforeEach(() => {
    provider = new RowCallbacksProvider();
    mockRow = {
      id: 'test-row',
    } as IBaseCollectionViewRow;

    // Mock console methods
    consoleDebugSpy = vi.spyOn(console, 'debug').mockImplementation(() => { });
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

    vi.spyOn(global, 'hs_resolveAsyncFunctionPointer').mockImplementation(<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>) => {
      return (typeof ptr === 'function' ? ptr : () => { }) as T;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('registerRowCallback', () => {
    it('should register a callback handler for a specific type and name', () => {
      const handler = vi.fn();
      provider.registerRowCallback(RowCallbackType.OnMount, 'testHandler', handler);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['testHandler'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onMount).toBeDefined();
      expect(callbacks?.onMount?.length).toBe(1);
      expect(callbacks?.onMount?.[0]).toBe(handler);
    });

    it('should register multiple handlers for the same callback type', () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      provider.registerRowCallback(RowCallbackType.OnMount, 'handler1', handler1);
      provider.registerRowCallback(RowCallbackType.OnMount, 'handler2', handler2);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['handler1', 'handler2'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks?.onMount?.length).toBe(2);
      expect(callbacks?.onMount?.[0]).toBe(handler1);
      expect(callbacks?.onMount?.[1]).toBe(handler2);
    });

    it('should overwrite existing handler when registering with same name', () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      provider.registerRowCallback(RowCallbackType.OnMount, 'testHandler', handler1);
      provider.registerRowCallback(RowCallbackType.OnMount, 'testHandler', handler2);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['testHandler'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks?.onMount?.length).toBe(1);
      expect(callbacks?.onMount?.[0]).toBe(handler2);
      expect(callbacks?.onMount?.[0]).not.toBe(handler1);
    });
  });

  describe('getCallbacksForRow', () => {
    it('should return undefined when row has no callbacks property', () => {
      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeUndefined();
      expect(consoleDebugSpy).toHaveBeenCalledWith('Row row1 has no callbacks defined');
    });

    it('should return undefined when row has callbacks but no supported callbacks', () => {
      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {},
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeUndefined();
      expect(consoleDebugSpy).toHaveBeenCalledWith('Row row1 has no callbacks defined');
    });

    it('should return undefined when row has onMount array but it is empty', () => {
      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: [],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeUndefined();
      expect(consoleDebugSpy).toHaveBeenCalledWith('Row row1 has no callbacks defined');
    });

    it('should return callbacks map when handlers are registered', () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      provider.registerRowCallback(RowCallbackType.OnMount, 'handler1', handler1);
      provider.registerRowCallback(RowCallbackType.OnMount, 'handler2', handler2);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['handler1', 'handler2'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onMount).toBeDefined();
      expect(callbacks?.onMount?.length).toBe(2);
      expect(callbacks?.onMount?.[0]).toBe(handler1);
      expect(callbacks?.onMount?.[1]).toBe(handler2);
    });

    it('should return no-op handler when callback name is not registered', () => {
      const handler1 = vi.fn();
      provider.registerRowCallback(RowCallbackType.OnMount, 'handler1', handler1);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['handler1', 'unregisteredHandler'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onMount?.length).toBe(2);
      expect(callbacks?.onMount?.[0]).toBe(handler1);
      expect(callbacks?.onMount?.[1]).toBeDefined();
      expect(typeof callbacks?.onMount?.[1]).toBe('function');

      // Verify no-op handler doesn't throw
      expect(() => {
        callbacks?.onMount?.[1]?.(mockRow, rowData);
      }).not.toThrow();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Row callback unregisteredHandler for type onMount not registered'
      );
    });

    it('should return no-op handler and log error when callback name is unregistered and registry is empty', () => {
      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['unregisteredHandler'],
        },
      };

      // No handlers registered — string entry still produces a no-op callback
      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onMount).toHaveLength(1);
      expect(typeof callbacks?.onMount?.[0]).toBe('function');
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Row callback unregisteredHandler for type onMount not registered'
      );
    });

    it('should handle multiple callback names with some registered and some not', () => {
      const handler1 = vi.fn();
      const handler3 = vi.fn();

      provider.registerRowCallback(RowCallbackType.OnMount, 'handler1', handler1);
      provider.registerRowCallback(RowCallbackType.OnMount, 'handler3', handler3);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['handler1', 'unregisteredHandler2', 'handler3'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onMount?.length).toBe(3);
      expect(callbacks?.onMount?.[0]).toBe(handler1);
      expect(typeof callbacks?.onMount?.[1]).toBe('function'); // no-op
      expect(callbacks?.onMount?.[2]).toBe(handler3);

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Row callback unregisteredHandler2 for type onMount not registered'
      );
    });

    it('should preserve handler order from callback names array', () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();
      const handler3 = vi.fn();

      provider.registerRowCallback(RowCallbackType.OnMount, 'handler1', handler1);
      provider.registerRowCallback(RowCallbackType.OnMount, 'handler2', handler2);
      provider.registerRowCallback(RowCallbackType.OnMount, 'handler3', handler3);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['handler3', 'handler1', 'handler2'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks?.onMount?.length).toBe(3);
      expect(callbacks?.onMount?.[0]).toBe(handler3);
      expect(callbacks?.onMount?.[1]).toBe(handler1);
      expect(callbacks?.onMount?.[2]).toBe(handler2);
    });

    it('should only return onMount callbacks even if other types exist in registry', () => {
      const handler1 = vi.fn();
      provider.registerRowCallback(RowCallbackType.OnMount, 'handler1', handler1);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['handler1'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onMount).toBeDefined();
      expect(Object.keys(callbacks || {}).length).toBe(1);
      expect(callbacks?.onMount?.length).toBe(1);
    });

    it('should register and return OnContentReady callbacks', () => {
      const handler = vi.fn();
      provider.registerRowCallback(RowCallbackType.OnContentReady, 'contentReadyHandler', handler);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onContentReady: ['contentReadyHandler'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onContentReady).toBeDefined();
      expect(callbacks?.onContentReady?.length).toBe(1);
      expect(callbacks?.onContentReady?.[0]).toBe(handler);
    });

    it('should return both onMount and onContentReady callbacks when both are present', () => {
      const mountHandler = vi.fn();
      const contentReadyHandler = vi.fn();

      provider.registerRowCallback(RowCallbackType.OnMount, 'mountHandler', mountHandler);
      provider.registerRowCallback(RowCallbackType.OnContentReady, 'contentReadyHandler', contentReadyHandler);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['mountHandler'],
          onContentReady: ['contentReadyHandler'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onMount).toBeDefined();
      expect(callbacks?.onContentReady).toBeDefined();
      expect(callbacks?.onMount?.length).toBe(1);
      expect(callbacks?.onContentReady?.length).toBe(1);
      expect(callbacks?.onMount?.[0]).toBe(mountHandler);
      expect(callbacks?.onContentReady?.[0]).toBe(contentReadyHandler);
    });

    it('should return callbacks when only onContentReady is present', () => {
      const handler = vi.fn();
      provider.registerRowCallback(RowCallbackType.OnContentReady, 'contentReadyHandler', handler);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onContentReady: ['contentReadyHandler'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onContentReady).toBeDefined();
      expect(callbacks?.onMount).toBeUndefined();
    });

    it('should handle multiple OnContentReady handlers', () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      provider.registerRowCallback(RowCallbackType.OnContentReady, 'handler1', handler1);
      provider.registerRowCallback(RowCallbackType.OnContentReady, 'handler2', handler2);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onContentReady: ['handler1', 'handler2'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks?.onContentReady?.length).toBe(2);
      expect(callbacks?.onContentReady?.[0]).toBe(handler1);
      expect(callbacks?.onContentReady?.[1]).toBe(handler2);
    });

    it('should return no-op handler when OnContentReady callback name is not registered', () => {
      const handler1 = vi.fn();
      provider.registerRowCallback(RowCallbackType.OnContentReady, 'handler1', handler1);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onContentReady: ['handler1', 'unregisteredHandler'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onContentReady?.length).toBe(2);
      expect(callbacks?.onContentReady?.[0]).toBe(handler1);
      expect(typeof callbacks?.onContentReady?.[1]).toBe('function');

      // Verify no-op handler doesn't throw
      expect(() => {
        callbacks?.onContentReady?.[1]?.(mockRow, rowData);
      }).not.toThrow();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Row callback unregisteredHandler for type onContentReady not registered'
      );
    });

    it('should register and return OnVariableWidthContentReady as a single callback', () => {
      const handler: VariableWidthRowCallbackHandler = vi.fn().mockReturnValue({
        widths: [100, 200, 300],
        positions: [0, 110, 320],
      });

      // Register using registerRowCallback (it accepts RowCallbackHandler, but we'll cast it)
      provider.registerRowCallback(RowCallbackType.OnVariableWidthContentReady, 'variableWidthHandler', handler as any);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onVariableWidthContentReady: 'variableWidthHandler',
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onVariableWidthContentReady).toBeDefined();
      expect(typeof callbacks?.onVariableWidthContentReady).toBe('function');
      expect(Array.isArray(callbacks?.onVariableWidthContentReady)).toBe(false);
      expect(callbacks?.onVariableWidthContentReady).toBe(handler);
    });

    it('should return undefined when OnVariableWidthContentReady callback name is not registered', () => {
      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onVariableWidthContentReady: 'unregisteredHandler',
        },
      };

      // No handlers registered, so registry doesn't exist
      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeUndefined();
      expect(consoleDebugSpy).toHaveBeenCalledWith('Row row1 has no callbacks defined');
    });

    it('should return error when OnVariableWidthContentReady callback name is registered but handler not found', () => {
      const handler: VariableWidthRowCallbackHandler = vi.fn().mockReturnValue({
        widths: [100],
        positions: [0],
      });

      provider.registerRowCallback(RowCallbackType.OnVariableWidthContentReady, 'registeredHandler', handler as any);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onVariableWidthContentReady: 'unregisteredHandler',
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeUndefined();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Row callback unregisteredHandler for type onVariableWidthContentReady not registered'
      );
    });

    it('should return callbacks when only OnVariableWidthContentReady is present', () => {
      const handler: VariableWidthRowCallbackHandler = vi.fn().mockReturnValue({
        widths: [100, 200],
        positions: [0, 110],
      });

      provider.registerRowCallback(RowCallbackType.OnVariableWidthContentReady, 'variableWidthHandler', handler as any);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onVariableWidthContentReady: 'variableWidthHandler',
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onVariableWidthContentReady).toBeDefined();
      expect(callbacks?.onMount).toBeUndefined();
      expect(callbacks?.onContentReady).toBeUndefined();
    });

    it('should return all three callback types when all are present', () => {
      const mountHandler = vi.fn();
      const contentReadyHandler = vi.fn();
      const variableWidthHandler: VariableWidthRowCallbackHandler = vi.fn().mockReturnValue({
        widths: [100, 200, 300],
        positions: [0, 110, 320],
      });

      provider.registerRowCallback(RowCallbackType.OnMount, 'mountHandler', mountHandler);
      provider.registerRowCallback(RowCallbackType.OnContentReady, 'contentReadyHandler', contentReadyHandler);
      provider.registerRowCallback(RowCallbackType.OnVariableWidthContentReady, 'variableWidthHandler', variableWidthHandler as any);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['mountHandler'],
          onContentReady: ['contentReadyHandler'],
          onVariableWidthContentReady: 'variableWidthHandler',
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onMount).toBeDefined();
      expect(callbacks?.onContentReady).toBeDefined();
      expect(callbacks?.onVariableWidthContentReady).toBeDefined();
      expect(callbacks?.onMount?.length).toBe(1);
      expect(callbacks?.onContentReady?.length).toBe(1);
      expect(typeof callbacks?.onVariableWidthContentReady).toBe('function');
      expect(Array.isArray(callbacks?.onVariableWidthContentReady)).toBe(false);
      expect(callbacks?.onMount?.[0]).toBe(mountHandler);
      expect(callbacks?.onContentReady?.[0]).toBe(contentReadyHandler);
      expect(callbacks?.onVariableWidthContentReady).toBe(variableWidthHandler);
    });

    it('should resolve OnVariableWidthContentReady via AFP when it is not a string', () => {
      // When an invalid type (like an array) is passed via as any, the AFP resolver is called.
      // The mock returns a no-op for non-functions, so the handler is set to a no-op.
      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onVariableWidthContentReady: ['variableWidthHandler'] as any, // Wrong type passed via as any
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      // hs_resolveAsyncFunctionPointer is called; mock returns no-op for array input
      expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalled();
      expect(callbacks).toBeDefined();
      expect(typeof callbacks?.onVariableWidthContentReady).toBe('function');
    });
  });

  describe('AsyncFunctionPointer entries', () => {
    it('should resolve AFP onMount entry directly', () => {
      const handler = vi.fn();

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: [handler as any],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(handler);
      expect(callbacks?.onMount).toHaveLength(1);
      expect(callbacks?.onMount?.[0]).toBe(handler);
    });

    it('should handle mixed string and AFP entries in onMount', () => {
      const stringHandler = vi.fn();
      const afpHandler = vi.fn();
      provider.registerRowCallback(RowCallbackType.OnMount, 'stringHandler', stringHandler);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['stringHandler', afpHandler as any],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks?.onMount).toHaveLength(2);
      expect(callbacks?.onMount?.[0]).toBe(stringHandler);
      expect(callbacks?.onMount?.[1]).toBe(afpHandler);
    });

    it('should resolve AFP onContentReady entry directly', () => {
      const handler = vi.fn();

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onContentReady: [handler as any],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(handler);
      expect(callbacks?.onContentReady?.[0]).toBe(handler);
    });

    it('should resolve AFP onVariableWidthContentReady entry directly', () => {
      const handler: VariableWidthRowCallbackHandler = vi.fn().mockReturnValue({ widths: [100], positions: [0] });

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onVariableWidthContentReady: handler as any,
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(handler);
      expect(callbacks?.onVariableWidthContentReady).toBe(handler);
    });

    it('should invoke AFP onMount handler with correct args', () => {
      const handler = vi.fn();

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: { onMount: [handler as any] },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      callbacks?.onMount?.[0]?.(mockRow, rowData);
      expect(handler).toHaveBeenCalledWith(mockRow, rowData);
    });
  });

  describe('integration', () => {
    it('should allow handlers to be invoked with correct parameters', () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      provider.registerRowCallback(RowCallbackType.OnMount, 'handler1', handler1);
      provider.registerRowCallback(RowCallbackType.OnMount, 'handler2', handler2);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['handler1', 'handler2'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();

      // Invoke handlers
      callbacks?.onMount?.forEach((handler) => {
        handler(mockRow, rowData);
      });

      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler1).toHaveBeenCalledWith(mockRow, rowData);
      expect(handler2).toHaveBeenCalledTimes(1);
      expect(handler2).toHaveBeenCalledWith(mockRow, rowData);
    });

    it('should handle complex row data with callbacks', () => {
      const handler = vi.fn();
      provider.registerRowCallback(RowCallbackType.OnMount, 'complexHandler', handler);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'complex-row',
        data: {},
        items: [],
        callbacks: {
          onMount: ['complexHandler'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onMount?.length).toBe(1);

      callbacks?.onMount?.[0]?.(mockRow, rowData);
      expect(handler).toHaveBeenCalledWith(mockRow, rowData);
    });

    it('should allow OnContentReady handlers to be invoked with correct parameters', () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      provider.registerRowCallback(RowCallbackType.OnContentReady, 'handler1', handler1);
      provider.registerRowCallback(RowCallbackType.OnContentReady, 'handler2', handler2);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onContentReady: ['handler1', 'handler2'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();

      // Invoke handlers
      callbacks?.onContentReady?.forEach((handler) => {
        handler(mockRow, rowData);
      });

      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler1).toHaveBeenCalledWith(mockRow, rowData);
      expect(handler2).toHaveBeenCalledTimes(1);
      expect(handler2).toHaveBeenCalledWith(mockRow, rowData);
    });

    it('should handle row data with both onMount and onContentReady callbacks', () => {
      const mountHandler = vi.fn();
      const contentReadyHandler = vi.fn();

      provider.registerRowCallback(RowCallbackType.OnMount, 'mountHandler', mountHandler);
      provider.registerRowCallback(RowCallbackType.OnContentReady, 'contentReadyHandler', contentReadyHandler);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['mountHandler'],
          onContentReady: ['contentReadyHandler'],
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();
      expect(callbacks?.onMount?.length).toBe(1);
      expect(callbacks?.onContentReady?.length).toBe(1);

      // Invoke both types of handlers
      callbacks?.onMount?.[0]?.(mockRow, rowData);
      callbacks?.onContentReady?.[0]?.(mockRow, rowData);

      expect(mountHandler).toHaveBeenCalledWith(mockRow, rowData);
      expect(contentReadyHandler).toHaveBeenCalledWith(mockRow, rowData);
    });

    it('should allow OnVariableWidthContentReady handler to be invoked with correct parameters', () => {
      const handler: VariableWidthRowCallbackHandler = vi.fn().mockReturnValue({
        widths: [100, 200],
        positions: [0, 110],
      });

      provider.registerRowCallback(RowCallbackType.OnVariableWidthContentReady, 'variableWidthHandler', handler as any);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onVariableWidthContentReady: 'variableWidthHandler',
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();

      // Invoke handler
      const result = callbacks?.onVariableWidthContentReady?.(mockRow, rowData);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(mockRow, rowData);
      expect(result).toEqual({
        widths: [100, 200],
        positions: [0, 110],
      });
    });

    it('should handle row data with all three callback types', () => {
      const mountHandler = vi.fn();
      const contentReadyHandler = vi.fn();
      const variableWidthHandler: VariableWidthRowCallbackHandler = vi.fn().mockReturnValue({
        widths: [100, 200, 300],
        positions: [0, 110, 320],
      });

      provider.registerRowCallback(RowCallbackType.OnMount, 'mountHandler', mountHandler);
      provider.registerRowCallback(RowCallbackType.OnContentReady, 'contentReadyHandler', contentReadyHandler);
      provider.registerRowCallback(RowCallbackType.OnVariableWidthContentReady, 'variableWidthHandler', variableWidthHandler as any);

      const rowData: ICollectionViewDataSourceRow = {
        id: 'row1',
        data: {},
        items: [],
        callbacks: {
          onMount: ['mountHandler'],
          onContentReady: ['contentReadyHandler'],
          onVariableWidthContentReady: 'variableWidthHandler',
        },
      };

      const callbacks = provider.getCallbacksForRow(rowData);
      expect(callbacks).toBeDefined();

      // Invoke all types of handlers
      callbacks?.onMount?.[0]?.(mockRow, rowData);
      callbacks?.onContentReady?.[0]?.(mockRow, rowData);
      const result = callbacks?.onVariableWidthContentReady?.(mockRow, rowData);

      expect(mountHandler).toHaveBeenCalledWith(mockRow, rowData);
      expect(contentReadyHandler).toHaveBeenCalledWith(mockRow, rowData);
      expect(variableWidthHandler).toHaveBeenCalledWith(mockRow, rowData);
      expect(result).toEqual({
        widths: [100, 200, 300],
        positions: [0, 110, 320],
      });
    });
  });
});
