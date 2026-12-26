import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IColor } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNFont, ISGNGroup, ISGNLabel, ISGNNode, ISGNSimpleLabel, SGSimpleLabelHorizOrigin, SGSimpleLabelVertOrigin } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IFontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { IAppConfig } from '../views/lib/AppConfig';
import type { IMeasurementCacheBounds } from '../hosanna-api';
import { shapeRokuRtlText } from './text/RokuRtlTextShaper';

export const DEFAULT_MEASUREMENT_MAX_LABELS = 32;
export const DEFAULT_MEASUREMENT_MAX_SIMPLE_LABELS = 32;

function normalizeMeasurementBound(value: number | undefined, fallback: number): number {
  if (value === undefined || typeof value !== 'number' || value !== value) {
    return fallback;
  }
  const floored = Math.floor(value);
  return floored < 0 ? 0 : floored;
}

/**
 * Interface representing the size of a text block.
 */
export interface TextSize {
  /** The width of the text. */
  width: number;
  /** The height of the text. */
  height: number;
}

/**
 * Parameters for measuring text size.
 */
export interface TextSizeParams {
  /** The text to measure. */
  text: string;
  /** The font key to use for measurement. */
  fontKey: string;
  /** The font style key to use for measurement. */
  fontStyleKey: string;
  /** Whether to wrap the text. */
  wrap: boolean;
  /** Maximum number of lines. */
  maxLines: number;
  /** Number of lines to use. */
  numLines: number;
  /** Size of the label as [width, height]. */
  size: number[];
  /** Line spacing to use. */
  lineSpacing: number;
  /** Whether to use monospaced digits. */
  monospacedDigits: boolean;
  /** Internal flag: skip Roku RTL shaping when measuring an already-shaped line. */
  skipRokuRtlShaping?: boolean;
}

/**
 * Parameters for measuring text size with a `SimpleLabel` (fontUri / fontSize).
 */
export interface SimpleTextSizeParams {
  /** Text to measure. */
  text: string;
  /** Built-in `font:*` name or `pkg:` font path. */
  fontUri: string;
  /** Font size in points. */
  fontSize: number;
  /** Optional font key (`uri,size`) — used when fontUri is empty. */
  fontKey?: string;
  /** Optional style key resolving to a font key — used when fontUri is empty. */
  fontStyleKey?: string;
  /** Text color (optional; included for cache consistency when set on renderer). */
  color?: IColor;
  /** Horizontal anchor (matches {@link ISGNSimpleLabel.horizOrigin}). */
  horizOrigin?: SGSimpleLabelHorizOrigin;
  /** Vertical anchor (matches {@link ISGNSimpleLabel.vertOrigin}). */
  vertOrigin?: SGSimpleLabelVertOrigin;
  /** Constraint size `[width, height]`; use `0` for intrinsic axis. */
  size: number[];
}

/**
 * Utility class for measuring text size using cached labels and font management.
 */
export class MeasurementUtils {
  /**
   * Font manager for retrieving fonts.
   */
  @inject({ eager: true }) private fontManager!: IFontManager;
  /**
   * Style registry for resolving font styles.
   */
  @inject({ eager: true }) private appConfig!: IAppConfig;
  /**
   * Cache of label instances, keyed by font or style key.
   */
  private labelCache: Record<string, ISGNLabel>;
  private labelCacheKeys: string[] = [];
  private maxLabels = DEFAULT_MEASUREMENT_MAX_LABELS;
  /**
   * Cache of SimpleLabel instances for measurement (keyed by font uri + size + origins).
   */
  private simpleLabelCache: Record<string, ISGNSimpleLabel>;
  private simpleLabelCacheKeys: string[] = [];
  private maxSimpleLabels = DEFAULT_MEASUREMENT_MAX_SIMPLE_LABELS;
  /**
   * Holder group for off-screen label measurement.
   */
  holder: ISGNGroup;

  /**
   * Constructs a new MeasurementUtils instance.
   * Initializes the label cache and creates an off-screen holder group.
   */
  constructor() {

    // DEBUG: Log the number of MeasurementUtils instances
    const aa = GetGlobalAA() as Record<string, unknown>;
    const count = ((aa.__hs_measurement_utils_count as number | undefined) ?? 0) + 1;
    aa.__hs_measurement_utils_count = count;
    console.info(`[MeasurementUtils] Instance #${count}`);
    if (count > 1) {
      console.error('[MeasurementUtils] WARNING: Multiple MeasurementUtils instances detected');
    }
    console.info('[MeasurementUtils] Created MeasurementUtils instance');

    this.labelCache = {};
    this.labelCacheKeys = [];
    this.simpleLabelCache = {};
    this.simpleLabelCacheKeys = [];
    const scene: ISGNGroup = GetGlobalAA().scene;
    this.holder = scene.createChild('Group');
    this.holder.id = '__measurementUtils';
    this.holder.translation = [-10000, -10000];
    //Note - if the holder is invisible then the labels will not measure their text
    // this.holder.visible = false;
  }

  setBounds(bounds: IMeasurementCacheBounds): void {
    if (bounds.maxLabels !== undefined) {
      this.maxLabels = normalizeMeasurementBound(bounds.maxLabels, DEFAULT_MEASUREMENT_MAX_LABELS);
    }
    if (bounds.maxSimpleLabels !== undefined) {
      this.maxSimpleLabels = normalizeMeasurementBound(
        bounds.maxSimpleLabels,
        DEFAULT_MEASUREMENT_MAX_SIMPLE_LABELS,
      );
    }
    this.trimLabelCache(this.maxLabels);
    this.trimSimpleLabelCache(this.maxSimpleLabels);
  }

  getBounds(): { maxLabels: number; maxSimpleLabels: number } {
    return {
      maxLabels: this.maxLabels,
      maxSimpleLabels: this.maxSimpleLabels,
    };
  }

  trim(maxEntries?: number): number {
    const labelTarget =
      maxEntries !== undefined ? normalizeMeasurementBound(maxEntries, 0) : Math.floor(this.labelCacheKeys.length / 2);
    const simpleTarget =
      maxEntries !== undefined
        ? normalizeMeasurementBound(maxEntries, 0)
        : Math.floor(this.simpleLabelCacheKeys.length / 2);
    return this.trimLabelCache(labelTarget) + this.trimSimpleLabelCache(simpleTarget);
  }

  clear(): number {
    return this.trimLabelCache(0) + this.trimSimpleLabelCache(0);
  }

  private detachMeasurementNode(node: ISGNNode | undefined): void {
    if (!node) {
      return;
    }
    const parent = node.getParent?.() ?? this.holder;
    parent?.removeChild?.(node);
  }

  private trimLabelCache(target: number): number {
    const current = this.labelCacheKeys.length;
    if (current <= target) {
      return 0;
    }
    const evictCount = current - target;
    for (let i = 0; i < evictCount; i++) {
      const key = this.labelCacheKeys[i];
      this.detachMeasurementNode(this.labelCache[key]);
      delete this.labelCache[key];
    }
    this.labelCacheKeys.splice(0, evictCount);
    return evictCount;
  }

  private trimSimpleLabelCache(target: number): number {
    const current = this.simpleLabelCacheKeys.length;
    if (current <= target) {
      return 0;
    }
    const evictCount = current - target;
    for (let i = 0; i < evictCount; i++) {
      const key = this.simpleLabelCacheKeys[i];
      this.detachMeasurementNode(this.simpleLabelCache[key]);
      delete this.simpleLabelCache[key];
    }
    this.simpleLabelCacheKeys.splice(0, evictCount);
    return evictCount;
  }

  private cacheLabel(key: string, label: ISGNLabel): boolean {
    if (this.maxLabels <= 0) {
      return false;
    }
    this.labelCache[key] = label;
    const idx = this.labelCacheKeys.indexOf(key);
    if (idx !== -1) {
      this.labelCacheKeys.splice(idx, 1);
    }
    this.labelCacheKeys.push(key);
    if (this.labelCacheKeys.length > this.maxLabels) {
      this.trimLabelCache(this.maxLabels);
    }
    return true;
  }

  private cacheSimpleLabel(key: string, label: ISGNSimpleLabel): boolean {
    if (this.maxSimpleLabels <= 0) {
      return false;
    }
    this.simpleLabelCache[key] = label;
    const idx = this.simpleLabelCacheKeys.indexOf(key);
    if (idx !== -1) {
      this.simpleLabelCacheKeys.splice(idx, 1);
    }
    this.simpleLabelCacheKeys.push(key);
    if (this.simpleLabelCacheKeys.length > this.maxSimpleLabels) {
      this.trimSimpleLabelCache(this.maxSimpleLabels);
    }
    return true;
  }

  /**
   * Measures the size of the given text using the specified parameters.
   * Uses cached labels and resolves fonts/styles as needed.
   * @param params - The parameters for text measurement.
   * @returns The measured width and height of the text.
   */
  getTextSize(params: TextSizeParams): TextSize {
    let cacheKey: string;
    let label: ISGNLabel;
    let fontKeyToMeasure: string = '';
    const fontKeyIncoming = params.fontKey;
    const fontStyleKeyIncoming = params.fontStyleKey;

    if (fontKeyIncoming) {
      cacheKey = fontKeyIncoming;
      fontKeyToMeasure = fontKeyIncoming;
      label = this.labelCache[cacheKey];
    } else if (fontKeyIncoming === '' && fontStyleKeyIncoming) {
      cacheKey = fontStyleKeyIncoming;
      label = this.labelCache[cacheKey];
      if (!label) {
        const fontKey = this.appConfig.get(fontStyleKeyIncoming);
        if (typeof fontKey === 'string') {
          fontKeyToMeasure = fontKey;
        }
      }
    } else {
      fontKeyToMeasure = 'Medium,36';
      cacheKey = fontKeyToMeasure;
      label = this.labelCache[cacheKey];
    }

    let shouldDetachAfterMeasure = false;
    if (!label) {
      const font = this.getFontWithKey(fontKeyToMeasure);
      if (!font) {
        return {
          width: 0,
          height: 0,
        }
      }
      label = this.holder.createChild('Label');
      label.font = font;
      shouldDetachAfterMeasure = !this.cacheLabel(cacheKey, label);
    }

    // Set up label with measurement params
    label.wrap = params.wrap;
    label.maxLines = params.maxLines;
    label.numLines = params.numLines;
    label.width = params.size[0];
    label.height = params.size[1];
    let textToMeasure = params.text;
    if (__ROKU__) {
      if (!params.skipRokuRtlShaping) {
        textToMeasure = shapeRokuRtlText(params.text, this.appConfig?.getReadingDirection?.());
      }
    }
    label.text = textToMeasure;
    label.lineSpacing = params.lineSpacing;
    label.monospacedDigits = params.monospacedDigits;

    const boundingRect = label.localBoundingRect();
    const result = { width: boundingRect.width, height: boundingRect.height };
    if (shouldDetachAfterMeasure) {
      this.detachMeasurementNode(label);
    }
    return result;
  }

  /**
   * Measures text using a cached `SimpleLabel`, matching {@link ISGNSimpleLabel} layout.
   */
  getSimpleTextSize(params: SimpleTextSizeParams): TextSize {
    let fontUri = params.fontUri || '';
    let fontSize = params.fontSize > 0 ? params.fontSize : 0;
    const fontKeyIncoming = params.fontKey ?? '';
    const fontStyleKeyIncoming = params.fontStyleKey ?? '';

    if (!fontUri && fontKeyIncoming) {
      const font = this.getFontWithKey(fontKeyIncoming);
      if (font) {
        fontUri = font.uri ?? '';
        fontSize = font.size ?? 0;
      }
    } else if (!fontUri && fontKeyIncoming === '' && fontStyleKeyIncoming) {
      const fontKey = this.appConfig.get(fontStyleKeyIncoming);
      if (typeof fontKey === 'string') {
        const font = this.getFontWithKey(fontKey);
        if (font) {
          fontUri = font.uri ?? '';
          fontSize = font.size ?? 0;
        }
      }
    }
    if (!fontUri) {
      const font = this.getFontWithKey('Medium,36');
      if (font) {
        fontUri = font.uri ?? '';
        fontSize = font.size ?? 0;
      }
    }
    if (!fontUri) {
      return { width: 0, height: 0 };
    }
    if (fontSize <= 0) {
      fontSize = 36;
    }

    const horizOrigin = params.horizOrigin ?? SGSimpleLabelHorizOrigin.Left;
    const vertOrigin = params.vertOrigin ?? SGSimpleLabelVertOrigin.Top;
    const cacheKey = `${fontUri},${fontSize},${horizOrigin},${vertOrigin}`;

    let label = this.simpleLabelCache[cacheKey];
    let shouldDetachAfterMeasure = false;
    if (!label) {
      label = this.holder.createChild('SimpleLabel') as ISGNSimpleLabel;
      label.fontUri = fontUri;
      label.fontSize = fontSize;
      shouldDetachAfterMeasure = !this.cacheSimpleLabel(cacheKey, label);
    }

    let simpleTextToMeasure = params.text;
    if (__ROKU__) {
      simpleTextToMeasure = shapeRokuRtlText(params.text, this.appConfig?.getReadingDirection?.());
    }
    label.text = simpleTextToMeasure;
    if (params.color !== undefined) {
      label.color = params.color;
    }
    label.horizOrigin = horizOrigin;
    label.vertOrigin = vertOrigin;
    label.width = params.size[0];
    label.height = params.size[1];

    const boundingRect = label.localBoundingRect();
    const result = { width: boundingRect.width, height: boundingRect.height };
    if (shouldDetachAfterMeasure) {
      this.detachMeasurementNode(label);
    }
    return result;
  }

  /**
   * Measures the size of text using a `SimpleLabel` renderer’s current fields.
   */
  getTextSizeBySimpleLabelRenderer(renderer: ISGNSimpleLabel): TextSize {
    if (!renderer.fontUri) {
      console.debug('No fontUri for SimpleLabel renderer');
      return { width: 0, height: 0 };
    }
    const fontSize = renderer.fontSize > 0 ? renderer.fontSize : 36;
    const cacheKey = `${renderer.fontUri},${fontSize},${renderer.horizOrigin},${renderer.vertOrigin}`;

    let label = this.simpleLabelCache[cacheKey];
    let shouldDetachAfterMeasure = false;
    if (!label) {
      label = this.holder.createChild('SimpleLabel') as ISGNSimpleLabel;
      label.fontUri = renderer.fontUri;
      label.fontSize = fontSize;
      shouldDetachAfterMeasure = !this.cacheSimpleLabel(cacheKey, label);
    }

    label.text = renderer.text;
    label.color = renderer.color;
    label.horizOrigin = renderer.horizOrigin;
    label.vertOrigin = renderer.vertOrigin;
    label.width = renderer.width ?? 0;
    label.height = renderer.height ?? 0;
    label.fontUri = renderer.fontUri;
    label.fontSize = fontSize;

    const boundingRect = label.localBoundingRect();
    const result = { width: boundingRect.width, height: boundingRect.height };
    if (shouldDetachAfterMeasure) {
      this.detachMeasurementNode(label);
    }
    return result;
  }

  /**
 * Measures the size of the given label using the specified renderer.
 * @param renderer - The renderer to use for text measurement.
 * @returns The measured width and height of the text.
 */
  getTextSizeByRenderer(renderer: ISGNLabel | ISGNSimpleLabel): TextSize {
    if (renderer.subtype() === 'SimpleLabel') {
      return this.getTextSizeBySimpleLabelRenderer(renderer as ISGNSimpleLabel);
    }

    let label: ISGNLabel;

    const rendererFont = (renderer as ISGNLabel).font as ISGNFont;
    if (!rendererFont) {
      console.debug('No font found for renderer');
      return {
        width: 0,
        height: 0,
      };
    }

    const cacheKey = `${rendererFont.uri}, ${rendererFont.size}`;

    label = this.labelCache[cacheKey];

    let shouldDetachAfterMeasure = false;
    if (!label) {
      label = this.holder.createChild('Label');
      if (label.font) {
        (label.font as ISGNFont).uri = rendererFont.uri;
        (label.font as ISGNFont).size = rendererFont.size;
      }
      shouldDetachAfterMeasure = !this.cacheLabel(cacheKey, label);
    }

    const r = renderer as ISGNLabel;
    // Set up label with measurement params
    label.wrap = r.wrap;
    label.maxLines = r.maxLines;
    label.numLines = r.numLines;
    label.width = r.width;
    label.height = r.height;
    label.text = r.text;
    label.lineSpacing = r.lineSpacing;
    label.monospacedDigits = r.monospacedDigits;

    const boundingRect = label.localBoundingRect();
    const result = { width: boundingRect.width, height: boundingRect.height };
    if (shouldDetachAfterMeasure) {
      this.detachMeasurementNode(label);
    }
    return result;
  }

  /**
   * Retrieves a font object using the specified key.
   * @param key - The font key to look up.
   * @returns The font object if found, otherwise undefined.
   */
  private getFontWithKey(key: string): ISGNFont | undefined {
    try {
      const font = this.fontManager.getFontWithKey(key);
      return font;
    } catch {
      return undefined;
    }
  }
}
