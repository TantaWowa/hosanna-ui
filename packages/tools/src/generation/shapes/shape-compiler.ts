import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

export const SHAPE_RENDERER_CONTRACT_VERSION = 1;
const SHAPE_RASTER_CACHE_VERSION = 3;

export type ShapeDelivery = 'runtime' | 'embedded' | 'bundled';
export type ShapeCornerRadius = number | 'pill' | [number, number, number, number];

export interface ShapeShadow {
  inset?: boolean;
  x: number;
  y: number;
  blur: number;
  spread?: number;
  color: string;
}

export interface ShapeStyleEntry {
  kind?: 'roundRect';
  fillColor?: string;
  cornerRadius?: ShapeCornerRadius;
  strokeColor?: string;
  strokeWidth?: number;
  shadows?: ShapeShadow[];
  shapeStyleKey?: string;
  fallbackUri?: string;
  width?: number;
  height?: number;
  mask?: boolean;
  delivery?: ShapeDelivery;
}

export interface CompiledShapeAsset {
  uri: string;
  translationOffset: [number, number];
  sizeOffset: [number, number];
  maskUri?: string;
  rendererContractVersion: number;
}

export interface GeneratedShapeAsset {
  path: string;
  buffer: Buffer;
  contentDigest: string;
  required: true;
  deliveries: Array<'embedded' | 'bundled'>;
}

export interface CompileShapesOptions {
  shapes: Record<string, ShapeStyleEntry>;
  defaultDelivery?: ShapeDelivery;
  bundleId: string;
  embeddedAssetRoot?: string;
  resolveStyle?: (styleKey: string) => Partial<ShapeStyleEntry> | undefined;
  renderScale?: number;
  cacheDir?: string;
  rebuild?: boolean;
}

export interface CompileShapesResult {
  compiledShapes: Record<string, CompiledShapeAsset>;
  generatedAssets: GeneratedShapeAsset[];
  resolvedDeliveries: Record<string, ShapeDelivery>;
  renderedAssetCount: number;
  reusedAssetCount: number;
}

interface NormalizedShapeSpec {
  fillColor: string;
  cornerRadius: [number, number, number, number];
  strokeColor?: string;
  strokeWidth: number;
  shadows: ShapeShadow[];
}

interface Outsets { left: number; top: number; right: number; bottom: number }
interface Caps { left: number; top: number; right: number; bottom: number }

interface PatchRequest {
  spec: NormalizedShapeSpec;
  patchWidth: number;
  patchHeight: number;
  stretchX: [number, number];
  stretchY: [number, number];
  contentX: [number, number];
  contentY: [number, number];
  outsets: Outsets;
  mask?: {
    width: number;
    height: number;
    radii: [number, number, number, number];
  };
}

const MIN_CENTER_SIZE = 1;

export async function compileShapes(options: CompileShapesOptions): Promise<CompileShapesResult> {
  const compiledShapes: Record<string, CompiledShapeAsset> = {};
  const resolvedDeliveries: Record<string, ShapeDelivery> = {};
  const generatedByPath = new Map<string, GeneratedShapeAsset>();
  const defaultDelivery = options.defaultDelivery ?? 'runtime';
  const embeddedAssetRoot = trimSlashes(options.embeddedAssetRoot ?? 'assets/generated/shapes');
  const cacheStats = { rendered: 0, reused: 0 };

  for (const styleKey of Object.keys(options.shapes).sort()) {
    const entry = options.shapes[styleKey];
    const delivery = entry.delivery ?? defaultDelivery;
    assertDelivery(delivery, `theme.shapes.${styleKey}.delivery`);
    resolvedDeliveries[styleKey] = delivery;
    if (delivery === 'runtime') continue;

    const request = resolvePatch(entry, options);
    const patchBuffer = await readOrRenderCached(
      options,
      shapeArtifactCacheKey('patch', { ...request, mask: undefined }),
      () => renderPatch(request),
      cacheStats,
    );
    const patchDigest = digest(patchBuffer);
    const patchPath = `shapes/${patchDigest}.9.png`;
    addGeneratedAsset(generatedByPath, {
      path: patchPath,
      buffer: patchBuffer,
      contentDigest: patchDigest,
      required: true,
      deliveries: [delivery],
    });

    const compiled: CompiledShapeAsset = {
      uri: delivery === 'embedded'
        ? `pkg:/${embeddedAssetRoot}/${patchDigest}.9.png`
        : `cachefs:/hosanna-assets/${options.bundleId}/${patchPath}`,
      translationOffset: [-request.outsets.left, -request.outsets.top],
      sizeOffset: [
        request.outsets.left + request.outsets.right,
        request.outsets.top + request.outsets.bottom,
      ],
      rendererContractVersion: SHAPE_RENDERER_CONTRACT_VERSION,
    };

    if (request.mask) {
      const maskBuffer = await readOrRenderCached(
        options,
        shapeArtifactCacheKey('mask', request.mask),
        () => renderMask(request.mask!),
        cacheStats,
      );
      const maskDigest = digest(maskBuffer);
      const maskPath = `shapes/${maskDigest}-mask.png`;
      addGeneratedAsset(generatedByPath, {
        path: maskPath,
        buffer: maskBuffer,
        contentDigest: maskDigest,
        required: true,
        deliveries: [delivery],
      });
      compiled.maskUri = delivery === 'embedded'
        ? `pkg:/${embeddedAssetRoot}/${maskDigest}-mask.png`
        : `cachefs:/hosanna-assets/${options.bundleId}/${maskPath}`;
    }
    compiledShapes[styleKey] = compiled;
  }

  return {
    compiledShapes,
    generatedAssets: [...generatedByPath.values()].sort((left, right) => left.path.localeCompare(right.path)),
    resolvedDeliveries,
    renderedAssetCount: cacheStats.rendered,
    reusedAssetCount: cacheStats.reused,
  };
}

function shapeArtifactCacheKey(kind: 'patch' | 'mask', request: unknown): string {
  return digest(Buffer.from(JSON.stringify({
    rendererContractVersion: SHAPE_RENDERER_CONTRACT_VERSION,
    rasterCacheVersion: SHAPE_RASTER_CACHE_VERSION,
    kind,
    request,
  })));
}

async function readOrRenderCached(
  options: CompileShapesOptions,
  cacheKey: string,
  render: () => Promise<Buffer>,
  stats: { rendered: number; reused: number },
): Promise<Buffer> {
  const cachePath = options.cacheDir ? path.join(options.cacheDir, `${cacheKey}.png`) : undefined;
  if (!options.rebuild && cachePath && fs.existsSync(cachePath) && fs.statSync(cachePath).size > 0) {
    stats.reused++;
    return fs.readFileSync(cachePath);
  }
  const buffer = await render();
  stats.rendered++;
  if (cachePath) writeCacheArtifact(cachePath, buffer);
  return buffer;
}

function writeCacheArtifact(destination: string, buffer: Buffer): void {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.tmp-${process.pid}`;
  fs.writeFileSync(temporary, buffer);
  fs.renameSync(temporary, destination);
}

function addGeneratedAsset(target: Map<string, GeneratedShapeAsset>, asset: GeneratedShapeAsset): void {
  const existing = target.get(asset.path);
  if (!existing) {
    target.set(asset.path, asset);
    return;
  }
  for (const delivery of asset.deliveries) {
    if (!existing.deliveries.includes(delivery)) existing.deliveries.push(delivery);
  }
  existing.deliveries.sort();
}

function resolvePatch(entry: ShapeStyleEntry, options: CompileShapesOptions): PatchRequest {
  const logicalWidth = positiveNumber(entry.width, 0);
  const logicalHeight = positiveNumber(entry.height, 0);
  const renderScale = positiveNumber(options.renderScale, 1) || 1;
  const inherited = entry.shapeStyleKey ? options.resolveStyle?.(entry.shapeStyleKey) : undefined;
  const merged: ShapeStyleEntry = { ...(inherited ?? {}), ...entry };
  const sourceCornerRadius = merged.cornerRadius ?? 0;
  const cornerRadius = scaleCornerRadii(
    normalizeCornerRadius(sourceCornerRadius, logicalWidth, logicalHeight),
    logicalWidth,
    logicalHeight,
  );
  const spec: NormalizedShapeSpec = {
    fillColor: normalizeColor(merged.fillColor, '#00000000'),
    cornerRadius,
    strokeColor: merged.strokeColor ? normalizeColor(merged.strokeColor, '#000000') : undefined,
    strokeWidth: Math.max(0, numeric(merged.strokeWidth, 0)),
    shadows: normalizeShadows(merged.shadows),
  };
  const outsets = outerShadowOutsets(spec.shadows);
  const caps = ninePatchCaps(spec.cornerRadius, outsets, spec.strokeWidth);
  if (sourceCornerRadius === 'pill' && logicalWidth > 0 && logicalHeight > 0) {
    const diameter = Math.max(1, Math.round(Math.min(logicalWidth, logicalHeight)));
    const leadingCap = Math.ceil((diameter - MIN_CENTER_SIZE) / 2);
    const trailingCap = diameter - MIN_CENTER_SIZE - leadingCap;
    caps.left = outsets.left + leadingCap;
    caps.top = outsets.top + leadingCap;
    caps.right = outsets.right + trailingCap;
    caps.bottom = outsets.bottom + trailingCap;
  }
  const patchWidth = Math.max(MIN_CENTER_SIZE, caps.left + caps.right + MIN_CENTER_SIZE);
  const patchHeight = Math.max(MIN_CENTER_SIZE, caps.top + caps.bottom + MIN_CENTER_SIZE);
  const request: PatchRequest = {
    spec,
    patchWidth,
    patchHeight,
    stretchX: [caps.left, caps.left + MIN_CENTER_SIZE],
    stretchY: [caps.top, caps.top + MIN_CENTER_SIZE],
    contentX: [caps.left, patchWidth - caps.right],
    contentY: [caps.top, patchHeight - caps.bottom],
    outsets,
  };
  if (entry.mask === true) {
    if (logicalWidth <= 0 || logicalHeight <= 0) {
      throw new Error('A precompiled mask shape requires positive width and height');
    }
    request.mask = {
      width: Math.max(1, Math.round(logicalWidth * renderScale)),
      height: Math.max(1, Math.round(logicalHeight * renderScale)),
      radii: [
        cornerRadius[0] * renderScale,
        cornerRadius[1] * renderScale,
        cornerRadius[2] * renderScale,
        cornerRadius[3] * renderScale,
      ],
    };
  }
  return request;
}

async function renderPatch(request: PatchRequest): Promise<Buffer> {
  const width = request.patchWidth + 2;
  const height = request.patchHeight + 2;
  const pixels = Buffer.alloc(width * height * 4);
  const black: Rgba = [0, 0, 0, 255];
  fillRect(pixels, width, 1 + request.stretchX[0], 0, Math.max(1, request.stretchX[1] - request.stretchX[0]), 1, black);
  fillRect(pixels, width, 0, 1 + request.stretchY[0], 1, Math.max(1, request.stretchY[1] - request.stretchY[0]), black);
  fillRect(pixels, width, width - 1, 1 + request.contentY[0], 1, Math.max(1, request.contentY[1] - request.contentY[0]), black);
  fillRect(pixels, width, 1 + request.contentX[0], height - 1, Math.max(1, request.contentX[1] - request.contentX[0]), 1, black);

  const x = 1 + request.outsets.left;
  const y = 1 + request.outsets.top;
  const contentWidth = Math.max(1, request.patchWidth - request.outsets.left - request.outsets.right);
  const contentHeight = Math.max(1, request.patchHeight - request.outsets.top - request.outsets.bottom);
  for (const shadow of request.spec.shadows) {
    if (shadow.inset) continue;
    const spread = Math.max(0, shadow.spread ?? 0);
    let shadowPixels: Buffer = Buffer.alloc(width * height * 4);
    drawRoundRect(
      shadowPixels,
      width,
      x + Math.round(shadow.x - spread),
      y + Math.round(shadow.y - spread),
      contentWidth + Math.round(spread * 2),
      contentHeight + Math.round(spread * 2),
      expandRadii(request.spec.cornerRadius, spread),
      [255, 255, 255, 255],
      0,
      undefined,
    );
    if (shadow.blur > 0) {
      shadowPixels = await sharp(shadowPixels, { raw: { width, height, channels: 4 } })
        .blur(Math.max(0.3, shadow.blur / 2)).raw().toBuffer();
    }
    const color = parseColor(shadow.color);
    // Keep the nine-patch guide border separate from the blurred silhouette.
    for (let py = 1; py < height - 1; py++) {
      for (let px = 1; px < width - 1; px++) {
        const offset = (py * width + px) * 4;
        blendPixel(pixels, offset, [color[0], color[1], color[2], Math.round(color[3] * shadowPixels[offset + 3] / 255)]);
      }
    }
  }
  drawRoundRect(
    pixels,
    width,
    x,
    y,
    contentWidth,
    contentHeight,
    request.spec.cornerRadius,
    parseColor(request.spec.fillColor),
    request.spec.strokeWidth,
    request.spec.strokeColor ? parseColor(request.spec.strokeColor) : undefined,
  );
  return sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function renderMask(request: NonNullable<PatchRequest['mask']>): Promise<Buffer> {
  const pixels = Buffer.alloc(request.width * request.height * 4);
  for (let y = 0; y < request.height; y++) {
    const py = y + 0.5;
    const left = roundedRowLeftEdge(py, request.height, request.radii);
    const right = request.width - roundedRowRightEdge(py, request.width, request.height, request.radii);
    if (right <= left) continue;
    const solidStart = Math.ceil(left);
    const solidEnd = Math.floor(right);
    fillRect(pixels, request.width, solidStart, y, Math.max(0, solidEnd - solidStart), 1, [255, 255, 255, 255]);
    if (solidStart > left && solidStart >= 1) {
      fillRect(pixels, request.width, solidStart - 1, y, 1, 1, [255, 255, 255, coverageAlpha(solidStart - left)]);
    }
    if (right > solidEnd && solidEnd < request.width) {
      fillRect(pixels, request.width, solidEnd, y, 1, 1, [255, 255, 255, coverageAlpha(right - solidEnd)]);
    }
  }
  return sharp(pixels, { raw: { width: request.width, height: request.height, channels: 4 } }).png().toBuffer();
}

type Rgba = [number, number, number, number];

function drawRoundRect(
  pixels: Buffer,
  bitmapWidth: number,
  originX: number,
  originY: number,
  width: number,
  height: number,
  radii: [number, number, number, number],
  fill: Rgba,
  strokeWidth: number,
  stroke?: Rgba,
): void {
  if (width <= 0 || height <= 0) return;
  const inset = stroke ? Math.max(0, strokeWidth) : 0;
  const innerRadii = radii.map(radius => Math.max(0, radius - inset)) as [number, number, number, number];
  const outerCoverage = new Float64Array(Math.ceil(width));
  const innerCoverage = inset > 0 ? new Float64Array(Math.ceil(width)) : outerCoverage;
  for (let y = 0; y < height; y++) {
    outerCoverage.fill(0);
    if (inset > 0) innerCoverage.fill(0);
    // Integrate horizontal coverage across subpixel rows. Keep the PNG's
    // one-pixel nine-patch guides outside this shape rasterization.
    const samples = 8;
    for (let sample = 0; sample < samples; sample++) {
      const py = y + (sample + 0.5) / samples;
      const outer = roundedRowBounds(width, height, radii, py);
      if (outer) addRowCoverage(outerCoverage, outer[0], outer[1], samples);
      if (inset > 0) {
        const inner = roundedRowBounds(width - inset * 2, height - inset * 2, innerRadii, py - inset);
        if (inner) addRowCoverage(innerCoverage, inner[0] + inset, inner[1] + inset, samples);
      }
    }
    for (let x = 0; x < width; x++) {
      const fillCoverage = inset > 0 ? innerCoverage[x] : outerCoverage[x];
      const strokeCoverage = inset > 0 ? Math.max(0, outerCoverage[x] - innerCoverage[x]) : 0;
      const fillAlpha = fillCoverage * fill[3] / 255;
      const strokeAlpha = strokeCoverage * (stroke?.[3] ?? 0) / 255;
      const alpha = fillAlpha + strokeAlpha;
      if (alpha <= 0) continue;
      const color: Rgba = [
        Math.round((fill[0] * fillAlpha + (stroke?.[0] ?? 0) * strokeAlpha) / alpha),
        Math.round((fill[1] * fillAlpha + (stroke?.[1] ?? 0) * strokeAlpha) / alpha),
        Math.round((fill[2] * fillAlpha + (stroke?.[2] ?? 0) * strokeAlpha) / alpha),
        coverageAlpha(alpha),
      ];
      fillRect(pixels, bitmapWidth, originX + x, originY + y, 1, 1, color);
    }
  }
}

function addRowCoverage(row: Float64Array, left: number, right: number, samples: number): void {
  for (let x = Math.max(0, Math.floor(left)); x < Math.min(row.length, Math.ceil(right)); x++) {
    row[x] += Math.max(0, Math.min(x + 1, right) - Math.max(x, left)) / samples;
  }
}

function fillRect(pixels: Buffer, bitmapWidth: number, x: number, y: number, width: number, height: number, color: Rgba): void {
  if (width <= 0 || height <= 0) return;
  const bitmapHeight = pixels.length / 4 / bitmapWidth;
  const left = Math.max(0, Math.floor(x));
  const top = Math.max(0, Math.floor(y));
  const right = Math.min(bitmapWidth, Math.ceil(x + width));
  const bottom = Math.min(bitmapHeight, Math.ceil(y + height));
  for (let py = top; py < bottom; py++) {
    for (let px = left; px < right; px++) {
      const offset = (py * bitmapWidth + px) * 4;
      blendPixel(pixels, offset, color);
    }
  }
}

function blendPixel(pixels: Buffer, offset: number, source: Rgba): void {
  const sourceAlpha = source[3] / 255;
  if (sourceAlpha >= 1) {
    pixels[offset] = source[0]; pixels[offset + 1] = source[1]; pixels[offset + 2] = source[2]; pixels[offset + 3] = source[3];
    return;
  }
  const destAlpha = pixels[offset + 3] / 255;
  const outAlpha = sourceAlpha + destAlpha * (1 - sourceAlpha);
  if (outAlpha <= 0) return;
  pixels[offset] = Math.round((source[0] * sourceAlpha + pixels[offset] * destAlpha * (1 - sourceAlpha)) / outAlpha);
  pixels[offset + 1] = Math.round((source[1] * sourceAlpha + pixels[offset + 1] * destAlpha * (1 - sourceAlpha)) / outAlpha);
  pixels[offset + 2] = Math.round((source[2] * sourceAlpha + pixels[offset + 2] * destAlpha * (1 - sourceAlpha)) / outAlpha);
  pixels[offset + 3] = Math.round(outAlpha * 255);
}

function roundedRowBounds(width: number, height: number, radii: [number, number, number, number], y: number): [number, number] | undefined {
  if (width <= 0 || height <= 0 || y < 0 || y >= height) return undefined;
  const leftEdge = roundedRowLeftEdge(y, height, radii);
  const rightInset = roundedRowRightEdge(y, width, height, radii);
  const start = Math.max(0, leftEdge);
  const end = Math.min(width, width - rightInset);
  return end > start ? [start, end] : undefined;
}

function roundedRowLeftEdge(py: number, height: number, radii: [number, number, number, number]): number {
  if (py < radii[0]) return radii[0] - circleHalfChord(radii[0], radii[0] - py);
  if (py > height - radii[3]) return radii[3] - circleHalfChord(radii[3], py - (height - radii[3]));
  return 0;
}

function roundedRowRightEdge(py: number, _width: number, height: number, radii: [number, number, number, number]): number {
  if (py < radii[1]) return radii[1] - circleHalfChord(radii[1], radii[1] - py);
  if (py > height - radii[2]) return radii[2] - circleHalfChord(radii[2], py - (height - radii[2]));
  return 0;
}

function circleHalfChord(radius: number, distance: number): number {
  const remainder = radius * radius - distance * distance;
  return remainder > 0 ? Math.sqrt(remainder) : 0;
}

function coverageAlpha(coverage: number): number {
  return Math.max(0, Math.min(255, Math.round(coverage * 255)));
}

function outerShadowOutsets(shadows: ShapeShadow[]): Outsets {
  const outsets: Outsets = { left: 0, top: 0, right: 0, bottom: 0 };
  for (const shadow of shadows) {
    if (shadow.inset) continue;
    const spread = numeric(shadow.spread, 0);
    const reach = Math.max(0, numeric(shadow.blur, 0) + Math.max(0, spread));
    outsets.left = Math.max(outsets.left, Math.ceil(reach - numeric(shadow.x, 0)));
    outsets.right = Math.max(outsets.right, Math.ceil(reach + numeric(shadow.x, 0)));
    outsets.top = Math.max(outsets.top, Math.ceil(reach - numeric(shadow.y, 0)));
    outsets.bottom = Math.max(outsets.bottom, Math.ceil(reach + numeric(shadow.y, 0)));
  }
  return outsets;
}

function ninePatchCaps(radii: [number, number, number, number], outsets: Outsets, strokeWidth: number): Caps {
  const strokeExtent = Math.ceil(Math.max(0, strokeWidth));
  return {
    left: Math.max(MIN_CENTER_SIZE, Math.ceil(Math.max(radii[0], radii[3]) + outsets.left + strokeExtent)),
    top: Math.max(MIN_CENTER_SIZE, Math.ceil(Math.max(radii[0], radii[1]) + outsets.top + strokeExtent)),
    right: Math.max(MIN_CENTER_SIZE, Math.ceil(Math.max(radii[1], radii[2]) + outsets.right + strokeExtent)),
    bottom: Math.max(MIN_CENTER_SIZE, Math.ceil(Math.max(radii[2], radii[3]) + outsets.bottom + strokeExtent)),
  };
}

function normalizeCornerRadius(radius: ShapeCornerRadius, width: number, height: number): [number, number, number, number] {
  if (Array.isArray(radius)) return radius.map(value => Math.max(0, numeric(value, 0))) as [number, number, number, number];
  if (radius === 'pill') {
    const value = Math.max(0, Math.min(width, height) / 2);
    return [value, value, value, value];
  }
  const value = Math.max(0, numeric(radius, 0));
  return [value, value, value, value];
}

function scaleCornerRadii(radius: [number, number, number, number], width: number, height: number): [number, number, number, number] {
  let scale = 1;
  const pairs: Array<[number, number]> = [
    [radius[0] + radius[1], width],
    [radius[3] + radius[2], width],
    [radius[0] + radius[3], height],
    [radius[1] + radius[2], height],
  ];
  for (const [sum, size] of pairs) if (sum > 0 && size > 0) scale = Math.min(scale, size / sum);
  return scale >= 1 ? radius : radius.map(value => value * scale) as [number, number, number, number];
}

function normalizeShadows(value: ShapeShadow[] | undefined): ShapeShadow[] {
  if (!Array.isArray(value)) return [];
  return value.filter(Boolean).map(shadow => ({
    inset: shadow.inset === true,
    x: numeric(shadow.x, 0),
    y: numeric(shadow.y, 0),
    blur: Math.max(0, numeric(shadow.blur, 0)),
    spread: numeric(shadow.spread, 0),
    color: normalizeColor(shadow.color, '#00000000'),
  }));
}

function expandRadii(radii: [number, number, number, number], spread: number): [number, number, number, number] {
  return radii.map(radius => radius + spread) as [number, number, number, number];
}

function parseColor(value: string): Rgba {
  let hex = value.trim().replace(/^#/, '').replace(/^0x/i, '');
  if (hex.length === 6) hex += 'ff';
  if (!/^[0-9a-f]{8}$/i.test(hex)) return [0, 0, 0, 0];
  return [0, 2, 4, 6].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16)) as Rgba;
}

function normalizeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function positiveNumber(value: unknown, fallback: number): number { return Math.max(0, numeric(value, fallback)); }
function numeric(value: unknown, fallback: number): number { return typeof value === 'number' && Number.isFinite(value) ? value : fallback; }
function trimSlashes(value: string): string { return value.replace(/^\/+|\/+$/g, ''); }
function digest(value: Buffer): string { return createHash('sha256').update(value).digest('hex').slice(0, 24); }

function assertDelivery(value: string, path: string): asserts value is ShapeDelivery {
  if (value !== 'runtime' && value !== 'embedded' && value !== 'bundled') {
    throw new Error(`${path} must be runtime, embedded, or bundled`);
  }
}
