import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { ISGROByteArray, ISGROFileSystem } from '@hs-src/hosanna-bridge-core/brs-api';
import { AssetBundleManager } from '../assets/AssetBundleManager';
import { findRiveArtboard, parseRiveFile, RiveFileAsset } from './RiveFileParser';
import {
  assertRiveCompatibility,
  formatMissingRiveAssetsError,
  inspectRiveCompatibility,
} from './RiveCompatibility';
import type { RiveCompatibilityReport } from './RiveCompatibility';
import { EnsureRiveFileArgs, PreparedRiveFile } from './RiveTypes';

const DEFAULT_RIVE_CACHE_DIRECTORY = 'cachefs:/hosanna-rive';

export interface RiveManagerDependencies {
  createFileSystem: () => ISGROFileSystem;
  createByteArray: () => ISGROByteArray;
}

export function createDefaultRiveManagerDependencies(): RiveManagerDependencies {
  return {
    createFileSystem: () => CreateObject<ISGROFileSystem>('roFileSystem'),
    createByteArray: () => CreateObject<ISGROByteArray>('roByteArray'),
  };
}

/**
 * Downloads raw .riv files, parses the official runtime format, and extracts
 * embedded file assets into CacheFS without transforming the animation.
 */
export class RiveManager {
  @inject({ eager: true }) private assetBundleManager!: AssetBundleManager;

  private files: Record<string, PreparedRiveFile> = {};

  constructor(private dependencies: RiveManagerDependencies = createDefaultRiveManagerDependencies()) {}

  ensureFile(args: EnsureRiveFileArgs, taskId?: string): HsPromise<PreparedRiveFile> {
    const cached = this.files[args.fileId];
    if (
      cached &&
      !args.forceDownload &&
      (!args.version || cached.cacheDirectory.endsWith(`/${args.version}`)) &&
      (!args.artboardName || cached.artboard.name === args.artboardName) &&
      this.areAssetsReady(cached)
    ) {
      return HsPromise.resolve(cached);
    }

    if (args.filePath) return this.prepareFile(args.filePath, args, taskId);
    if (!args.fileUrl) {
      return HsPromise.reject(new Error('Rive filePath or fileUrl is required'));
    }

    return this.assetBundleManager
      .ensureBundle(
        {
          bundleId: `rive-source-${args.fileId}`,
          version: args.version,
          forceDownload: args.forceDownload,
          assets: [
            {
              key: 'rive',
              url: args.fileUrl,
              fileName: args.fileName || `${args.fileId}.riv`,
              headers: args.headers,
            },
          ],
        },
        taskId
      )
      .then((manifest) => {
        const source = manifest.assets.rive;
        if (!source || source.state !== 'ready') {
          throw new Error(`Unable to download Rive file: ${args.fileId}`);
        }
        return this.prepareFile(source.path, args, taskId);
      });
  }

  getCachedFile(fileId: string): PreparedRiveFile | undefined {
    return this.files[fileId];
  }

  resolveAsset(fileId: string, key: string): string | undefined {
    return this.files[fileId]?.assetPaths[key];
  }

  areAssetsReady(file: PreparedRiveFile): boolean {
    const fs = this.dependencies.createFileSystem();
    for (const assetIndex of file.compatibility.requiredAssetIndices) {
      if (!file.assetPaths[`asset-index-${assetIndex}`]) return false;
    }
    for (const path of Object.values(file.assetPaths)) {
      if (!fs.Exists(path)) return false;
    }
    return true;
  }

  private prepareFile(
    filePath: string,
    args: EnsureRiveFileArgs,
    taskId?: string
  ): HsPromise<PreparedRiveFile> {
    try {
      const bytes = this.dependencies.createByteArray();
      if (!bytes.ReadFile(filePath)) {
        throw new Error(`Unable to read Rive file: ${filePath}`);
      }
      const file = parseRiveFile(bytes);
      const artboard = findRiveArtboard(file, args.artboardName);
      if (!artboard) {
        throw new Error(`Rive artboard not found: ${args.artboardName}`);
      }
      const compatibility = inspectRiveCompatibility(file, artboard);
      assertRiveCompatibility(compatibility);

      const version = args.version || `${file.header.majorVersion}.${file.header.minorVersion}`;
      const cacheDirectory = `${DEFAULT_RIVE_CACHE_DIRECTORY}/${args.fileId}/${version}`;
      const fs = this.dependencies.createFileSystem();
      this.ensureDirectory(fs, cacheDirectory);
      const assetPaths: Record<string, string> = {};
      const extractionState = { fromCache: true };
      const externalAssets: Array<{
        key: string;
        url: string;
        fileName: string;
        required: boolean;
      }> = [];

      for (let index = 0; index < file.assets.length; index++) {
        const asset = file.assets[index];
        const key = assetKey(asset, index);
        const indexKey = `asset-index-${index}`;
        const fileName = assetFileName(asset, index, bytes);
        const destination = `${cacheDirectory}/${fileName}`;
        if (asset.contents) {
          assetPaths[key] = destination;
          assetPaths[indexKey] = destination;
          if (!fs.Exists(destination) || args.forceDownload) {
            const assetBytes = this.dependencies.createByteArray();
            if (!assetBytes.ReadFile(filePath, asset.contents.offset, asset.contents.length)) {
              throw new Error(`Unable to extract embedded Rive asset: ${asset.name}`);
            }
            if (!assetBytes.WriteFile(destination)) {
              throw new Error(`Unable to write embedded Rive asset: ${destination}`);
            }
            extractionState.fromCache = false;
          }
        } else {
          const url =
            args.externalAssetUrls?.[key] ||
            args.externalAssetUrls?.[asset.name] ||
            args.externalAssetUrls?.[String(asset.assetId)];
          if (url) {
            externalAssets.push({ key, url, fileName, required: true });
            assetPaths[indexKey] = destination;
          }
        }
      }
      const missingAssetIndices: number[] = [];
      for (const assetIndex of compatibility.requiredAssetIndices) {
        if (!assetPaths[`asset-index-${assetIndex}`]) {
          missingAssetIndices.push(assetIndex);
        }
      }
      if (missingAssetIndices.length > 0) {
        const message = formatMissingRiveAssetsError(
          compatibility,
          file,
          missingAssetIndices
        );
        console.error(message);
        throw new Error(message);
      }

      if (externalAssets.length === 0) {
        return HsPromise.resolve(
          this.cachePreparedFile(
            args.fileId,
            filePath,
            cacheDirectory,
            file,
            artboard,
            compatibility,
            assetPaths,
            extractionState.fromCache
          )
        );
      }

      return this.assetBundleManager
        .ensureBundle(
          {
            bundleId: `rive-assets-${args.fileId}`,
            version,
            baseDir: cacheDirectory,
            forceDownload: args.forceDownload,
            assets: externalAssets,
          },
          taskId
        )
        .then((manifest) => {
          for (const asset of externalAssets) {
            const downloaded = manifest.assets[asset.key];
            if (!downloaded || downloaded.state !== 'ready') {
              throw new Error(`Unable to prepare external Rive asset: ${asset.key}`);
            }
            assetPaths[asset.key] = downloaded.path;
            let fileAsset: RiveFileAsset | undefined;
            for (const candidate of file.assets) {
              if (assetKey(candidate, candidate.index) === asset.key) {
                fileAsset = candidate;
                break;
              }
            }
            if (fileAsset) {
              assetPaths[`asset-index-${fileAsset.index}`] = downloaded.path;
            }
            if (!downloaded.fromCache) extractionState.fromCache = false;
          }
          return this.cachePreparedFile(
            args.fileId,
            filePath,
            cacheDirectory,
            file,
            artboard,
            compatibility,
            assetPaths,
            extractionState.fromCache
          );
        });
    } catch (error) {
      return HsPromise.reject(error);
    }
  }

  private cachePreparedFile(
    fileId: string,
    filePath: string,
    cacheDirectory: string,
    file: PreparedRiveFile['file'],
    artboard: PreparedRiveFile['artboard'],
    compatibility: RiveCompatibilityReport,
    assetPaths: Record<string, string>,
    fromCache: boolean
  ): PreparedRiveFile {
    const prepared = {
      filePath,
      cacheDirectory,
      file,
      artboard,
      compatibility,
      assetPaths,
      fromCache,
    };
    this.files[fileId] = prepared;
    return prepared;
  }

  private ensureDirectory(fs: ISGROFileSystem, path: string): void {
    if (!path || fs.Exists(path)) return;
    const parts = path.split('/');
    let current = parts[0];
    for (let index = 1; index < parts.length; index++) {
      if (!parts[index]) continue;
      current += `/${parts[index]}`;
      if (!fs.Exists(current)) fs.CreateDirectory(current);
    }
  }
}

function assetKey(asset: RiveFileAsset, index: number): string {
  return asset.assetId > 0 ? `asset-${asset.assetId}` : `asset-${index}`;
}

function assetFileName(
  asset: RiveFileAsset,
  index: number,
  source: ISGROByteArray
): string {
  const name = asset.name || `asset-${index}`;
  return name.includes('.') ? name : `${name}${assetExtension(asset, source)}`;
}

function assetExtension(asset: RiveFileAsset, source: ISGROByteArray): string {
  if (asset.object.typeName === 'FontAsset') {
    if (assetByte(asset, source, 0) === 0x4f && assetByte(asset, source, 1) === 0x54) {
      return '.otf';
    }
    return '.ttf';
  }
  if (
    assetByte(asset, source, 0) === 0x89 &&
    assetByte(asset, source, 1) === 0x50 &&
    assetByte(asset, source, 2) === 0x4e &&
    assetByte(asset, source, 3) === 0x47
  ) {
    return '.png';
  }
  if (
    assetByte(asset, source, 0) === 0xff &&
    assetByte(asset, source, 1) === 0xd8 &&
    assetByte(asset, source, 2) === 0xff
  ) {
    return '.jpg';
  }
  if (
    assetByte(asset, source, 0) === 0x52 &&
    assetByte(asset, source, 1) === 0x49 &&
    assetByte(asset, source, 2) === 0x46 &&
    assetByte(asset, source, 3) === 0x46 &&
    assetByte(asset, source, 8) === 0x57 &&
    assetByte(asset, source, 9) === 0x45 &&
    assetByte(asset, source, 10) === 0x42 &&
    assetByte(asset, source, 11) === 0x50
  ) {
    return '.webp';
  }
  return '.bin';
}

function assetByte(
  asset: RiveFileAsset,
  source: ISGROByteArray,
  relativeOffset: number
): number {
  if (!asset.contents || relativeOffset >= asset.contents.length) return -1;
  const value = source.GetEntry(asset.contents.offset + relativeOffset);
  return typeof value === 'number' ? value : -1;
}
