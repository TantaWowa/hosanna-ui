/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from 'vitest';
import {
  decodeAnimatedWebP,
  DecodedWebPAnimation,
  MAX_ANIMATED_WEBP_DECODED_BYTES,
  WebPFrameRenderer,
} from './WebAnimatedImageWebP';
import { buildTestWebPAnimation, fourCCsInWebP } from './webp-test-fixtures';

describe('decodeAnimatedWebP', () => {
  it('decodes every extracted patch and preserves timing/blend/disposal semantics', async () => {
    const first = frameCanvas(4, 4);
    const second = frameCanvas(2, 2);
    const frameDecoder = vi.fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);

    const animation = await decodeAnimatedWebP(buildTestWebPAnimation({
      width: 4,
      height: 4,
      loopCount: 0,
      backgroundBgra: 0x80402010,
      frames: [
        { width: 4, height: 4, durationMs: 100, dispose: true },
        { x: 2, y: 2, width: 2, height: 2, durationMs: 150, blend: false },
      ],
    }), { frameDecoder });

    expect(animation).toMatchObject({
      width: 4,
      height: 4,
      durationMs: 250,
      loopCount: 0,
      backgroundColor: [0x40, 0x20, 0x10, 0x80],
    });
    expect(animation.frames).toHaveLength(2);
    expect(animation.frames[0]).toMatchObject({ canvas: first, dispose: true, blend: true });
    expect(animation.frames[1]).toMatchObject({
      canvas: second,
      x: 2,
      y: 2,
      dispose: false,
      blend: false,
    });
    expect(fourCCsInWebP(frameDecoder.mock.calls[0][0])).toEqual(['VP8L']);
    expect(frameDecoder).toHaveBeenNthCalledWith(1, expect.any(Uint8Array), 4, 4, undefined);
    expect(frameDecoder).toHaveBeenNthCalledWith(2, expect.any(Uint8Array), 2, 2, undefined);
  });

  it('rejects non-WebP bytes before invoking the frame decoder', async () => {
    const frameDecoder = vi.fn();
    await expect(decodeAnimatedWebP(new Uint8Array([1, 2, 3]), { frameDecoder }))
      .rejects.toThrow('The content is not a WebP RIFF container');
    expect(frameDecoder).not.toHaveBeenCalled();
  });

  it('accepts a one-frame container when ANIM metadata is present', async () => {
    const animation = await decodeAnimatedWebP(buildTestWebPAnimation({
      width: 2,
      height: 1,
      loopCount: 1,
      frames: [{ width: 2, height: 1, durationMs: 100 }],
    }), { frameDecoder: async () => frameCanvas(2, 1) });

    expect(animation.frames).toHaveLength(1);
    expect(animation.loopCount).toBe(1);
  });

  it('normalizes a zero-duration frame to one millisecond', async () => {
    const animation = await decodeAnimatedWebP(buildTestWebPAnimation({
      width: 1,
      height: 1,
      frames: [{ width: 1, height: 1, durationMs: 0 }],
    }), { frameDecoder: async () => frameCanvas(1, 1) });

    expect(animation.durationMs).toBe(1);
    expect(animation.frames[0].durationMs).toBe(1);
  });

  it('allows the 37.2 MB decoded footprint of the supplied reference animation', async () => {
    const frameDecoder = vi.fn(async () => frameCanvas(1, 1));
    const animation = await decodeAnimatedWebP(buildTestWebPAnimation({
      width: 1284,
      height: 518,
      frames: Array.from({ length: 14 }, () => ({ width: 1, height: 1 })),
    }), { frameDecoder });

    expect(1284 * 518 * 14 * 4).toBe(37_246_272);
    expect(37_246_272).toBeLessThan(MAX_ANIMATED_WEBP_DECODED_BYTES);
    expect(animation.frames).toHaveLength(14);
  });

  it('rejects an oversized canvas before decoding its first frame', async () => {
    const frameDecoder = vi.fn();
    await expect(decodeAnimatedWebP(buildTestWebPAnimation({
      width: 4096,
      height: 4096,
      frames: [
        { width: 4096, height: 4096 },
        { width: 4096, height: 4096 },
      ],
    }), { frameDecoder })).rejects.toThrow(
      'Animated WebP decoded frames exceed the 64 MiB limit (4096x4096, 2 frames)',
    );
    expect(frameDecoder).not.toHaveBeenCalled();
  });

  it('releases partial frame canvases when a later decode fails', async () => {
    const first = frameCanvas(2, 2);
    const frameDecoder = vi.fn()
      .mockResolvedValueOnce(first)
      .mockRejectedValueOnce(new Error('broken patch'));

    await expect(decodeAnimatedWebP(buildTestWebPAnimation({
      width: 2,
      height: 2,
      frames: [{ width: 2, height: 2 }, { width: 2, height: 2 }],
    }), { frameDecoder })).rejects.toThrow('broken patch');
    expect(first.width).toBe(0);
    expect(first.height).toBe(0);
  });

  it('aborts before decoding and preserves the AbortError contract', async () => {
    const controller = new AbortController();
    controller.abort();
    const frameDecoder = vi.fn();

    await expect(decodeAnimatedWebP(buildTestWebPAnimation({
      width: 1,
      height: 1,
      frames: [{ width: 1, height: 1 }],
    }), { frameDecoder, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(frameDecoder).not.toHaveBeenCalled();
  });
});

describe('WebPFrameRenderer', () => {
  it('composites sequential frames with dispose/overwrite and clears at a loop boundary', () => {
    const mainContext = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      fillStyle: '',
    };
    const first = frameCanvas(4, 4);
    const second = frameCanvas(2, 2);
    const animation: DecodedWebPAnimation = {
      width: 4,
      height: 4,
      durationMs: 200,
      loopCount: 0,
      backgroundColor: [64, 32, 16, 128],
      frames: [
        {
          canvas: first,
          x: 0,
          y: 0,
          width: 4,
          height: 4,
          durationMs: 100,
          dispose: true,
          blend: true,
        },
        {
          canvas: second,
          x: 1,
          y: 1,
          width: 2,
          height: 2,
          durationMs: 100,
          dispose: false,
          blend: false,
        },
      ],
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => mainContext),
    } as unknown as HTMLCanvasElement;
    const renderer = new WebPFrameRenderer(canvas, animation);

    renderer.renderAt(0, true);
    renderer.renderAt(150, true);
    expect(mainContext.clearRect).toHaveBeenCalledWith(0, 0, 4, 4);
    expect(mainContext.clearRect).toHaveBeenCalledWith(1, 1, 2, 2);
    expect(mainContext.fillStyle).toBe('rgba(64, 32, 16, 0.5019607843137255)');
    expect(mainContext.fillRect).toHaveBeenNthCalledWith(1, 0, 0, 4, 4);
    expect(mainContext.fillRect).toHaveBeenNthCalledWith(2, 0, 0, 4, 4);
    expect(mainContext.drawImage).toHaveBeenCalledTimes(2);

    mainContext.clearRect.mockClear();
    mainContext.fillRect.mockClear();
    renderer.renderAt(225, true);
    expect(mainContext.clearRect).toHaveBeenCalledWith(0, 0, 4, 4);
    expect(mainContext.fillRect).toHaveBeenCalledWith(0, 0, 4, 4);
    expect(mainContext.drawImage).toHaveBeenCalledTimes(3);
    expect((renderer as unknown as { animation?: unknown }).animation).toBeUndefined();
    expect(
      (renderer as unknown as { frames: Array<Record<string, unknown>> }).frames[0],
    ).not.toHaveProperty('canvas');

    renderer.dispose();
    expect(first.width).toBe(0);
    expect(second.height).toBe(0);
  });
});

function frameCanvas(width: number, height: number): HTMLCanvasElement {
  return { width, height } as HTMLCanvasElement;
}
