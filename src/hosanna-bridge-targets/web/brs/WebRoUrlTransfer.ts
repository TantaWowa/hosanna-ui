/* eslint-disable @typescript-eslint/no-explicit-any */

import { WebBrsComponent } from './WebBrsComponent';
import { WebRoUrlEvent } from './WebRoUrlEvent';
import { WebRoMessagePort } from './WebRoMessagePort';
import { ISGROUrlTransfer } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebFileSystem } from '../device/WebFileSystem';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';

type WebRoUrlTransferMethodStatus = 'implemented' | 'unsupported' | 'browser-managed';

interface WebRoUrlTransferMethodBehavior {
  status: WebRoUrlTransferMethodStatus;
  notes: string;
}

export const WEB_RO_URL_TRANSFER_METHOD_MATRIX: Record<string, WebRoUrlTransferMethodBehavior> = {
  AsyncGetToString: {
    status: 'implemented',
    notes: 'Uses browser fetch and posts a roUrlEvent to the configured message port.',
  },
  AsyncPostFromString: {
    status: 'implemented',
    notes: 'Uses browser fetch with the current request method and posts a roUrlEvent.',
  },
  AsyncHead: {
    status: 'implemented',
    notes: 'Uses browser fetch HEAD and posts a roUrlEvent.',
  },
  AsyncGetToFile: {
    status: 'implemented',
    notes: 'Uses browser fetch and writes tmp:/, cachefs:/, common:/, or in-memory paths through WebFileSystem.',
  },
  AsyncPostFromFile: {
    status: 'implemented',
    notes: 'Reads the source path from WebFileSystem and posts it as multipart form data.',
  },
  AsyncPostFromFileToFile: {
    status: 'implemented',
    notes: 'Reads the source path from WebFileSystem, posts it, and writes the response through WebFileSystem.',
  },
  AsyncCancel: {
    status: 'implemented',
    notes: 'Aborts the active fetch through AbortController and emits a canceled roUrlEvent.',
  },
  EnableResume: {
    status: 'unsupported',
    notes: 'Browser implementation does not simulate Roku resume or partial file append semantics.',
  },
  GetToString: {
    status: 'unsupported',
    notes: 'Synchronous network APIs are unavailable in the browser target.',
  },
  PostFromString: {
    status: 'unsupported',
    notes: 'Synchronous network APIs are unavailable in the browser target.',
  },
  GetToFile: {
    status: 'unsupported',
    notes: 'Synchronous network APIs are unavailable in the browser target.',
  },
  PostFromFile: {
    status: 'unsupported',
    notes: 'Synchronous network APIs are unavailable in the browser target.',
  },
  InitClientCertificates: {
    status: 'unsupported',
    notes: 'Browser JavaScript cannot inject client certificates.',
  },
  SetCertificatesFile: {
    status: 'unsupported',
    notes: 'Browser JavaScript cannot load caller-supplied CA bundles.',
  },
  SetCertificatesDepth: {
    status: 'unsupported',
    notes: 'Browser JavaScript cannot control TLS verification depth.',
  },
  EnableHostVerification: {
    status: 'browser-managed',
    notes: 'Host verification is controlled by the browser TLS stack.',
  },
  EnablePeerVerification: {
    status: 'browser-managed',
    notes: 'Peer verification is controlled by the browser TLS stack.',
  },
};

const WEB_RO_URL_TRANSFER_SYNC_UNSUPPORTED_ERROR =
  'Synchronous roUrlTransfer APIs are not supported in the browser target';

const WEB_RO_URL_TRANSFER_CANCELED_REASON = 'Transfer canceled';
const WEB_RO_URL_TRANSFER_NETWORK_REASON = 'Network error';

export class WebRoUrlTransfer
  extends WebBrsComponent
  implements ISGROUrlTransfer
{
  @inject() protected fileSystem!: WebFileSystem;

  private defaultHeaders = {
    'User-Agent': 'Roku/DVP-9.0 (RokuOS 9.0; Device)',
    'Accept': 'application/json',
  };

  url: string = '';
  headers: Record<string, string> = {};
  requestMethod: string = 'GET';
  requestBody: string | null = null;
  cookies: string[] = [];
  port: WebRoMessagePort | null = null;
  identity: number = Math.floor(Math.random() * 10000);
  abortController: AbortController | null = null; // Controller to manage request cancellation
  private timeoutMs = 0;
  private timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  private activeRequestId = 0;
  private lastFailureReason = '';
  private cookiesEnabled = false;

  _retainBodyOnError = true;
  httpVersion = 'HTTP/1.1';

  constructor() {
    super('roUrlTransfer');
  }

  // Cookie handling
  GetCookies(domain: string, path: string) {
    if (typeof document === 'undefined') return [];
    const cookies = document.cookie
      .split('; ')
      .filter((cookie) => cookie.startsWith(`${domain}${path}`));
    return cookies;
  }

  // Certificate handling is browser-managed and cannot be controlled from JS.
  InitClientCertificates(): boolean {
    console.warn(
      'WebRoUrlTransfer.InitClientCertificates is unsupported: browsers do not expose client certificate injection to JavaScript.'
    );
    return false;
  }

  SetCertificatesDepth(depth: number): boolean {
    console.warn(
      `WebRoUrlTransfer.SetCertificatesDepth(${depth}) is unsupported: browsers manage TLS verification depth.`
    );
    return false;
  }

  SetCertificatesFile(_path: string): boolean {
    // Browser TLS owns CA verification. This is a routine no-op for Roku-
    // compatible callers, so avoid emitting one warning per asset transfer.
    return false;
  }

  AsyncCancel(): boolean {
    if (!this.abortController) {
      return false;
    }
    this.setFailureReason(WEB_RO_URL_TRANSFER_CANCELED_REASON);
    this.abortController.abort();
    return true;
  }

  // Async HEAD request wrapper
  Head(): boolean {
    this._AsyncHead().then((success) => {
      if (!success) {
        console.warn('HEAD request failed.');
      }
    });
    return true;
  }

  private async _AsyncHead(): Promise<boolean> {
    try {
      const response = await this.fetchWithCurrentSettings({ method: 'HEAD', body: null });
      const headers = getRoUrlHeadersFromFetchHeaders(response.headers);

      this.postUrlEvent('', response.status, response.statusText, headers);
      return response.ok;
    } catch (error) {
      this.postFetchError(error);
      return false;
    }
  }

  EnableResume(enable: boolean): boolean {
    console.warn(
      `WebRoUrlTransfer.EnableResume(${enable}) is unsupported: browser fetch cannot provide Roku-compatible resume and partial file append semantics.`
    );
    return false;
  }

  // Retain body on error support (mocked)
  RetainBodyOnError(retain: boolean): boolean {
    this._retainBodyOnError = retain;
    return true;
  }

  // HTTP version setting (mocked for compatibility)
  SetHttpVersion(version: string) {
    this.httpVersion = version;
  }

  // Set minimum transfer rate (mocked)
  SetMinimumTransferRate(
    bytes_per_second: number,
    period_in_seconds: number
  ): boolean {
    if (bytes_per_second <= 0 || period_in_seconds <= 0) {
      this.timeoutMs = 0;
      return true;
    }
    this.timeoutMs = period_in_seconds * 1000;
    return true;
  }

  // Async HEAD request
  AsyncHead(): boolean {
    this._AsyncHead().then((success) => {
      if (!success) {
        console.warn('HEAD request failed.');
      }
    });
    return true;
  }

  // AsyncPostFromFileToFile with immediate sync response (returns true to emulate successful scheduling)
  AsyncPostFromFileToFile(fromFile: string, toFile: string): boolean {
    this._AsyncPostFromFileToFile(fromFile, toFile).then((success) => {
      if (!success) {
        console.warn(
          `Failed to complete AsyncPostFromFileToFile from ${fromFile} to ${toFile}`
        );
      }
    });
    return true;
  }

  // Core URL transfer methods
  SetUrl(url: string): void {
    this.url = url;
  }

  GetUrl(): string {
    return this.url;
  }

  // Changes the request method from the normal GET, HEAD or POST to the value passed as a string
  SetRequest(req: string): void {
    this.requestMethod = req.toUpperCase();
  }

  // Returns the current request method
  GetRequest(): string {
    return this.requestMethod || '';
  }

  SetMessagePort(port: WebRoMessagePort) {
    this.port = port;
  }

  GetMessagePort() {
    return this.port;
  }

  private getHeaders() {
    if (this.requestMethod === 'GET' || this.requestMethod === 'HEAD') {
      return { ...this.defaultHeaders, ...this.headers };
    }
    return { ...this.defaultHeaders, 'Content-Type': 'application/json', ...this.headers };
  }

  private buildFetchOptions(overrides: RequestInit = {}): RequestInit {
    const options: RequestInit = {
      method: this.requestMethod,
      headers: this.getHeaders(),
      body: this.canSendRequestBody(this.requestMethod)
        ? typeof this.requestBody === 'string'
          ? this.requestBody
          : JSON.stringify(this.requestBody ?? '')
        : null,
      credentials: this.cookiesEnabled || this.cookies.length ? 'include' : 'same-origin',
      ...overrides,
    };
    return options;
  }

  private canSendRequestBody(method: string): boolean {
    return !['GET', 'HEAD'].includes(method.toUpperCase());
  }

  private async fetchWithCurrentSettings(overrides: RequestInit = {}): Promise<Response> {
    this.startRequestTimeout();
    const signal = this.abortController?.signal;
    const options = this.buildFetchOptions({ ...overrides, signal });
    try {
      return await this.fetchUrl(options);
    } finally {
      this.clearRequestTimeout();
    }
  }

  private async fetchUrl(options: RequestInit): Promise<Response> {
    try {
      return await fetch(this.url, options);
    } catch (error) {
      if (options.signal && isFetchAbortSignalBrandError(error)) {
        this.abortController = null;
        return fetch(this.url, { ...options, signal: undefined });
      }
      throw error;
    }
  }

  private startRequestTimeout(): void {
    this.activeRequestId += 1;
    this.abortController = new AbortController();
    if (this.timeoutMs > 0) {
      const requestId = this.activeRequestId;
      this.timeoutHandle = setTimeout(() => {
        if (requestId === this.activeRequestId && this.abortController) {
          this.setFailureReason(`Transfer timed out after ${this.timeoutMs}ms`);
          this.abortController.abort();
        }
      }, this.timeoutMs);
    }
  }

  private clearRequestTimeout(): void {
    if (this.timeoutHandle) {
      clearTimeout(this.timeoutHandle);
      this.timeoutHandle = null;
    }
    this.abortController = null;
  }

  async initiateFetch() {
    this.startRequestTimeout();
    const options = this.buildFetchOptions({ signal: this.abortController!.signal });

    try {
      const response = await this.fetchUrl(options);
      const responseText = await response.text();
      const failureReason = !response.ok && this._retainBodyOnError && responseText.trim()
        ? responseText
        : response.statusText;
      const event = new WebRoUrlEvent(
        this.identity,
        responseText,
        response.status,
        failureReason,
        getRoUrlHeadersFromFetchHeaders(response.headers)
      );
      this.setFailureReason(response.ok ? '' : failureReason);
      if (this.port) {
        console.info(`[AsyncReturn] WebRoUrlTransfer pushing response identity=${this.identity} status=${response.status}`);
        this.port.pushMessage(event);
      }
    } catch (error: any) {
      this.postFetchError(error);
    } finally {
      this.clearRequestTimeout();
    }
  }

  AsyncGetToString(): boolean {
    this.requestMethod = 'GET';
    void this.initiateFetch();
    return true;
  }

  AsyncPostFromString(request: string): boolean {
    if (this.requestMethod === 'GET' || this.requestMethod === 'HEAD') {
      this.requestMethod = 'POST';
    }
    this.requestBody = request;
    void this.initiateFetch();
    return true;
  }

  // Add headers and cookies
  AddHeader(name: string, value: string): boolean {
    this.headers[name] = value;
    return true;
  }

  SetHeaders(nameValueMap: Record<string, string>): boolean {
    this.headers = { ...this.headers, ...nameValueMap };
    return true;
  }

  AddCookies(cookies: any): boolean {
    if (Array.isArray(cookies)) {
      this.cookies.push(...cookies);
      return true;
    }
    if (typeof cookies === 'string') {
      this.cookies.push(cookies);
      return true;
    }
    if (cookies && typeof cookies === 'object') {
      for (const [key, value] of Object.entries(cookies)) {
        this.cookies.push(`${key}=${String(value)}`);
      }
      return true;
    }
    return false;
  }

  ClearCookies(): void {
    this.cookies = [];
  }

  EnableCookies(): void {
    this.cookiesEnabled = true;
  }

  // Event handling methods
  GetIdentity(): number {
    return this.identity;
  }

  GetFailureReason(): string {
    return this.lastFailureReason;
  }

  // Sync wrapper for AsyncGetToFile
  AsyncGetToFile(filename: string): boolean {
    this._AsyncGetToFile(filename).then((success) => {
      if (!success) {
        console.warn(
          `Failed to complete GetToFile operation for ${filename}`
        );
      }
    });
    return true; // Returns immediately, non-blocking
  }

  private async _AsyncGetToFile(filename: string): Promise<boolean> {
    try {
      const response = await this.fetchWithCurrentSettings({ method: 'GET', body: null });
      if (!response.ok) {
        this.postUrlEvent('', response.status, response.statusText, getRoUrlHeadersFromFetchHeaders(response.headers));
        return false;
      }

      const contentType = getResponseContentType(response);
      let didWrite: boolean;
      if (isTextContentType(contentType)) {
        didWrite = this.fileSystem.writeFile(filename, await this.getResponseText(response), contentType);
      } else {
        didWrite = this.fileSystem.writeBytes(filename, await this.getResponseBytes(response), contentType);
      }
      if (!didWrite) {
        this.postUrlEvent('', 0, `Failed to write downloaded file: ${filename}`, {});
        return false;
      }

      // Create a successful fetch event for the port
      this.postUrlEvent('', response.status, response.statusText, getRoUrlHeadersFromFetchHeaders(response.headers));
      return true;
    } catch (error) {
      console.error('Error during _AsyncGetToFile:', error);
      this.postUrlEvent('', -1, this.toFailureReason(error), {});
      return false;
    }
  }

  private toFailureReason(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
  // Sync wrapper for AsyncPostFromFile
  AsyncPostFromFile(filename: string): boolean {
    this._AsyncPostFromFile(filename).then((success) => {
      if (!success) {
        console.warn(
          `Failed to complete PostFromFile operation for ${filename}`
        );
      }
    });
    return true;
  }

  private getFileBlob(filename: string): Blob {
    const fileText = this.fileSystem.readFile(filename);
    if (fileText === null) {
      throw new Error(`File ${filename} not found`);
    }
    return new Blob([fileText], { type: 'text/plain' });
  }

  private async _AsyncPostFromFile(filename: string): Promise<boolean> {
    try {
      const formData = new FormData();
      formData.append('file', this.getFileBlob(filename), filename);

      const response = await this.fetchWithCurrentSettings({
        method: 'POST',
        body: formData,
      });

      this.postUrlEvent(
        await response.text(),
        response.status,
        response.statusText,
        getRoUrlHeadersFromFetchHeaders(response.headers)
      );
      return response.ok;
    } catch (error) {
      console.error('Error during _AsyncPostFromFile:', error);
      this.postFetchError(error);
      return false;
    }
  }

  PostFromFileToFile(fromFile: string, toFile: string): boolean {
    this._AsyncPostFromFileToFile(fromFile, toFile).then((success) => {
      if (!success) {
        console.warn(
          `Failed to complete PostFromFileToFile operation for ${fromFile} to ${toFile}`
        );
      }
    });
    return true;
  }

  private async _AsyncPostFromFileToFile(
    fromFile: string,
    toFile: string
  ): Promise<boolean> {
    try {
      const formData = new FormData();
      formData.append('file', this.getFileBlob(fromFile), fromFile);

      const response = await this.fetchWithCurrentSettings({
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const contentType = getResponseContentType(response);
        let didWrite: boolean;
        if (isTextContentType(contentType)) {
          didWrite = this.fileSystem.writeFile(toFile, await this.getResponseText(response), contentType);
        } else {
          didWrite = this.fileSystem.writeBytes(toFile, await this.getResponseBytes(response), contentType);
        }
        if (!didWrite) {
          this.postUrlEvent('', 0, `Failed to write downloaded file: ${toFile}`, {});
          return false;
        }

        this.postUrlEvent('', response.status, response.statusText, getRoUrlHeadersFromFetchHeaders(response.headers));
        return true;
      }
      this.postUrlEvent('', response.status, response.statusText, getRoUrlHeadersFromFetchHeaders(response.headers));
      return false;
    } catch (error) {
      console.error('Error during _AsyncPostFromFileToFile:', error);
      this.postUrlEvent('', 0, 'Network error', {});
      return false;
    }
  }

  private async getResponseText(response: Response): Promise<string> {
    if (typeof response.text === 'function') {
      return response.text();
    }
    return new TextDecoder().decode(await this.getResponseBytes(response));
  }

  private async getResponseBytes(response: Response): Promise<Uint8Array> {
    if (typeof response.arrayBuffer === 'function') {
      return new Uint8Array(await response.arrayBuffer());
    }
    if (typeof response.blob === 'function') {
      return this.getBlobBytes(await response.blob());
    }
    throw new Error('Response body cannot be read');
  }

  private async getBlobBytes(blob: Blob): Promise<Uint8Array> {
    if (typeof blob.arrayBuffer === 'function') {
      return new Uint8Array(await blob.arrayBuffer());
    }
    if (typeof FileReader !== 'undefined') {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error ?? new Error('Failed to read response blob'));
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
        reader.readAsArrayBuffer(blob);
      });
    }
    throw new Error('Blob body cannot be read');
  }

  private postUrlEvent(body: string, status: number, statusText: string, headers: Record<string, string>): void {
    this.setFailureReason(status >= 200 && status < 400 ? '' : statusText);
    if (!this.port) return;
    const event = new WebRoUrlEvent(this.identity, body, status, statusText, headers);
    this.port.pushMessage(event);
  }

  private postFetchError(error: unknown): void {
    const failureReason = this.toFetchFailureReason(error);
    this.setFailureReason(failureReason);
    this.postUrlEvent('', 0, failureReason, {});
  }

  private toFetchFailureReason(error: unknown): string {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return this.lastFailureReason || WEB_RO_URL_TRANSFER_CANCELED_REASON;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      return this.lastFailureReason || WEB_RO_URL_TRANSFER_CANCELED_REASON;
    }
    return error instanceof Error ? error.message : WEB_RO_URL_TRANSFER_NETWORK_REASON;
  }

  private setFailureReason(reason: string): void {
    this.lastFailureReason = reason;
  }

  // Encoding and verification
  Escape(text: string): string {
    return encodeURIComponent(text);
  }

  Unescape(text: string): string {
    return decodeURIComponent(text);
  }

  UrlEncode(url: string): string {
    return encodeURIComponent(url);
  }

  EnableEncodings(enable: boolean): boolean {
    return true;
  }

  EnableHostVerification(enable: boolean): boolean {
    console.warn(
      `WebRoUrlTransfer.EnableHostVerification(${enable}) is browser-managed and cannot override browser TLS policy.`
    );
    return true;
  }

  EnablePeerVerification(enable: boolean): boolean {
    console.warn(
      `WebRoUrlTransfer.EnablePeerVerification(${enable}) is browser-managed and cannot override browser TLS policy.`
    );
    return true;
  }

  EnableFreshConnection(enable: boolean): boolean {
    console.warn('The Roku OS no longer supports this function.');
    return true;
  }

  SetUserAndPassword(user: string, password: string): boolean {
    // Store user and password for request
    this.headers['Authorization'] = 'Basic ' + btoa(`${user}:${password}`);
    return true;
  }

  // Synchronous methods that should throw an error
  GetToString(): string {
    throw new Error(WEB_RO_URL_TRANSFER_SYNC_UNSUPPORTED_ERROR);
  }

  PostFromString(request: string): number {
    throw new Error(WEB_RO_URL_TRANSFER_SYNC_UNSUPPORTED_ERROR);
  }

  GetToFile(filename: string): number {
    throw new Error(WEB_RO_URL_TRANSFER_SYNC_UNSUPPORTED_ERROR);
  }

  PostFromFile(filename: string): number {
    throw new Error(WEB_RO_URL_TRANSFER_SYNC_UNSUPPORTED_ERROR);
  }
}

function isTextContentType(contentType: string): boolean {
  return /^(text\/|application\/(json|xml|javascript)|.*\+(json|xml)\b)/i.test(contentType);
}

function getResponseContentType(response: Response): string {
  return response.headers.get('content-type') ?? '';
}

function isFetchAbortSignalBrandError(error: unknown): boolean {
  return error instanceof TypeError &&
    error.message.includes('Expected signal') &&
    error.message.includes('AbortSignal');
}

function getRoUrlHeadersFromFetchHeaders(
  headers: Headers
): Record<string, string> {
  const headerObj: Record<string, string> = {};
  headers.forEach((value: string, key: string) => {
    headerObj[key] = value;
  });
  return headerObj;
}
