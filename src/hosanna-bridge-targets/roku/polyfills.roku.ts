// hs:no-module
/* eslint-disable @typescript-eslint/no-explicit-any */
import { AsyncCommand, JsonData } from '../../hosanna-ui/async/AsyncApi';
import { HsPromise } from '../../hosanna-bridge-core/Promises';
import { AppUtils } from '../../hosanna-bridge-core/AppUtils';
import { redactLogError, redactLogHeaders, redactLogString, redactLogUrl } from '../../hosanna-bridge-core/log-redaction';
import { IDeveloperUtils } from '../../hosanna-ui/views/lib/DeveloperUtils';
/**
 * Roku platform fetch polyfill.
 *
 * Provides a simple fetch polyfill that dispatches HTTP method commands
 * using the same pattern as HttpRig.ts - directly using command strings
 * like 'Http.Get', 'Http.Post', etc.
 *
 * When running on device with remote debug, URLs starting with http://127.0.0.1
 * are rewritten to use remoteDebug.host from debug flags so requests reach the
 * developer machine instead of the device's loopback.
 */


/**
 * Rewrites http://127.0.0.1 URLs to remote debug host when on Roku.
 * Ingest URLs (:1025) are rewritten to use the proxy port so they reach Cursor's
 * localhost-only ingest server via start-debug-proxy.
 * Returns the rewritten URL or the original if no rewrite is needed.
 */
function rewriteLocalhostUrlForRoku(urlString: string): string {
  const LOCALHOST_IP = 'http://127.0.0.1';
  /** Default proxy port when start-debug-proxy is used. Ingest (1025) is proxied here. */
  const DEFAULT_DEBUG_PROXY_PORT = 7247;

  if (urlString.indexOf(LOCALHOST_IP) !== 0) {
    return urlString;
  }
  try {
    const developerUtils = AppUtils.resolve<IDeveloperUtils>('developerUtils');
    const remoteDebugHost = developerUtils?.getFlag<string>('remoteDebug.host');
    if (remoteDebugHost && typeof remoteDebugHost === 'string' && remoteDebugHost.length > 0) {
      let rewritten =
        LOCALHOST_IP.length < urlString.length
          ? 'http://' + remoteDebugHost + urlString.substring(LOCALHOST_IP.length)
          : 'http://' + remoteDebugHost;
      // Ingest (port 1025) must go through proxy - Cursor binds 1025 to localhost only.
      const proxyPort = developerUtils?.getFlag<number>('remoteDebug.proxyPort');
      const ingestProxyPort = proxyPort ?? DEFAULT_DEBUG_PROXY_PORT;
      if (urlString.indexOf(':1025/') >= 0) {
        rewritten = rewritten.replace(':1025/', ':' + String(ingestProxyPort) + '/');
      }
      console.info(`[RokuBridge] fetch() rewriting localhost URL to ${redactLogUrl(rewritten).substring(0, 80)}...`);
      return rewritten;
    }
  } catch (e: any) {
    console.info(`[RokuBridge] fetch() could not resolve remoteDebug.host: ${e?.message || 'unknown'}`);
  }
  return urlString;
}

/**
 * Fetch implementation using dispatch(Http.Get/Post/etc) -> background task -> HsFetch -> roUrlTransfer.
 * This goes through the proper Roku SceneGraph-style architecture.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function fetch(url: string | Request, init?: RequestInit): HsPromise<Response> {
  let urlString = typeof url === 'string' ? url : (url as Request).url;
  urlString = rewriteLocalhostUrlForRoku(urlString);
  const method = (init?.method || 'GET').toUpperCase();
  const headers = init?.headers as Record<string, string> || {};
  const body = init?.body ? (typeof init.body === 'string' ? init.body : JSON.stringify(init.body)) : undefined;

  const safeUrl = redactLogUrl(urlString);
  console.info(`[RokuBridge] fetch(): ${method} ${safeUrl.substring(0, 80)}...`);

  // Map HTTP method to command string directly (like HttpRig.ts does)
  let command: string;
  switch (method) {
    case 'GET':
      command = 'Http.Get';
      break;
    case 'POST':
      command = 'Http.Post';
      break;
    case 'PUT':
      command = 'Http.Put';
      break;
    case 'DELETE':
      command = 'Http.Delete';
      break;
    case 'PATCH':
      command = 'Http.Patch';
      break;
    case 'HEAD':
      command = 'Http.Head';
      break;
    default:
      command = 'Http.Get';
  }

  console.info(`[RokuBridge] fetch() ${command} ${safeUrl} : ${JSON.stringify(redactLogHeaders(headers))} ${body !== undefined ? redactLogString(body) : ''}`);
  // Create async command and dispatch
  const asyncCommand = new AsyncCommand();
  asyncCommand.dispatch(command, {
    url: urlString,
    headers: headers,
    body: body,
  });


  // Return the promise after transforming the response
  return asyncCommand.promise!.then((response: any) => {
    console.info(`[RokuBridge] fetch() completed: status=${response?.status}`);


    // Safe, simple logging - avoid logging complex objects
    try {
      const hasJson = response?.json !== undefined;
      const hasText = response?.text !== undefined;
      console.info(`[RokuBridge] hasJson=${hasJson}, hasText=${hasText}`);

      if (hasText) {
        const textStr = String(response.text);
        console.info(`[RokuBridge] text length=${textStr.length}`);
        if (textStr.length > 0) {
          console.info(`[RokuBridge] text preview=${redactLogString(textStr).substring(0, 100)}`);
        }
      }

      if (response?.headers) {
        const ct = response.headers['content-type'] || response.headers['Content-Type'] || 'none';
        console.info(`[RokuBridge] Content-Type=${ct}`);
      }

      if (hasJson) {
        console.info(`[RokuBridge] json exists, type=${typeof response.json}`);
      }
    } catch (logErr: any) {
      console.error(`[RokuBridge] Log error: ${redactLogError(logErr)}`);

    }

    // Create a Response-like object from HsFetchResponse
    // Avoid using Map/Object.entries on Roku - use plain object for headers
    // Guard against undefined/invalid response object on Roku
    if (response == null) {
      console.warn('[RokuBridge] fetch() received null/undefined response');
      const emptyResponse: any = {
        ok: false,
        status: 0,
        statusText: 'No response',
        headers: {},
        _jsonData: undefined,
        _textData: undefined,
        json: () => { throw new Error('No response data'); },
        text: () => '',
      };
      return emptyResponse as unknown as Response;
    }

    let headersObj: Record<string, string> = {};
    try {
      const headers: JsonData = (response != null && response.headers) ? response.headers : {};
      for (const key in headers) {
        if (Object.keys(headers).includes(key)) {
          headersObj[key] = headers[key];
        } else {
          headersObj[key] = headers[key];
        }
      }
    } catch (headerErr: any) {
      console.error(`[RokuBridge] Header copy error: ${headerErr?.message || 'unknown'}`, headerErr);
      headersObj = (response != null && response.headers) ? response.headers : {};
    }

    // Attach Map-like methods to headersObj for consistent interface across success/error paths
    // This allows callers to use both headers['content-type'] and headers.get('content-type')
    (headersObj as any).get = (name: string) => {
      const lowerName = name.toLowerCase();
      for (const key in headersObj) {
        if (String(key).toLowerCase() === lowerName) {
          return headersObj[key];
        }
      }
      return null;
    };
    (headersObj as any).has = (name: string) => {
      const lowerName = name.toLowerCase();
      for (const key in headersObj) {
        if (String(key).toLowerCase() === lowerName) {
          return true;
        }
      }
      return false;
    };
    (headersObj as any).entries = () => {
      const entries: any[] = [];
      for (const key in headersObj) {
        entries.push([key, headersObj[key]]);
      }
      return entries;
    };

    // Store parsed JSON and text in closure variables to avoid property/method name conflicts
    // Use explicit null checks instead of optional chaining for Roku compatibility
    const parsedJson = (response != null && response.json !== undefined) ? response.json : undefined;
    const responseTextValue = (response != null && response.text !== undefined) ? response.text : undefined;

    // Create json method as arrow function assigned to variable (Roku-compatible)
    // NOTE: On Roku, Promise doesn't exist - return values directly.
    // HsPromise.then() chains will handle raw returns correctly.
    const jsonMethod = () => {
      console.info("My POLYFILL jsonMethod() called");
      console.info(`[RokuBridge] json() called`);

      if (parsedJson !== undefined) {
        console.info(`[RokuBridge] json() returning parsedJson`);
        return parsedJson;
      }

      if (responseTextValue) {
        const textStr = String(responseTextValue);
        console.info(`[RokuBridge] json() parsing text, length=${textStr.length}`);
        console.info(`[RokuBridge] json() text=${redactLogString(textStr).substring(0, 150)}`);

        try {
          const parsed = JSON.parse(textStr);
          console.info(`[RokuBridge] json() parse SUCCESS`);
          return parsed;
        } catch (parseError: any) {
          const errMsg = redactLogError(parseError);
          console.info(`[RokuBridge] json() parse FAILED: ${errMsg}`);
          console.info(`[RokuBridge] json() failed text=${redactLogString(textStr)}`);
          console.error(`[RokuBridge] json() parse error: ${errMsg}`);
          throw new Error(`JSON parse error: ${errMsg}`);
        }
      }

      console.warn(`[RokuBridge] json() no data available`);
      throw new Error('No JSON data available');
    };

    // Create text method as arrow function assigned to variable (Roku-compatible)
    // NOTE: On Roku, Promise doesn't exist - return values directly.
    const textMethod = () => {
      if (responseTextValue !== undefined) {
        return String(responseTextValue);
      }
      if (parsedJson !== undefined) {
        return JSON.stringify(parsedJson);
      }
      return '';
    };

    // CRITICAL: HsPromise strips function references when passing values between
    // .then() handlers on Roku (BrightScript serialization loses functions).
    // Store parsed data as plain properties so they survive the chain.
    // Callers should use _jsonData/_textData directly on Roku.

    // Safely extract response properties to avoid Roku "not DIM'd" errors
    const safeStatus = (response != null && typeof response.status === 'number') ? response.status : 0;
    const safeOk = (response != null && response.ok !== undefined) ? response.ok : (safeStatus >= 200 && safeStatus < 300);
    const safeStatusText = (response != null && response.statusText) ? String(response.statusText) : '';

    const responseObj: any = {
      ok: safeOk,
      status: safeStatus,
      statusText: safeStatusText,
      headers: headersObj,
      _jsonData: parsedJson,
      _textData: responseTextValue,
      json: jsonMethod,
      text: textMethod,
    };
    return responseObj as unknown as Response;
  }).catch((error: any) => {
    const safeErrorMessage = redactLogError(error);
    console.error(`[RokuBridge] fetch() ERROR :`, safeErrorMessage);
    console.error(`[RokuBridge] fetch() SOURCE :`, {
      backtrace: error?.rethrow_backtrace,
      message: safeErrorMessage,
    });


    // Safe error logging - avoid logging complex objects
    try {
      const errMsg = safeErrorMessage || 'unknown';
      const errNum = error?.number || '?';
      console.error(`[RokuBridge] fetch() failed: ${errMsg} (${errNum})`);

      if (error?.event) {
        try {
          const responseText = error.event.GetString ? String(error.event.GetString()) : '';
          console.info(`[RokuBridge] error event responseText length=${responseText.length}`);
          if (responseText.length > 0) {
            console.info(`[RokuBridge] error responseText=${redactLogString(responseText).substring(0, 150)}`);
          }
        } catch (e) {
          console.info(`[RokuBridge] Could not read error event text`);
        }
      }
    } catch (logErr: any) {
      console.info(`[RokuBridge] Error logging failed: ${redactLogError(logErr)}`);
    }

    // Check if error has event property (IHsFetchError from HsFetch)
    // This happens when HTTP request completes but returns non-2xx status code
    if (error?.event) {
      const event = error.event;
      const responseCode = error.responseCode ?? (event.GetResponseCode ? event.GetResponseCode() : 0);
      const statusText = event.GetFailureReason ? event.GetFailureReason() : (error.message || 'Unknown error');
      const responseText = event.GetString ? event.GetString() : '';
      const responseHeaders = event.GetResponseHeaders ? event.GetResponseHeaders() : {};

      // Normalize headers to lowercase keys (matching HsFetch behavior)
      const normalizedHeaders: Record<string, string> = {};
      const respHeaders: JsonData = responseHeaders || {};
      for (const key in respHeaders) {
        if (Object.keys(respHeaders).includes(key)) {
          normalizedHeaders[String(key).toLowerCase()] = String(respHeaders[key]);
        } else {
          normalizedHeaders[String(key).toLowerCase()] = String(respHeaders[key]);
        }
      }

      // Attach Map-like methods to normalizedHeaders for consistent interface
      // This allows callers to use both headers['content-type'] and headers.get('content-type')
      (normalizedHeaders as any).get = (name: string) => {
        const lowerName = name.toLowerCase();
        for (const key in normalizedHeaders) {
          if (String(key).toLowerCase() === lowerName) {
            return normalizedHeaders[key];
          }
        }
        return null;
      };
      (normalizedHeaders as any).has = (name: string) => {
        const lowerName = name.toLowerCase();
        for (const key in normalizedHeaders) {
          if (String(key).toLowerCase() === lowerName) {
            return true;
          }
        }
        return false;
      };
      (normalizedHeaders as any).entries = () => {
        const entries: any[] = [];
        for (const key in normalizedHeaders) {
          entries.push([key, normalizedHeaders[key]]);
        }
        return entries;
      };

      // Create a Response-like object even for error status codes
      // This matches standard fetch() behavior where errors still return Response objects
      // NOTE: On Roku, Promise doesn't exist - return values directly or throw errors.
      return {
        ok: false,
        status: responseCode,
        statusText: statusText,
        headers: normalizedHeaders, // Use normalizedHeaders with attached methods (consistent with success path)
        text: () => responseText,
        json: () => {
          if (responseText) {
            try {
              return JSON.parse(responseText);
            } catch (e) {
              throw new Error('Invalid JSON: ' + String(e));
            }
          }
          throw new Error('No JSON data available');
        },
      } as unknown as Response;
    }

    // For other errors (network failures, timeouts, etc.), create a generic error response
    // Standard fetch() would throw these, but we'll return an error Response for consistency
    // NOTE: On Roku, Promise doesn't exist - return values directly or throw errors.
    const emptyHeaders: Record<string, string> = {};
    // Attach Map-like methods for consistent interface
    (emptyHeaders as any).get = () => null;
    (emptyHeaders as any).has = () => false;
    (emptyHeaders as any).entries = () => [];
    return {
      ok: false,
      status: 0,
      statusText: error?.message || 'Network error',
      headers: emptyHeaders, // Use plain object with attached methods (consistent with success path)
      text: () => '',
      json: () => {
        throw error || new Error('No JSON data available');
      },
    } as unknown as Response;
  });

}
