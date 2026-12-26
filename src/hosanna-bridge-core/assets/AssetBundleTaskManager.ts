import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { ISGROMessagePort, ISGROURLEvent } from '@hs-src/hosanna-bridge-core/brs-api';
import {
  AssetBundleAsset,
  AssetBundleEnsureArgs,
  AssetBundleExtractionResult,
  AssetBundleFileSystem,
  AssetBundleManifest,
  AssetBundleManifestAsset,
  AssetBundleProgress,
  AssetBundleTaskDependencies,
  AssetBundleUrlTransfer,
  DEFAULT_ASSET_BUNDLE_MAX_CONCURRENT,
  createDefaultAssetBundleTaskDependencies,
} from './AssetBundleTypes';
import { getAssetBundleDir, getAssetBundlePath, normalizeAssetBundleBaseDir } from './AssetBundlePathUtils';
import {
  extractAssetBundleComponentLibrary,
  verifyAssetBundleFile,
} from './AssetBundleComponentLibrary';

interface PendingDownload {
  asset: AssetBundleAsset;
  finalPath: string;
  partialPath: string;
}

interface PreparedDownload extends PendingDownload {
  transfer?: AssetBundleUrlTransfer;
  port?: ISGROMessagePort;
  requestId?: string;
  preparationError?: string;
}

export class AssetBundleTaskManager {
  private activeTransfers: Record<string, AssetBundleUrlTransfer> = {};
  private nextTransferId: number = 0;
  private dependencies: AssetBundleTaskDependencies;
  /** Last-known version marker per bundle dir; survives failed marker writes within a session. */
  private bundleVersionsByDir: Record<string, string> = {};

  constructor(dependencies?: AssetBundleTaskDependencies) {
    if (dependencies) {
      this.dependencies = dependencies;
    } else {
      this.dependencies = createDefaultAssetBundleTaskDependencies();
    }
  }

  ensureBundle(args: AssetBundleEnsureArgs): HsPromise<AssetBundleManifest> {
    this.reportProgress({
      bundleId: args.bundleId ?? '',
      phase: 'checking',
      total: (args.assets ?? []).length,
      completed: 0,
      cached: 0,
      downloaded: 0,
      failed: 0,
      active: 0,
    });

    const readiness = this.dependencies.waitUntilReady?.();
    if (!readiness) {
      return this.ensureReadyBundle(args);
    }

    return new HsPromise<AssetBundleManifest>((resolve, reject) => {
      readiness.then(
        () => {
          this.ensureReadyBundle(args).then(resolve, reject);
        },
        reject
      );
    });
  }

  private ensureReadyBundle(args: AssetBundleEnsureArgs): HsPromise<AssetBundleManifest> {
    return new HsPromise<AssetBundleManifest>((resolve, reject) => {
      const bundleId = args.bundleId ?? '';
      const assets = args.assets ?? [];
      const baseDir = normalizeAssetBundleBaseDir(args.baseDir);
      const bundleDir = getAssetBundleDir(bundleId, baseDir);
      const manifest = this.createEmptyManifest(bundleId, baseDir, args.version);
      if (args.compLib) manifest.workerCount = 0;
      const pendingDownloads: PendingDownload[] = [];
      const requiredByKey: Record<string, boolean> = {};
      const conflictingLibraryDestinations: Record<string, boolean> = {};
      let libraryVersionChanged = false;

      if (bundleId.length === 0) {
        reject({ message: 'Asset bundle id is required', manifest });
        return;
      }

      const reuseInstalled = args.reuseInstalled === true && args.compLib !== undefined
        && !args.forceDownload && args.version !== undefined && args.version.length > 0;
      const installedVersion = reuseInstalled ? this.readBundleVersion(bundleDir, true) : undefined;
      if (reuseInstalled && installedVersion === args.version && this.bundleVersionsByDir[bundleDir] !== '') {
        for (const asset of assets) {
          this.addReadyAsset(manifest, asset,
            getAssetBundlePath(bundleId, asset.key, asset.url, asset.fileName, baseDir), true, false);
        }
        this.reportManifestProgress('complete', manifest, assets.length, 0);
        resolve(manifest);
        return;
      }

      const fs = this.dependencies.createFileSystem();
      try {
        fs.CreateDirectory(baseDir);
        fs.CreateDirectory(bundleDir);
      } catch (error) {
        reject({ message: 'Failed to create asset bundle directory: ' + String(error), manifest });
        return;
      }

      // Version gate: each bundle dir carries a _version marker. When the
      // requested version differs from the stored one, the whole bundle dir is
      // deleted (stale assets, partials, and cached descriptor included) so
      // every asset re-downloads. No version supplied = legacy exists-only
      // caching.
      if (args.version !== undefined && args.version.length > 0) {
        const storedVersion = reuseInstalled ? installedVersion : this.readBundleVersion(bundleDir);
        if (storedVersion !== args.version) {
          libraryVersionChanged = args.compLib !== undefined;
          if (args.compLib) {
            // Recursive deletion may remove only some assets. Retire the old
            // receipt before touching the installation, or leave it intact.
            const invalidationError = this.invalidateBundleVersion(bundleDir);
            if (invalidationError) {
              reject({ message: invalidationError, manifest });
              return;
            }
          }
          console.info('[AssetBundleTaskManager] version change', bundleId, storedVersion ?? '<none>', '->', args.version, '- clearing bundle dir');
          try {
            fs.Delete(bundleDir);
          } catch (error) {
            console.warn('[AssetBundleTaskManager] failed to clear stale bundle dir', bundleId, String(error));
          }
          try {
            fs.CreateDirectory(bundleDir);
          } catch (error) {
            reject({ message: 'Failed to recreate asset bundle directory: ' + String(error), manifest });
            return;
          }
          if (!args.compLib) this.writeBundleVersion(bundleDir, args.version);
        }
      }

      if (args.compLib) {
        const destinations = assets.map(asset => getAssetBundlePath(bundleId, asset.key ?? '', asset.url, asset.fileName, baseDir));
        const exactOwnerByPath: Record<string, number> = {};
        const descendantOwnersByPath: Record<string, number[]> = {};
        for (let owner = 0; owner < destinations.length; owner++) {
          const finalPath = destinations[owner];
          const extractionPaths = [finalPath, finalPath + '.partial'];
          for (const extractionPath of extractionPaths) {
            const exactOwner = exactOwnerByPath[extractionPath];
            if (exactOwner !== undefined && exactOwner !== owner) {
              conflictingLibraryDestinations[destinations[exactOwner]] = true;
              conflictingLibraryDestinations[finalPath] = true;
            }
            for (const descendantOwner of descendantOwnersByPath[extractionPath] ?? []) {
              if (descendantOwner !== owner) {
                conflictingLibraryDestinations[destinations[descendantOwner]] = true;
                conflictingLibraryDestinations[finalPath] = true;
              }
            }
            const parts = extractionPath.split('/');
            let ancestorPath = parts[0];
            for (let index = 1; index < parts.length - 1; index++) {
              ancestorPath += '/' + parts[index];
              const ancestorOwner = exactOwnerByPath[ancestorPath];
              if (ancestorOwner !== undefined && ancestorOwner !== owner) {
                conflictingLibraryDestinations[destinations[ancestorOwner]] = true;
                conflictingLibraryDestinations[finalPath] = true;
              }
              let descendantOwners = descendantOwnersByPath[ancestorPath];
              if (!descendantOwners) {
                descendantOwners = [];
                descendantOwnersByPath[ancestorPath] = descendantOwners;
              }
              descendantOwners.push(owner);
            }
            if (exactOwner === undefined) exactOwnerByPath[extractionPath] = owner;
          }
        }
      }

      for (const asset of assets) {
        const key = asset.key ?? '';
        requiredByKey[key] = asset.required !== false;
        const finalPath = getAssetBundlePath(bundleId, key, asset.url, asset.fileName, baseDir);
        if (key.length === 0 || !asset.url || asset.url.length === 0) {
          this.addFailedAsset(manifest, asset, finalPath, 'Asset key and url are required');
          continue;
        }
        if (conflictingLibraryDestinations[finalPath]) {
          this.addFailedAsset(manifest, asset, finalPath, 'ComponentLibrary asset destinations must not overlap extraction paths');
          continue;
        }

        if (!args.forceDownload && !libraryVersionChanged && this.exists(fs, finalPath) && (!args.compLib || this.verifyLibraryFile(finalPath, asset))) {
          this.addReadyAsset(manifest, asset, finalPath, true, false);
        } else {
          pendingDownloads.push({
            asset,
            finalPath,
            partialPath: finalPath + '.partial',
          });
        }
      }

      if (pendingDownloads.length === 0) {
        this.resolveOrRejectManifest(manifest, requiredByKey, assets.length, resolve, reject);
        return;
      }

      if (args.compLib) {
        // Also guard same-version and forced repairs that did not clear the directory.
        const invalidationError = this.invalidateBundleVersion(bundleDir);
        if (invalidationError) {
          reject({ message: invalidationError, manifest });
          return;
        }
        this.extractLibrary(args, fs, pendingDownloads, manifest).then(() => {
          if (manifest.failedKeys.length === 0 && args.version) this.writeBundleVersion(bundleDir, args.version);
          this.resolveOrRejectManifest(manifest, requiredByKey, assets.length, resolve, reject);
        }, reason => reject({ message: String(reason), manifest }));
        return;
      }

      const maxConcurrent = this.normalizeMaxConcurrent(args.maxConcurrent);
      console.info(
        '[AssetBundleTaskManager] downloading bundle',
        bundleId,
        'pending',
        pendingDownloads.length,
        'cached',
        manifest.readyKeys.length,
        'maxConcurrent',
        maxConcurrent
      );
      this.reportManifestProgress('downloading', manifest, assets.length, 0);
      this.downloadAll(fs, pendingDownloads, manifest, maxConcurrent, assets.length)
        .then(() => this.resolveOrRejectManifest(manifest, requiredByKey, assets.length, resolve, reject))
        .catch((reason) => {
          reject({ message: String(reason), manifest });
        });
    });
  }

  clearBundle(bundleId: string, baseDir?: string): AssetBundleManifest {
    const normalizedBaseDir = normalizeAssetBundleBaseDir(baseDir);
    const fs = this.dependencies.createFileSystem();
    const manifest = this.createEmptyManifest(bundleId, normalizedBaseDir);
    if (bundleId.length === 0) {
      return manifest;
    }
    delete this.bundleVersionsByDir[getAssetBundleDir(bundleId, normalizedBaseDir)];
    try {
      fs.Delete(getAssetBundleDir(bundleId, normalizedBaseDir));
    } catch (error) {
      console.warn('[AssetBundleTaskManager] Failed to clear bundle:', error);
    }
    return manifest;
  }

  private verifyLibraryFile(path: string, asset: AssetBundleAsset): boolean {
    try {
      if (this.dependencies.verifyFile) return this.dependencies.verifyFile(path, asset);
      return verifyAssetBundleFile(path, asset);
    } catch {
      return false;
    }
  }

  private extractLibrary(args: AssetBundleEnsureArgs, fs: AssetBundleFileSystem, pending: PendingDownload[], manifest: AssetBundleManifest): HsPromise<void> {
    return new HsPromise<void>((resolve) => {
      const finish = (error?: string, workerVerifiedFiles?: string[], workerCount?: number) => {
        if (workerCount !== undefined) manifest.workerCount = workerCount;
        const workerVerified: Record<string, boolean> = {};
        for (const path of workerVerifiedFiles ?? []) workerVerified[path] = true;
        for (const item of pending) {
          const verified = workerVerified[item.finalPath] === true
            ? this.exists(fs, item.finalPath)
            : !error && this.verifyLibraryFile(item.finalPath, item.asset);
          if (verified) {
            this.addReadyAsset(manifest, item.asset, item.finalPath, false, true);
          } else {
            this.addFailedAsset(manifest, item.asset, item.finalPath, error ?? 'Extracted asset failed size/CRC verification');
          }
        }
        resolve();
      };
      if (!args.version || !args.compLib?.uri || !args.compLib.libraryName) {
        finish('ComponentLibrary delivery requires version, uri and libraryName');
        return;
      }
      for (const item of pending) {
        if (!item.asset.fileName || item.asset.size === undefined || item.asset.crc32 === undefined) {
          finish('ComponentLibrary assets require fileName, size and crc32');
          return;
        }
        this.createParentDirectories(fs, item.finalPath);
      }
      this.reportManifestProgress('downloading', manifest, args.assets.length, 1);
      const request = {
        version: args.version,
        files: pending.map(item => ({ source: item.asset.fileName!, destination: item.finalPath, size: item.asset.size!, crc32: item.asset.crc32! })),
      };
      try {
        const extraction = this.dependencies.extractComponentLibrary
          ? this.dependencies.extractComponentLibrary(
            args.compLib,
            request,
            args.maxConcurrent,
            active => {
              if ((manifest.workerCount ?? 0) < active) manifest.workerCount = active;
              this.reportManifestProgress('downloading', manifest, args.assets.length, active);
            }
          )
          : extractAssetBundleComponentLibrary(
            args.compLib,
            request,
            args.maxConcurrent,
            active => {
              if ((manifest.workerCount ?? 0) < active) manifest.workerCount = active;
              this.reportManifestProgress('downloading', manifest, args.assets.length, active);
            }
          );
        extraction.then((result: Partial<AssetBundleExtractionResult>) => finish(
          result.success ? undefined : result.error ?? 'ComponentLibrary extraction failed',
          result.verifiedFiles,
          result.workerCount
        )).catch(reason => {
          if (typeof reason === 'string') { finish(reason); return; }
          finish(String(reason));
        });
      } catch (error) {
        finish(String(error));
      }
    });
  }

  private downloadAll(
    fs: AssetBundleFileSystem,
    pendingDownloads: PendingDownload[],
    manifest: AssetBundleManifest,
    maxConcurrent: number,
    totalAssets: number
  ): HsPromise<void> {
    return new HsPromise<void>((resolve) => {
      const state = {
        nextIndex: 0,
        running: 0,
        completed: 0,
      };
      this.pumpPendingDownloads(fs, pendingDownloads, manifest, maxConcurrent, totalAssets, state, resolve);
    });
  }

  private pumpPendingDownloads(
    fs: AssetBundleFileSystem,
    pendingDownloads: PendingDownload[],
    manifest: AssetBundleManifest,
    maxConcurrent: number,
    totalAssets: number,
    state: { nextIndex: number; running: number; completed: number },
    resolve: () => void
  ): void {
    while (state.running < maxConcurrent && state.nextIndex < pendingDownloads.length) {
      // Prepare restricted native resources only when a concurrency slot
      // opens. A large bundle must not allocate one roUrlTransfer and
      // roMessagePort pair for every asset before any download starts.
      const item = this.prepareDownload(pendingDownloads[state.nextIndex]);
      state.nextIndex++;
      state.running++;
      this.downloadOne(fs, item)
        .then((result) => {
          manifest.assets[item.asset.key] = result;
          if (result.state === 'ready') {
            manifest.readyKeys.push(item.asset.key);
            manifest.downloadedKeys.push(item.asset.key);
          } else {
            manifest.failedKeys.push(item.asset.key);
          }
        })
        .catch((reason) => {
          let detail: string;
          try {
            detail = JSON.stringify(reason);
          } catch (_stringifyError) {
            detail = String(reason);
          }
          console.error('[AssetBundleTaskManager] download failure detail: ' + detail);
          this.addFailedAsset(manifest, item.asset, item.finalPath, String(reason));
        })
        .finally(() => {
          state.running--;
          state.completed++;
          if (state.completed !== pendingDownloads.length) {
            this.reportManifestProgress('downloading', manifest, totalAssets, state.running);
          }
          if (state.completed === pendingDownloads.length) {
            resolve();
            return;
          }
          this.pumpPendingDownloads(fs, pendingDownloads, manifest, maxConcurrent, totalAssets, state, resolve);
        });
    }
  }

  private prepareDownload(item: PendingDownload): PreparedDownload {
    try {
      const transfer = this.dependencies.createUrlTransfer();
      const port = this.dependencies.createMessagePort();
      transfer.SetCertificatesFile('common:/certs/ca-bundle.crt');
      transfer.SetUrl(item.asset.url);
      transfer.SetMessagePort(port);

      const headers = item.asset.headers ?? {};
      for (const [key, value] of Object.entries(headers)) {
        transfer.AddHeader(key, value);
      }

      return {
        ...item,
        transfer,
        port,
        requestId: this.getTransferId(transfer),
      };
    } catch (error) {
      return {
        ...item,
        preparationError: 'Failed to prepare asset download: ' + String(error),
      };
    }
  }

  private downloadOne(fs: AssetBundleFileSystem, item: PreparedDownload): HsPromise<AssetBundleManifestAsset> {
    return new HsPromise<AssetBundleManifestAsset>((resolve) => {
      if (!item.transfer || !item.port || !item.requestId) {
        resolve(this.createFailedAsset(
          item.asset,
          item.finalPath,
          false,
          item.preparationError ?? 'Failed to prepare asset download'
        ));
        return;
      }

      try {
        this.createParentDirectories(fs, item.partialPath);
      } catch (error) {
        resolve(this.createFailedAsset(item.asset, item.finalPath, false, 'Failed to create asset parent directory: ' + String(error)));
        return;
      }

      try {
        fs.Delete(item.partialPath);
      } catch {
        // Ignore stale partial cleanup failures; the following write will report a real failure.
      }

      const transfer = item.transfer;
      const port = item.port;
      const requestId = item.requestId;
      this.activeTransfers[requestId] = transfer;

      const didStart = transfer.AsyncGetToFile(item.partialPath);
      if (!didStart) {
        transfer.AsyncCancel();
        delete this.activeTransfers[requestId];
        this.deletePartial(fs, item.partialPath);
        resolve(this.createFailedAsset(item.asset, item.finalPath, false, 'Failed to start asset download'));
        return;
      }

      this.dependencies.createPortPromise(port, 30000)
        .then((event) => {
          const status = this.getResponseCode(event);
          if (status < 200 || status >= 300) {
            transfer.AsyncCancel();
            delete this.activeTransfers[requestId];
            this.deletePartial(fs, item.partialPath);
            resolve(this.createFailedAsset(item.asset, item.finalPath, false, this.getFailureReason(event), status));
            return;
          }
          try {
            fs.Delete(item.finalPath);
            const didRename = fs.Rename(item.partialPath, item.finalPath);
            if (!didRename) {
              delete this.activeTransfers[requestId];
              this.deletePartial(fs, item.partialPath);
              resolve(this.createFailedAsset(item.asset, item.finalPath, false, 'Failed to rename downloaded asset', status));
              return;
            }
          } catch (error) {
            transfer.AsyncCancel();
            delete this.activeTransfers[requestId];
            this.deletePartial(fs, item.partialPath);
            resolve(this.createFailedAsset(item.asset, item.finalPath, false, String(error), status));
            return;
          }
          delete this.activeTransfers[requestId];
          resolve({
            key: item.asset.key,
            url: item.asset.url,
            path: item.finalPath,
            state: 'ready',
            fromCache: false,
            status,
          });
        })
        .catch((reason) => {
          transfer.AsyncCancel();
          delete this.activeTransfers[requestId];
          this.deletePartial(fs, item.partialPath);
          resolve(this.createFailedAsset(item.asset, item.finalPath, false, String(reason)));
        });
    });
  }

  private resolveOrRejectManifest(
    manifest: AssetBundleManifest,
    requiredByKey: Record<string, boolean>,
    totalAssets: number,
    resolve: (value: AssetBundleManifest) => void,
    reject: (reason: unknown) => void
  ): void {
    for (const key of manifest.failedKeys) {
      if (requiredByKey[key] !== false) {
        reject({ message: 'Asset bundle has failed required assets', manifest });
        return;
      }
    }
    if (this.dependencies.waitUntilStored) {
      this.dependencies.waitUntilStored().then(() => {
        this.reportManifestProgress('complete', manifest, totalAssets, 0);
        resolve(manifest);
      }, reason => {
        reject({ message: 'Asset bundle cache persistence failed: ' + String(reason), manifest });
      });
      return;
    }
    this.reportManifestProgress('complete', manifest, totalAssets, 0);
    resolve(manifest);
  }

  private addReadyAsset(
    manifest: AssetBundleManifest,
    asset: AssetBundleAsset,
    path: string,
    fromCache: boolean,
    downloaded: boolean
  ): void {
    manifest.assets[asset.key] = {
      key: asset.key,
      url: asset.url,
      path,
      state: 'ready',
      fromCache,
    };
    manifest.readyKeys.push(asset.key);
    if (downloaded) {
      manifest.downloadedKeys.push(asset.key);
    }
  }

  private addFailedAsset(manifest: AssetBundleManifest, asset: AssetBundleAsset, path: string, error: string): void {
    manifest.assets[asset.key] = this.createFailedAsset(asset, path, false, error);
    manifest.failedKeys.push(asset.key);
  }

  private createFailedAsset(
    asset: AssetBundleAsset,
    path: string,
    fromCache: boolean,
    error: string,
    status?: number
  ): AssetBundleManifestAsset {
    return {
      key: asset.key,
      url: asset.url,
      path,
      state: 'failed',
      fromCache,
      status,
      error,
    };
  }

  private createEmptyManifest(bundleId: string, baseDir: string, version?: string): AssetBundleManifest {
    return {
      bundleId,
      version,
      baseDir,
      assets: {},
      readyKeys: [],
      downloadedKeys: [],
      failedKeys: [],
    };
  }

  private exists(fs: AssetBundleFileSystem, path: string): boolean {
    try {
      return fs.Exists(path) === true;
    } catch {
      return false;
    }
  }

  private getBundleVersionPath(bundleDir: string): string {
    return bundleDir + '/_version';
  }

  private readBundleVersion(bundleDir: string, persistedOnly = false): string | undefined {
    // In-memory copy first: if the marker write couldn't be persisted (e.g.
    // WriteAsciiFile returned false), this still prevents re-wiping the bundle
    // on every ensure within the session.
    const cached = this.bundleVersionsByDir[bundleDir];
    // A fast restore must observe the actual install receipt, never a version
    // remembered before a failed replacement or external cache eviction.
    if (!persistedOnly && cached !== undefined) {
      return cached;
    }
    try {
      const versionPath = this.getBundleVersionPath(bundleDir);
      if (!this.dependencies.readTextFile && !this.exists(this.dependencies.createFileSystem(), versionPath)) return undefined;
      const raw = this.dependencies.readTextFile
        ? this.dependencies.readTextFile(versionPath)
        : ReadAsciiFile(versionPath);
      const trimmed = raw ? raw.trim() : '';
      return trimmed.length > 0 ? trimmed : undefined;
    } catch {
      return undefined;
    }
  }

  private invalidateBundleVersion(bundleDir: string): string | undefined {
    this.bundleVersionsByDir[bundleDir] = '';
    const versionPath = this.getBundleVersionPath(bundleDir);
    try {
      // A failed read cannot prove the completed-install receipt is absent.
      const invalidated = this.dependencies.writeTextFile
        ? this.dependencies.writeTextFile(versionPath, '')
        : WriteAsciiFile(versionPath, '');
      if (!invalidated || this.readBundleVersion(bundleDir, true) !== undefined) {
        return 'Failed to invalidate asset bundle version marker';
      }
    } catch (error) {
      return 'Failed to invalidate asset bundle version marker: ' + String(error);
    }
    return undefined;
  }

  private writeBundleVersion(bundleDir: string, version: string): void {
    this.bundleVersionsByDir[bundleDir] = version;
    try {
      const versionPath = this.getBundleVersionPath(bundleDir);
      const didWrite = this.dependencies.writeTextFile
        ? this.dependencies.writeTextFile(versionPath, version)
        : WriteAsciiFile(versionPath, version);
      if (!didWrite) {
        console.warn('[AssetBundleTaskManager] bundle version marker write returned false', bundleDir);
      }
    } catch (error) {
      console.warn('[AssetBundleTaskManager] failed to write bundle version marker', String(error));
    }
  }

  private deletePartial(fs: AssetBundleFileSystem, path: string): void {
    try {
      fs.Delete(path);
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
      return 'Asset download failed';
    }
  }

  private normalizeMaxConcurrent(maxConcurrent: number | undefined): number {
    if (maxConcurrent === undefined || maxConcurrent < 1) {
      const platformDefault = this.dependencies.defaultMaxConcurrent;
      if (platformDefault === undefined || platformDefault < 1) {
        return DEFAULT_ASSET_BUNDLE_MAX_CONCURRENT;
      }
      return Math.floor(platformDefault);
    }
    return Math.floor(maxConcurrent);
  }

  private reportManifestProgress(
    phase: AssetBundleProgress['phase'],
    manifest: AssetBundleManifest,
    total: number,
    active: number
  ): void {
    this.reportProgress({
      bundleId: manifest.bundleId,
      phase,
      total,
      completed: Object.keys(manifest.assets).length,
      cached: manifest.readyKeys.length - manifest.downloadedKeys.length,
      downloaded: manifest.downloadedKeys.length,
      failed: manifest.failedKeys.length,
      active,
    });
  }

  private reportProgress(progress: AssetBundleProgress): void {
    try {
      this.dependencies.onProgress?.(progress);
    } catch (error) {
      console.warn('[AssetBundleTaskManager] progress callback failed', String(error));
    }
  }

  private getTransferId(transfer: AssetBundleUrlTransfer): string {
    try {
      return String(transfer.GetIdentity());
    } catch {
      this.nextTransferId++;
      return 'asset-' + String(this.nextTransferId);
    }
  }

  private createParentDirectories(fs: AssetBundleFileSystem, path: string): void {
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
    for (const part of parts) {
      if (part.length === 0) {
        continue;
      }
      current += '/' + part;
      fs.CreateDirectory(current);
    }
  }
}
