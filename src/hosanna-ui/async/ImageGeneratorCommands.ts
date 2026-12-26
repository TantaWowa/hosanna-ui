import { ISGROBitmap, ISGROByteArray, ISGROFileSystem, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { AbstractAsyncHandler, command, commandCategory } from './AbstractAsyncHandler';
import { AsyncCommandState, IAsyncCommand } from './AsyncApi';
import {
  ImageGeneratorCompileShapesArgs,
  ImageGeneratorCompileShapesResult,
  ImageGeneratorEnsureShapePatchesArgs,
  ImageGeneratorEnsureShapePatchesResult,
  ImageGeneratorGenerateShapePatchArgs,
  ImageGeneratorShapePatchResult,
} from './image-generator-commands-api';
import { ShapeMaskRequest, ShapePatchRequest } from '../lib/shapes/ShapeTypes';

interface RokuBitmapCreateOptions {
  width: number;
  height: number;
  AlphaEnable: boolean;
}

@commandCategory('ImageGenerator')
export class ImageGeneratorCommands extends AbstractAsyncHandler {
  @command('EnsureShapePatches')
  ensureShapePatches(command: IAsyncCommand<ImageGeneratorEnsureShapePatchesArgs>) {
    const args = command.args ?? { requests: [] };
    const results: ImageGeneratorShapePatchResult[] = [];
    for (const request of args.requests ?? []) {
      results.push(this.ensureShapePatch(request));
    }
    this.complete({
      id: command.id,
      data: { requests: results } as ImageGeneratorEnsureShapePatchesResult,
      state: results.every(result => result.success) ? AsyncCommandState.Completed : AsyncCommandState.Failed,
    });
  }

  @command('CompileShapes')
  compileShapes(command: IAsyncCommand<ImageGeneratorCompileShapesArgs>) {
    const requests = command.args?.requests ?? {};
    const results: Record<string, ImageGeneratorShapePatchResult> = {};
    let allSucceeded = true;
    let timer: ISGROTimespan | undefined;
    if (__ROKU__) {
      timer = CreateObject<ISGROTimespan>('roTimespan');
    }
    const compileStartedAt = this.currentTimeMs(timer);
    for (const styleKey in requests) {
      const shapeStartedAt = this.currentTimeMs(timer);
      const request = requests[styleKey];
      const result = this.ensureShapePatch(request);
      // Launch preprocessing also writes the style's flat mask image (when
      // the style declares `mask: true` with a JSON reference size) — masks
      // are compiled here, at launch, exactly like shapes; nothing generates
      // them at render time.
      if (result.success && request.mask) {
        const maskResult = this.ensureShapeMask(request.mask);
        if (!maskResult.success) {
          result.success = false;
          result.error = maskResult.error;
        }
      }
      results[styleKey] = result;
      if (!result.success) {
        allSucceeded = false;
      }
      console.info(`[ImageGenerator] Shape ${styleKey}: ${result.cacheHit ? 'cache hit' : result.generated ? 'generated' : 'failed'} in ${this.currentTimeMs(timer) - shapeStartedAt}ms (${request.patchWidth}x${request.patchHeight})`);
    }
    console.info(`[ImageGenerator] Compiled ${Object.keys(results).length} shapes in ${this.currentTimeMs(timer) - compileStartedAt}ms`);
    this.complete({
      id: command.id,
      data: { results } as ImageGeneratorCompileShapesResult,
      state: allSucceeded ? AsyncCommandState.Completed : AsyncCommandState.Failed,
    });
  }

  private currentTimeMs(timer?: ISGROTimespan): number {
    return timer ? timer.TotalMilliseconds() : Date.now();
  }

  @command('GenerateShapePatch')
  generateShapePatch(command: IAsyncCommand<ImageGeneratorGenerateShapePatchArgs>) {
    const request = command.args?.request;
    const result = request
      ? this.ensureShapePatch(request)
      : { uri: '', cacheKey: '', cacheHit: false, generated: false, success: false, error: 'Missing request' };
    this.complete({
      id: command.id,
      data: result,
      state: result.success ? AsyncCommandState.Completed : AsyncCommandState.Failed,
    });
  }

  private ensureShapePatch(request: ShapePatchRequest): ImageGeneratorShapePatchResult {
    const fs = CreateObject<ISGROFileSystem>('roFileSystem');
    try {
      this.ensureDirectory(fs, this.getDirectoryPath(request.uri));
      if (fs.Exists(request.uri)) {
        return {
          uri: request.uri,
          cacheKey: request.cacheKey,
          cacheHit: true,
          generated: false,
          success: true,
        };
      }
      this.drawShapePatch(request);
      return {
        uri: request.uri,
        cacheKey: request.cacheKey,
        cacheHit: false,
        generated: true,
        success: fs.Exists(request.uri),
      };
    } catch (error) {
      return {
        uri: request.uri,
        cacheKey: request.cacheKey,
        cacheHit: false,
        generated: false,
        success: false,
        error: String(error),
      };
    }
  }

  private ensureShapeMask(request: ShapeMaskRequest): ImageGeneratorShapePatchResult {
    const fs = CreateObject<ISGROFileSystem>('roFileSystem');
    try {
      this.ensureDirectory(fs, this.getDirectoryPath(request.uri));
      if (fs.Exists(request.uri)) {
        return {
          uri: request.uri,
          cacheKey: request.cacheKey,
          cacheHit: true,
          generated: false,
          success: true,
        };
      }
      this.drawShapeMask(request);
      return {
        uri: request.uri,
        cacheKey: request.cacheKey,
        cacheHit: false,
        generated: true,
        success: fs.Exists(request.uri),
      };
    } catch (error) {
      return {
        uri: request.uri,
        cacheKey: request.cacheKey,
        cacheHit: false,
        generated: false,
        success: false,
        error: String(error),
      };
    }
  }

  /**
   * Rasterizes a solid-white alpha round rect at exact device-pixel size.
   * A round rect is convex, so every row is a single span: one DrawRect per
   * interior row plus fractional-alpha end pixels for horizontal antialiasing
   * — O(height) draw calls, TV-safe even for full-screen masks (the per-pixel
   * loop used for nine-patch caps would not be).
   */
  private drawShapeMask(request: ShapeMaskRequest): void {
    const width = request.width;
    const height = request.height;
    const radii = request.geometry.radii;
    const bitmap = createRokuBitmap({
      width,
      height,
      AlphaEnable: true,
    });
    bitmap.SetAlphaEnable(true);
    bitmap.Clear(0x00000000);

    for (let y = 0; y < height; y++) {
      const py = y + 0.5;
      const left = roundedRowLeftEdge(py, height, radii);
      const right = width - roundedRowRightEdge(py, width, height, radii);
      if (right <= left) {
        continue;
      }
      const solidStart = Math.ceil(left);
      const solidEnd = Math.floor(right);
      if (solidEnd > solidStart) {
        // ifDraw2D colors are RGBA: solid white is 0xFFFFFFFF.
        bitmap.DrawRect(solidStart, y, solidEnd - solidStart, 1, whiteWithCoverage(1));
      }
      if (solidStart > left && solidStart >= 1) {
        bitmap.DrawRect(solidStart - 1, y, 1, 1, whiteWithCoverage(solidStart - left));
      }
      if (right > solidEnd && solidEnd < width) {
        bitmap.DrawRect(solidEnd, y, 1, 1, whiteWithCoverage(right - solidEnd));
      }
    }

    const png: ISGROByteArray = bitmap.GetPng(0, 0, width, height);
    png.WriteFile(request.uri);
  }

  private drawShapePatch(request: ShapePatchRequest): void {
    const imageWidth = request.patchWidth + 2;
    const imageHeight = request.patchHeight + 2;
    const bitmap = createRokuBitmap({
      width: imageWidth,
      height: imageHeight,
      AlphaEnable: true,
    });
    bitmap.SetAlphaEnable(true);
    bitmap.Clear(0x00000000);
    this.drawNinePatchMarkers(bitmap, request);

    const x = 1 + request.outsets.left;
    const y = 1 + request.outsets.top;
    const width = Math.max(1, request.patchWidth - request.outsets.left - request.outsets.right);
    const height = Math.max(1, request.patchHeight - request.outsets.top - request.outsets.bottom);

    for (const shadow of request.spec.shadows) {
      if (!shadow.inset) {
        const spread = Math.max(0, shadow.spread ?? 0);
        const shadowColor = colorStringToRgba(shadow.color);
        this.drawRoundRect(
          bitmap,
          x + Math.round(shadow.x - spread),
          y + Math.round(shadow.y - spread),
          width + Math.round(spread * 2),
          height + Math.round(spread * 2),
          expandRadii(request.spec.cornerRadius, spread),
          shadowColor,
          0,
          0,
        );
      }
    }

    this.drawRoundRect(
      bitmap,
      x,
      y,
      width,
      height,
      request.spec.cornerRadius,
      colorStringToRgba(request.spec.fillColor),
      request.spec.strokeWidth,
      request.spec.strokeColor ? colorStringToRgba(request.spec.strokeColor) : 0,
    );

    const png: ISGROByteArray = bitmap.GetPng(0, 0, imageWidth, imageHeight);
    png.WriteFile(request.uri);
  }

  private drawNinePatchMarkers(bitmap: ISGROBitmap, request: ShapePatchRequest): void {
    // ifDraw2D colors are RGBA: opaque black is 0x000000FF.
    const marker = 255;
    const imageWidth = request.patchWidth + 2;
    const imageHeight = request.patchHeight + 2;
    bitmap.DrawRect(1 + request.stretchX[0], 0, Math.max(1, request.stretchX[1] - request.stretchX[0]), 1, marker);
    bitmap.DrawRect(0, 1 + request.stretchY[0], 1, Math.max(1, request.stretchY[1] - request.stretchY[0]), marker);
    bitmap.DrawRect(imageWidth - 1, 1 + request.contentY[0], 1, Math.max(1, request.contentY[1] - request.contentY[0]), marker);
    bitmap.DrawRect(1 + request.contentX[0], imageHeight - 1, Math.max(1, request.contentX[1] - request.contentX[0]), 1, marker);
  }

  private drawRoundRect(
    bitmap: ISGROBitmap,
    originX: number,
    originY: number,
    width: number,
    height: number,
    radii: [number, number, number, number],
    fillColor: number,
    strokeWidth: number,
    strokeColor: number,
  ): void {
    const roundedStroke = Math.max(0, Math.round(strokeWidth));
    for (let y = 0; y < height; y++) {
      const outer = roundedRowBounds(width, height, radii, y);
      if (!outer) continue;

      if (roundedStroke > 0 && strokeColor !== 0) {
        bitmap.DrawRect(originX + outer[0], originY + y, outer[1] - outer[0], 1, strokeColor);
        const innerWidth = width - roundedStroke * 2;
        const innerHeight = height - roundedStroke * 2;
        const innerY = y - roundedStroke;
        if (innerWidth > 0 && innerHeight > 0 && innerY >= 0 && innerY < innerHeight) {
          const innerRadii: [number, number, number, number] = [
            Math.max(0, radii[0] - roundedStroke),
            Math.max(0, radii[1] - roundedStroke),
            Math.max(0, radii[2] - roundedStroke),
            Math.max(0, radii[3] - roundedStroke),
          ];
          const inner = roundedRowBounds(innerWidth, innerHeight, innerRadii, innerY);
          if (inner) {
            bitmap.DrawRect(originX + roundedStroke + inner[0], originY + y, inner[1] - inner[0], 1, fillColor);
          }
        }
      } else {
        bitmap.DrawRect(originX + outer[0], originY + y, outer[1] - outer[0], 1, fillColor);
      }
    }
  }

  private ensureDirectory(fs: ISGROFileSystem, dirPath: string): void {
    if (!dirPath) return;
    const volumeMatch = dirPath.match(/^([a-zA-Z0-9]+:)\/(.*)$/);
    if (volumeMatch) {
      let current = volumeMatch[1];
      const parts = volumeMatch[2].split('/').filter((part) => part.length > 0);
      for (const part of parts) {
        current = current + '/' + part;
        fs.CreateDirectory(current);
      }
      return;
    }

    let current = '';
    const parts = dirPath.split('/').filter((part) => part.length > 0);
    for (const part of parts) {
      current = current + '/' + part;
      fs.CreateDirectory(current);
    }
  }

  private getDirectoryPath(path: string): string {
    const index = path.lastIndexOf('/');
    return index > 0 ? path.substring(0, index) : '';
  }
}

/** Returns the inclusive/exclusive pixel span whose centers are inside one rounded-rect row. */
function roundedRowBounds(
  width: number,
  height: number,
  radii: [number, number, number, number],
  y: number,
): [number, number] | undefined {
  const py = y + 0.5;
  const leftEdge = roundedRowLeftEdge(py, height, radii);
  const rightInset = roundedRowRightEdge(py, width, height, radii);
  const start = Math.max(0, Math.ceil(leftEdge - 0.5));
  const endExclusive = Math.min(width, Math.floor(width - rightInset - 0.5) + 1);
  return endExclusive > start ? [start, endExclusive] : undefined;
}

function createRokuBitmap(options: RokuBitmapCreateOptions): ISGROBitmap {
  return (CreateObject as unknown as (objectType: 'roBitmap', options: RokuBitmapCreateOptions) => ISGROBitmap)('roBitmap', options);
}

/**
 * Horizontal inset of the left boundary of a round rect at row center py.
 * radii are [tl, tr, br, bl]; only tl/bl constrain the left edge.
 */
function roundedRowLeftEdge(py: number, height: number, radii: [number, number, number, number]): number {
  if (py < radii[0]) {
    return radii[0] - circleHalfChord(radii[0], radii[0] - py);
  }
  if (py > height - radii[3]) {
    return radii[3] - circleHalfChord(radii[3], py - (height - radii[3]));
  }
  return 0;
}

/** Horizontal inset of the right boundary (from the right edge) at row center py. */
function roundedRowRightEdge(py: number, width: number, height: number, radii: [number, number, number, number]): number {
  if (py < radii[1]) {
    return radii[1] - circleHalfChord(radii[1], radii[1] - py);
  }
  if (py > height - radii[2]) {
    return radii[2] - circleHalfChord(radii[2], py - (height - radii[2]));
  }
  return 0;
}

/** Half chord length of a circle of radius r at vertical distance dy from center. */
function circleHalfChord(r: number, dy: number): number {
  const remainder = r * r - dy * dy;
  return remainder > 0 ? Math.sqrt(remainder) : 0;
}

/** RGBA white with the given fractional [0..1] coverage as alpha. */
function whiteWithCoverage(coverage: number): number {
  const alpha = Math.max(0, Math.min(255, Math.round(coverage * 255)));
  // 0xFFFFFF00 + alpha, computed arithmetically: a literal above 2^31 would
  // be cast to roLongInteger on Roku (see colorStringToRgba below).
  return 16777215 * 256 + alpha;
}

function expandRadii(radii: [number, number, number, number], spread: number): [number, number, number, number] {
  return [
    radii[0] + spread,
    radii[1] + spread,
    radii[2] + spread,
    radii[3] + spread,
  ];
}

function colorStringToRgba(color: string): number {
  let value = color.trim();
  if (value.startsWith('#')) value = value.substring(1);
  if (value.startsWith('0x') || value.startsWith('0X')) value = value.substring(2);
  if (value.length === 6) value = value + 'ff';
  if (value.length !== 8) return 0x00000000;
  const rr = hexByteValue(value, 0);
  const gg = hexByteValue(value, 2);
  const bb = hexByteValue(value, 4);
  const aa = hexByteValue(value, 6);
  if (rr < 0 || gg < 0 || bb < 0 || aa < 0) return 0x00000000;
  // ifDraw2D colors are packed RGBA (0xRRGGBBAA), not AARRGGBB.
  return rr * 16777216 + gg * 65536 + bb * 256 + aa;
}

function hexByteValue(value: string, offset: number): number {
  const high = hexDigitValue(value.charAt(offset));
  const low = hexDigitValue(value.charAt(offset + 1));
  if (high < 0 || low < 0) return -1;
  return high * 16 + low;
}

function hexDigitValue(char: string): number {
  const code = char.charCodeAt(0);
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 70) return code - 55;
  if (code >= 97 && code <= 102) return code - 87;
  return -1;
}
