import {
  materializeWebPAnimationFrame,
  parseWebPAnimation,
} from './WebPAnimationContainer';
import { decodeWebPFrameCanvas } from './WebPBrowserFrameDecoder';

/**
 * Maximum logical decoded RGBA footprint for one AnimatedImage. Web retains
 * one browser-decoded canvas for each patch and no duplicate RGBA arrays.
 */
export const MAX_ANIMATED_WEBP_DECODED_BYTES = 64 * 1024 * 1024;
const WEBP_DECODED_BYTES_PER_PIXEL = 4;

export interface DecodedWebPFrame {
  /** Browser-decoded pixels for this frame patch. Ownership transfers to the renderer. */
  readonly canvas: HTMLCanvasElement;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly durationMs: number;
  /** Clear this frame's rectangle before rendering its successor. */
  readonly dispose: boolean;
  /** Alpha-blend this frame over the current canvas. */
  readonly blend: boolean;
}

export interface DecodedWebPAnimation {
  readonly width: number;
  readonly height: number;
  readonly durationMs: number;
  /** WebP ANIM semantics: 0 means infinite. */
  readonly loopCount: number;
  /** WebP ANIM canvas background color, normalized from BGRA to RGBA. */
  readonly backgroundColor: readonly [number, number, number, number];
  readonly frames: DecodedWebPFrame[];
}

export type WebPStaticFrameDecoder = (
  encodedImage: Uint8Array,
  expectedWidth: number,
  expectedHeight: number,
  signal?: AbortSignal,
) => Promise<HTMLCanvasElement>;

export interface DecodeAnimatedWebPOptions {
  readonly frameDecoder?: WebPStaticFrameDecoder;
  readonly signal?: AbortSignal;
}

/** Release decoded patch canvases when a load becomes stale before renderer ownership. */
export function disposeDecodedWebPAnimation(animation: DecodedWebPAnimation): void {
  releaseDecodedFrames(animation.frames);
}

interface RetainedWebPFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly dispose: boolean;
  readonly blend: boolean;
}

/**
 * Decode every frame in an animated WebP, retaining ANMF blend/disposal data.
 * Static WebP containers are rejected: AnimatedImage's WebP contract requires
 * ANIM metadata. A legal one-frame ANIM container remains supported.
 */
export async function decodeAnimatedWebP(
  source: ArrayBuffer | Uint8Array,
  options: DecodeAnimatedWebPOptions = {},
): Promise<DecodedWebPAnimation> {
  const parsed = parseWebPAnimation(source, { validateFrameCount: assertDecodedFrameBudget });
  const decodeFrame = options.frameDecoder ?? decodeWebPFrameCanvas;
  const frames: DecodedWebPFrame[] = [];
  let durationMs = 0;
  assertDecodedFrameBudget(parsed.width, parsed.height, parsed.frames.length);
  let retainedDecodedBytes = 0;
  try {
    for (let index = 0; index < parsed.frames.length; index++) {
      assertNotAborted(options.signal);
      const frame = parsed.frames[index];
      const encodedImage = materializeWebPAnimationFrame(parsed, frame);
      const canvas = await decodeFrame(
        encodedImage,
        frame.width,
        frame.height,
        options.signal,
      );
      if (options.signal?.aborted) {
        releaseCanvas(canvas);
        assertNotAborted(options.signal);
      }
      if (canvas.width !== frame.width || canvas.height !== frame.height) {
        const decodedWidth = canvas.width;
        const decodedHeight = canvas.height;
        releaseCanvas(canvas);
        throw new Error(
          `Decoded WebP frame dimensions ${decodedWidth}x${decodedHeight} do not match ` +
          `${frame.width}x${frame.height}`,
        );
      }

      const decodedBytes = frame.width * frame.height * WEBP_DECODED_BYTES_PER_PIXEL;
      if (
        !Number.isSafeInteger(decodedBytes) ||
        decodedBytes > MAX_ANIMATED_WEBP_DECODED_BYTES - retainedDecodedBytes
      ) {
        releaseCanvas(canvas);
        throw decodedFrameBudgetError(parsed.width, parsed.height, parsed.frames.length);
      }
      retainedDecodedBytes += decodedBytes;
      const frameDurationMs = Math.max(1, frame.durationMs);
      durationMs += frameDurationMs;
      frames.push({
        canvas,
        x: frame.x,
        y: frame.y,
        width: frame.width,
        height: frame.height,
        durationMs: frameDurationMs,
        dispose: frame.dispose,
        blend: frame.blend,
      });
    }

    return {
      width: parsed.width,
      height: parsed.height,
      durationMs,
      loopCount: parsed.loopCount,
      backgroundColor: webPBackgroundColorToRgba(parsed.backgroundBgra),
      frames,
    };
  } catch (error) {
    releaseDecodedFrames(frames);
    throw error;
  }
}

function assertDecodedFrameBudget(width: number, height: number, frameCount: number): void {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    !Number.isSafeInteger(frameCount) ||
    width <= 0 ||
    height <= 0 ||
    frameCount <= 0
  ) {
    throw new Error('The WebP image has invalid decoded dimensions');
  }

  const pixelBudget = MAX_ANIMATED_WEBP_DECODED_BYTES / WEBP_DECODED_BYTES_PER_PIXEL;
  // Divide before multiplying so hostile dimensions cannot overflow Number's
  // exact-integer range and wrap an oversized animation back under the limit.
  const maximumFrames = Math.floor(Math.floor(pixelBudget / width) / height);
  if (frameCount > maximumFrames) {
    throw decodedFrameBudgetError(width, height, frameCount);
  }
}

function decodedFrameBudgetError(width: number, height: number, frameCount: number): Error {
  return new Error(
    `Animated WebP decoded frames exceed the 64 MiB limit (${width}x${height}, ${frameCount} frames)`,
  );
}

function assertNotAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  if (typeof DOMException !== 'undefined') {
    throw new DOMException('Animated WebP decoding was aborted', 'AbortError');
  }
  const error = new Error('Animated WebP decoding was aborted');
  error.name = 'AbortError';
  throw error;
}

function releaseDecodedFrames(frames: DecodedWebPFrame[]): void {
  for (let index = 0; index < frames.length; index++) {
    releaseCanvas(frames[index].canvas);
  }
  frames.length = 0;
}

function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

function webPBackgroundColorToRgba(
  bgra: number | undefined,
): readonly [number, number, number, number] {
  if (bgra === undefined) {
    return [0, 0, 0, 0];
  }
  return [
    (bgra >>> 16) & 0xff,
    (bgra >>> 8) & 0xff,
    bgra & 0xff,
    (bgra >>> 24) & 0xff,
  ];
}

/** Composites a decoded WebP animation into one stable canvas. */
export class WebPFrameRenderer {
  private readonly context: CanvasRenderingContext2D;
  private readonly frameStarts: number[] = [];
  private readonly frameCanvases: HTMLCanvasElement[] = [];
  private readonly frames: RetainedWebPFrame[] = [];
  private lastFrameIndex = -1;

  readonly width: number;
  readonly height: number;
  readonly durationMs: number;
  readonly backgroundColor: readonly [number, number, number, number];

  constructor(
    readonly canvas: HTMLCanvasElement,
    animation: DecodedWebPAnimation,
  ) {
    this.width = animation.width;
    this.height = animation.height;
    this.durationMs = animation.durationMs;
    this.backgroundColor = animation.backgroundColor;
    canvas.width = animation.width;
    canvas.height = animation.height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Animated WebP requires a 2D canvas context');
    }
    this.context = context;

    let elapsed = 0;
    for (let index = 0; index < animation.frames.length; index++) {
      const frame = animation.frames[index];
      this.frameStarts.push(elapsed);
      elapsed += frame.durationMs;
      this.frameCanvases.push(frame.canvas);
      this.frames.push({
        x: frame.x,
        y: frame.y,
        width: frame.width,
        height: frame.height,
        dispose: frame.dispose,
        blend: frame.blend,
      });
    }
    // Deliberately do not retain `animation`: the renderer now owns the patch
    // canvases and only keeps the metadata required to composite them.
  }

  renderAt(elapsedMs: number, loop: boolean): void {
    const targetIndex = this.frameIndexAt(elapsedMs, loop);
    if (targetIndex === this.lastFrameIndex) {
      return;
    }

    if (targetIndex === this.lastFrameIndex + 1 && targetIndex !== 0) {
      this.compositeFrame(targetIndex);
    } else {
      // A loop boundary or seek starts from the ANIM canvas background.
      this.fillAnimationBackground(0, 0, this.width, this.height);
      for (let index = 0; index <= targetIndex; index++) {
        this.compositeFrame(index);
      }
    }
    this.lastFrameIndex = targetIndex;
  }

  reset(): void {
    this.lastFrameIndex = -1;
    this.renderAt(0, false);
  }

  dispose(): void {
    this.context.clearRect(0, 0, this.width, this.height);
    for (let index = 0; index < this.frameCanvases.length; index++) {
      this.frameCanvases[index].width = 0;
      this.frameCanvases[index].height = 0;
    }
    this.frameCanvases.length = 0;
    this.frames.length = 0;
    this.lastFrameIndex = -1;
  }

  private frameIndexAt(elapsedMs: number, loop: boolean): number {
    if (this.frames.length <= 1 || this.durationMs <= 0) {
      return 0;
    }
    const normalizedElapsed = loop
      ? Math.max(0, elapsedMs) % this.durationMs
      : Math.min(Math.max(0, elapsedMs), this.durationMs - 1);
    for (let index = this.frameStarts.length - 1; index >= 0; index--) {
      if (normalizedElapsed >= this.frameStarts[index]) {
        return index;
      }
    }
    return 0;
  }

  private compositeFrame(index: number): void {
    if (index > 0) {
      const previous = this.frames[index - 1];
      if (previous.dispose) {
        this.fillAnimationBackground(previous.x, previous.y, previous.width, previous.height);
      }
    }

    const frame = this.frames[index];
    if (!frame.blend) {
      this.context.clearRect(frame.x, frame.y, frame.width, frame.height);
    }
    this.context.drawImage(this.frameCanvases[index], frame.x, frame.y);
  }

  private fillAnimationBackground(
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    this.context.clearRect(x, y, width, height);
    const [red, green, blue, alpha] = this.backgroundColor;
    if (alpha === 0) {
      return;
    }
    this.context.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`;
    this.context.fillRect(x, y, width, height);
  }

}
