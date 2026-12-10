import { createPortPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { ISGROFileSystem, ISGROMessagePort, ISGROURLEvent, ISGROUrlTransfer } from '@hs-src/hosanna-bridge-core/brs-api';

export const DEFAULT_ASSET_BUNDLE_BASE_DIR = 'cachefs:/hosanna-assets';
export const DEFAULT_ASSET_BUNDLE_MAX_CONCURRENT = 2;
export const DEFAULT_ASSET_BUNDLE_COMPONENT_LIBRARY_WORKERS = 5;
export const MAX_ASSET_BUNDLE_COMPONENT_LIBRARY_WORKERS = 8;

export type AssetBundleAssetState = 'ready' | 'failed';

export interface AssetBundleAsset {
  key: string;
  url: string;
  fileName?: string;
  headers?: Record<string, string>;
  required?: boolean;
  size?: number;
  /** Signed 32-bit CRC, matching Roku roByteArray.GetCRC32(). */
  crc32?: number;
}

export interface AssetBundleComponentLibrary {
  uri: string;
  libraryName: string;
}

export interface AssetBundleExtractionFile {
  source: string;
  destination: string;
  size: number;
  crc32: number;
}

export interface AssetBundleExtractionRequest {
  version: string;
  files: AssetBundleExtractionFile[];
}

export interface AssetBundleExtractionResult {
  success: boolean;
  error?: string;
  /** Destinations whose size/CRC validation was owned by the extraction Tasks. */
  verifiedFiles?: string[];
  workerCount?: number;
}

export interface AssetBundleEnsureArgs {
  bundleId: string;
  assets: AssetBundleAsset[];
  version?: string;
  baseDir?: string;
  forceDownload?: boolean;
  /** Trust a persisted completed library version for an unchanged, previously installed descriptor. */
  reuseInstalled?: boolean;
  maxConcurrent?: number;
  compLib?: AssetBundleComponentLibrary;
}

export interface AssetBundleClearArgs {
  bundleId: string;
  baseDir?: string;
}

export interface AssetBundleManifestAsset {
  key: string;
  url: string;
  path: string;
  state: AssetBundleAssetState;
  fromCache: boolean;
  status?: number;
  error?: string;
}

export interface AssetBundleManifest {
  bundleId: string;
  version?: string;
  baseDir: string;
  /** Extraction Tasks started for this ensure operation; absent for non-library delivery. */
  workerCount?: number;
  assets: Record<string, AssetBundleManifestAsset>;
  readyKeys: string[];
  downloadedKeys: string[];
  failedKeys: string[];
}

export type AssetBundleProgressPhase = 'checking' | 'downloading' | 'complete';

export interface AssetBundleProgress {
  bundleId: string;
  phase: AssetBundleProgressPhase;
  total: number;
  completed: number;
  cached: number;
  downloaded: number;
  failed: number;
  active: number;
}

export interface AssetBundleFailure {
  message: string;
  manifest: AssetBundleManifest;
}

export interface AssetBundleFileSystem {
  CreateDirectory(path: string): boolean;
  Delete(path: string): boolean;
  Exists(path: string): boolean;
  Rename(fromPath: string, toPath: string): boolean;
}

export interface AssetBundleUrlTransfer {
  AsyncCancel(): unknown;
  AddHeader(name: string, value: string): boolean;
  AsyncGetToFile(filename: string): boolean;
  GetIdentity(): number;
  SetCertificatesFile(path: string): boolean;
  SetMessagePort(port: ISGROMessagePort): unknown;
  SetUrl(url: string): unknown;
}

export interface AssetBundleTaskDependencies {
  createFileSystem: () => AssetBundleFileSystem;
  createMessagePort: () => ISGROMessagePort;
  createUrlTransfer: () => AssetBundleUrlTransfer;
  createPortPromise: (port: ISGROMessagePort, maxMs?: number) => HsPromiseLike<ISGROURLEvent>;
  readTextFile?: (path: string) => string | undefined;
  writeTextFile?: (path: string, value: string) => boolean;
  waitUntilReady?: () => HsPromiseLike<void>;
  waitUntilStored?: () => HsPromiseLike<void>;
  defaultMaxConcurrent?: number;
  onProgress?: (progress: AssetBundleProgress) => void;
  extractComponentLibrary?: (
    library: AssetBundleComponentLibrary,
    request: AssetBundleExtractionRequest,
    maxConcurrent?: number,
    onWorkerProgress?: (active: number) => void
  ) => HsPromiseLike<AssetBundleExtractionResult>;
  verifyFile?: (path: string, asset: AssetBundleAsset) => boolean;
}

export interface HsPromiseLike<T> {
  then<TResult>(
    onFulfilled?: (value: T) => TResult | HsPromiseLike<TResult>,
    onRejected?: (reason: unknown) => TResult | HsPromiseLike<TResult>
  ): HsPromiseLike<TResult>;
  catch(onRejected?: (reason: unknown) => T | HsPromiseLike<T>): HsPromiseLike<T>;
}

export function createDefaultAssetBundleTaskDependencies(): AssetBundleTaskDependencies {
  return {
    createFileSystem: () => CreateObject<ISGROFileSystem>('roFileSystem'),
    createMessagePort: () => CreateObject<ISGROMessagePort>('roMessagePort'),
    createUrlTransfer: () => CreateObject<ISGROUrlTransfer>('roUrlTransfer'),
    createPortPromise: (port: ISGROMessagePort, maxMs?: number) => createPortPromise<ISGROURLEvent>(port, maxMs),
  };
}
