import { IRowCallbackMap, IRowCallbacksProvider, ICollectionViewDataSourceRow, RowCallbackHandler, RowCallbackType, VariableWidthRowCallbackHandler, RowCallbackEntry } from './CollectionViewAPI';


/**
 * RowCallbacksProvider manages row callbacks.
 *
 * @remarks
 * - Provides registration and retrieval of row callbacks.
 * - Resolves callback names from row data to handler functions.
 * - Supports onMount, onContentReady, and onContentChange callbacks for rows.
 */
export class RowCallbacksProvider implements IRowCallbacksProvider {
  /** Registry for callback types and names mapped to handler functions. */
  private callbackRegistry: {
    [type in RowCallbackType]?: {
      [name: string]: RowCallbackHandler | VariableWidthRowCallbackHandler
    }
  } = {};

  /**
   * Registers a callback handler for a specific row callback type and name.
   * @param type - The type of the row callback event.
   * @param name - The name of the callback handler.
   * @param handler - The callback handler function.
   */
  registerRowCallback(callbackType: RowCallbackType, name: string, handler: RowCallbackHandler): void {
    if (!this.callbackRegistry[callbackType]) {
      this.callbackRegistry[callbackType] = {};
    }
    const registry = this.callbackRegistry[callbackType];
    if (registry) {
      registry[name] = handler;
    }
  }

  /**
   * Gets callbacks for a row data source.
   * Resolves callback names from the row's callbacks property to actual handler functions.
   * @param rowData - The data source row containing callbacks.
   * @returns The callbacks map or undefined if no callbacks are defined.
   */
  getCallbacksForRow(rowData: ICollectionViewDataSourceRow): IRowCallbackMap | undefined {
    // Get callbacks from the row data
    const callbacks = rowData.callbacks;
    if (!callbacks) {
      console.debug(`Row ${rowData.id} has no callbacks defined`);
      return undefined;
    }

    const resolvedCallbacks: IRowCallbackMap = {};

    // Handle array callbacks (OnMount and OnContentReady)
    const arrayCallbackTypes: [RowCallbackType, 'onMount' | 'onContentReady'][] = [
      [RowCallbackType.OnMount, 'onMount'],
      [RowCallbackType.OnContentReady, 'onContentReady'],
    ];

    for (const [callbackType, callbackKey] of arrayCallbackTypes) {
      const entries = callbacks[callbackType] as RowCallbackEntry[] | undefined;
      if (entries && Array.isArray(entries) && entries.length > 0) {
        const handlers = entries.map(entry => {
          if (typeof entry === 'string') {
            const handler = this.callbackRegistry[callbackType]?.[entry];
            if (!handler) {
              console.error(`Row callback ${entry} for type ${callbackType} not registered`);
              return () => { }; // No-op fallback
            }
            return handler as RowCallbackHandler;
          } else {
            return hs_resolveAsyncFunctionPointer(entry) as RowCallbackHandler;
          }
        });
        resolvedCallbacks[callbackKey] = handlers;
      }
    }

    // Handle OnVariableWidthContentReady as a single callback
    const variableWidthEntry = callbacks[RowCallbackType.OnVariableWidthContentReady];
    if (variableWidthEntry) {
      if (typeof variableWidthEntry === 'string') {
        const handler = this.callbackRegistry[RowCallbackType.OnVariableWidthContentReady]?.[variableWidthEntry];
        if (handler) {
          resolvedCallbacks.onVariableWidthContentReady = handler as VariableWidthRowCallbackHandler;
        } else {
          console.error(`Row callback ${variableWidthEntry} for type ${RowCallbackType.OnVariableWidthContentReady} not registered`);
        }
      } else {
        resolvedCallbacks.onVariableWidthContentReady = hs_resolveAsyncFunctionPointer(variableWidthEntry) as VariableWidthRowCallbackHandler;
      }
    }

    // Return callbacks if at least one type has handlers
    if (!resolvedCallbacks.onMount && !resolvedCallbacks.onContentReady && !resolvedCallbacks.onVariableWidthContentReady) {
      console.debug(`Row ${rowData.id} has no callbacks defined`);
      return undefined;
    }

    return resolvedCallbacks;
  }
}
