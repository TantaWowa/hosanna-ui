import { ISGROMessagePort, ISGROUrlTransfer } from '@hs-src/hosanna-bridge-core/brs-api';
import { HsPromise } from './Promises';

export type ServiceFailureReason =
  | 'unsupported'
  | 'permissionDenied'
  | 'unavailable'
  | 'cancelled'
  | 'nativeError';

export type ServiceResult<T = unknown> =
  | { ok: true; value?: T }
  | { ok: false; reason: ServiceFailureReason; message?: string; details?: unknown };

export type AsyncServiceResult<T = unknown> = HsPromise<ServiceResult<T>>;

export function createServiceSuccess<T>(value?: T): ServiceResult<T> {
  return value === undefined ? { ok: true } : { ok: true, value };
}

export function createServiceFailure(
  reason: ServiceFailureReason,
  message?: string,
  details?: unknown,
): ServiceResult<never> {
  const result: ServiceResult<never> = { ok: false, reason };
  if (message !== undefined) result.message = message;
  if (details !== undefined) result.details = details;
  return result;
}

export function createAsyncServiceResult<T>(result: ServiceResult<T>): AsyncServiceResult<T> {
  return new HsPromise<ServiceResult<T>>((resolve) => {
    resolve(result);
  });
}

export function createAsyncServiceFailure<T = unknown>(
  reason: ServiceFailureReason,
  message?: string,
  details?: unknown,
): AsyncServiceResult<T> {
  return createAsyncServiceResult<T>(createServiceFailure(reason, message, details));
}

export interface FileTransferRequest {
  url: string;
  path: string;
  headers?: Record<string, string>;
}

export interface FileUploadRequest {
  url: string;
  sourcePath: string;
  destinationPath?: string;
  headers?: Record<string, string>;
}

export interface IFileTransferManager {
  downloadFile(request: FileTransferRequest): ServiceResult<{ path: string }>;
  uploadFile(request: FileUploadRequest): ServiceResult<{ path?: string }>;
  cancel(): ServiceResult;
}

export type NetworkConnectionType = 'wifi' | 'cellular' | 'none' | 'unknown';

export interface NetworkStatus {
  connected: boolean;
  connectionType: NetworkConnectionType;
}

export type NetworkStatusListener = (status: NetworkStatus) => void;

export interface INetworkManager {
  getStatus(): ServiceResult<NetworkStatus>;
  addStatusListener(listener: NetworkStatusListener): ServiceResult<() => void>;
}

export type AppLifecycleState = 'active' | 'background' | 'inactive' | 'unknown';

export type AppLifecycleListener = (state: AppLifecycleState) => void;

export interface AppLaunchInfo {
  url?: string;
  restoredState?: unknown;
}

export interface IAppLifecycleManager {
  getState(): ServiceResult<AppLifecycleState>;
  addStateListener(listener: AppLifecycleListener): ServiceResult<() => void>;
  getLaunchInfo(): ServiceResult<AppLaunchInfo>;
  /** Future launch events only. Subscribe before reading getLaunchInfo for the initial URL. */
  addLaunchListener?(listener: (info: AppLaunchInfo) => void): ServiceResult<() => void>;
}

export class SceneGraphFileTransferManager implements IFileTransferManager {
  private activeTransfer?: ISGROUrlTransfer;

  downloadFile(request: FileTransferRequest): ServiceResult<{ path: string }> {
    if (!request.url || !request.path) {
      return createServiceFailure('unavailable', 'A URL and destination path are required.');
    }

    const transfer = this.createTransfer(request.headers);
    transfer.SetUrl(request.url);
    transfer.AsyncGetToFile(request.path);
    this.activeTransfer = transfer;
    return createServiceSuccess({ path: request.path });
  }

  uploadFile(request: FileUploadRequest): ServiceResult<{ path?: string }> {
    if (!request.url || !request.sourcePath) {
      return createServiceFailure('unavailable', 'A URL and source path are required.');
    }

    const transfer = this.createTransfer(request.headers);
    transfer.SetUrl(request.url);
    if (request.destinationPath) {
      transfer.AsyncPostFromFileToFile(request.sourcePath, request.destinationPath);
    } else {
      transfer.AsyncPostFromString(request.sourcePath);
    }
    this.activeTransfer = transfer;
    return createServiceSuccess({ path: request.destinationPath });
  }

  cancel(): ServiceResult {
    if (!this.activeTransfer) {
      return createServiceFailure('unavailable', 'There is no active file transfer.');
    }
    this.activeTransfer.AsyncCancel();
    this.activeTransfer = undefined;
    return createServiceSuccess();
  }

  private createTransfer(headers: Record<string, string> | undefined): ISGROUrlTransfer {
    const transfer = CreateObject<ISGROUrlTransfer>('roUrlTransfer');
    const port = CreateObject<ISGROMessagePort>('roMessagePort');
    transfer.SetMessagePort(port);
    if (headers) {
      for (const name in headers) {
        transfer.AddHeader(name, headers[name]);
      }
    }
    return transfer;
  }
}

export class BasicNetworkManager implements INetworkManager {
  getStatus(): ServiceResult<NetworkStatus> {
    const navigatorLike = typeof navigator !== 'undefined'
      ? navigator as Navigator & { onLine?: boolean; connection?: { type?: string; effectiveType?: string } }
      : undefined;
    const connected = navigatorLike?.onLine !== false;
    const rawType = navigatorLike?.connection?.type ?? navigatorLike?.connection?.effectiveType;
    return createServiceSuccess({
      connected,
      connectionType: normalizeConnectionType(rawType, connected),
    });
  }

  addStatusListener(listener: NetworkStatusListener): ServiceResult<() => void> {
    const eventTarget = globalThis as unknown as {
      addEventListener?: (type: string, listener: () => void) => void;
      removeEventListener?: (type: string, listener: () => void) => void;
    };
    if (!eventTarget.addEventListener || !eventTarget.removeEventListener) {
      return createServiceFailure('unsupported', 'Network status events are not available on this runtime.');
    }
    const handler = () => {
      const status = this.getStatus();
      if (status.ok && status.value) listener(status.value);
    };
    eventTarget.addEventListener('online', handler);
    eventTarget.addEventListener('offline', handler);
    return createServiceSuccess(() => {
      if (eventTarget.removeEventListener) {
        eventTarget.removeEventListener('online', handler);
        eventTarget.removeEventListener('offline', handler);
      }
    });
  }
}

export class BasicAppLifecycleManager implements IAppLifecycleManager {
  getState(): ServiceResult<AppLifecycleState> {
    const state = (globalThis as Record<string, unknown>).__HS_APP_LIFECYCLE_STATE;
    if (state === 'active' || state === 'background' || state === 'inactive') {
      return createServiceSuccess(state);
    }
    return createServiceSuccess('active');
  }

  addStateListener(_listener: AppLifecycleListener): ServiceResult<() => void> {
    return createServiceFailure('unsupported', 'App lifecycle events are not available on this runtime.');
  }

  getLaunchInfo(): ServiceResult<AppLaunchInfo> {
    const globalRecord = globalThis as Record<string, unknown>;
    const url = typeof globalRecord.__HS_APP_LAUNCH_URL === 'string'
      ? globalRecord.__HS_APP_LAUNCH_URL
      : undefined;
    return createServiceSuccess({
      url,
      restoredState: globalRecord.__HS_APP_RESTORED_STATE,
    });
  }
}

function normalizeConnectionType(rawType: string | undefined, connected: boolean): NetworkConnectionType {
  if (!connected) return 'none';
  if (rawType === 'wifi' || rawType === 'cellular' || rawType === 'none') return rawType;
  return 'unknown';
}