// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DataSourceParamsRigViewStruct, DataSourceParamsRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/DataSourceParamsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DataSourceParamsRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/DataSourceParamsRig-generated-struct';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '@hs-src/hosanna-ui-examples/rigs/BaseExampleScreen';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { CollectionViewDataSourceLoadingStrategy, CollectionViewDataSourceType, DataSourceParamType, ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { DataSourceRowLoadingManager } from '@hs-src/hosanna-list/DataSourceRowLoadingManager';
import { samplePostProcessFunction } from './postProcessFunctions';
export { DataSourceParamsRigViewStruct, DataSourceParamsRig };

/**
 * DataSourceParamsRig - Test rig for dynamic data loading with parameterized data sources
 *
 * Goal: Demonstrate and test the ability to download data (items) to CollectionView rows
 * dynamically by specifying `dataSourceConfig` and `params` objects on rows. This enables
 * rows to fetch their content from remote APIs with configurable parameters, loading strategies,
 * and request customization.
 *
 * Core Concept:
 * Instead of providing static `items` arrays when creating rows, rows can be configured with
 * `dataSourceConfig` and `params` to fetch data dynamically from remote endpoints. The framework
 * handles the HTTP requests, parameter substitution, and populating the row's items when data
 * arrives.
 *
 * Examined Features:
 * - Dynamic data loading via `dataSourceConfig` and `params`
 * - Parameter types: String, Number, Boolean, Picker (with options)
 * - URL substitution with `{{paramName}}` expressions
 * - Header substitution with `{{ioc://service.property}}` expressions
 * - Body substitution for POST/PUT requests
 * - Loading strategies: Eager vs Lazy
 * - Data source types: Static vs Dynamic
 * - Deep path resolution (ioc.ServiceName.property, app.property)
 * - Function-based data sources (`func://` URLs)
 * - Backward compatibility with legacy `remoteItemsUrl` format
 * - Request cancellation via `DataSourceRowLoadingManager`
 *
 * CollectionViewDataSourceType:
 *
 * 1. **Static** (`CollectionViewDataSourceType.Static`):
 *    - Row items are provided inline in the `items` array when creating the row.
 *    - No remote fetching occurs; data is already available.
 *    - Use case: Pre-loaded content, local data, or data that doesn't change.
 *    - Example: Hardcoded list of menu items, static configuration data.
 *
 * 2. **Dynamic** (`CollectionViewDataSourceType.Dynamic`):
 *    - Row items are fetched from a remote URL specified in `dataSourceConfig.url`.
 *    - Items array starts empty; framework fetches and populates it when loading occurs.
 *    - Supports parameter substitution, custom headers, POST bodies, etc.
 *    - Use case: API-driven content, user-specific data, paginated content, search results.
 *    - Example: User's watchlist, trending movies, search results, personalized recommendations.
 *
 * CollectionViewDataSourceLoadingStrategy:
 *
 * 1. **Eager** (`CollectionViewDataSourceLoadingStrategy.Eager`):
 *    - Data loading begins immediately when the row is added to the CollectionView.
 *    - HTTP request fires as soon as `appendRows()` is called with the row.
 *    - Use case: Critical content that should be ready immediately, above-the-fold content,
 *      content that's always visible, or when you want to preload data.
 *    - Example: Hero row content, featured content, user's "Continue Watching" row.
 *    - Trade-off: May load data that's never viewed, uses bandwidth and resources upfront.
 *
 * 2. **Lazy** (`CollectionViewDataSourceLoadingStrategy.Lazy`):
 *    - Data loading begins only when the row becomes visible (enters the viewport).
 *    - HTTP request fires when `onEnterScreen` is called for the row.
 *    - Default strategy if `loadingStrategy` is not specified.
 *    - Use case: Below-the-fold content, large lists, content that may not be viewed,
 *      performance optimization, reducing initial load time.
 *    - Example: Long lists of movies, user-generated content, recommendations that may be scrolled past.
 *    - Trade-off: Slight delay when scrolling to new rows, but saves bandwidth and improves initial load.
 *
 * Use Cases Demonstrated:
 *
 * 1. **String Parameter** (`makeStringParamRow`):
 *    - URL substitution: `https://jsonplaceholder.typicode.com/{{route}}`
 *    - Param value: `{ route: { value: 'posts', type: DataSourceParamType.String } }`
 *    - Result: Fetches from `https://jsonplaceholder.typicode.com/posts`
 *    - Use case: Dynamic endpoint paths, category-based content, API versioning.
 *
 * 2. **Number Parameter** (`makeNumberParamRow`):
 *    - URL substitution: `https://picsum.photos/v2/list?page={{pageNumber}}&limit=20`
 *    - Param value: `{ pageNumber: { value: 2, type: DataSourceParamType.Number } }`
 *    - Result: Fetches page 2 of photos
 *    - Use case: Pagination, filtering by numeric IDs, page-based navigation.
 *
 * 3. **Picker Parameter** (`makePickerParamRow`):
 *    - URL substitution: `https://api.example.com/content?sort={{sortOrder}}`
 *    - Param value: `{ sortOrder: { value: 'newest', type: DataSourceParamType.Picker, options: ['newest', 'oldest', 'trending', 'a-z'] } }`
 *    - Result: Fetches content sorted by selected option
 *    - Use case: User-selectable filters, sorting options, category selection.
 *
 * 4. **Header Substitution** (`makeHeaderSubstitutionRow`):
 *    - Headers: `{ 'Authorization': 'Bearer {{ioc://dummyObject.accessToken}}' }`
 *    - Result: Authorization token injected from IoC container
 *    - Use case: Authentication tokens, session IDs, API keys, user-specific headers.
 *
 * 5. **POST Request** (`makePostRequestRow`):
 *    - Method: `POST`
 *    - Body: `{ category: '{{categoryId}}', sort: '{{sortOrder}}', filters: { premium: '{{ioc://dummyObject.isPremium}}' } }`
 *    - Result: Complex search/filter requests with nested parameters
 *    - Use case: Search queries, complex filters, form submissions, GraphQL-like queries.
 *
 * 6. **Eager Loading** (`makeEagerLoadingRow`):
 *    - `loadingStrategy: CollectionViewDataSourceLoadingStrategy.Eager`
 *    - Result: Data loads immediately when row is added
 *    - Use case: Critical content that must be ready immediately.
 *
 * 7. **Lazy Loading** (`makeLazyLoadingRow`):
 *    - `loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy`
 *    - Result: Data loads when row scrolls into view
 *    - Use case: Performance optimization, reducing initial load time.
 *
 * 8. **Function-Based Data Source** (`makeLazyLoadingFunctionRow`):
 *    - URL: `func://getSubsetItems?userId=3`
 *    - Result: Data fetched via custom function instead of HTTP request
 *    - Use case: Local data processing, cached data, complex data transformations.
 *
 * 9. **Deep Path Resolution** (`makeDeepPathRow`):
 *    - URL: `https://{{app.apiBaseUrl}}/content?token={{ioc://dummyObject.accessToken}}&lang={{ioc://appConfig.styles.app.language}}`
 *    - Result: Nested property access from IoC container and app config
 *    - Use case: Configuration-driven URLs, environment-specific endpoints, feature flags.
 *
 * 10. **Backward Compatibility** (`makeBackwardCompatRow`):
 *     - Uses legacy `remoteItemsUrl` instead of `dataSourceConfig`
 *     - Result: Old format still works, automatically converted internally
 *     - Use case: Migrating existing code, maintaining compatibility.
 *
 * Expected Behavior:
 * - Rows with `dataSourceConfig.type: Dynamic` should start with empty `items` arrays.
 * - Eager rows should begin loading immediately when added to the CollectionView.
 * - Lazy rows should begin loading when they scroll into view (onEnterScreen).
 * - Parameter substitution should work correctly in URLs, headers, and request bodies.
 * - IoC container paths (`{{ioc://service.property}}`) should resolve to actual values.
 * - Deep paths (`{{app.property.nested.value}}`) should traverse object hierarchies.
 * - POST requests should send JSON bodies with substituted parameters.
 * - Function-based URLs (`func://`) should invoke custom data fetching functions.
 * - Request cancellation via "Cancel All Requests" button should stop in-flight requests.
 * - Rows should update their `items` arrays when data arrives from the API.
 * - Loading states should be visible (pending/loading/loaded/failed).
 * - Error handling should work gracefully for failed requests.
 *
 * Visual Indicators:
 * - Rows with pending/loading data may show loading indicators or placeholders.
 * - Rows transition from empty to populated as data arrives.
 * - Failed requests may show error states or retry options.
 * - The "Cancel All Requests" button allows testing cancellation behavior.
 */
@view('DataSourceParamsRig')
export class DataSourceParamsRigView extends BaseExampleScreenView<DataSourceParamsRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  @inject() dataSourceRowLoadingManager!: DataSourceRowLoadingManager;

  constructor() {
    super();
    console.debug('DataSourceParamsRig: Constructor called');

    const rows: ICollectionViewDataSourceRow[] = [];

    rows.push(this.makeStringParamRow());

    rows.push(this.makeNumberParamRow(2, '1'));

    rows.push(this.makePickerParamRow());

    rows.push(this.makeHeaderSubstitutionRow());

    rows.push(this.makePostRequestRow());

    rows.push(this.makeEagerLoadingRow());

    rows.push(this.makeBackwardCompatRow());

    rows.push(this.makeDeepPathRow());

    rows.push(this.makeNumberParamRow(4, '2'));
    rows.push(this.makeNumberParamRow(4, '3'));
    rows.push(this.makeNumberParamRow(4, '4'));
    rows.push(this.makeNumberParamRow(4, '5'));

    rows.push(this.makeLazyLoadingRow());
    rows.push(this.makeLazyLoadingFunctionRow());

    console.debug('DataSourceParamsRig: Created', rows.length, 'rows');
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Button({
          id: 'cancelAllRequestsButton',
          text: 'Cancel All Requests',
          onClick: () => {
            this.dataSourceRowLoadingManager.cancelAllRowLoads(this.dataSource);
          },
        })
          .isInitialFocus(),


        CollectionView({ id: 'dataSourceParamsList' })
          .dataSource(this.dataSource)
      ])
    ];
  }

  /**
   * Row with string param demonstrating URL substitution.
   * Shows: {{categoryId}} substitution in URL
   */
  private makeStringParamRow(): ICollectionViewDataSourceRow {
    return {
      id: 'string-param-row',
      settingsKey: 'rows.regularTextDataSource',
      items: [],
      data: { label: 'posts' },
      params: {
        route: {
          value: 'posts',
          type: DataSourceParamType.String,
        },
      },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'https://jsonplaceholder.typicode.com/{{route}}',
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
      },
    };
  }

  /**
   * Row with number param.
   * Shows: {{pageSize}} substitution
   */
  private makeNumberParamRow(pageNumber: number, idSuffix: string = ''): ICollectionViewDataSourceRow {
    return {
      id: 'number-param-row-' + idSuffix,
      settingsKey: 'rows.regularDataSource',
      items: [],
      data: { label: 'number-param-row-images-' + idSuffix },
      params: {
        pageNumber: {
          value: pageNumber,
          type: DataSourceParamType.Number,
        },
      },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'https://picsum.photos/v2/list?page={{pageNumber}}&limit=20',
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
      },
    };
  }


  /**
   * Row with picker param showing options.
   * Shows: {{sortOrder}} with picker type and options
   */
  private makePickerParamRow(): ICollectionViewDataSourceRow {
    return {
      id: 'picker-param-row',
      settingsKey: 'rows.regularDataSource',
      items: [],
      data: { label: 'INVALID picker-param-row-data' },
      params: {
        sortOrder: {
          value: 'newest',
          type: DataSourceParamType.Picker,
          options: ['newest', 'oldest', 'trending', 'a-z'],
          data: { icon: 'sort' },
        },
      },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'https://api.example.com/content?sort={{sortOrder}}',
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
      },
    };
  }

  /**
   * Row demonstrating header substitution.
   * Shows: {{ioc.dummyObject.accessToken}} in Authorization header
   */
  private makeHeaderSubstitutionRow(): ICollectionViewDataSourceRow {
    return {
      id: 'header-substitution-row',
      settingsKey: 'rows.regularDataSource',
      items: [],
      data: { label: 'header-substitution-row-data' },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'https://picsum.photos/v2/list?page=3&limit=10',
        headers: {
          'Authorization': 'Bearer {{ioc://dummyObject.accessToken}}',
          'X-Session-Id': '{{ioc://dummyObject.sessionId}}',
        },
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
      },
    };
  }

  /**
   * Row demonstrating POST request with body substitution.
   * Shows: {{...}} substitution in request body
   */
  private makePostRequestRow(): ICollectionViewDataSourceRow {
    return {
      id: 'post-request-row',
      settingsKey: 'rows.regularDataSource',
      items: [],
      data: { label: 'INVALID post-request-row-data' },
      params: {
        sortOrder: {
          value: 'newest',
          type: DataSourceParamType.Picker,
          options: ['newest', 'oldest'],
        },
        categoryId: {
          value: 'films',
          type: DataSourceParamType.String,
        },
      },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'https://api.example.com/search',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: {
          category: '{{categoryId}}',
          sort: '{{sortOrder}}',
          filters: {
            premium: '{{ioc://dummyObject.isPremium}}',
          },
        },
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
      },
    };
  }

  /**
   * Row with eager loading strategy.
   * Shows: Data loads immediately when row is added
   */
  private makeEagerLoadingRow(): ICollectionViewDataSourceRow {
    return {
      id: 'eager-loading-row',
      settingsKey: 'rows.regularDataSource',
      items: [],
      data: { label: 'eager-loading-row-data' },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'https://picsum.photos/v2/list?page=1&limit=10',
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Eager,
        postProcessFunction: samplePostProcessFunction,
        contextData: { rowId: 'eager-loading-row' },
      },
    };
  }

  /**
   * Row with lazy loading strategy (default).
   * Shows: Data loads when row becomes visible
   */
  private makeLazyLoadingRow(): ICollectionViewDataSourceRow {
    return {
      id: 'lazy-loading-row',
      settingsKey: 'rows.regularDataSource',
      items: [],
      data: { label: 'lazy-loading-row-data' },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'https://picsum.photos/v2/list?page=2&limit=10',
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
      },
    };
  }

  private makeLazyLoadingFunctionRow(): ICollectionViewDataSourceRow {
    return {
      id: 'lazy-loading-function-row',
      settingsKey: 'rows.regularDataSource',
      items: [],
      data: { label: 'lazy-loading-function-row-data' },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'func://getSubsetItems?userId=3',
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
      },
    };
  }

  /**
   * Row demonstrating backward compatibility.
   * Shows: Old remoteItemsUrl format still works
   */
  private makeBackwardCompatRow(): ICollectionViewDataSourceRow {
    return {
      id: 'backward-compat-row',
      settingsKey: 'rows.regularDataSource',
      items: [],
      data: { label: 'INVALID backward-compat-row-data' },
      remoteItemsUrl: 'https://api.example.com/old-format',
      // No datasource object - uses old format
    };
  }

  /**
   * Row demonstrating deep path resolution.
   * Shows: ioc.ServiceName.property, profile.property, app.property paths
   */
  private makeDeepPathRow(): ICollectionViewDataSourceRow {
    return {
      id: 'deep-path-row',
      settingsKey: 'rows.regularDataSource',
      items: [],
      data: { label: 'INVALID deep-path-row-data' },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'https://{{app.apiBaseUrl}}/content?token={{ioc://dummyObject.accessToken}}&lang={{ioc://appConfig.styles.app.language}}&premium={{ioc://appConfig.styles.app.someSettings.1}}',
        headers: {
          'X-API-Version': '{{app.version}}',
        },
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
      },
    };
  }
}
