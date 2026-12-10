export type ShapeKind = 'roundRect';
export type ShapeDelivery = 'runtime' | 'embedded' | 'bundled';
export const SHAPE_RENDERER_CONTRACT_VERSION = 1;

export type ShapeCornerRadius = number | 'pill' | [number, number, number, number];

export interface ShapeShadow {
  inset?: boolean;
  x: number;
  y: number;
  blur: number;
  spread?: number;
  color: string;
}

export interface ShapeSpec {
  kind?: ShapeKind;
  fillColor?: string;
  cornerRadius?: ShapeCornerRadius;
  strokeColor?: string;
  strokeWidth?: number;
  shadows?: ShapeShadow[];
  shapeStyleKey?: string;
  fallbackUri?: string;
}

/**
 * A theme.shapes JSON entry: the shape spec plus the style's optional
 * reference size, and the `mask` opt-in. Styles that declare `mask: true`
 * get a launch-generated flat mask image on Roku, rendered at the reference
 * width/height (which is therefore required for mask sources).
 */
export type ShapeStyleEntry = Partial<ShapeSpec> & {
  width?: number;
  height?: number;
  /**
   * Opts the style in as a mask source. Roku pre-renders a full-size flat
   * alpha image for it at launch (CompileShapes); the native SG MaskGroup
   * scales that bitmap to the target maskSize at render. Other platforms
   * draw the mask geometry natively and ignore this flag.
   */
  mask?: boolean;
  /** Runtime/JIT, packaged generated asset, or required asset-bundle delivery. */
  delivery?: ShapeDelivery;
};

export interface NormalizedShapeSpec {
  kind: ShapeKind;
  fillColor: string;
  cornerRadius: [number, number, number, number];
  sourceCornerRadius: ShapeCornerRadius;
  strokeColor?: string;
  strokeWidth: number;
  shadows: ShapeShadow[];
  shapeStyleKey?: string;
}

export interface ShapePatchOutsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ShapePatchCaps {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ShapePatchRequest {
  cacheKey: string;
  uri: string;
  spec: NormalizedShapeSpec;
  renderScale: number;
  logicalWidth: number;
  logicalHeight: number;
  patchWidth: number;
  patchHeight: number;
  stretchX: [number, number];
  stretchY: [number, number];
  contentX: [number, number];
  contentY: [number, number];
  caps: ShapePatchCaps;
  outsets: ShapePatchOutsets;
  /**
   * Launch-preprocessed mask artifact for this style (Roku): a flat
   * solid-alpha image at the style's JSON width x height. Present only when
   * the style declares `mask: true` and a positive reference size — masks
   * are entirely JSON-driven, so a style without width/height cannot be a
   * mask source.
   */
  mask?: ShapeMaskRequest;
}

export interface ShapePatchResolverOptions {
  renderScale?: number;
  cacheDir?: string;
  resolveStyle?: (shapeStyleKey: string) => Partial<ShapeSpec> | undefined;
}

/**
 * Compiled form of a theme.shapes entry on Roku: the cachefs uri of the
 * generated nine-patch, plus offsets to play on top of an instance's
 * translation and width/height (the patch is larger than the logical rect
 * when outer shadows extend beyond it).
 */
export interface CompiledShapeRoku {
  uri: string;
  translationOffset: [number, number];
  sizeOffset: [number, number];
  /**
   * Launch-generated flat mask image for this style (see
   * ShapePatchRequest.mask). Undefined unless the style declares
   * `mask: true` with a positive reference width/height. The native SG
   * MaskGroup scales this bitmap to the render-time maskSize, so one
   * artifact serves any target rect.
   */
  maskUri?: string;
  /** Build/runtime renderer ABI used to produce the artifact. */
  rendererContractVersion?: number;
}

/**
 * Compiled form of a theme.shapes entry on platforms that draw shapes
 * natively: simply the resolved shape fields.
 */
export type CompiledShapeNative = Required<Pick<ShapeSpec, 'kind' | 'fillColor' | 'cornerRadius' | 'strokeWidth' | 'shadows'>> & Pick<ShapeSpec, 'strokeColor'>;

export type CompiledShape = CompiledShapeRoku | CompiledShapeNative;

/**
 * Geometry of a shape used as a mask source. Masks only consume the shape's
 * outline geometry — paint fields (fill/stroke/shadow) never affect coverage.
 * Kept as an object so a future 'path' variant can be added without breaking
 * the request shape.
 */
export interface ShapeMaskGeometry {
  /** Corner radii [tl, tr, br, bl] in device pixels, already clamped to the rect. */
  radii: [number, number, number, number];
}

/**
 * Launch-time request to rasterize a style's flat mask image on Roku: a
 * solid-white alpha round rect at the style's JSON size in device pixels,
 * written alongside the style's nine-patch by the CompileShapes pass. There
 * is no dynamic/mask-specific generation: masks are preprocessed at launch
 * exactly like shapes and referenced by style key via theme.compiledShapes.
 */
export interface ShapeMaskRequest {
  cacheKey: string;
  uri: string;
  /** Bitmap width in device pixels. */
  width: number;
  /** Bitmap height in device pixels. */
  height: number;
  geometry: ShapeMaskGeometry;
}

export const SHAPE_PATCH_CACHE_DIR = 'cachefs:/hosanna-shapes';
