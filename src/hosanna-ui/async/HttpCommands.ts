import { HsFetchOptions, IHsFetchError } from '@hs-src/hosanna-bridge-http/HosannaFetch';
import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { redactLogError, redactLogHeaders, redactLogUrl, redactLogValue } from '@hs-src/hosanna-bridge-core/log-redaction';
import { createPortPromise, HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { ISGROFileSystem, ISGROMessagePort, ISGROURLEvent, ISGROUrlTransfer } from '@hs-src/hosanna-bridge-core/brs-api';
import { commandCategory, AbstractAsyncHandler, command } from './AbstractAsyncHandler';
import { AsyncCommandState, IAsyncCommand } from './AsyncApi';
import { HttpArgs, HttpDownloadFileArgs, HttpDownloadFileResult, HttpMethod } from './http-commands-api';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';

/**
 * HttpCommands provides async HTTP request handlers for GET, POST, PATCH, PUT, DELETE, and HEAD methods.
 *
 * @remarks
 * - Integrates with the async command system for HTTP operations.
 * - Supports mock responses for testing via developer utilities.
 * - Uses dependency injection for fetch and developer utilities.
 */
@commandCategory('Http')
export class HttpCommands extends AbstractAsyncHandler {
  /**
   * Retains native transfer objects until their URL events settle. Roku cancels
   * an roUrlTransfer when no BrightScript reference remains.
   */
  private activeFileDownloads: Record<string, {
    request: ISGROUrlTransfer;
    port: ISGROMessagePort;
  }> = {};

  /**
   * Handles HTTP GET requests.
   * @param command The async command containing HTTP arguments.
   */
  @command('Get')
  get(command: IAsyncCommand<HttpArgs>) {
    this.execute(command, HttpMethod.GET);
  }

  /**
   * Handles HTTP POST requests.
   * @param command The async command containing HTTP arguments.
   */
  @command('Post')
  post(command: IAsyncCommand<HttpArgs>) {
    this.execute(command, HttpMethod.POST);
  }

  /**
   * Handles HTTP PATCH requests.
   * @param command The async command containing HTTP arguments.
   */
  @command('Patch')
  patch(command: IAsyncCommand<HttpArgs>) {
    this.execute(command, HttpMethod.PATCH);
  }

  /**
   * Handles HTTP PUT requests.
   * @param command The async command containing HTTP arguments.
   */
  @command('Put')
  put(command: IAsyncCommand<HttpArgs>) {
    this.execute(command, HttpMethod.PUT);
  }

  /**
   * Handles HTTP DELETE requests.
   * @param command The async command containing HTTP arguments.
   */
  @command('Delete')
  delete(command: IAsyncCommand<HttpArgs>) {
    this.execute(command, HttpMethod.DELETE);
  }

  /**
   * Handles HTTP HEAD requests.
   * @param command The async command containing HTTP arguments.
   */
  @command('Head')
  head(command: IAsyncCommand<HttpArgs>) {
    this.execute(command, HttpMethod.HEAD);
  }

  @command('DownloadFile')
  downloadFile(command: IAsyncCommand<HttpDownloadFileArgs>) {
    const args = command.args ?? { url: '', path: '' };
    return this.executeDownloadFile(args)
      .then((result) => {
        this.complete({
          id: command.id,
          data: result,
          state: result.success ? AsyncCommandState.Completed : AsyncCommandState.Failed,
        });
      })
      .catch((reason) => {
        this.complete({
          id: command.id,
          data: {
            url: args.url,
            path: args.path,
            success: false,
            error: String(reason),
          } as HttpDownloadFileResult,
          state: AsyncCommandState.Failed,
        });
      });
  }

  /**
   * Executes an HTTP request with the specified method.
   * @param command The async command containing HTTP arguments.
   * @param method The HTTP method to use.
   */
  private execute(command: IAsyncCommand<HttpArgs>, method: HttpMethod) {
    const url = command.args!.url;
    const options: HsFetchOptions = this.getOptionsFromCommnad(command);
    options.method = method;

    console.info('[HTTP] ', options?.method, ':', redactLogUrl(url), 'with headers', redactLogHeaders(options.headers), 'and body', redactLogValue(options.body));

    if (this.returnMockResponseIfActive(command, options, url)) {
      if (this.developerUtils.getFlag<boolean>('hsFetch.showMockSystemMessages', true) !== false) {
        HosannaAppUtils.sendSystemMessage(SystemMessageLevel.Warn, `Mocked call: ${options?.method} ${url}`)
      }
      return;
    }

    return this.hsFetch.fetch(url, options)
      .then((response: IHsFetchResponse) => {
        if (options.contextData !== undefined) {
          response.contextData = options.contextData;
        }
        this.invokePostProcessFunctionIfPresent(options, response);
        this.complete({
          id: command.id,
          data: response,
          state: AsyncCommandState.Completed,
        });
      })
      .catch((reason: unknown) => {
        let data = reason;
        const error = reason as IHsFetchError | undefined;
        if (error && typeof error === 'object' && typeof error.responseCode === 'number'
          && error.responseCode >= 100 && error.responseCode < 600
          && (error.responseCode < 200 || error.responseCode >= 300)
          && typeof error.message === 'string') {
          const failure: IHsFetchError = {
            name: typeof error.name === 'string' ? error.name : 'Error',
            message: error.message,
            responseCode: error.responseCode,
          };
          try {
            const entries = error.event?.GetResponseHeadersArray() ?? [];
            let headers: Record<string, string> = {};
            for (const entry of entries) headers = { ...headers, ...entry };
            if (Object.keys(headers).length > 0) failure.headers = headers;
          } catch {
            // A network failure may not expose response headers.
          }
          if (typeof error.body === 'string') failure.body = error.body;
          if (typeof error.stack === 'string') failure.stack = error.stack;
          data = failure;
        }
        this.complete({
          id: command.id,
          data,
          state: AsyncCommandState.Failed,
        });
      });
  }

  private executeDownloadFile(args: HttpDownloadFileArgs): HsPromise<HttpDownloadFileResult> {
    return new HsPromise<HttpDownloadFileResult>((resolve) => {
      const url = args.url ?? '';
      const path = args.path ?? '';
      if (!url || !path) {
        resolve({ url, path, success: false, error: 'Download url and path are required' });
        return;
      }

      const partialPath = path + '.partial';
      const fs = this.createFileSystem();
      try {
        this.ensureDirectory(fs, this.getDirectoryPath(path));
        this.deleteIfExists(fs, partialPath);
      } catch (error) {
        resolve({ url, path, success: false, error: String(error) });
        return;
      }

      const transfer = this.createUrlTransfer();
      const port = this.createMessagePort();
      const requestId = String(transfer.GetIdentity());
      transfer.SetCertificatesFile('common:/certs/ca-bundle.crt');
      transfer.SetUrl(url);
      transfer.SetMessagePort(port);

      const headers = args.headers ?? {};
      for (const [key, value] of Object.entries(headers)) {
        transfer.AddHeader(key, value);
      }

      this.activeFileDownloads[requestId] = { request: transfer, port };
      if (!transfer.AsyncGetToFile(partialPath)) {
        delete this.activeFileDownloads[requestId];
        this.deleteIfExists(fs, partialPath);
        resolve({ url, path, success: false, error: 'Failed to start file download' });
        return;
      }

      createPortPromise<ISGROURLEvent>(port, args.timeoutMs ?? 30000)
        .then((event) => {
          const status = this.getResponseCode(event);
          if (status < 200 || status >= 300) {
            this.deleteIfExists(fs, partialPath);
            resolve({ url, path, success: false, status, error: this.getFailureReason(event) });
            return;
          }
          try {
            this.deleteIfExists(fs, path);
            if (!fs.Rename(partialPath, path)) {
              this.deleteIfExists(fs, partialPath);
              resolve({ url, path, success: false, status, error: 'Failed to rename downloaded file' });
              return;
            }
          } catch (error) {
            this.deleteIfExists(fs, partialPath);
            resolve({ url, path, success: false, status, error: String(error) });
            return;
          }
          resolve({ url, path, success: true, status });
        })
        .catch((reason) => {
          this.deleteIfExists(fs, partialPath);
          resolve({ url, path, success: false, error: String(reason) });
        })
        .finally(() => {
          delete this.activeFileDownloads[requestId];
        });
    });
  }

  /**
   * Extracts fetch options from the async command.
   * @param command The async command containing HTTP arguments.
   * @returns The fetch options.
   */
  private getOptionsFromCommnad(command: IAsyncCommand<HttpArgs>): HsFetchOptions {
    return command.args as HsFetchOptions ?? {};
  }

  protected createFileSystem(): ISGROFileSystem {
    return CreateObject<ISGROFileSystem>('roFileSystem');
  }

  protected createMessagePort(): ISGROMessagePort {
    return CreateObject<ISGROMessagePort>('roMessagePort');
  }

  protected createUrlTransfer(): ISGROUrlTransfer {
    return CreateObject<ISGROUrlTransfer>('roUrlTransfer');
  }

  private ensureDirectory(fs: ISGROFileSystem, dirPath: string): void {
    if (!dirPath) return;
    const volumeMatch = dirPath.match(/^([a-zA-Z0-9]+:)\/(.*)$/);
    if (volumeMatch) {
      let current = volumeMatch[1];
      const parts = volumeMatch[2].split('/').filter((part) => part.length > 0);
      for (const part of parts) {
        current = current + '/' + part;
        fs.CreateDirectory(current);
      }
      return;
    }

    let current = '';
    const parts = dirPath.split('/').filter((part) => part.length > 0);
    for (const part of parts) {
      current = current + '/' + part;
      fs.CreateDirectory(current);
    }
  }

  private getDirectoryPath(path: string): string {
    const index = path.lastIndexOf('/');
    return index > 0 ? path.substring(0, index) : '';
  }

  private deleteIfExists(fs: ISGROFileSystem, path: string): void {
    try {
      if (fs.Exists(path)) {
        fs.Delete(path);
      }
    } catch {
      // Best effort cleanup.
    }
  }

  private getResponseCode(event: ISGROURLEvent): number {
    try {
      return event.GetResponseCode();
    } catch {
      return 0;
    }
  }

  private getFailureReason(event: ISGROURLEvent): string {
    try {
      return event.GetFailureReason();
    } catch {
      return 'File download failed';
    }
  }

  /**
   * Invokes the post-process function from options with the response, if present.
   * The caller is responsible for setting response.contextData (for example in execute() or the mock path)
   * before this helper is called; this method does not modify response.contextData.
   */
  private invokePostProcessFunctionIfPresent(options: HsFetchOptions, response: IHsFetchResponse): void {
    if (!options.postProcessFunction) {
      return;
    }
    try {
      const resolvedFunc = hs_resolveAsyncFunctionPointer(options.postProcessFunction);
      resolvedFunc(response);
    } catch (e) {
      console.error('[HTTP] Error in postProcessFunction:', redactLogError(e));
    }
  }

  /**
   * Returns a mock response if one is configured for the request.
   * @param command The async command.
   * @param options The fetch options.
   * @param url The request URL.
   * @returns True if a mock response was returned, false otherwise.
   */
  private returnMockResponseIfActive(command: IAsyncCommand<HttpArgs>, options: HsFetchOptions, url: string): boolean {
    const storedResponse = this.developerUtils.getMockResponseForHttpRequest(options.method!, url);
    if (storedResponse) {
      // Use a copy so we never mutate the shared stored mock (avoids leaking contextData to later requests).
      const response = { ...storedResponse, contextData: options.contextData };
      this.invokePostProcessFunctionIfPresent(options, response);
      // Mark all responses as Completed (matching real HTTP behavior where resolved responses are Completed)
      this.complete({
        id: command.id,
        data: response,
        state: AsyncCommandState.Completed,
      });
      return true;
    }
    return false;
  }
}
