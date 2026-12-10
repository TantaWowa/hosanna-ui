import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { createPortPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AssetBundleTaskManager } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTaskManager';
import { AssetBundleAsset, AssetBundleComponentLibrary, AssetBundleManifest } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import { getAssetBundleDir } from '@hs-src/hosanna-bridge-core/assets/AssetBundlePathUtils';
import { ISGROMessagePort, ISGROURLEvent, ISGROUrlTransfer, JsonData } from '@hs-src/hosanna-bridge-core/brs-api';

const activeDescriptorTransfers: Record<string, ISGROUrlTransfer> = {};
let nextDescriptorTransferId = 0;

type GameAssetBundleLoadState = {
  bundleId: string;
  manifestUrl: string;
  state: 'loading' | 'ready' | 'failed';
  error: string;
  manifest?: AssetBundleManifest;
};

type GameAssetBundleDescriptor = JsonData & {
  bundleId?: string;
  version?: string;
  assets?: AssetBundleAsset[];
  compLib?: AssetBundleComponentLibrary;
};

interface CachedDescriptorReadResult {
  descriptor?: GameAssetBundleDescriptor;
  isStale: boolean;
}

export class GameAssetBundleManager {
  taskManager: AssetBundleTaskManager;
  baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
    this.taskManager = new AssetBundleTaskManager();
  }

  loadBundleState(bundleId: string, version?: string): HsPromise<GameAssetBundleLoadState> {
    const manifestUrl = assetUrl(this.baseUrl, '/asset-bundles/' + bundleId + '/asset-bundle.json');
    const state: GameAssetBundleLoadState = {
      bundleId: bundleId,
      manifestUrl: manifestUrl,
      state: 'loading',
      error: '',
    };

    return new HsPromise<GameAssetBundleLoadState>((resolve: (value?: GameAssetBundleLoadState) => void) => {
      const cachedDescriptorResult = readCachedDescriptor(bundleId, version);
      if (cachedDescriptorResult.descriptor) {
        this.ensureDescriptor(bundleId, version, cachedDescriptorResult.descriptor, false)
          .then((manifest: AssetBundleManifest) => {
            state.state = 'ready';
            state.manifest = manifest;
            state.error = '';
            logBundleState(bundleId, manifest);
            resolve(state);
            return state;
          }, () => {
            this.fetchEnsureAndCacheDescriptor(bundleId, version, false, manifestUrl, state, resolve);
            return state;
          });
        return;
      }

      this.fetchEnsureAndCacheDescriptor(bundleId, version, cachedDescriptorResult.isStale, manifestUrl, state, resolve);
    });
  }

  private fetchEnsureAndCacheDescriptor(
    bundleId: string,
    version: string | undefined,
    forceDownload: boolean,
    manifestUrl: string,
    state: GameAssetBundleLoadState,
    resolve: (value?: GameAssetBundleLoadState) => void
  ): void {
    fetchDescriptor(this.taskManager, bundleId, manifestUrl)
      .then((descriptor: GameAssetBundleDescriptor) => {
        if (!isDescriptorVersionAllowed(descriptor, version)) {
          throw new Error('Descriptor version mismatch for ' + bundleId);
        }
        return this.ensureDescriptor(bundleId, version, descriptor, forceDownload)
          .then((manifest: AssetBundleManifest) => {
            writeCachedDescriptor(bundleId, descriptor);
            return manifest;
          });
      })
      .then((manifest: AssetBundleManifest) => {
        state.state = 'ready';
        state.manifest = manifest;
        state.error = '';
        logBundleState(bundleId, manifest);
        resolve(state);
        return state;
      }, (reason: unknown) => {
        const failure = (reason ?? {}) as { message?: string; manifest?: AssetBundleManifest };
        state.state = 'failed';
        state.manifest = failure.manifest ? failure.manifest : undefined;
        state.error = failure.message === undefined ? String(reason) : failure.message;
        if (state.manifest) {
          logBundleState(bundleId, state.manifest);
        } else {
          console.warn('[GameAssetBundleManager] ' + bundleId + ' failed ' + state.error);
        }
        resolve(state);
        return state;
      });
  }

  private ensureDescriptor(
    bundleId: string,
    version: string | undefined,
    descriptor: GameAssetBundleDescriptor,
    forceDownload: boolean
  ): HsPromise<AssetBundleManifest> {
    return this.taskManager.ensureBundle({
      bundleId: bundleId,
      version: descriptor.version === undefined ? version : descriptor.version,
      assets: normalizeAssetUrls(this.baseUrl, descriptor.assets === undefined ? [] : descriptor.assets),
      compLib: descriptor.compLib ? { ...descriptor.compLib, uri: normalizeAssetUrl(this.baseUrl, descriptor.compLib.uri) } : undefined,
      forceDownload,
      maxConcurrent: 2,
    });
  }
}

function fetchDescriptor(_taskManager: AssetBundleTaskManager, bundleId: string, manifestUrl: string): HsPromise<GameAssetBundleDescriptor> {
  console.info('[GameAssetBundleManager] fetching descriptor ' + bundleId + ' ' + manifestUrl);
  return new HsPromise<GameAssetBundleDescriptor>((resolve: (value?: GameAssetBundleDescriptor) => void, reject: (reason?: unknown) => void) => {
    try {
      const transfer = CreateObject<ISGROUrlTransfer>('roUrlTransfer');
      const port = CreateObject<ISGROMessagePort>('roMessagePort');
      transfer.SetCertificatesFile('common:/certs/ca-bundle.crt');
      transfer.SetUrl(manifestUrl);
      transfer.SetMessagePort(port);
      const requestId = getTransferId(transfer);
      activeDescriptorTransfers[requestId] = transfer;
      if (!transfer.AsyncGetToString()) {
        delete activeDescriptorTransfers[requestId];
        reject({ message: 'Failed to start descriptor request ' + manifestUrl });
        return;
      }
      createPortPromise<ISGROURLEvent>(port, 10000)
        .then((event: ISGROURLEvent) => {
          console.info('[GameAssetBundleManager] descriptor callback ' + bundleId);
          const status = event.GetResponseCode();
          console.info('[GameAssetBundleManager] descriptor status ' + bundleId + ' ' + String(status) + ' ' + String(event.GetFailureReason()));
          if (status < 200 || status >= 300) {
            delete activeDescriptorTransfers[requestId];
            reject({ message: 'Failed descriptor ' + bundleId + ' status=' + status + ' ' + event.GetFailureReason() });
            return undefined as unknown as ISGROURLEvent;
          }
          const raw = event.GetString();
          console.info('[GameAssetBundleManager] descriptor body received ' + bundleId + ' ' + String(!!raw));
          if (!raw) {
            delete activeDescriptorTransfers[requestId];
            reject({ message: 'Empty descriptor ' + bundleId });
            return undefined as unknown as ISGROURLEvent;
          }
          console.info('[GameAssetBundleManager] descriptor ready ' + bundleId);
          delete activeDescriptorTransfers[requestId];
          resolve(parseJson(raw) as GameAssetBundleDescriptor);
          return event;
        }, (error: unknown) => {
          delete activeDescriptorTransfers[requestId];
          reject({ message: 'Failed descriptor ' + bundleId + ' ' + String(error) });
          return undefined as unknown as ISGROURLEvent;
        });
    } catch (error) {
      reject({ message: 'Failed to fetch ' + manifestUrl + ' ' + String(error) });
    }
  });
}

function readCachedDescriptor(bundleId: string, version: string | undefined): CachedDescriptorReadResult {
  const path = getCachedDescriptorPath(bundleId);
  try {
    const fs = CreateObject<{ Exists(path: string): boolean }>('roFileSystem');
    if (fs.Exists(path) !== true) {
      return { isStale: false };
    }
    const raw = ReadAsciiFile(path);
    if (!raw || raw.length === 0) {
      return { isStale: false };
    }
    const descriptor = parseJson(raw) as GameAssetBundleDescriptor;
    if (!isDescriptorForBundle(descriptor, bundleId)) {
      return { isStale: false };
    }
    if (!isDescriptorVersionAllowed(descriptor, version)) {
      return { isStale: true };
    }
    console.info('[GameAssetBundleManager] cached descriptor ready ' + bundleId + ' ' + path);
    return { descriptor, isStale: false };
  } catch (error) {
    console.warn('[GameAssetBundleManager] cached descriptor ignored ' + bundleId + ' ' + String(error));
    return { isStale: false };
  }
}

function writeCachedDescriptor(bundleId: string, descriptor: GameAssetBundleDescriptor): void {
  const path = getCachedDescriptorPath(bundleId);
  try {
    const fs = CreateObject<{ CreateDirectory(path: string): boolean }>('roFileSystem');
    createParentDirectories(fs, path);
    const persisted = {
      ...descriptor,
      bundleId: descriptor.bundleId === undefined ? bundleId : descriptor.bundleId,
    };
    WriteAsciiFile(path, JSON.stringify(persisted));
  } catch (error) {
    console.warn('[GameAssetBundleManager] failed to write cached descriptor ' + bundleId + ' ' + String(error));
  }
}

function getCachedDescriptorPath(bundleId: string): string {
  return getAssetBundleDir(bundleId) + '/_bundle.json';
}

function isDescriptorForBundle(descriptor: GameAssetBundleDescriptor, bundleId: string): boolean {
  return descriptor.bundleId === undefined || descriptor.bundleId === bundleId;
}

function isDescriptorVersionAllowed(descriptor: GameAssetBundleDescriptor, version: string | undefined): boolean {
  return version === undefined || descriptor.version === version;
}

function createParentDirectories(fs: { CreateDirectory(path: string): boolean }, path: string): void {
  const slashIndex = path.lastIndexOf('/');
  if (slashIndex <= 0) {
    return;
  }
  const directory = path.substring(0, slashIndex);
  const schemeIndex = directory.indexOf(':/');
  if (schemeIndex < 0) {
    return;
  }
  const prefix = directory.substring(0, schemeIndex + 1);
  const remainder = directory.substring(schemeIndex + 2);
  const parts = remainder.split('/');
  let current = prefix;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.length === 0) {
      continue;
    }
    current += '/' + part;
    fs.CreateDirectory(current);
  }
}

function normalizeAssetUrls(baseUrl: string, assets: AssetBundleAsset[]): AssetBundleAsset[] {
  const normalized: AssetBundleAsset[] = [];
  for (let i = 0; i < assets.length; i++) {
    const asset = assets[i];
    normalized.push({
      key: asset.key,
      url: normalizeAssetUrl(baseUrl, asset.url === undefined ? '' : asset.url),
      fileName: asset.fileName,
      headers: asset.headers,
      required: asset.required,
      size: asset.size,
      crc32: asset.crc32,
    });
  }
  return normalized;
}

function logBundleState(bundleId: string, manifest: AssetBundleManifest | undefined): void {
  if (!manifest) {
    console.warn('[GameAssetBundleManager] ' + bundleId + ' has no manifest');
    return;
  }
  const readyCount = manifest.readyKeys ? manifest.readyKeys.length : 0;
  const failedCount = manifest.failedKeys ? manifest.failedKeys.length : 0;
  console.info('[GameAssetBundleManager] ' + bundleId + ' ready=' + readyCount + ' failed=' + failedCount);
  if (failedCount > 0) {
    const failedKeys = manifest.failedKeys;
    for (let i = 0; i < failedKeys.length; i++) {
      const key = failedKeys[i];
      const asset = manifest.assets ? manifest.assets[key] : undefined;
      const error = asset && asset.error ? asset.error : 'unknown';
      console.warn('[GameAssetBundleManager] failed ' + bundleId + ':' + key + ' ' + error);
    }
  }
}

function normalizeAssetUrl(baseUrl: string, url: string): string {
  if (url.length > 0 && url.charAt(0) === '/') {
    return assetUrl(baseUrl, url);
  }
  return url;
}

function assetUrl(baseUrl: string, path: string): string {
  if (baseUrl === '') {
    return path;
  }
  return baseUrl + path;
}

function parseJson(raw: string): JsonData {
  if (typeof hs_native_roku !== 'undefined') {
    hs_native_roku('return ParseJson(raw)');
  }
  return JSON.parse(raw);
}

function getTransferId(transfer: ISGROUrlTransfer): string {
  try {
    return String(transfer.GetIdentity());
  } catch {
    nextDescriptorTransferId++;
    return 'descriptor-' + String(nextDescriptorTransferId);
  }
}
