import { describe, expect, it, vi } from 'vitest';
import {
  materializeWebPAnimationFrame,
  parseWebPAnimation,
} from './WebPAnimationContainer';
import {
  buildTestWebPAnimation,
  fourCCsInWebP,
  readTestUint24,
} from './webp-test-fixtures';

describe('Hosanna WebP animation container parser', () => {
  it('reads ANIM/ANMF geometry, timing, background, blend, and disposal', () => {
    const parsed = parseWebPAnimation(buildTestWebPAnimation({
      width: 10,
      height: 12,
      loopCount: 3,
      backgroundBgra: 0x80402010,
      frames: [{
        x: 4,
        y: 6,
        width: 5,
        height: 4,
        durationMs: 0,
        dispose: true,
        blend: false,
      }],
    }));

    expect(parsed).toMatchObject({
      width: 10,
      height: 12,
      loopCount: 3,
      backgroundBgra: 0x80402010,
    });
    expect(parsed.frames[0]).toMatchObject({
      x: 4,
      y: 6,
      width: 5,
      height: 4,
      durationMs: 0,
      dispose: true,
      blend: false,
    });
    expect(fourCCsInWebP(materializeWebPAnimationFrame(parsed, parsed.frames[0])))
      .toEqual(['VP8L']);
  });

  it('wraps lossy alpha and ICC data as an independently decodable still WebP', () => {
    const parsed = parseWebPAnimation(buildTestWebPAnimation({
      width: 8,
      height: 8,
      iccProfile: new Uint8Array([7, 8, 9]),
      frames: [{
        width: 5,
        height: 6,
        alphaPayload: new Uint8Array([0, 255, 128]),
        bitstreamFourCC: 'VP8 ',
        bitstreamPayload: new Uint8Array([1, 2, 3]),
      }],
    }));
    const still = materializeWebPAnimationFrame(parsed, parsed.frames[0]);

    expect(fourCCsInWebP(still)).toEqual(['VP8X', 'ICCP', 'ALPH', 'VP8 ']);
    expect(still[20]).toBe(0x30);
    expect(readTestUint24(still, 24)).toBe(4);
    expect(readTestUint24(still, 27)).toBe(5);
  });

  it('honors odd chunk padding and ignores unknown frame chunks', () => {
    const parsed = parseWebPAnimation(buildTestWebPAnimation({
      width: 2,
      height: 2,
      frames: [{
        width: 2,
        height: 2,
        unknownChunks: [{ fourCC: 'TEST', payload: new Uint8Array([1]) }],
        bitstreamPayload: new Uint8Array([0x2f, 0, 0, 0, 0, 4, 5]),
      }],
    }));

    expect(parsed.frames).toHaveLength(1);
    expect(fourCCsInWebP(materializeWebPAnimationFrame(parsed, parsed.frames[0])))
      .toEqual(['VP8L']);
  });

  it('retains zero-copy payload views and validates frame count before the next frame', () => {
    const bytes = buildTestWebPAnimation({
      width: 4,
      height: 4,
      iccProfile: new Uint8Array(1024),
      frames: [{ width: 1, height: 1 }, { width: 1, height: 1 }],
    });
    const parsed = parseWebPAnimation(bytes);
    expect(parsed.iccProfile?.buffer).toBe(bytes.buffer);
    expect(parsed.frames[0].bitstreamPayload.buffer).toBe(bytes.buffer);

    const validateFrameCount = vi.fn((_width: number, _height: number, count: number) => {
      if (count > 1) throw new Error('decoded frame budget exceeded');
    });
    expect(() => parseWebPAnimation(bytes, { validateFrameCount }))
      .toThrow('decoded frame budget exceeded');
    expect(validateFrameCount.mock.calls).toEqual([[4, 4, 1], [4, 4, 2]]);
  });

  it('accepts a legal one-frame animated container', () => {
    const parsed = parseWebPAnimation(buildTestWebPAnimation({
      width: 2,
      height: 1,
      frames: [{ width: 2, height: 1 }],
    }));
    expect(parsed.frames).toHaveLength(1);
  });

  it('rejects a static or animation-flag-free WebP', () => {
    expect(() => parseWebPAnimation(buildTestWebPAnimation({
      width: 2,
      height: 1,
      animationFlag: false,
      frames: [{ width: 2, height: 1 }],
    }))).toThrow('The content is not an animated WebP image');
  });

  it('rejects truncated top-level and nested RIFF chunks', () => {
    const valid = buildTestWebPAnimation({
      width: 2,
      height: 2,
      frames: [{ width: 2, height: 2 }],
    });
    expect(() => parseWebPAnimation(valid.slice(0, valid.length - 1))).toThrow('truncated');

    const malformed = valid.slice();
    const anmf = findFourCC(malformed, 'ANMF');
    const nestedBitstreamSize = anmf + 8 + 16 + 4;
    malformed[nestedBitstreamSize] = 0xff;
    malformed[nestedBitstreamSize + 1] = 0xff;
    malformed[nestedBitstreamSize + 2] = 0xff;
    malformed[nestedBitstreamSize + 3] = 0x7f;
    expect(() => parseWebPAnimation(malformed)).toThrow('chunk is truncated');
  });

  it('rejects frame rectangles outside the declared canvas', () => {
    expect(() => parseWebPAnimation(buildTestWebPAnimation({
      width: 4,
      height: 4,
      frames: [{ x: 2, y: 0, width: 4, height: 4 }],
    }))).toThrow('WebP frame 0 lies outside the animation canvas');
  });

  it('rejects incompatible alpha and lossless frame chunks', () => {
    const bytes = buildTestWebPAnimation({
      width: 2,
      height: 2,
      frames: [{ width: 2, height: 2, alphaPayload: new Uint8Array([1]) }],
    });
    expect(() => parseWebPAnimation(bytes)).toThrow(
      'combines incompatible ALPH and VP8L chunks',
    );
  });

  it('rejects multiple frame image bitstreams', () => {
    const bytes = buildTestWebPAnimation({
      width: 2,
      height: 2,
      frames: [{
        width: 2,
        height: 2,
        unknownChunks: [{
          fourCC: 'VP8L',
          payload: new Uint8Array([0x2f, 0, 0, 0, 0]),
        }],
      }],
    });
    expect(() => parseWebPAnimation(bytes)).toThrow(
      'WebP frame 0 contains multiple image bitstreams',
    );
  });

  it('rejects duplicate ICC profiles', () => {
    const bytes = buildTestWebPAnimation({
      width: 2,
      height: 2,
      iccProfile: new Uint8Array([1]),
      chunksBeforeAnimation: [{ fourCC: 'ICCP', payload: new Uint8Array([2]) }],
      frames: [{ width: 2, height: 2 }],
    });
    expect(() => parseWebPAnimation(bytes)).toThrow(
      'The WebP image contains multiple ICCP chunks',
    );
  });
});

function findFourCC(bytes: Uint8Array, value: string): number {
  const expected = Array.from(value, character => character.charCodeAt(0));
  for (let offset = 0; offset <= bytes.length - 4; offset++) {
    if (expected.every((byte, index) => bytes[offset + index] === byte)) return offset;
  }
  throw new Error(`Missing ${value} fixture chunk`);
}
