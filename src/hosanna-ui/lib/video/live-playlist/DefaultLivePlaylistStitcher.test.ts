import { describe, expect, it } from 'vitest';
import { DefaultLivePlaylistStitcher } from './DefaultLivePlaylistStitcher';
import { LivePlaylistManifest } from './LivePlaylistTypes';

function manifest(prefix: string, segmentDuration = 2, count = 4): LivePlaylistManifest {
  return {
    sourceUrl: `https://example.com/${prefix}.m3u8`,
    targetDuration: segmentDuration,
    mediaSequence: 0,
    segments: Array.from({ length: count }, (_value, index) => ({
      uri: `https://example.com/${prefix}-${index}.ts`,
      duration: segmentDuration,
      title: '',
      discontinuityBefore: false,
      mapUri: '',
      keyLine: '',
      rawTags: [],
      startTime: index * segmentDuration,
    })),
  };
}

describe('DefaultLivePlaylistStitcher', () => {
  it('stitches current segments and next video prebuffer segments', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    const result = stitcher.stitch({
      manifests: [manifest('a'), manifest('b'), manifest('c')],
      currentIndex: 0,
      currentTime: 2.1,
      mediaSequence: 7,
      playlistVersion: 11,
    });

    expect(result.playlistText).toContain('#EXT-X-MEDIA-SEQUENCE:7');
    expect(result.playlistText).not.toContain('#EXT-X-DISCONTINUITY-SEQUENCE');
    expect(result.playlistText).toContain('#EXT-X-HS-PLAYLIST-VERSION:11');
    expect(result.playlistText).toContain('#EXT-X-PLAYLIST-TYPE:EVENT');
    expect(result.playlistText).toContain('#EXT-X-START:TIME-OFFSET=0,PRECISE=YES');
    expect(result.playlistText).toContain('a-1.ts');
    expect(result.playlistText).toContain('a-2.ts');
    expect(result.playlistText).toContain('b-0.ts');
    expect(result.playlistText).toContain('c-0.ts');
    expect(result.playlistText).not.toContain('#EXT-X-ENDLIST');
    expect(result.timeMap[0]).toMatchObject({
      virtualStart: 0,
      virtualEnd: 2,
      playlistIndex: 0,
      clipStart: 2,
      clipEnd: 4,
    });
  });

  it('can emit a finite VOD playlist for Roku tmp playback', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    const result = stitcher.stitch({
      manifests: [manifest('a'), manifest('b')],
      currentIndex: 0,
      currentTime: 0,
      mediaSequence: 3,
      playlistMode: 'vod',
    });

    expect(result.playlistText).toContain('#EXT-X-PLAYLIST-TYPE:VOD');
    expect(result.playlistText).toContain('#EXT-X-ENDLIST');
    expect(result.playlistText).not.toContain('#EXT-X-PLAYLIST-TYPE:EVENT');
    expect(result.playlistText).not.toContain('#EXT-X-START:TIME-OFFSET=0,PRECISE=YES');
    expect(result.playlistText).not.toContain('#EXT-X-MEDIA-SEQUENCE');
    expect(result.playlistText).not.toContain('#EXT-X-HS-SELECTED-INDEX');
    expect(result.playlistText).not.toContain('#EXT-X-HS-PLAYLIST-VERSION');
    expect(result.playlistText).toContain('a-0.ts');
    expect(result.playlistText).not.toContain('b-0.ts');
  });

  it('can omit EXT-X-START for stable live playlist reloads', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    const result = stitcher.stitch({
      manifests: [manifest('a'), manifest('b')],
      currentIndex: 0,
      currentTime: 0,
      mediaSequence: 3,
      playlistMode: 'event',
      includeStartTag: false,
    });

    expect(result.playlistText).toContain('#EXT-X-PLAYLIST-TYPE:EVENT');
    expect(result.playlistText).toContain('#EXT-X-MEDIA-SEQUENCE:3');
    expect(result.playlistText).not.toContain('#EXT-X-START:TIME-OFFSET=0,PRECISE=YES');
    expect(result.playlistText).not.toContain('#EXT-X-ENDLIST');
  });

  it('caps selected duration per source when maxSourceDurationSeconds is set', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    stitcher.currentSegmentCount = 3;
    stitcher.nextVideoSegmentCount = 3;
    const result = stitcher.stitch({
      manifests: [manifest('a', 4, 4), manifest('b', 4, 4)],
      currentIndex: 0,
      currentTime: 0,
      mediaSequence: 0,
      maxSourceDurationSeconds: 6,
    });

    expect(result.playlistText).toContain('a-0.ts');
    expect(result.playlistText).toContain('a-1.ts');
    expect(result.playlistText).toContain('b-0.ts');
    expect(result.playlistText).toContain('b-1.ts');
    expect(result.timeMap.filter((entry) => entry.playlistIndex === 0)).toHaveLength(2);
    expect(result.timeMap.filter((entry) => entry.playlistIndex === 1)).toHaveLength(2);
    expect(result.timeMap[1].virtualEnd).toBe(6);
    expect(result.timeMap[1].clipEnd).toBe(6);
  });

  it('clips one oversized segment to the source duration cap', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    stitcher.currentSegmentCount = 2;
    const result = stitcher.stitch({
      manifests: [manifest('a', 10, 3)],
      currentIndex: 0,
      currentTime: 0,
      mediaSequence: 0,
      maxSourceDurationSeconds: 6,
    });

    expect(result.playlistText).toContain('a-0.ts');
    expect(result.playlistText).toContain('#EXT-X-TARGETDURATION:10');
    expect(result.playlistText).toContain('#EXTINF:6,');
    expect(result.playlistText).not.toContain('a-1.ts');
    expect(result.timeMap).toHaveLength(1);
    expect(result.timeMap[0].virtualEnd).toBe(6);
    expect(result.timeMap[0].clipEnd).toBe(6);
  });

  it('omits the current source once playback starts beyond the source duration cap', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    const result = stitcher.stitch({
      manifests: [manifest('a', 2, 6), manifest('b', 2, 6)],
      currentIndex: 0,
      currentTime: 6.1,
      mediaSequence: 0,
      maxSourceDurationSeconds: 6,
    });

    expect(result.playlistText).not.toContain('a-3.ts');
    expect(result.playlistText).toContain('b-0.ts');
    expect(result.timeMap[0].playlistIndex).toBe(1);
  });

  it('prepends the anchor segment when switching streams and the anchor lives in another manifest', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    const result = stitcher.stitch({
      manifests: [manifest('a'), manifest('b'), manifest('c')],
      currentIndex: 1,
      currentTime: 0,
      mediaSequence: 12,
      currentStreamingSegmentUri: 'https://example.com/a-1.ts',
    });

    const aIndex = result.playlistText.indexOf('a-1.ts');
    const bIndex = result.playlistText.indexOf('b-0.ts');
    expect(aIndex).toBeGreaterThan(-1);
    expect(bIndex).toBeGreaterThan(-1);
    expect(aIndex).toBeLessThan(bIndex);
    expect(result.playlistText).toContain('#EXT-X-DISCONTINUITY');
    expect(result.timeMap[0].playlistIndex).toBe(0);
    expect(result.timeMap[1].playlistIndex).toBe(1);
    expect(result.anchorMatch).toBeDefined();
    expect(result.anchorMatch?.matchStrategy).toBe('exact');
    expect(result.anchorMatch?.playlistIndex).toBe(0);
    expect(result.effectiveCurrentIndex).toBe(1);
    expect(result.playlistText).toContain('#EXT-X-MEDIA-SEQUENCE:12');
  });

  it('falls back to filename match when the anchor URI is not byte-equal', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    const result = stitcher.stitch({
      manifests: [manifest('a'), manifest('b')],
      currentIndex: 1,
      currentTime: 0,
      mediaSequence: 5,
      currentStreamingSegmentUri: 'https://cdn.example.com/path/a-2.ts?token=abc',
    });

    expect(result.anchorMatch?.matchStrategy).toBe('filename');
    expect(result.anchorMatch?.uri).toBe('https://example.com/a-2.ts');
    expect(result.timeMap[0].playlistIndex).toBe(0);
    expect(result.timeMap[0].segmentUri).toBe('https://example.com/a-2.ts');
  });

  it('skips anchor prepend when the URI is unmatched', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    const result = stitcher.stitch({
      manifests: [manifest('a'), manifest('b')],
      currentIndex: 1,
      currentTime: 0,
      mediaSequence: 3,
      currentStreamingSegmentUri: 'https://example.com/nope-7.ts',
    });

    expect(result.anchorMatch).toBeUndefined();
    expect(result.timeMap[0].playlistIndex).toBe(1);
  });

  it('skips anchor prepend when the anchor is already in the current stream', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    const result = stitcher.stitch({
      manifests: [manifest('a'), manifest('b')],
      currentIndex: 0,
      currentTime: 0,
      mediaSequence: 3,
      currentStreamingSegmentUri: 'https://example.com/a-0.ts',
    });

    expect(result.anchorMatch).toBeUndefined();
    expect(result.timeMap[0].playlistIndex).toBe(0);
  });

  it('advances effectiveCurrentIndex past an empty manifest', () => {
    const stitcher = new DefaultLivePlaylistStitcher();
    const empty = manifest('broken');
    empty.segments = [];
    const result = stitcher.stitch({
      manifests: [empty, manifest('b'), manifest('c')],
      currentIndex: 0,
      currentTime: 0,
      mediaSequence: 0,
    });

    expect(result.effectiveCurrentIndex).toBe(1);
    expect(result.timeMap[0].playlistIndex).toBe(1);
    expect(result.playlistText).toContain('#EXT-X-HS-SELECTED-INDEX:1');
    expect(result.playlistText).toContain('b-0.ts');
    expect(result.playlistText).toContain('c-0.ts');
    expect(result.playlistText).not.toContain('broken-0.ts');
  });
});
