import { AudioManager, type GameAudioResource } from '../AudioManager';
import type { AssetBundleManifest, AssetBundleManifestAsset } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import type { ISGROAudioPlayer, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import type { GameAssetBundleState } from '../../assets/GameAssetBundleTypes';

interface RokuSoundEffect {
  Trigger(volume: number, streamIndex: number): void;
  MaxSimulStreams(): number;
}

export function createRokuGameAudioManager(assetBundles: GameAssetBundleState[] = []): AudioManager {
  const resources: Record<string, GameAudioResource> = {};
  const timer = CreateObject<ISGROTimespan>('roTimespan');
  const audioManager = new AudioManager(resources, { nowMs: () => timer.TotalMilliseconds() });
  registerRokuGameAudioBundleResources(assetBundles, audioManager);
  return audioManager;
}

export function registerRokuGameAudioBundleResources(assetBundles: GameAssetBundleState[], audioManager: AudioManager): void {
  const audioUris: Record<string, string> = {};
  const musicPlayer = CreateObject<ISGROAudioPlayer>('roAudioPlayer');
  for (const state of assetBundles) {
    if (state.state !== 'ready' || !state.manifest) {
      continue;
    }
    const manifest = state.manifest as AssetBundleManifest;
    for (const key of manifest.readyKeys) {
      const asset = manifest.assets[key];
      if (asset && isRokuGameAudioAsset(asset)) {
        addRokuGameAudioResource(audioManager, audioUris, key, rokuGameAudioUri(state.bundleId, asset), rokuGameAudioStreamCount(key), packagedRokuGameAudioUri(asset.url), musicPlayer);
      }
    }
  }
  addRokuGameAudioAlias(audioManager, audioUris, 'ok', 'hosanario.coin', 2);
  addRokuGameAudioAlias(audioManager, audioUris, 'menuClick', 'hosanario.coin', 2);
  addRokuGameAudioAlias(audioManager, audioUris, 'menuFocus', 'hosanario.land', 2);
}

function isRokuGameAudioAsset(asset: AssetBundleManifestAsset): boolean {
  const path = asset.path.toLowerCase();
  return rokuGameEndsWith(path, '.wav') || rokuGameEndsWith(path, '.mp3') || rokuGameEndsWith(path, '.m4a');
}

function rokuGameAudioUri(bundleId: string, asset: AssetBundleManifestAsset & { fileName?: string }): string {
  const path = asset.path === undefined ? '' : String(asset.path);
  if (path !== '') {
    return path;
  }
  const packagedUri = packagedRokuGameAudioUri(asset.url);
  if (packagedUri !== '') {
    return packagedUri;
  }
  const fileName = asset.fileName === undefined ? '' : String(asset.fileName);
  if (fileName !== '') {
    return 'pkg:/asset-bundles/' + bundleId + '/' + fileName;
  }
  return path;
}

function packagedRokuGameAudioUri(url: string): string {
  if (!url) {
    return '';
  }
  const assetBundleIndex = url.indexOf('/asset-bundles/');
  if (assetBundleIndex < 0) {
    return '';
  }
  return 'pkg:' + url.substring(assetBundleIndex);
}

function rokuGameAudioStreamCount(key: string): number {
  if (isRokuGameMusicKey(key)) {
    return 1;
  }
  return 8;
}

function isRokuGameMusicKey(key: string): boolean {
  const lower = key.toLowerCase();
  return rokuGameEndsWith(lower, '.music') || rokuGameEndsWith(lower, '.audio.music') || key === 'audio.background';
}

function addRokuGameAudioAlias(
  audioManager: AudioManager,
  audioUris: Record<string, string>,
  alias: string,
  sourceKey: string,
  streams: number
): void {
  const sourceResource = audioManager.getResource(sourceKey);
  if (audioManager.getResource(alias) || !sourceResource) {
    return;
  }
  const sourceUri = audioUris[sourceKey];
  if (sourceUri) {
    addRokuGameAudioResource(audioManager, audioUris, alias, sourceUri, streams, '', undefined);
  } else {
    audioManager.setResource(alias, sourceResource);
  }
}

function addRokuGameAudioResource(
  audioManager: AudioManager,
  audioUris: Record<string, string>,
  key: string,
  uri: string,
  streams: number,
  fallbackUri = '',
  musicPlayer?: ISGROAudioPlayer
): void {
  const isMusic = streams === 1 || isRokuGameMusicKey(key) || isRokuGameMusicUri(uri);
  try {
    const resource = createRokuGameAudioResource(uri, isMusic, streams, musicPlayer);
    if (resource) {
      audioManager.setResource(key, resource);
      audioUris[key] = uri;
      return;
    }
  } catch (error) {
    console.warn(`[roku-game] Could not create audio resource ${key} uri=${uri}`, error);
  }
  if (fallbackUri !== '' && fallbackUri !== uri) {
    try {
      const fallbackResource = createRokuGameAudioResource(fallbackUri, isMusic || isRokuGameMusicUri(fallbackUri), streams, musicPlayer);
      if (fallbackResource) {
        audioManager.setResource(key, fallbackResource);
        audioUris[key] = fallbackUri;
        return;
      }
    } catch (fallbackError) {
      console.warn(`[roku-game] Could not create fallback audio resource ${key} uri=${fallbackUri}`, fallbackError);
    }
  }
  console.warn(`[roku-game] Audio resource unavailable ${key} uri=${uri}`);
}

function createRokuGameAudioResource(uri: string, isMusic: boolean, streams: number, musicPlayer?: ISGROAudioPlayer): GameAudioResource | undefined {
  if (isMusic || isRokuGameMusicUri(uri)) {
    if (!musicPlayer) {
      return undefined;
    }
    return new RokuGameMusicResource(musicPlayer, uri);
  }
  void streams;
  const resource = CreateObject<RokuSoundEffect>('roAudioResource', uri);
  if (!resource) {
    return undefined;
  }
  return new RokuGameAudioResource(resource, new RokuGameAudioTriggerBudget(35));
}

function isRokuGameMusicUri(uri: string): boolean {
  const lower = uri.toLowerCase();
  return rokuGameEndsWith(lower, '.mp3') || rokuGameEndsWith(lower, '.m4a');
}

function rokuGameAudioVolume(volume: number): number {
  if (volume <= 1) {
    // Perceptual loudness boost: roAudioPlayer music has no volume API and always
    // plays at full device volume, so linear SFX levels (0.3-0.8 from the per-effect
    // tuning) sound buried next to it. sqrt lifts the mids (0.5 -> 71, 0.75 -> 87)
    // while keeping 0 -> 0 and 1 -> 100, preserving the relative SFX tuning.
    const clamped = Math.max(0, Math.min(1, volume));
    return Math.floor(Math.sqrt(clamped) * 100);
  }
  return Math.max(0, Math.min(100, Math.floor(volume)));
}

class RokuGameAudioResource implements GameAudioResource {
  private readonly maxStreams: number;

  constructor(
    private readonly resource: RokuSoundEffect,
    private readonly budget?: RokuGameAudioTriggerBudget
  ) {
    this.maxStreams = Math.max(1, this.readMaxStreams(resource));
  }

  Trigger(volume = 1, streamIndex = 0): boolean {
    if (this.budget && !this.budget.tryAcquire()) {
      return false;
    }
    this.resource.Trigger(rokuGameAudioVolume(volume), this.normalizeStreamIndex(streamIndex));
    return true;
  }

  Stop(): void {
    // roAudioResource does not expose a stop operation. Short effects finish naturally.
  }

  GetMaxStreams(): number {
    return this.maxStreams;
  }

  private normalizeStreamIndex(streamIndex: number): number {
    if (this.maxStreams <= 1) {
      return 0;
    }
    return Math.max(0, Math.floor(streamIndex)) % this.maxStreams;
  }

  private readMaxStreams(resource: RokuSoundEffect): number {
    return resource.MaxSimulStreams();
  }
}

class RokuGameAudioTriggerBudget {
  private readonly timer = CreateObject<ISGROTimespan>('roTimespan');
  private lastTriggerMs = -999999;

  constructor(private readonly minIntervalMs: number) {}

  tryAcquire(): boolean {
    const nowMs = this.timer.TotalMilliseconds();
    if (nowMs - this.lastTriggerMs < this.minIntervalMs) {
      return false;
    }
    this.lastTriggerMs = nowMs;
    return true;
  }
}

class RokuGameMusicResource implements GameAudioResource {
  constructor(
    private readonly player: ISGROAudioPlayer,
    private readonly uri: string
  ) {}

  Trigger(_volume = 1, _streamIndex = 0): boolean {
    return this.PlayLoop(_volume);
  }

  PlayLoop(_volume = 1): boolean {
    this.player.SetContentList([{ url: this.uri }]);
    this.player.SetLoop(true);
    this.player.Play();
    return true;
  }

  Pause(): boolean {
    this.player.Pause();
    return true;
  }

  Resume(): boolean {
    this.player.Resume();
    return true;
  }

  Stop(): void {
    this.player.Stop();
  }
}

function rokuGameEndsWith(value: string, suffix: string): boolean {
  return value.length >= suffix.length && value.substring(value.length - suffix.length) === suffix;
}
