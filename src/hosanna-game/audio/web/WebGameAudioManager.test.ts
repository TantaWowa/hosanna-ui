import { describe, expect, it, vi } from 'vitest';
import { AudioManager, type GameAudioResource } from '../AudioManager';
import { registerWebGameAudioBundleResources } from './WebGameAudioManager';
import type { GameAssetBundleState } from '../../assets/GameAssetBundleTypes';

describe('registerWebGameAudioBundleResources', () => {
  it('registers descriptor-shaped bundled audio from the web game loader', () => {
    const audioManager = new AudioManager({});
    const createRoObject = vi.fn((objectType: string, uri: string, streams: number) => ({
      Trigger: vi.fn().mockReturnValue(true),
      PlayLoop: vi.fn().mockReturnValue(true),
      GetMaxStreams: vi.fn(() => streams),
      objectType,
      uri,
      streams,
    }));
    const assetBundles = [{
      bundleId: 'native-shoot-em-up',
      manifestUrl: '/asset-bundles/native-shoot-em-up/asset-bundle.json',
      state: 'ready',
      manifest: {
        bundleId: 'native-shoot-em-up',
        assets: [
          { key: 'native-shoot-em-up.audio.music', url: '/asset-bundles/native-shoot-em-up/audio/music.mp3', fileName: 'audio/music.mp3' },
          { key: 'native-shoot-em-up.audio.shoot', url: '/asset-bundles/native-shoot-em-up/audio/shoot.wav', fileName: 'audio/shoot.wav' },
          { key: 'native-shoot-em-up.images.ship', url: '/asset-bundles/native-shoot-em-up/images/ship.png', fileName: 'images/ship.png' },
        ],
      },
    }] as GameAssetBundleState[];

    registerWebGameAudioBundleResources(assetBundles, audioManager, createRoObject);

    expect(audioManager.playMusic('native-shoot-em-up.audio.music')).toBe(true);
    expect(audioManager.playSfx('native-shoot-em-up.audio.shoot')).toBe(true);
    expect(createRoObject).toHaveBeenCalledWith('roAudioResource', 'pkg:/asset-bundles/native-shoot-em-up/audio/music.mp3', 1);
    expect(createRoObject).toHaveBeenCalledWith('roAudioResource', 'pkg:/asset-bundles/native-shoot-em-up/audio/shoot.wav', 2);
    expect(createRoObject).not.toHaveBeenCalledWith('roAudioResource', expect.stringContaining('ship.png'), expect.any(Number));
  });

  it('registers ensured manifest audio from ready keys', () => {
    const audioManager = new AudioManager({});
    const resource = { Trigger: vi.fn().mockReturnValue(true), GetMaxStreams: vi.fn(() => 2) } as GameAudioResource;
    const createRoObject = vi.fn(() => resource);
    const assetBundles = [{
      bundleId: 'hosanario',
      manifestUrl: '/asset-bundles/hosanario/asset-bundle.json',
      state: 'ready',
      manifest: {
        bundleId: 'hosanario',
        baseDir: 'cachefs:/hosanna-assets',
        readyKeys: ['hosanario.coin', 'hosanario.image'],
        downloadedKeys: ['hosanario.coin', 'hosanario.image'],
        failedKeys: [],
        assets: {
          'hosanario.coin': {
            key: 'hosanario.coin',
            url: 'http://localhost:5170/asset-bundles/hosanario/audio/coin.wav',
            path: 'cachefs:/hosanna-assets/hosanario/audio/coin.wav',
            state: 'ready',
            fromCache: false,
          },
          'hosanario.image': {
            key: 'hosanario.image',
            url: 'http://localhost:5170/asset-bundles/hosanario/images/player.png',
            path: 'cachefs:/hosanna-assets/hosanario/images/player.png',
            state: 'ready',
            fromCache: false,
          },
        },
      },
    }] as GameAssetBundleState[];

    registerWebGameAudioBundleResources(assetBundles, audioManager, createRoObject);

    expect(audioManager.playSfx('hosanario.coin')).toBe(true);
    expect(createRoObject).toHaveBeenCalledWith('roAudioResource', 'cachefs:/hosanna-assets/hosanario/audio/coin.wav', 2);
    expect(createRoObject).not.toHaveBeenCalledWith('roAudioResource', expect.stringContaining('player.png'), expect.any(Number));
  });
});
