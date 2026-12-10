import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { AssetBundleAsset, AssetBundleEnsureArgs } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import type { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import type { IBuildConfig } from '@hs-src/hosanna-ui/views/lib/BuildConfig';
import type { AssetBundleManager } from './assets/AssetBundleManager';
import { APP_CONFIG_SOURCE_PATH_KEY } from './ConfigurationLoader';

export interface AppConfigAssetBundle extends AssetBundleEnsureArgs {
  bundleId: string;
  assets: AssetBundleAsset[];
}

export type AppConfigAssetBundles = Record<string, AppConfigAssetBundle>;

export interface ResolveAssetBundleUrlOptions {
  appConfigSource?: string;
  assetServerBaseUrl?: string;
  webOrigin?: string;
}

/** Ensures bundles, optionally restoring a previously installed, unchanged configuration. */
export function ensureAppConfigAssetBundles(config: JsonData, reuseInstalled = false): HsPromise<void> {
  return new HsPromise<void>((resolve, reject) => {
    try {
      const bundles = readAssetBundles(config);
      const keys = Object.keys(bundles).sort();
      if (keys.length === 0) {
        resolve();
        return;
      }
      const manager = AppUtils.resolve<AssetBundleManager>('assetBundleManager');
      const buildConfig = AppUtils.resolve<IBuildConfig>('buildConfig');
      const source = typeof config[APP_CONFIG_SOURCE_PATH_KEY] === 'string'
        ? config[APP_CONFIG_SOURCE_PATH_KEY] as string
        : undefined;
      const assetServerBaseUrl = buildConfig.getConfig<string>('assetServer.baseUrl');
      const webOrigin = getWebOrigin();
      // A cache miss may download and extract a full archive, so limit concurrent repairs.
      const chains = [HsPromise.resolve<boolean>(true)];
      if (reuseInstalled) chains.push(HsPromise.resolve<boolean>(true));
      for (let index = 0; index < keys.length; index++) {
        const key = keys[index];
        const descriptor = bundles[key];
        const ensureArgs: AssetBundleEnsureArgs = {
          ...descriptor,
          reuseInstalled,
          compLib: descriptor.compLib ? { ...descriptor.compLib, uri: resolveAssetBundleUrl(descriptor.compLib.uri, { appConfigSource: source, assetServerBaseUrl, webOrigin }) } : undefined,
          assets: descriptor.assets.map(asset => ({
            ...asset,
            url: resolveAssetBundleUrl(asset.url, {
              appConfigSource: source,
              assetServerBaseUrl,
              webOrigin,
            }),
          })),
        };
        const ensure = () => {
          console.info(`[AppConfigAssetBundles] Ensuring ${key} (${descriptor.bundleId})`);
          return manager.ensureBundle(ensureArgs).then(() => true);
        };
        const chainIndex = index % chains.length;
        chains[chainIndex] = chains[chainIndex].then(ensure);
      }
      HsPromise.all(chains).then(() => resolve(), reason => reject(reason));
    } catch (error) {
      reject(error);
    }
  });
}

export function resolveAssetBundleUrl(url: string, options: ResolveAssetBundleUrlOptions): string {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('pkg:/') || trimmed.startsWith('cachefs:/')) {
    return trimmed;
  }
  const sourceOrigin = httpOrigin(options.appConfigSource);
  const base = sourceOrigin ?? trimTrailingSlash(options.assetServerBaseUrl) ?? trimTrailingSlash(options.webOrigin);
  if (!base) {
    throw new Error(`Asset bundle URL '${url}' is relative, but AppConfig has no HTTP origin and assetServer.baseUrl is not configured`);
  }
  if (trimmed.startsWith('/')) return base + trimmed;
  const sourceDirectory = httpDirectory(options.appConfigSource);
  return sourceDirectory ? `${sourceDirectory}/${trimLeadingSlash(trimmed)}` : `${base}/${trimLeadingSlash(trimmed)}`;
}

function readAssetBundles(config: JsonData): AppConfigAssetBundles {
  const value = config.assetBundles;
  if (value === undefined) return {};
  if (!isRecord(value)) throw new Error('assetBundles must be an object');
  const result: AppConfigAssetBundles = {};
  for (const key in value) {
    const descriptor = value[key];
    if (!isRecord(descriptor)) throw new Error(`assetBundles.${key} must be an object`);
    if (typeof descriptor.bundleId !== 'string' || descriptor.bundleId.trim() === '') {
      throw new Error(`assetBundles.${key}.bundleId must be a non-empty string`);
    }
    if (!Array.isArray(descriptor.assets)) throw new Error(`assetBundles.${key}.assets must be an array`);
    const assets: AssetBundleAsset[] = [];
    for (let index = 0; index < descriptor.assets.length; index++) {
      const asset = descriptor.assets[index];
      if (!isRecord(asset) || typeof asset.key !== 'string' || typeof asset.url !== 'string') {
        throw new Error(`assetBundles.${key}.assets.${index} must contain string key and url values`);
      }
      assets.push(asset as unknown as AssetBundleAsset);
    }
    result[key] = { ...(descriptor as unknown as AssetBundleEnsureArgs), bundleId: descriptor.bundleId, assets };
  }
  return result;
}

function getWebOrigin(): string | undefined {
  if (!__WEB__) return undefined;
  try {
    return typeof window !== 'undefined' && window.location ? window.location.origin : undefined;
  } catch {
    return undefined;
  }
}

function httpOrigin(value: string | undefined): string | undefined {
  if (!value || !/^https?:\/\//i.test(value)) return undefined;
  const schemeEnd = value.indexOf('://') + 3;
  const slash = value.substring(schemeEnd).indexOf('/');
  return slash < 0 ? trimTrailingSlash(value) : value.substring(0, schemeEnd + slash);
}

function httpDirectory(value: string | undefined): string | undefined {
  if (!value || !/^https?:\/\//i.test(value)) return undefined;
  const query = value.indexOf('?');
  const clean = query >= 0 ? value.substring(0, query) : value;
  const slash = clean.lastIndexOf('/');
  return slash > clean.indexOf('://') + 2 ? clean.substring(0, slash) : httpOrigin(clean);
}

function trimTrailingSlash(value: string | undefined): string | undefined {
  if (!value || value.trim() === '') return undefined;
  return value.trim().replace(/\/+$/, '');
}

function trimLeadingSlash(value: string): string { return value.replace(/^\/+/, ''); }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
