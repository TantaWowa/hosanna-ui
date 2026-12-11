import {
  HsPromise,
  PortPromise,
  createPortPromise,
} from '@hs-src/hosanna-bridge-core/Promises';
import { ISGROMessagePort, ISGROURLEvent, ISGROUrlTransfer, ISGROByteArray } from '@hs-src/hosanna-bridge-core/brs-api';
import {
  HsCancellationToken,
  IHsFetchResponse,
} from '@hs-src/hosanna-bridge-core/api';
import {
  redactLogError,
  redactLogHeaders,
  redactLogString,
  redactLogUrl,
  redactLogValue,
} from '@hs-src/hosanna-bridge-core/log-redaction';
import { HttpMethod } from '@hs-src/hosanna-ui/async/http-commands-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

/**
 * Options for configuring an `HsFetch` request.
 */
export interface HsFetchOptions {
  /**
   * The HTTP method to use for the request (e.g., GET, POST).
   */
  method?: HttpMethod;
  forceText?: boolean;
  /** Measure the received UTF-8 body before parsing; disabled unless requested. */
  includeResponseBodyBytes?: boolean;

  /**
   * Headers to include in the request.
   */
  headers?: Record<string, string>;

  /**
   * The body of the request, as a string.
   */
  body?: string;

  /**
   * Whether to retain the response body on error.
   */
  retainBodyError?: boolean;

  /**
   * Credentials mode for the request (e.g., 'include' or 'same-origin').
   */
  credentials?: 'include' | 'same-origin';

  maxMs?: number;

  /**
   * Optional post-processing function. This option is not used by HsFetch; it is passed
   * through in the request options and consumed by the HTTP command handler (e.g. HttpCommands),
   * which invokes it with the response after the request completes.
   *
   * When used with the HTTP handler: the function must be an exported function (not inline
   * or anonymous), as AsyncFunctionPointer is serialized by name for platforms like Roku/BrightScript.
   * Signature: (response: IHsFetchResponse). When contextData is provided, the handler sets
   * response.contextData before calling the function.
   */
  postProcessFunction?: AsyncFunctionPointer<(response: IHsFetchResponse) => void>;
  /**
   * Optional context data. Passed through with the request; the HTTP command handler attaches
   * it as response.contextData before invoking postProcessFunction. Use for caller-defined
   * context (e.g. row id, request key).
   */
  contextData?: JsonData;
}

/**
 * Represents an active request managed by `HsFetch`.
 */
interface IActiveRequest {
  /**
   * The URL transfer object for the request.
   */
  request: ISGROUrlTransfer;

  /**
   * The promise associated with the request.
   */
  promise: PortPromise<ISGROURLEvent>;
}

/**
 * Interface representing an error that occurred during an HTTP fetch request.
 */
export interface IHsFetchError extends Error {
  responseCode?: number;
  /** Plain response headers retained across the async task boundary. */
  headers?: Record<string, string>;
  /** Raw response text when retainBodyError is explicitly enabled. */
  body?: string;
  event?: ISGROURLEvent;
}

/**
 * `HsFetch` is a custom implementation of an HTTP client for managing asynchronous requests.
 * It supports features like cancellation tokens, custom headers, and response normalization.
 */
export class HsFetch {
  /**
   * A map of active requests, keyed by their unique identifiers.
   */
  activeRequests: Map<number, IActiveRequest> = new Map();

  /**
   * Default headers to include in all requests.
   */
  private defaultHeaders: Record<string, string> = {
    Accept: 'application/json',
  };

  /**
   * Creates a new `HsFetch` instance.
   */
  constructor() { }

  /**
   * Performs an HTTP fetch request.
   * @param url - The URL to fetch.
   * @param options - Options for configuring the request.
   * @param cancellationToken - An optional cancellation token to cancel the request.
   * @returns A promise that resolves to the fetch response.
   */
  fetch(
    url: string,
    options: HsFetchOptions = {},
    cancellationToken?: HsCancellationToken
  ): HsPromise<IHsFetchResponse> {
    return this._fetch(url, options, cancellationToken);
  }

  /**
   * Internal method for performing an HTTP fetch request.
   * @param url - The URL to fetch.
   * @param options - Options for configuring the request.
   * @param cancellationToken - An optional cancellation token to cancel the request.
   * @returns A promise that resolves to the fetch response.
   */
  private _fetch(
    url: string,
    options: HsFetchOptions,
    cancellationToken?: HsCancellationToken
  ): HsPromise<IHsFetchResponse> {
    if (cancellationToken?.isCancellationRequested()) {
      const cancelledPromise = new HsPromise<IHsFetchResponse>(undefined);
      cancelledPromise.reject('Fetch request was canceled');
      return cancelledPromise;
    }

    const transfer = CreateObject<ISGROUrlTransfer>('roUrlTransfer');
    const port = CreateObject<ISGROMessagePort>('roMessagePort');
    transfer.SetCertificatesFile('common:/certs/ca-bundle.crt');
    const safeUrl = redactLogUrl(url);
    transfer.SetUrl(url);
    console.info('[HsFetch] fetching url:', safeUrl);
    transfer.SetMessagePort(port);

    // Merge default headers with request-specific headers, prioritizing the request headers
    let headers: Record<string, string>;
    if (!options.method || options.method === HttpMethod.GET || options.method === HttpMethod.HEAD) {
      // For GET and HEAD requests, we don't need to set Content-Type
      headers = { ...this.defaultHeaders, ...options.headers };
    } else {
      // For POST, PUT, DELETE, etc., we need to ensure Content-Type is set
      // and it can be rewritten by the user
      headers = { ...this.defaultHeaders, 'Content-Type': 'application/json', ...options.headers };
    }

    // Set headers, cookies, and body if provided
    if (headers) {
      for (const [key, value] of Object.entries(headers)) {
        transfer.AddHeader(key, value);
      }
    }
    if (options.credentials === 'include') {
      transfer.EnableCookies();
    }
    if (options.retainBodyError !== undefined) {
      transfer.RetainBodyOnError(options.retainBodyError);
    }
    if (options.method) {
      transfer.SetRequest(options.method);
    }

    // Create a PortPromise
    const fetchPromise = createPortPromise<ISGROURLEvent>(port, options.maxMs || 30000);

    // Register the request using transfer's identity
    const requestId = transfer.GetIdentity();
    console.info('[HsFetch] request registered:', requestId, options.method || 'GET', safeUrl);
    this.activeRequests.set(requestId, {
      request: transfer,
      promise: fetchPromise,
    });

    // Log out a redacted curl statement representing the request
    let curlCommand = `curl -X ${options.method || 'GET'} "${safeUrl}"`;
    if (options.body) {
      const safeBody = typeof options.body === 'string'
        ? redactLogString(options.body)
        : JSON.stringify(redactLogValue(options.body));
      curlCommand += ` -d '${safeBody}'`;
    }
    if (headers) {
      const safeHeaders = redactLogHeaders(headers);
      for (const [key, value] of Object.entries(safeHeaders)) {
        curlCommand += ` -H "${key}: ${value}"`;
      }
    }
    console.info('Generated curl command:---------------------------');
    console.info(curlCommand);
    console.info('--------------------------------------------------');

    // Execute request based on the method
    if (
      options.method === HttpMethod.POST ||
      options.method === HttpMethod.PUT ||
      options.method === HttpMethod.DELETE ||
      options.method === HttpMethod.PATCH
    ) {
      if (typeof options.body === 'string') {
        transfer.AsyncPostFromString(options.body);
      } else {
        const bodyText = options.body ? JSON.stringify(options.body) : '';
        transfer.AsyncPostFromString(bodyText ?? '');
      }
    } else if (options.method === HttpMethod.HEAD) {
      transfer.AsyncHead();
    } else {
      transfer.AsyncGetToString();
    }

    return fetchPromise
      .then((event: ISGROURLEvent) => {
        if (cancellationToken?.isCancellationRequested()) {
          transfer.AsyncCancel();
          throw new Error('Fetch request was canceled');
        }
        console.info('[HsFetch] response received:', requestId, event.GetResponseCode(), safeUrl);
        if (!isValidResponse(event)) {
          const error: IHsFetchError = new Error(
            `Request failed with status ${event.GetResponseCode()}: ${event.GetFailureReason()}`
          );
          error.responseCode = event.GetResponseCode();
          error.event = event;
          if (options.retainBodyError === true && error.responseCode >= 100 && error.responseCode < 600) {
            error.body = event.GetString();
          }
          throw error;
        }
        return this.createHsFetchResponse(event, transfer, options.forceText, options.includeResponseBodyBytes);
      })
      .catch((error) => {
        if (cancellationToken?.isCancellationRequested()) {
          transfer.AsyncCancel();
        }

        // Log failure details for network/timeout errors
        // Check if error has event property (from IHsFetchError)
        const fetchError = error as IHsFetchError;
        const event = fetchError.event;
        if (event) {
          this.logServiceCallFailure(url, options, event, error);
        } else {
          console.error('[HsFetch] request failed before response:', requestId, safeUrl, redactLogError(error));
        }

        throw error; // Re-throw to allow outer handlers to catch
      })
      .finally(() => {
        this.activeRequests.delete(requestId);
        console.info('[HsFetch] request removed:', requestId, 'active:', this.activeRequests.size);
      });
  }

  /**
   * Creates an `IHsFetchResponse` object from the given event and transfer.
   * @param event - The URL event containing the response data.
   * @param transfer - The URL transfer object.
   * @returns The normalized fetch response.
   */
  createHsFetchResponse(
    event: ISGROURLEvent,
    transfer: ISGROUrlTransfer,
    forceText: boolean = false,
    includeResponseBodyBytes: boolean = false
  ): IHsFetchResponse {
    const headers = this.normalizeHeaders(event.GetResponseHeaders());

    const contentType = headers['content-type'] ?? '';
    let isJsonResponse = contentType.includes('application/json');

    if (forceText) {
      console.warn('Forcing text response, JSON parsing will be skipped.');
      isJsonResponse = false; // Force text response, skip JSON parsing
    }
    let json = undefined;
    const text = event.GetString();
    let responseBodyBytes: number | undefined;
    if (includeResponseBodyBytes) {
      try {
        const bytes = CreateObject<ISGROByteArray>('roByteArray');
        bytes.FromAsciiString(text);
        responseBodyBytes = bytes.Count();
      } catch {
        // Optional diagnostics must not turn a valid response into a failure.
      }
    }
    if (isJsonResponse) {
      try {
        json = JSON.parse(text);
      } catch {
        console.info('Error parsing JSON response');
      }
    }

    return {
      ok: event.GetResponseCode() >= 200 && event.GetResponseCode() < 300,
      status: event.GetResponseCode(),
      statusText: event.GetFailureReason(),
      json: json,
      responseBodyBytes,
      text: isJsonResponse ? undefined : text,
      headers,
      ipAddress: event.GetTargetIpAddress(),
      response: event,
      transfer,
    };
  }

  /**
   * Normalizes response headers by converting all keys to lowercase.
   * @param headers - The response headers.
   * @returns The normalized headers.
   */
  private normalizeHeaders(
    headers: Record<string, string>
  ): Record<string, string> {
    const normalizedHeaders: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
      normalizedHeaders[key.toLowerCase()] = value;
    }
    return normalizedHeaders;
  }

  /**
   * Logs detailed failure information for service call failures.
   * @param url - The URL that was requested.
   * @param options - The request options that were used.
   * @param event - The URL event (if available) containing response details.
   * @param error - The error that occurred (if available).
   */
  private logServiceCallFailure(
    url: string,
    options: HsFetchOptions,
    event?: ISGROURLEvent,
    error?: Error
  ): void {
    console.warn('⚠️ Service call failure:---------------------------');
    console.warn('Request URL:', redactLogUrl(url));
    console.warn('Request Method:', options.method || 'GET');
    console.warn('Request Headers:', JSON.stringify(redactLogHeaders(options.headers)));
    if (options.body) {
      const safeRequestBody = typeof options.body === 'string'
        ? redactLogString(options.body)
        : JSON.stringify(redactLogValue(options.body));
      console.warn('Request Body:', safeRequestBody);
    }

    if (event) {
      const responseCode = event.GetResponseCode();
      const failureReason = event.GetFailureReason();
      console.warn('Response Code:', responseCode);
      console.warn('Failure Reason:', redactLogString(failureReason));

      // Try to get response body if available
      try {
        const responseBody = event.GetString();
        if (responseBody) {
          console.warn('Response Body:', redactLogString(responseBody));
        } else {
          console.warn('Response Body: (empty or not available)');
        }
      } catch (_e) {
        console.warn('Response Body: (unable to retrieve)');
      }

      // Log response headers if available
      try {
        const responseHeaders = event.GetResponseHeaders();
        if (responseHeaders && Object.keys(responseHeaders).length > 0) {
          console.warn('Response Headers:', JSON.stringify(redactLogHeaders(responseHeaders)));
        }
      } catch (_e) {
        // Ignore errors retrieving headers
      }
    }

    if (error) {
      console.warn('Error:', redactLogString(error.message));
      if (error.stack) {
        console.warn('Error Stack:', redactLogString(error.stack));
      }
    }

    console.warn('--------------------------------------------------');
  }
}

/**
 * Checks if the response from a URL event is valid.
 * @param event - The URL event to validate.
 * @returns True if the response is valid, false otherwise.
 */
export function isValidResponse(event: ISGROURLEvent): boolean {
  const code = event.GetResponseCode();
  return code >= 200 && code < 300;
}
