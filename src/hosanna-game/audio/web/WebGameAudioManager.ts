// hs:exclude-from-platform roku

import { AudioManager, type GameAudioResource } from '../AudioManager';
import type { GameAssetBundleState } from '../../assets/GameAssetBundleTypes';

type AudioResourceFactory = (objectType: 'roAudioResource', uri: string, streams: number) => GameAudioResource;

interface WebAudioBundleAsset {
  key?: string;
  path?: string;
  url?: string;
  fileName?: string;
}

interface WebAudioBundleDescriptor {
  assets?: WebAudioBundleAsset[];
}

interface WebAudioBundleManifest {
  readyKeys?: string[];
  assets?: Record<string, WebAudioBundleAsset>;
}

interface ReadyKeyAudioBundleManifest {
  readyKeys: string[];
  assets: Record<string, WebAudioBundleAsset>;
}

export function registerWebGameAudioBundleResources(
  assetBundles: GameAssetBundleState[],
  audioManager: AudioManager,
  createRoObject: AudioResourceFactory
): void {
  for (const state of assetBundles) {
    if (state.state !== 'ready' || !state.manifest) {
      continue;
    }
    const assets = getReadyAudioAssets(state.manifest as WebAudioBundleDescriptor | WebAudioBundleManifest);
    for (const asset of assets) {
      if (!asset.key || !isAudioAsset(asset)) {
        continue;
      }
      const uri = audioAssetUri(state.bundleId, asset);
      const streams = isMusicKey(asset.key) || isMusicUri(uri) ? 1 : 2;
      audioManager.setResource(asset.key, createRoObject('roAudioResource', uri, streams));
    }
  }
}

function getReadyAudioAssets(manifest: WebAudioBundleDescriptor | WebAudioBundleManifest): WebAudioBundleAsset[] {
  if (Array.isArray(manifest.assets)) {
    return manifest.assets;
  }
  if (!isReadyKeyManifest(manifest)) {
    return [];
  }
  const assets: WebAudioBundleAsset[] = [];
  for (const key of manifest.readyKeys) {
    const asset = manifest.assets[key];
    if (asset) {
      assets.push({ ...asset, key: asset.key ?? key });
    }
  }
  return assets;
}

function isReadyKeyManifest(manifest: WebAudioBundleDescriptor | WebAudioBundleManifest): manifest is ReadyKeyAudioBundleManifest {
  return Array.isArray((manifest as WebAudioBundleManifest).readyKeys) && !!manifest.assets && !Array.isArray(manifest.assets);
}

function isAudioAsset(asset: WebAudioBundleAsset): boolean {
  const uri = `${asset.path ?? ''} ${asset.url ?? ''} ${asset.fileName ?? ''}`.toLowerCase();
  return uri.includes('.wav') || uri.includes('.mp3') || uri.includes('.m4a');
}

function audioAssetUri(bundleId: string, asset: WebAudioBundleAsset): string {
  if (asset.path) {
    return asset.path;
  }
  // Prefer an absolute URL over the bundle-local fileName: not every audio file ships
  // in the repo (music lives only on the CDN), and a missing local path makes the dev
  // server answer with HTML — the browser then fails the <audio> with
  // NotSupportedError and music is silently dead.
  const url = asset.url ?? '';
  if (url.indexOf('http://') === 0 || url.indexOf('https://') === 0) {
    return url;
  }
  if (asset.fileName) {
    return `pkg:/asset-bundles/${bundleId}/${asset.fileName}`;
  }
  return url;
}

function isMusicKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.endsWith('.music') || lower.endsWith('.audio.music') || key === 'audio.background';
}

function isMusicUri(uri: string): boolean {
  const lower = uri.toLowerCase();
  return lower.endsWith('.mp3') || lower.endsWith('.m4a');
}
