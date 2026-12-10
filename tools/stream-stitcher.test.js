import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { _test } = require('./stream-stitcher.js');

describe('stream-stitcher module loading', () => {
  it('can be imported for unit tests when generated test stream folders are absent', () => {
    const output = execFileSync(
      process.execPath,
      ['-e', "require('./tools/stream-stitcher.js'); console.log('import ok')"],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          TEST_STREAMS_TS_DIR: '/tmp/hosanna-ui-missing-test-streams',
        },
        encoding: 'utf8',
      }
    );

    expect(output.trim()).toBe('import ok');
  });
});

function manifest(name, startFrame, count) {
  return {
    sourceUrl: `http://test/ts/${name}/index.m3u8`,
    targetDuration: 1,
    mediaSequence: 0,
    segments: Array.from({ length: count }, (_value, index) => {
      const frame = startFrame + index;
      return {
        uri: `http://test/ts/${name}/${name}${frame}.ts`,
        duration: 1,
        title: '',
        discontinuityBefore: false,
        byteRangeLine: '',
        mapLine: '',
        keyLine: '',
        clipStart: index,
        clipEnd: index + 1,
      };
    }),
  };
}

function segmentNames(entries) {
  return entries.map((entry) => entry.segment.uri.split('/').pop());
}

describe('stream-stitcher auto segment selection', () => {
  it('continues a near-end window from the next video at that video start', () => {
    const manifests = new Map([
      [2, manifest('c', 298, 3)],
      [3, manifest('d', 0, 5)],
    ]);

    const selected = _test.selectSegmentEntries({
      manifests,
      selectedIndex: 2,
      clipTime: 2,
      windowSize: 5,
      streamCount: 4,
    });

    expect(segmentNames(selected)).toEqual(['c300.ts', 'd0.ts', 'd1.ts', 'd2.ts', 'd3.ts']);
  });

  it('starts the next video at its first segment after an auto boundary rollover', () => {
    const manifests = new Map([
      [2, manifest('c', 298, 3)],
      [3, manifest('d', 0, 5)],
    ]);

    const selected = _test.selectSegmentEntries({
      manifests,
      selectedIndex: 3,
      clipTime: 0,
      windowSize: 4,
      streamCount: 4,
    });

    expect(segmentNames(selected)).toEqual(['d0.ts', 'd1.ts', 'd2.ts', 'd3.ts']);
  });

  it('advances media sequence by only the removed segment count in auto mode', () => {
    const cManifest = manifest('c', 298, 3);

    expect(_test.autoMediaSequenceIncrement(cManifest, 0, 1)).toBe(1);
    expect(_test.autoMediaSequenceIncrement(cManifest, 1, 2)).toBe(1);
    expect(_test.autoMediaSequenceIncrement(cManifest, 2, 3)).toBe(1);
  });
});

describe('stream-stitcher driven segment selection', () => {
  it('treats driven seconds as clip-local to the supplied index', () => {
    const manifests = new Map([
      [3, manifest('d', 0, 15)],
      [4, manifest('e', 0, 15)],
    ]);

    const dStart = _test.selectSegmentEntries({
      manifests,
      selectedIndex: 3,
      clipTime: 0,
      windowSize: 4,
      streamCount: 5,
    });
    expect(segmentNames(dStart)).toEqual(['d0.ts', 'd1.ts', 'd2.ts', 'd3.ts']);

    const eStart = _test.selectSegmentEntries({
      manifests,
      selectedIndex: 4,
      clipTime: 0,
      windowSize: 4,
      streamCount: 5,
    });
    expect(segmentNames(eStart)).toEqual(['e0.ts', 'e1.ts', 'e2.ts', 'e3.ts']);
  });

  it('advances media sequence by the driven window slide, not clip-time deltas', () => {
    const manifests = new Map([
      [2, manifest('c', 0, 15)],
      [3, manifest('d', 0, 15)],
    ]);

    const previous = _test.selectSegmentEntries({
      manifests,
      selectedIndex: 2,
      clipTime: 14,
      windowSize: 10,
      streamCount: 4,
    });
    expect(segmentNames(previous)).toEqual([
      'c14.ts',
      'd0.ts',
      'd1.ts',
      'd2.ts',
      'd3.ts',
      'd4.ts',
      'd5.ts',
      'd6.ts',
      'd7.ts',
      'd8.ts',
    ]);

    const next = _test.selectSegmentEntries({
      manifests,
      selectedIndex: 3,
      clipTime: 3,
      windowSize: 10,
      streamCount: 4,
    });
    expect(segmentNames(next)).toEqual([
      'd3.ts',
      'd4.ts',
      'd5.ts',
      'd6.ts',
      'd7.ts',
      'd8.ts',
      'd9.ts',
      'd10.ts',
      'd11.ts',
      'd12.ts',
    ]);

    expect(_test.mediaSequenceIncrementForWindowChange(previous, next)).toBe(4);
  });
});

describe('stream-stitcher time mode controls', () => {
  it('ignores passive player time updates while auto mode is active', () => {
    expect(_test.shouldApplyDrivenTime('auto', '')).toBe(false);
    expect(_test.shouldApplyDrivenTime('auto', undefined)).toBe(false);
    expect(_test.shouldApplyDrivenTime('auto', 'auto')).toBe(false);
    expect(_test.shouldApplyDrivenTime('auto', 'driven')).toBe(true);
    expect(_test.shouldApplyDrivenTime('driven', '')).toBe(true);
  });
});

describe('stream-stitcher stream source selection', () => {
  it('builds local and Cloudflare stream sets and defaults to Cloudflare', () => {
    const folders = ['a', 'r'];
    const streamSets = _test.buildStreamSets({
      folders,
      localHost: 'http://192.0.2.30:8080',
      cloudflareHost: 'https://pub-72d8767efccf44e194ac5c5a5562cdb6.r2.dev',
      repeatCount: 1,
    });

    expect(streamSets.localStreams.map((stream) => stream.url)).toEqual([
      'http://192.0.2.30:8080/ts/a/index.m3u8',
      'http://192.0.2.30:8080/ts/r/index.m3u8',
    ]);
    expect(streamSets.cloudFlareStreams.map((stream) => stream.url)).toEqual([
      'https://pub-72d8767efccf44e194ac5c5a5562cdb6.r2.dev/ts/a/index.m3u8',
      'https://pub-72d8767efccf44e194ac5c5a5562cdb6.r2.dev/ts/r/index.m3u8',
    ]);
    expect(_test.defaultUseCloudflareStreams()).toBe(true);
  });
});

describe('stream-stitcher event manifest generation', () => {
  it('targets the current video plus two videos ahead for event mode', () => {
    expect(_test.eventMaxIndexForTarget(0, 2, 10)).toBe(2);
    expect(_test.eventMaxIndexForTarget(7, 2, 10)).toBe(9);
    expect(_test.eventMaxIndexForTarget(9, 2, 10)).toBe(9);
  });

  it('creates an append-only event playlist and records stable video offsets', () => {
    const manifests = new Map([
      [0, manifest('a', 0, 2)],
      [1, manifest('b', 0, 3)],
    ]);

    const result = _test.buildEventManifest({
      manifests,
      streamCount: 3,
      maxIndex: 1,
      version: 7,
    });

    expect(result.manifestText).toContain('#EXT-X-PLAYLIST-TYPE:EVENT');
    expect(result.manifestText).toContain('#EXT-X-HS-EVENT:1');
    expect(result.manifestText).toContain('#EXT-X-HS-PLAYLIST-VERSION:7');
    expect(result.manifestText).toContain('#EXT-X-DISCONTINUITY\n#EXTINF:1,');
    expect(segmentNames(result.entries)).toEqual(['a0.ts', 'a1.ts', 'b0.ts', 'b1.ts', 'b2.ts']);
    expect(result.timeMap.map((entry) => ({
      playlistIndex: entry.playlistIndex,
      start: entry.videoStart,
      end: entry.videoEnd,
    }))).toEqual([
      { playlistIndex: 0, start: 0, end: 2 },
      { playlistIndex: 1, start: 2, end: 5 },
    ]);
  });

  it('keeps existing event entries when the append boundary advances', () => {
    const manifests = new Map([
      [0, manifest('a', 0, 1)],
      [1, manifest('b', 0, 1)],
      [2, manifest('c', 0, 1)],
    ]);

    const first = _test.buildEventManifest({
      manifests,
      streamCount: 3,
      maxIndex: 1,
      version: 1,
    });
    const second = _test.buildEventManifest({
      manifests,
      streamCount: 3,
      maxIndex: 2,
      version: 2,
    });

    expect(segmentNames(first.entries)).toEqual(['a0.ts', 'b0.ts']);
    expect(segmentNames(second.entries)).toEqual(['a0.ts', 'b0.ts', 'c0.ts']);
    expect(second.manifestText.indexOf('a0.ts')).toBeLessThan(second.manifestText.indexOf('c0.ts'));
  });
});

describe('stream-stitcher response headers', () => {
  it('adds CORS headers to browser-facing responses', () => {
    const headers = _test.createCorsHeaders({
      'content-type': 'application/vnd.apple.mpegurl',
    });

    expect(headers).toMatchObject({
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, OPTIONS',
      'access-control-allow-headers': 'Origin, X-Requested-With, Content-Type, Accept, Range',
      'content-type': 'application/vnd.apple.mpegurl',
    });
  });
});
