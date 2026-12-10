import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { HlsParser } from '@hs-src/hosanna-bridge-targets/web/lib/video/hls/HlsParser';
import { ThumbnailManager } from '@hs-src/hosanna-ui/lib/video/ThumbnailManager';

const fixtureDirectory = resolve('assets/video/thumbnail-proof');
const baseUrl = 'http://fixture.test/assets/video/thumbnail-proof/';

describe('local HLS thumbnail proof fixture', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('discovers image-stream tiles and selects distinct crops at 650 and 660 seconds', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const filename = new URL(url).pathname.slice('/assets/video/thumbnail-proof/'.length);
      return {
        ok: true,
        text: async () => readFileSync(resolve(fixtureDirectory, filename), 'utf8'),
      };
    }));
    const parser = new HlsParser();
    const tiles = await parser.fetchAndParseManifest(baseUrl + 'master.m3u8');
    const tileInfo = Object.values(tiles)[0]?.[0];

    expect(tileInfo).toMatchObject({
      initial_time: 0,
      final_time: 720,
      duration: 200,
      width: 320,
      height: 180,
      htiles: 5,
      vtiles: 4,
    });
    expect(tileInfo?.tiles).toHaveLength(4);

    const manager = new ThumbnailManager();
    manager.setActive(true, tiles);
    expect(manager.getThumbnailInfoForPosition(650)).toEqual({
      isValid: true,
      x: 0,
      y: 180,
      w: 320,
      h: 180,
      url: baseUrl + 'thumbnail-sprite003.jpg',
    });
    expect(manager.getThumbnailInfoForPosition(660)).toEqual({
      isValid: true,
      x: 320,
      y: 180,
      w: 320,
      h: 180,
      url: baseUrl + 'thumbnail-sprite003.jpg',
    });
  });

  it('keeps the video and thumbnail media self-contained and registered as reachable assets', () => {
    const mediaPlaylist = readFileSync(resolve(fixtureDirectory, 'media.m3u8'), 'utf8');
    const durations = [...mediaPlaylist.matchAll(/#EXTINF:([\d.]+)/g)]
      .map(match => Number(match[1]));
    expect(durations).toHaveLength(12);
    expect(durations.reduce((sum, duration) => sum + duration, 0)).toBe(720);

    const files = [
      'master.m3u8',
      'media.m3u8',
      'images.m3u8',
      ...Array.from({ length: 12 }, (_, index) => 'segment' + index.toString().padStart(2, '0') + '.ts'),
      ...Array.from({ length: 4 }, (_, index) => 'thumbnail-sprite' + index.toString().padStart(3, '0') + '.jpg'),
    ];
    const registered = JSON.parse(readFileSync(resolve('assets/meta/rig-assets.json'), 'utf8')).dynamic;
    for (const filename of files) {
      expect(existsSync(resolve(fixtureDirectory, filename)), filename).toBe(true);
      expect(registered).toContain('video/thumbnail-proof/' + filename);
    }
    for (const filename of ['thumbnail-mask-fhd.png', 'thumbnail-mask-hd.png', 'thumbnail-background-hd.png']) {
      expect(existsSync(resolve('assets/images/video', filename)), filename).toBe(true);
      expect(registered).toContain('images/video/' + filename);
    }
    for (const filename of ['master.m3u8', 'media.m3u8', 'images.m3u8']) {
      const playlist = readFileSync(resolve(fixtureDirectory, filename), 'utf8');
      expect(playlist).not.toMatch(/https?:\/\//);
      for (const reference of playlist.split('\n').filter(line => line && !line.startsWith('#'))) {
        expect(files).toContain(reference);
      }
      for (const match of playlist.matchAll(/URI="([^"]+)"/g)) {
        expect(files).toContain(match[1]);
      }
    }
  });
});
