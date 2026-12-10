import { describe, expect, it } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { LivePlaylistManager } from './LivePlaylistManager';
import { LivePlaylistSink } from './LivePlaylistTypes';

class TestSink implements LivePlaylistSink {
  text = '';
  writes = 0;
  cleared = false;
  path = '';
  url = '';
  playbackUrl = '';

  write(path: string, url: string, playlistText: string): boolean {
    this.path = path;
    this.url = url;
    this.text = playlistText;
    this.writes++;
    return true;
  }

  clear(): void {
    this.cleared = true;
  }

  getPlaybackUrl(_path: string, url: string): string {
    return this.playbackUrl || url;
  }
}

function playlist(prefix: string): string {
  return `#EXTM3U
#EXT-X-TARGETDURATION:2
#EXTINF:2,
${prefix}-0.ts
#EXTINF:2,
${prefix}-1.ts
#EXTINF:2,
${prefix}-2.ts
#EXT-X-ENDLIST
`;
}

describe('LivePlaylistManager', () => {
  it('sets urls, rewrites on move, and clears session cache', () => {
    const sink = new TestSink();
    const manager = new LivePlaylistManager((url) => HsPromise.resolve(playlist(url)), sink);
    let selected = -1;

    manager.setPlaylistUrls(['a', 'b', 'c'], 0).then((result) => {
      selected = result.selectedIndex;
    });
    expect(selected).toBe(0);
    expect(sink.text).toContain('a-0.ts');
    expect(sink.text).toContain('b-0.ts');

    manager.moveIndex(1).then((result) => {
      selected = result.selectedIndex;
    });
    expect(selected).toBe(1);
    expect(sink.text).toContain('b-0.ts');
    expect(sink.text).toContain('c-0.ts');
    expect(manager.getTimeMap()[0].playlistIndex).toBe(1);

    manager.endSession();
    expect(manager.getTimeMap()).toHaveLength(0);
    expect(sink.cleared).toBe(true);
  });

  it('keeps playlist indexes aligned when starting at a non-zero index', () => {
    const sink = new TestSink();
    const manager = new LivePlaylistManager((url) => HsPromise.resolve(playlist(url)), sink);

    manager.setPlaylistUrls(['a', 'b', 'c'], 2);

    expect(sink.text).toContain('c-0.ts');
    expect(manager.getTimeMap()[0].playlistIndex).toBe(2);
  });

  it('returns mux time map entries with correct clip index and time', () => {
    const sink = new TestSink();
    const manager = new LivePlaylistManager((url) => HsPromise.resolve(playlist(url)), sink);
    let timeMap = manager.getTimeMap();

    manager.setPlaylistUrls(['a', 'b', 'c'], 1).then((result) => {
      timeMap = result.timeMap;
    });

    expect(timeMap[0]).toMatchObject({
      virtualStart: 0,
      virtualEnd: 2,
      playlistIndex: 1,
      clipStart: 0,
      clipEnd: 2,
    });

    manager.setPlayerTime(2.5).then((result) => {
      timeMap = result.timeMap;
    });

    expect(timeMap[0]).toMatchObject({
      virtualStart: 0,
      virtualEnd: 2,
      playlistIndex: 1,
      clipStart: 2,
      clipEnd: 4,
    });
  });

  it('caches failed manifests as empty so timer updates do not retry every tick', () => {
    const sink = new TestSink();
    let fetchCount = 0;
    const manager = new LivePlaylistManager(() => {
      fetchCount++;
      return HsPromise.reject('network failed');
    }, sink);

    manager.setPlaylistUrls(['bad'], 0);
    manager.setPlayerTime(2);

    expect(fetchCount).toBe(1);
    expect(sink.writes).toBe(2);
  });

  it('returns the sink playback url while preserving the generated playlist path', () => {
    const sink = new TestSink();
    sink.playbackUrl = 'tmp:/live-playlist/session.m3u8';
    const manager = new LivePlaylistManager((url) => HsPromise.resolve(playlist(url)), sink);
    let resultPlaylistUrl = '';
    let resultPlaylistPath = '';

    manager.setPlaylistUrls(['a'], 0).then((result) => {
      resultPlaylistUrl = result.playlistUrl;
      resultPlaylistPath = result.playlistPath;
    });

    expect(resultPlaylistUrl).toBe('tmp:/live-playlist/session.m3u8');
    expect(resultPlaylistPath).toBe('tmp:/live-playlist/session.m3u8');
    expect(sink.path).toBe('tmp:/live-playlist/session.m3u8');
    expect(sink.url).toBe('tmp:/live-playlist/session.m3u8');
  });

  it('can raise the next media sequence for stable playlist rewrites', () => {
    const sink = new TestSink();
    const manager = new LivePlaylistManager((url) => HsPromise.resolve(playlist(url)), sink);
    let mediaSequence = 0;

    manager.setPlaylistUrls(['a', 'b'], 0);
    manager.moveIndex(1, 0, 42).then((result) => {
      mediaSequence = result.mediaSequence;
    });

    expect(mediaSequence).toBe(42);
    expect(sink.text).toContain('#EXT-X-MEDIA-SEQUENCE:42');

    manager.moveIndex(0).then((result) => {
      mediaSequence = result.mediaSequence;
    });

    expect(mediaSequence).toBe(43);
    expect(sink.text).toContain('#EXT-X-MEDIA-SEQUENCE:43');
  });

  it('anchors the rewritten playlist on the previously-playing segment when its URI is provided', () => {
    const sink = new TestSink();
    const manager = new LivePlaylistManager((url) => HsPromise.resolve(playlist(url)), sink);

    manager.setPlaylistUrls(['a', 'b', 'c'], 0);
    // Anchor URI matches a segment in stream 'a' but we move to stream 'b'.
    manager.moveIndex(1, 0, undefined, false, 'a-1.ts');

    // Anchor segment should be first in the emitted playlist text.
    const anchorIndex = sink.text.indexOf('a-1.ts');
    const targetIndex = sink.text.indexOf('b-0.ts');
    expect(anchorIndex).toBeGreaterThan(-1);
    expect(targetIndex).toBeGreaterThan(-1);
    expect(anchorIndex).toBeLessThan(targetIndex);
    expect(sink.text).toContain('#EXT-X-DISCONTINUITY');
  });

  it('preserves the anchor segments absolute media-sequence across rewrites', () => {
    const sink = new TestSink();
    const manager = new LivePlaylistManager((url) => HsPromise.resolve(playlist(url)), sink);

    let firstSequence = -1;
    manager.setPlaylistUrls(['a', 'b', 'c'], 0).then((result) => {
      firstSequence = result.mediaSequence;
    });
    expect(firstSequence).toBeGreaterThanOrEqual(0);

    // Resolve URI of a segment that is in the current playlist's time map.
    const aSegmentUri = manager.getTimeMap().find((entry) => entry.playlistIndex === 0)?.segmentUri ?? '';
    expect(aSegmentUri).toBeTruthy();

    let nextSequence = -1;
    manager.moveIndex(1, 0, undefined, false, aSegmentUri).then((result) => {
      nextSequence = result.mediaSequence;
    });

    // Sequence must not drop; anchor's absolute sequence is honored, plus we always advance by at least 1.
    expect(nextSequence).toBeGreaterThan(firstSequence);
  });

  it('advances selectedIndex when the requested manifest has no segments', () => {
    const sink = new TestSink();
    const manager = new LivePlaylistManager((url) => {
      if (url === 'broken') return HsPromise.reject('network failed');
      return HsPromise.resolve(playlist(url));
    }, sink);

    let selected = -1;
    manager.setPlaylistUrls(['broken', 'b', 'c'], 0).then((result) => {
      selected = result.selectedIndex;
    });

    expect(selected).toBe(1);
    expect(sink.text).toContain('b-0.ts');
    expect(sink.text).toContain('c-0.ts');
    expect(sink.text).not.toContain('broken-0.ts');
  });

  it('does not rewrite the playlist when a stale async fetch resolves after endSession', () => {
    const sink = new TestSink();
    let resolveFetch: ((value?: string) => void) | undefined;
    const manager = new LivePlaylistManager(() => {
      return new HsPromise<string>((resolve) => {
        resolveFetch = resolve;
      });
    }, sink);
    let segmentCount = -1;

    manager.setPlaylistUrls(['a'], 0).then((result) => {
      segmentCount = result.segmentCount;
    });
    manager.endSession();
    resolveFetch?.(playlist('a'));

    expect(segmentCount).toBe(0);
    expect(sink.writes).toBe(0);
    expect(manager.getTimeMap()).toHaveLength(0);
  });

  it('ignores stale endSession calls from a previous rig instance', () => {
    const sink = new TestSink();
    const manager = new LivePlaylistManager((url) => HsPromise.resolve(playlist(url)), sink);

    manager.setPlaylistUrls(['a'], 0, 'old-session');
    manager.setPlaylistUrls(['b'], 0, 'new-session');
    manager.endSession('old-session');

    expect(manager.getTimeMap()).not.toHaveLength(0);
    expect(sink.text).toContain('b-0.ts');
    expect(sink.cleared).toBe(false);

    manager.endSession('new-session');

    expect(manager.getTimeMap()).toHaveLength(0);
    expect(sink.cleared).toBe(true);
  });
});
