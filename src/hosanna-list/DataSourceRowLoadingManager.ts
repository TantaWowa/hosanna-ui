import { HttpMethod } from '@hs-src/hosanna-ui/async/http-commands-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { IHsFetchResponse, HsCancellationToken } from '@hs-src/hosanna-bridge-core/api';
import { Http } from '@hs-generated-async/AsyncManagerCommands';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { ICollectionViewDataSourceRow, RowState, DataSourceItemState, CollectionViewDataSourceType } from './CollectionViewAPI';
import { substituteParams, resolveParamsRecursive } from './CollectionViewParamResolver';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';


export interface IDataSourceContext {
  id: string;
  datasource: CollectionViewDataSource;
  row: ICollectionViewDataSourceRow;
  view: BaseView<ViewState>;
  params: JsonData;
}

/**
 * Abstract base class for managing row loading in collection views.
 * Provides methods to request, cancel, and track row loads.
 */
export class DataSourceRowLoadingManager {
  /** Map tracking pending load promises by row ID */
  private pendingLoads = new Map<string, boolean>();
  /** Map tracking cancellation tokens by row ID */
  private cancellationTokens = new Map<string, HsCancellationToken>();

  /**
   * Requests a load for a specific row.
   * Prevents duplicate loads and tracks loading state.
   * @param datasource - The data source containing the row
   * @param row - The row to load
   * @param onSuccess - Optional callback called when load succeeds, receives datasource and row
   * @param onFailure - Optional callback called when load fails, receives datasource and row
   */
  requestRowLoad(
    dataSource: CollectionViewDataSource,
    row: ICollectionViewDataSourceRow,
    view: BaseView<ViewState>,
    rowIndex: number,
  ): void {
    console.debug(`Requesting row load for row: ${row.id}, starting...`);

    // Prevent duplicate loads - set immediately so a second call in same tick (e.g. from second onEnterScreen) sees the flag
    if (this.pendingLoads.has(row.id)) {
      console.debug(`Row ${row.id} is already being loaded, skipping...`);
      return;
    }
    this.pendingLoads.set(row.id, true);

    // Create cancellation token for this load
    const cancellationToken = new HsCancellationToken();
    this.cancellationTokens.set(row.id, cancellationToken);

    // Ensure dataSourceState exists (legacy rows with remoteItemsUrl only may have it undefined via appendRows fallback)
    if (!row.dataSourceState) {
      row.dataSourceState = {
        itemState: DataSourceItemState.Loading,
        itemCount: 0,
        loadedCount: 0,
        hasMore: true,
        failCount: 0,
        lastUpdateTime: HsDate.now(),
      };
    } else {
      row.dataSourceState.lastUpdateTime = HsDate.now();
    }
    row.dataSourceState.itemState = DataSourceItemState.Loading;

    // Set row state to Loading
    if (row.state !== undefined) {
      row.state = RowState.Loading;
    }


    // Handle completion/failure
    this.loadRow(dataSource, row, view, cancellationToken)
      .then((response: IHsFetchResponse) => {
        console.debug(`Requesting row load for row: ${row.id}, success...`);
        this.cancellationTokens.delete(row.id);
        // pendingLoads entry for this row is cleared in the finally() handler after the load settles

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: Failed to load data for row ${row.id}`);
        }

        // Parse response
        let items: IIdentifiable[] = [];
        const responseBody = response.json || (response.text ? JSON.parse(response.text) : undefined);
        if (responseBody) {
          try {
            const parsed: unknown = responseBody;
            // Handle different response formats
            if (Array.isArray(parsed)) {
              items = parsed;
            } else if (typeof parsed === 'object' && parsed !== null && 'items' in parsed && parsed.items && Array.isArray(parsed.items)) {
              items = parsed.items;
            } else if (typeof parsed === 'object' && parsed !== null && 'data' in parsed && parsed.data && Array.isArray(parsed.data)) {
              items = parsed.data;
            } else {
              console.warn(`Unexpected response format for row ${row.id}`, parsed);
            }
          } catch (parseError) {
            console.error(`Failed to parse response for row ${row.id}:`, parseError);
            throw parseError;
          }
        }

        // Call pre callback to allow for custom logic to be executed before the items are added to the row
        this.onRequestRowLoadSuccessPreCallback(items, dataSource, row, view);

        // Notify data source that content is ready
        dataSource.onContentReady({ ...row, items }, items, rowIndex, true);
        // Update row items via data source even for empty items - remove loading items if any
        dataSource.addLoadedItemsToRow(row.id, items, true);

        // Update state to Ready
        if (row.state !== undefined) {
          row.state = RowState.Ready;
        }
        if (row.dataSourceState) {
          row.dataSourceState.itemState = DataSourceItemState.Loaded;
        }

        // Call post callback to allow for custom logic to be executed after the items are added to the row
        this.onRequestRowLoadSuccessPostCallback(items, dataSource, row, view);
      })
      .catch((error) => {
        console.debug(`Requesting row load for row: ${row.id}, failure...`);
        this.cancellationTokens.delete(row.id);
        // Do not delete pendingLoads; cleared only in cancelAllRowLoads
        console.error(`Failed to load remote data for row ${row.id}:`, error);

        // Update failCount
        if (row.dataSourceState) {
          row.dataSourceState.failCount = (row.dataSourceState.failCount || 0) + 1;
        }

        // Update state to Failed
        if (row.state !== undefined) {
          row.state = RowState.Failed;
        }
        if (row.dataSourceState) {
          row.dataSourceState.itemState = DataSourceItemState.Failed;
        }

        this.onRequestRowLoadFailure(dataSource, row, view);
      })
      .finally(() => {
        this.pendingLoads.delete(row.id);
      });
  }

  /**
   * Cancels a load for a specific row.
   * @param datasource - The data source containing the row
   * @param row - The row to cancel loading for
   */
  cancelRowLoad(datasource: CollectionViewDataSource, row: ICollectionViewDataSourceRow): void {
    // Cancel the cancellation token to abort the request
    const cancellationToken = this.cancellationTokens.get(row.id);
    if (cancellationToken) {
      cancellationToken.cancel();
      this.cancellationTokens.delete(row.id);
    }

    // Remove from pending loads (the promise will still complete but we won't process it)
    this.pendingLoads.delete(row.id);
    console.debug(`Cancelled load for row ${row.id}`);
  }

  /**
   * Cancels all loads for a datasource.
   * @param datasource - The data source to cancel all loads for
   */
  cancelAllRowLoads(datasource: CollectionViewDataSource): void {
    const rows = datasource.getRows();
    for (const row of rows) {
      // Cancel the cancellation token to abort the request
      const cancellationToken = this.cancellationTokens.get(row.id);
      if (cancellationToken) {
        cancellationToken.cancel();
        this.cancellationTokens.delete(row.id);
      }
      this.pendingLoads.delete(row.id);
    }
    console.debug(`Cancelled all loads for datasource`);
  }


  /**
   * Registers callback functions that can be called via func:// URLs.
   * Override this method in subclasses to provide custom callback functions.
   * @returns A record mapping function names to callback functions
   */
  registerCallbackFunctions(): Record<string, (context: IDataSourceContext) => HsPromise<unknown>> {
    // Override this method in your app to register custom callback functions
    // getSubsetItems() is a sample callback function that filters items by userId
    return {
      getSubsetItems: this.getSubsetItems.bind(this),
    };
  }

  /**
   * Gets a subset of items from a specified row based on the userId parameter.
   * Used by func://getSubsetItems?userId=value URLs.
   * @param context - The data source context containing params.userId
   * @returns Promise resolving to filtered items array
   */
  private getSubsetItems(context: IDataSourceContext): HsPromise<unknown> {
    // Get items from the first row (row 0) by default
    // In a real implementation, you might want to get items from a specific row
    const sourceRow = context.datasource.getRow(0);
    if (!sourceRow || !sourceRow.items) {
      return new HsPromise((resolve) => resolve([]));
    }

    const allItems = sourceRow.items as JsonData[];
    const matchingItems: JsonData[] = [];

    // Filter items based on the userId parameter
    const filterId = context.params.userId as string | undefined;
    if (filterId) {
      for (const item of allItems) {
        // Match items where userId equals the filter value
        // Skip items that don't have a userId property
        if (item.userId !== undefined && item.userId !== null) {
          if ((item.userId as string).toString() === filterId) {
            matchingItems.push(item);
          }
        }
      }
    } else {
      // If no userId parameter, return all items
      matchingItems.push(...allItems);
    }

    return new HsPromise((resolve) => resolve(matchingItems));
  }

  /**
   * Abstract method to load a row.
   * Default implementation routes to either function-based or HTTP-based loading.
   * @param datasource - The data source containing the row
   * @param row - The row to load
   * @param view - The view instance
   * @param cancellationToken - The cancellation token for this load operation
   * @returns Promise resolving to the fetch response
   */
  protected loadRow(
    datasource: CollectionViewDataSource,
    row: ICollectionViewDataSourceRow,
    view: BaseView<ViewState>,
    cancellationToken: HsCancellationToken
  ): HsPromise<IHsFetchResponse> {
    console.debug(`Requesting row load for row: ${row.id}, loading...`);

    const hasDynamicConfig =
      !!row.dataSourceConfig &&
      row.dataSourceConfig.type === CollectionViewDataSourceType.Dynamic;
    const hasLegacyUrl = !!row.remoteItemsUrl;

    if (!hasDynamicConfig && !hasLegacyUrl) {
      throw new Error(
        `Row ${row.id} does not have a dynamic datasource configuration or remoteItemsUrl`
      );
    }

    // URL from dynamic config (if present) or legacy remoteItemsUrl
    const url =
      (hasDynamicConfig ? row.dataSourceConfig?.url : undefined) ||
      row.remoteItemsUrl;
    if (!url) {
      throw new Error(
        `Row ${row.id} has no URL specified for datasource or remoteItemsUrl`
      );
    }

    const resolvedUrl = substituteParams(url, datasource, row);

    // Route to appropriate loading method based on URL protocol
    if (resolvedUrl.startsWith('func://')) {
      return this.loadRowFromFunction(datasource, row, view, resolvedUrl, cancellationToken);
    } else {
      return this.loadRowFromRemote(datasource, row, view, resolvedUrl, hasDynamicConfig, cancellationToken);
    }
  }

  /**
   * Loads row data from a remote HTTP endpoint.
   * @param datasource - The data source containing the row
   * @param row - The row to load
   * @param view - The view instance
   * @param url - The resolved URL to load from
   * @param hasDynamicConfig - Whether the row has a dynamic datasource config
   * @param cancellationToken - The cancellation token for this load operation
   * @returns Promise resolving to the fetch response
   */
  protected loadRowFromRemote(
    datasource: CollectionViewDataSource,
    row: ICollectionViewDataSourceRow,
    view: BaseView<ViewState>,
    url: string,
    hasDynamicConfig: boolean,
    cancellationToken: HsCancellationToken
  ): HsPromise<IHsFetchResponse> {
    console.debug(`Loading row ${row.id} from remote URL: ${url}`);

    // Method/headers/body only make sense with a dynamic config
    const method =
      hasDynamicConfig && row.dataSourceConfig?.method
        ? (row.dataSourceConfig.method.toUpperCase() as HttpMethod)
        : HttpMethod.GET;

    const headers = hasDynamicConfig
      ? (resolveParamsRecursive(
        row.dataSourceConfig?.headers || {},
        datasource,
        row
      ) as Record<string, string>)
      : ({} as Record<string, string>);

    const body = hasDynamicConfig
      ? resolveParamsRecursive(row.dataSourceConfig?.body, datasource, row)
      : undefined;

    const postProcessFunction = hasDynamicConfig
      ? row.dataSourceConfig?.postProcessFunction
      : undefined;

    const contextData = hasDynamicConfig ? row.dataSourceConfig?.contextData : undefined;
    // Map HttpMethod to the appropriate Http command
    const httpCommand = this.getHttpCommand(method);

    return view.dispatch(
      httpCommand,
      {
        url,
        method,
        headers,
        body,
        postProcessFunction,
        contextData
      },
      cancellationToken
    );
  }

  /**
   * Loads row data from a function callback instead of HTTP.
   * Parses func:// URLs and calls registered callback functions.
   * @param datasource - The data source containing the row
   * @param row - The row to load
   * @param view - The view instance
   * @param funcUrl - The function URL (e.g., "func://getSubsetItems?userId=3")
   * @param cancellationToken - The cancellation token for this load operation
   * @returns Promise resolving to a fetch response-like object
   */
  private loadRowFromFunction(
    datasource: CollectionViewDataSource,
    row: ICollectionViewDataSourceRow,
    view: BaseView<ViewState>,
    funcUrl: string,
    cancellationToken: HsCancellationToken
  ): HsPromise<IHsFetchResponse> {
    console.debug(`Loading row ${row.id} from function: ${funcUrl}`);

    // Check if cancellation was requested before starting
    if (cancellationToken.isCancellationRequested()) {
      return new HsPromise((_, reject) => {
        reject(new Error('Cancelled'));
      });
    }

    // Parse function URL: func://functionName?param1=value1&param2=value2
    // Wrap URL parsing in try-catch to handle malformed URL encoding
    let functionName: string;
    let params: JsonData;
    try {
      const urlWithoutProtocol = funcUrl.replace('func://', '');
      // Use indexOf to find the first '?' to handle URLs that may contain multiple '?' characters
      const questionMarkIndex = urlWithoutProtocol.indexOf('?');
      functionName = questionMarkIndex >= 0
        ? urlWithoutProtocol.substring(0, questionMarkIndex)
        : urlWithoutProtocol;
      const queryString = questionMarkIndex >= 0
        ? urlWithoutProtocol.substring(questionMarkIndex + 1)
        : undefined;

      // Parse query parameters (normalize &amp; to & so params are not lost after XML/HTML entity encoding)
      params = {};
      if (queryString) {
        const normalizedQuery = queryString.replace(/&amp;/g, '&');
        const pairs = normalizedQuery.split('&');
        for (const pair of pairs) {
          // Find the first '=' to split key and value, preserving '=' in values
          const equalsIndex = pair.indexOf('=');
          if (equalsIndex > 0) {
            const key = pair.substring(0, equalsIndex);
            const value = pair.substring(equalsIndex + 1);
            // Allow empty string values (standard URL parsing behavior)
            // Only require that the key is non-empty
            if (key) {
              // Decode URL-encoded values
              // decodeURIComponent can throw URIError for malformed encoding (e.g., %ZZ or %)
              try {
                params[key] = decodeURIComponent(value);
              } catch (decodeError) {
                // If decoding fails, use the raw value instead of throwing
                // This prevents synchronous exceptions that wouldn't be caught by promise handlers
                console.warn(`Failed to decode URL parameter "${key}": ${decodeError instanceof Error ? decodeError.message : String(decodeError)}. Using raw value.`);
                params[key] = value;
              }
            }
          }
        }
      }
    } catch (parseError) {
      // If URL parsing fails, return a rejected promise so the error is caught by .catch()
      return new HsPromise((_, reject) => {
        const errorMessage = parseError instanceof Error ? parseError.message : 'Failed to parse function URL';
        reject(new Error(`Failed to parse function URL "${funcUrl}": ${errorMessage}`));
      });
    }

    // Get registered callback functions
    const callbacks = this.registerCallbackFunctions();

    // Look up the function - use Object.keys() to prevent accessing inherited Object.prototype properties
    // (e.g., constructor, toString, hasOwnProperty) which would pass the truthiness check but fail when called
    // Object.keys() only returns own enumerable properties, making it safe and BrightScript-compatible
    if (!Object.keys(callbacks).includes(functionName)) {
      return new HsPromise((_, reject) => {
        reject(new Error(`Function callback "${functionName}" not found. Available functions: ${Object.keys(callbacks).join(', ')}`));
      });
    }
    const callback = callbacks[functionName];

    // Create context for the callback
    const context: IDataSourceContext = {
      id: row.id,
      datasource,
      row,
      view,
      params,
    };

    // Call the function and convert response to IHsFetchResponse format
    return callback(context).then((result) => {
      // Check if cancellation was requested after callback completes but before processing result
      if (cancellationToken.isCancellationRequested()) {
        throw new Error('Cancelled');
      }

      // Convert function result to IHsFetchResponse format
      // The result should be an array of items or an object with items/data property
      let json: Record<string, unknown> | undefined;
      if (Array.isArray(result)) {
        json = { items: result };
      } else if (result && typeof result === 'object') {
        json = result as Record<string, unknown>;
      } else {
        json = { items: [] };
      }

      const response: IHsFetchResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        json,
        headers: {},
        ipAddress: '',
      };

      return response;
    }).catch((error: unknown) => {
      // If cancelled, rethrow the cancellation error
      if (error instanceof Error && error.message === 'Cancelled') {
        throw error;
      }

      // Convert other errors to failed response
      const errorMessage = error instanceof Error ? error.message : 'Function callback failed';
      const response: IHsFetchResponse = {
        ok: false,
        status: 500,
        statusText: errorMessage,
        json: {},
        headers: {},
        ipAddress: '',
      };
      throw response;
    });
  }

  /**
   * Maps HttpMethod to the appropriate Http command for dispatching.
   * @param method The HTTP method
   * @returns The corresponding Http command
   */
  private getHttpCommand(method: HttpMethod): Http {
    switch (method) {
      case HttpMethod.POST:
        return Http.Post;
      case HttpMethod.PUT:
        return Http.Put;
      case HttpMethod.PATCH:
        return Http.Patch;
      case HttpMethod.DELETE:
        return Http.Delete;
      case HttpMethod.HEAD:
        return Http.Head;
      case HttpMethod.GET:
      default:
        return Http.Get;
    }
  }

  protected onRequestRowLoadSuccessPreCallback(items: JsonData[], dataSource: CollectionViewDataSource, row: ICollectionViewDataSourceRow, view: BaseView<ViewState>): void {
    console.debug(`onRequestRowLoadSuccessPreCallback called for row ${row.id}`);
    // add logic to handle success if needed
    for (const item of items) {
      item.id = `item-${Math.random().toString(36).substring(2, 15)}`;
    }
  }

  protected onRequestRowLoadSuccessPostCallback(items: JsonData[], dataSource: CollectionViewDataSource, row: ICollectionViewDataSourceRow, view: BaseView<ViewState>): void {
    console.debug(`onRequestRowLoadSuccessPostCallback called for row ${row.id}`);
    // add logic to handle success if needed
  }

  protected onRequestRowLoadFailure(dataSource: CollectionViewDataSource, row: ICollectionViewDataSourceRow, view: BaseView<ViewState>): void {
    console.debug(`onRequestRowLoadFailure called for row ${row.id}`);
    // override this method to add custom logic to handle failure if needed
    // Currently, we just add empty items to row to remove loading items and row completely if needed
    dataSource.addLoadedItemsToRow(row.id, [], true);
  }
}
