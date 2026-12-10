import { describe, expect, it } from 'vitest';
import { M3u8MediaPlaylistParser } from './M3u8MediaPlaylistParser';

describe('M3u8MediaPlaylistParser', () => {
  it('parses media playlists and resolves segment/key/map urls', () => {
    const parser = new M3u8MediaPlaylistParser();
    const manifest = parser.parse(`#EXTM3U
#EXT-X-TARGETDURATION:2
#EXT-X-MEDIA-SEQUENCE:12
#EXT-X-KEY:METHOD=AES-128,URI="keys/key.bin"
#EXT-X-MAP:URI="init.mp4"
#EXTINF:2.000,
seg-1.ts
#EXT-X-DISCONTINUITY
#EXTINF:1.5,title
/absolute/seg-2.ts
#EXT-X-ENDLIST
`, 'https://example.com/path/master/media.m3u8');

    expect(manifest.targetDuration).toBe(2);
    expect(manifest.mediaSequence).toBe(12);
    expect(manifest.segments).toHaveLength(2);
    expect(manifest.segments[0].uri).toBe('https://example.com/path/master/seg-1.ts');
    expect(manifest.segments[0].keyLine).toContain('https://example.com/path/master/keys/key.bin');
    expect(manifest.segments[0].mapUri).toContain('https://example.com/path/master/init.mp4');
    expect(manifest.segments[1].uri).toBe('https://example.com/absolute/seg-2.ts');
    expect(manifest.segments[1].discontinuityBefore).toBe(true);
  });

  it('keeps malformed input non-fatal', () => {
    const parser = new M3u8MediaPlaylistParser();
    const manifest = parser.parse(`#EXTM3U
#EXT-X-TARGETDURATION:not-a-number
#EXTINF:not-a-number
segment.ts
`, 'https://example.com/media.m3u8');

    expect(manifest.targetDuration).toBe(2);
    expect(manifest.segments).toHaveLength(1);
    expect(manifest.segments[0].duration).toBe(2);
  });
});

