import {
  NormalizedShapeSpec,
  SHAPE_PATCH_CACHE_DIR,
  ShapeCornerRadius,
  ShapePatchCaps,
  ShapePatchOutsets,
  ShapePatchRequest,
  ShapePatchResolverOptions,
  ShapeShadow,
  ShapeSpec,
  ShapeStyleEntry,
} from './ShapeTypes';

// This file does heavyweight normalization, hashing, and nine-patch math.
// Keep it off hot fragment/node update paths: it should only run while
// compiling theme.shapes (see ShapeLoader) or inside the generator task.
const MIN_CENTER_SIZE = 1;

export function resolveShapePatch(
  fields: ShapeStyleEntry,
  options: ShapePatchResolverOptions = {},
): ShapePatchRequest {
  const logicalWidth = positiveNumber(fields.width, 0);
  const logicalHeight = positiveNumber(fields.height, 0);
  const renderScale = positiveNumber(options.renderScale, 1) || 1;
  const spec = normalizeShapeSpec(fields, logicalWidth, logicalHeight, options);
  const outsets = getOuterShadowOutsets(spec.shadows);
  const caps = getNinePatchCaps(spec.cornerRadius, outsets, spec.strokeWidth);
  if (typeof spec.sourceCornerRadius === 'string' && spec.sourceCornerRadius === 'pill' && logicalWidth > 0 && logicalHeight > 0) {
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
  const cacheKeyPayload = {
    v: 5,
    spec,
    renderScale,
    caps,
    outsets,
    patchWidth,
    patchHeight,
  };
  const cacheKey = stableHash(cacheKeyPayload);
  const cacheDir = options.cacheDir ?? SHAPE_PATCH_CACHE_DIR;
  const uri = `${cacheDir}/${cacheKey}.9.png`;
  const request: ShapePatchRequest = {
    cacheKey,
    uri,
    spec,
    renderScale,
    logicalWidth,
    logicalHeight,
    patchWidth,
    patchHeight,
    stretchX: [caps.left, caps.left + MIN_CENTER_SIZE],
    stretchY: [caps.top, caps.top + MIN_CENTER_SIZE],
    contentX: [caps.left, patchWidth - caps.right],
    contentY: [caps.top, patchHeight - caps.bottom],
    caps,
    outsets,
  };
  // Launch-preprocessed mask artifact: a flat solid-alpha image at the
  // style's JSON size, opted in with `mask: true`. Only geometry
  // participates (mask coverage ignores paint). The full-size image is what
  // makes render-time maskSize scaling work: the SG MaskGroup linear-scales
  // the bitmap (it does NOT nine-patch), so corners scale proportionally.
  if (fields.mask === true && logicalWidth > 0 && logicalHeight > 0) {
    const maskWidth = Math.max(1, Math.round(logicalWidth * renderScale));
    const maskHeight = Math.max(1, Math.round(logicalHeight * renderScale));
    const radii = spec.cornerRadius;
    const maskRadii: [number, number, number, number] = [
      radii[0] * renderScale,
      radii[1] * renderScale,
      radii[2] * renderScale,
      radii[3] * renderScale,
    ];
    // Nine-patches deliberately share a key across reference sizes when their
    // stretch geometry is identical. Flat MaskGroup textures cannot: they are
    // rasterized at the exact reference dimensions. Give masks a versioned,
    // geometry-only key so one style can never overwrite another size and so
    // devices regenerate artifacts created under the unsafe legacy key.
    const maskCacheKey = `mask-v2-${stableHash({
      width: maskWidth,
      height: maskHeight,
      radii: maskRadii,
    })}`;
    request.mask = {
      cacheKey: maskCacheKey,
      uri: `${cacheDir}/${maskCacheKey}.png`,
      width: maskWidth,
      height: maskHeight,
      geometry: {
        radii: maskRadii,
      },
    };
  }
  return request;
}

export function normalizeShapeSpec(
  fields: Partial<ShapeSpec>,
  width: number,
  height: number,
  options: ShapePatchResolverOptions = {},
): NormalizedShapeSpec {
  const merged = mergeShapeSpecFields(fields, options);
  const sourceCornerRadius = merged.cornerRadius ?? 0;
  const radii = scaleCornerRadii(normalizeCornerRadius(sourceCornerRadius, width, height), width, height);
  const strokeWidth = Math.max(0, numeric(merged.strokeWidth, 0));
  return {
    kind: 'roundRect',
    fillColor: normalizeColor(merged.fillColor, '#00000000'),
    cornerRadius: radii,
    sourceCornerRadius,
    strokeColor: merged.strokeColor ? normalizeColor(merged.strokeColor, '#000000') : undefined,
    strokeWidth,
    shadows: normalizeShadows(merged.shadows),
    shapeStyleKey: merged.shapeStyleKey,
  };
}

export function resolveShapeSpecFields(
  fields: Partial<ShapeSpec>,
  options: ShapePatchResolverOptions = {},
): Required<Pick<ShapeSpec, 'kind' | 'fillColor' | 'cornerRadius' | 'strokeWidth' | 'shadows'>> & Pick<ShapeSpec, 'strokeColor' | 'shapeStyleKey'> {
  const merged = mergeShapeSpecFields(fields, options);
  return {
    kind: 'roundRect',
    fillColor: normalizeColor(merged.fillColor, '#00000000'),
    cornerRadius: normalizeSourceCornerRadius(merged.cornerRadius),
    strokeColor: merged.strokeColor ? normalizeColor(merged.strokeColor, '#000000') : undefined,
    strokeWidth: Math.max(0, numeric(merged.strokeWidth, 0)),
    shadows: normalizeShadows(merged.shadows),
    shapeStyleKey: merged.shapeStyleKey,
  };
}

export function stableHash(value: unknown): string {
  const input = stableStringify(value);
  let primary = 0;
  let secondary = 0;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    // Keep both lanes below 10 million so every multiply stays inside Roku's
    // signed 32-bit integer range. The old billion-sized modulus promoted the
    // calculation to Float and BrightScript stringified cache keys in
    // scientific notation (for example `3.389523e+07`). SceneGraph URI fields
    // do not reliably load those cachefs paths even though roBitmap does.
    primary = (primary * 31 + code) % 9999991;
    secondary = (secondary * 131 + code) % 9999973;
  }
  return `${encodeHashLane(primary)}-${encodeHashLane(secondary)}`;
}

function encodeHashLane(value: number): string {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  if (value === 0) return '0';
  let remaining = value;
  let output = '';
  while (remaining > 0) {
    const digit = remaining % 36;
    output = alphabet.charAt(digit) + output;
    remaining = Math.floor(remaining / 36);
  }
  return output;
}

export function stableStringify(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map(item => stableStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const parts: string[] = [];
  for (const key of keys) {
    const item = record[key];
    if (item !== undefined) {
      parts.push(`${JSON.stringify(key)}:${stableStringify(item)}`);
    }
  }
  return `{${parts.join(',')}}`;
}

export function getOuterShadowOutsets(shadows: ShapeShadow[]): ShapePatchOutsets {
  const outsets: ShapePatchOutsets = { left: 0, top: 0, right: 0, bottom: 0 };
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

export function getNinePatchCaps(
  radii: [number, number, number, number],
  outsets: ShapePatchOutsets,
  strokeWidth = 0,
): ShapePatchCaps {
  const strokeExtent = Math.ceil(Math.max(0, strokeWidth));
  return {
    left: Math.max(MIN_CENTER_SIZE, Math.ceil(Math.max(radii[0], radii[3]) + outsets.left + strokeExtent)),
    top: Math.max(MIN_CENTER_SIZE, Math.ceil(Math.max(radii[0], radii[1]) + outsets.top + strokeExtent)),
    right: Math.max(MIN_CENTER_SIZE, Math.ceil(Math.max(radii[1], radii[2]) + outsets.right + strokeExtent)),
    bottom: Math.max(MIN_CENTER_SIZE, Math.ceil(Math.max(radii[2], radii[3]) + outsets.bottom + strokeExtent)),
  };
}

export function normalizeCornerRadius(
  radius: ShapeCornerRadius | undefined,
  width: number,
  height: number,
): [number, number, number, number] {
  // Array check first: BrightScript cannot compare roArray to String with '='
  if (Array.isArray(radius)) {
    return [
      Math.max(0, numeric(radius[0], 0)),
      Math.max(0, numeric(radius[1], 0)),
      Math.max(0, numeric(radius[2], 0)),
      Math.max(0, numeric(radius[3], 0)),
    ];
  }
  if (typeof radius === 'string' && radius === 'pill') {
    const pillRadius = Math.max(0, Math.min(width, height) / 2);
    return [pillRadius, pillRadius, pillRadius, pillRadius];
  }
  const value = Math.max(0, numeric(radius, 0));
  return [value, value, value, value];
}

export function scaleCornerRadii(
  radius: [number, number, number, number],
  width: number,
  height: number,
): [number, number, number, number] {
  let scale = 1;
  const top = radius[0] + radius[1];
  const right = radius[1] + radius[2];
  const bottom = radius[3] + radius[2];
  const left = radius[0] + radius[3];
  if (top > 0 && width > 0) scale = Math.min(scale, width / top);
  if (bottom > 0 && width > 0) scale = Math.min(scale, width / bottom);
  if (left > 0 && height > 0) scale = Math.min(scale, height / left);
  if (right > 0 && height > 0) scale = Math.min(scale, height / right);
  if (scale >= 1) return radius;
  return [
    radius[0] * scale,
    radius[1] * scale,
    radius[2] * scale,
    radius[3] * scale,
  ];
}

function normalizeShadows(shadows: ShapeShadow[] | undefined): ShapeShadow[] {
  if (!Array.isArray(shadows)) return [];
  const result: ShapeShadow[] = [];
  for (const shadow of shadows) {
    if (!shadow) continue;
    result.push({
      inset: shadow.inset === true,
      x: numeric(shadow.x, 0),
      y: numeric(shadow.y, 0),
      blur: Math.max(0, numeric(shadow.blur, 0)),
      spread: numeric(shadow.spread, 0),
      color: normalizeColor(shadow.color, '#00000000'),
    });
  }
  return result;
}

function mergeShapeSpecFields(fields: Partial<ShapeSpec>, options: ShapePatchResolverOptions): Partial<ShapeSpec> {
  const styleSpec = fields.shapeStyleKey && options.resolveStyle ? options.resolveStyle(fields.shapeStyleKey) : undefined;
  return {
    ...(styleSpec ?? {}),
    ...fields,
  };
}

function normalizeSourceCornerRadius(radius: ShapeCornerRadius | undefined): ShapeCornerRadius {
  // Array check first: BrightScript cannot compare roArray to String with '='
  if (Array.isArray(radius)) {
    return [
      Math.max(0, numeric(radius[0], 0)),
      Math.max(0, numeric(radius[1], 0)),
      Math.max(0, numeric(radius[2], 0)),
      Math.max(0, numeric(radius[3], 0)),
    ];
  }
  if (typeof radius === 'string' && radius === 'pill') {
    return radius;
  }
  return Math.max(0, numeric(radius, 0));
}

function normalizeColor(color: unknown, fallback: string): string {
  return typeof color === 'string' && color.length > 0 ? color : fallback;
}

function numeric(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return fallback;
}

function positiveNumber(value: unknown, fallback: number): number {
  return Math.max(0, numeric(value, fallback));
}
