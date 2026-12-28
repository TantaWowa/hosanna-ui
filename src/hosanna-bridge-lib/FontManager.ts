import { ISGNFont, ISGNLabel, FontLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { safeParseInt } from '@hs-src/hosanna-ui/views/lib/utils';
import type { ThemeFontValue } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import type { IFontCacheBounds } from '@hs-src/hosanna-ui/hosanna-api';

export const DEFAULT_FONT_CACHE_MAX_ENTRIES = 64;

function normalizeFontCacheBound(value: number | undefined, fallback: number): number {
  if (value === undefined || typeof value !== 'number' || value !== value) {
    return fallback;
  }
  const floored = Math.floor(value);
  return floored < 0 ? 0 : floored;
}

/** `[fontUri, fontSize]` for Roku {@link ISGNSimpleLabel} (`fontUri` / `fontSize`). */
export type SimpleLabelFontInfo = readonly [fontUri: string, fontSize: number];

export interface IFontManager {
  /**
   * Retrieves a font based on the provided key.
   * The key can be a font name, a size, or both separated by a comma.
   * If the size is missing, the font name must be one of the system fonts.
   * If the font name is missing, it will use the system default font.
   *
   * @param key - The key representing the font name and/or size.
   * @returns The font object if found, otherwise undefined.
   */
  getFontWithKey(key: string): ISGNFont | undefined;

  /**
   * Resolves a font key to `fontUri` and `fontSize` for {@link ISGNSimpleLabel}.
   * Uses the same key rules as {@link getFontWithKey}. If the resolved font has no
   * positive size (e.g. system font with implicit size), size defaults to `36`.
   *
   * @param key - Font key (`uri,size`, system name, etc.).
   * @returns `[fontUri, fontSize]`, or `undefined` if the key does not resolve to a font with a usable URI.
   */
  getSimpleLabelFontInfoWithKey(key: string): SimpleLabelFontInfo | undefined;

  /**
   * Subscribes to font load events.
   * @param callback - Function called when a font load completes (success or failure).
   */
  onFontLoad?(callback: (fontUrl: string, success: boolean) => void): void;

  /**
   * Removes a font load listener.
   * @param callback - The callback function to remove.
   */
  removeFontLoadListener?(callback: (fontUrl: string, success: boolean) => void): void;

  /**
   * Gets the load status of a font.
   * @param fontUrl - The URL of the font to check.
   * @returns The load status of the font.
   */
  getFontStatus?(fontUrl: string): FontLoadStatus;

  setBounds?(bounds: IFontCacheBounds): void;
  getBounds?(): { maxEntries: number };
  trim?(maxEntries?: number): number;
  clear?(): number;
  invalidate?(key?: string): number;
  setLocalFontAvailable?(path: string, available: boolean): void;
  clearLocalFontAvailability?(prefix?: string): void;
}

/**
 * Manages font caching and retrieval for the application.
 *
 * @class FontManager
 * @private
 * @property {Object.<string, ISGNFont>} cachedFonts - A cache of fonts keyed by font name and size.
 *
 * @method constructor
 * Initializes a new instance of the FontManager class.
 *
 * @method getFontWithKey
 * Retrieves a font based on the provided key. The key can be a font name, a size, or both separated by a comma.
 * If the size is missing, the font name must be one of the system fonts.
 * If the font name is missing, it will use the system default font.
 *
 * @param {string} key - The key representing the font name and/or size.
 * @returns {ISGNFont | undefined} - The font object if found, otherwise undefined.
 *
 * @method private getFont
 * Retrieves a font based on the provided name and size. If the font is not cached, it will be created and cached.
 *
 * @param {string} name - The name of the font.
 * @param {number} size - The size of the font.
 * @returns {ISGNFont | undefined} - The font object if found or created, otherwise undefined.
 *
 * @throws {Error} - Throws an error if the font is not registered.
 */
export class FontManager implements IFontManager {
  /**
   * A cache of fonts keyed by font name and size.
   */
  private cachedFonts: { [key: string]: ISGNFont } = {};
  private cachedFontKeys: string[] = [];
  private maxCachedFonts = DEFAULT_FONT_CACHE_MAX_ENTRIES;
  private localFontAvailability: Record<string, boolean> = {};

  /**
   * A label node used for retrieving system fonts.
   */
  private fontLabel = CreateObject<ISGNLabel>('roSGNode', 'Label');

  /**
   * Callbacks for font load events.
   */
  private fontLoadCallbacks: ((fontUrl: string, success: boolean) => void)[] = [];

  /**
   * Reference to WebFontService.getFontStatus for web platform.
   * This delegates to the authoritative source of font status.
   */
  private webGetFontStatus?: (fontUrl: string) => FontLoadStatus;

  /**
   * Initializes a new instance of the `FontManager` class.
   */
  constructor() {
    this.initializeWebFontMonitoring();
  }

  /**
   * Initializes font monitoring for web platform.
   */
  private initializeWebFontMonitoring(): void {
    const platform = AppUtils.getPlatform();
    if (platform !== PlatformType.Web) {
      return;
    }
    console.debug('Initializing web font monitoring');
    if (typeof window !== 'undefined' && 'document' in window) {
      type FontMonitor = Required<Pick<IFontManager, 'onFontLoad' | 'getFontStatus'>>;
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore - WebFontService only exists for web platform, Roku tsconfig excludes it
      import('@hs-src/hosanna-bridge-targets/web/lib/WebFontService').then(({ onFontLoad, getFontStatus }: FontMonitor) => {
        // Store reference to WebFontService.getFontStatus for delegation
        this.webGetFontStatus = getFontStatus;

        onFontLoad((fontUrl: string, success: boolean) => {
          this.fontLoadCallbacks.forEach(callback => callback(fontUrl, success));
        });
      }).catch(() => {
        console.error('Failed to import WebFontService, skipping font monitoring');
      });
    }
  }

  /**
   * Retrieves a font based on the provided key.
   * The key can be a font name, a size, or both separated by a comma.
   * If the size is missing, the font name must be one of the system fonts.
   * If the font name is missing, it will use the system default font.
   *
   * @param key - The key representing the font name and/or size.
   * @returns The font object if found, otherwise undefined.
   */
  setBounds(bounds: IFontCacheBounds): void {
    if (bounds.maxEntries !== undefined) {
      this.maxCachedFonts = normalizeFontCacheBound(bounds.maxEntries, DEFAULT_FONT_CACHE_MAX_ENTRIES);
    }
    if (this.cachedFontKeys.length > this.maxCachedFonts) {
      this.trim(this.maxCachedFonts);
    }
  }

  getBounds(): { maxEntries: number } {
    return { maxEntries: this.maxCachedFonts };
  }

  trim(maxEntries?: number): number {
    const currentCount = this.cachedFontKeys.length;
    if (currentCount === 0) {
      return 0;
    }
    const target = maxEntries === undefined ? Math.floor(currentCount / 2) : normalizeFontCacheBound(maxEntries, 0);
    if (currentCount <= target) {
      return 0;
    }
    const evictCount = currentCount - target;
    for (let i = 0; i < evictCount; i++) {
      const evictedKey = this.cachedFontKeys[i];
      delete this.cachedFonts[evictedKey];
    }
    this.cachedFontKeys.splice(0, evictCount);
    return evictCount;
  }

  clear(): number {
    const evicted = this.cachedFontKeys.length;
    this.cachedFonts = {};
    this.cachedFontKeys = [];
    return evicted;
  }

  /**
   * Invalidates cached Font nodes matching `key` (theme key, resolved font key, or font URI),
   * or clears the entire font cache when `key` is omitted.
   */
  invalidate(key?: string): number {
    if (!key || key.trim() === '') {
      return this.clear();
    }
    const trimmed = key.trim();
    const bareKey = trimmed.startsWith('~') ? trimmed.slice(1) : trimmed;
    const tildeKey = trimmed.startsWith('~') ? trimmed : `~${trimmed}`;
    const resolution = this.resolveThemeFontKey(trimmed);
    const resolvedFont = this.cachedFonts[resolution.fontKey] ?? this.cachedFonts[resolution.cacheKey];
    const remainingKeys: string[] = [];
    let evicted = 0;

    for (let i = 0; i < this.cachedFontKeys.length; i++) {
      const cachedKey = this.cachedFontKeys[i];
      const cachedFont = this.cachedFonts[cachedKey];
      let matches =
        cachedKey === trimmed ||
        cachedKey === bareKey ||
        cachedKey === tildeKey;
      if (!matches && resolution.fontKey !== '' && cachedKey === resolution.fontKey) {
        matches = true;
      }
      if (!matches && resolution.cacheKey !== '' && cachedKey === resolution.cacheKey) {
        matches = true;
      }
      if (!matches && resolvedFont !== undefined && cachedFont.isSameNode(resolvedFont)) {
        matches = true;
      }
      if (!matches && cachedFont.uri) {
        if (cachedFont.uri === trimmed || resolution.fontKey === `${cachedFont.uri},${cachedFont.size}`) {
          matches = true;
        }
      }
      if (matches) {
        delete this.cachedFonts[cachedKey];
        evicted++;
      } else {
        remainingKeys.push(cachedKey);
      }
    }

    this.cachedFontKeys = remainingKeys;
    return evicted;
  }

  private setCachedFontEntry(key: string, font: ISGNFont): void {
    if (this.maxCachedFonts <= 0) {
      return;
    }
    const alreadyCached = this.cachedFonts[key] !== undefined;
    this.cachedFonts[key] = font;
    if (alreadyCached) {
      this.touchCachedFontKey(key);
      return;
    }
    this.cachedFontKeys.push(key);
    if (this.cachedFontKeys.length > this.maxCachedFonts) {
      this.trim(this.maxCachedFonts);
    }
  }

  private touchCachedFontKey(key: string): void {
    const count = this.cachedFontKeys.length;
    if (count > 0 && this.cachedFontKeys[count - 1] === key) {
      return;
    }
    const existingIndex = this.cachedFontKeys.indexOf(key);
    if (existingIndex !== -1) {
      this.cachedFontKeys.splice(existingIndex, 1);
      this.cachedFontKeys.push(key);
    }
  }

  getFontWithKey(key: string): ISGNFont | undefined {
    const rawKey = key;
    const resolution = this.resolveThemeFontKey(key);
    key = resolution.fontKey;

    if (this.cachedFonts[resolution.cacheKey]) {
      this.touchCachedFontKey(resolution.cacheKey);
      return this.cachedFonts[resolution.cacheKey];
    }
    if (this.cachedFonts[key]) {
      this.touchCachedFontKey(key);
      return this.cachedFonts[key];
    }

    const parts = key.split(',');
    if (parts.length === 2) {
      console.debug(`Getting font with name: ${parts[0]} and size: ${parts[1]}`);
      return this.cacheResolvedFont(rawKey, resolution.cacheKey, key, this.getFont(parts[0], safeParseInt(parts[1])));
    } else {
      console.debug(`Getting font with name: ${parts[0]}`);
      return this.cacheResolvedFont(rawKey, resolution.cacheKey, key, this.getFont(parts[0], -1));
    }
  }

  private resolveThemeFontKey(key: string): { fontKey: string; cacheKey: string } {
    if (!key) {
      return { fontKey: key, cacheKey: key };
    }
    const styleKey = key.startsWith('~') ? key.slice(1) : key;
    if (!styleKey.startsWith('theme.fonts.')) {
      return { fontKey: key, cacheKey: key };
    }
    try {
      const appConfig = AppUtils.resolve<{ get<T>(key: string): T }>('appConfig', false);
      const resolved = appConfig?.get<ThemeFontValue>(styleKey);
      if (typeof resolved === 'string' && resolved.trim() !== '') {
        return { fontKey: resolved, cacheKey: resolved };
      }
      if (resolved && typeof resolved === 'object'
        && typeof resolved.uri === 'string' && resolved.uri.trim() !== ''
        && typeof resolved.size === 'number' && resolved.size > 0) {
        return {
          fontKey: `${resolved.uri},${resolved.size}`,
          cacheKey: `object:${resolved.uri}|${resolved.size}|${resolved.delivery ?? 'embedded'}`,
        };
      }
      return { fontKey: '', cacheKey: '' };
    } catch {
      return { fontKey: '', cacheKey: '' };
    }
  }

  private cacheResolvedFont(rawKey: string, cacheKey: string, resolvedKey: string, font: ISGNFont | undefined): ISGNFont | undefined {
    if (font) {
      this.setCachedFontEntry(cacheKey, font);
    }
    if (font && rawKey !== resolvedKey) {
      this.setCachedFontEntry(rawKey, font);
    }
    return font;
  }

  /**
   * Default point size when {@link getFontWithKey} yields a font without an explicit positive size
   * (matches {@link MeasurementUtils.getSimpleTextSize} fallback).
   */
  private static readonly _simpleLabelDefaultFontSize = 36;

  getSimpleLabelFontInfoWithKey(key: string): SimpleLabelFontInfo | undefined {
    const font = this.getFontWithKey(key);
    if (!font) {
      return undefined;
    }
    const fontUri = font.uri ?? '';
    if (fontUri === '') {
      return undefined;
    }
    let fontSize = font.size ?? 0;
    if (fontSize <= 0) {
      fontSize = FontManager._simpleLabelDefaultFontSize;
    }
    return [fontUri, fontSize];
  }

  setLocalFontAvailable(path: string, available: boolean): void {
    const trimmed = path ? path.trim() : '';
    if (!trimmed || !/^(?:cachefs|tmp):/i.test(trimmed)) {
      return;
    }
    this.localFontAvailability[trimmed] = available;
    if (!available) {
      this.invalidate(trimmed);
    }
  }

  clearLocalFontAvailability(prefix?: string): void {
    const trimmed = prefix ? prefix.trim() : '';
    if (!trimmed) {
      this.localFontAvailability = {};
      return;
    }
    const normalized = trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
    const slashPrefix = `${normalized}/`;
    const keys = Object.keys(this.localFontAvailability);
    for (let index = 0; index < keys.length; index++) {
      const key = keys[index];
      if (key === normalized || key.startsWith(slashPrefix)) {
        delete this.localFontAvailability[key];
        this.invalidate(key);
      }
    }
  }

  /**
   * Retrieves a font based on the provided name and size.
   * If the font is not cached, it will be created and cached.
   *
   * @param nameOrPath - The name or path of the font.
   * @param size - The size of the font.
   * @returns The font object if found or created, otherwise undefined.
   */
  private getFont(nameOrPath: string, size?: number): ISGNFont | undefined {
    const trimmed = nameOrPath ? nameOrPath.trim() : '';
    if (trimmed === '') return undefined;

    if (__ROKU__) {
      if (/^https?:\/\//i.test(trimmed)) {
        console.warn(`[FontManager] Refusing remote HTTP(S) font URI on Roku before cachefs download: ${trimmed}`);
        return undefined;
      }
      if (/^(?:cachefs|tmp):/i.test(trimmed) && this.localFontAvailability[trimmed] === false) {
        console.warn(`[FontManager] Refusing unavailable local font URI on Roku: ${trimmed}`);
        return undefined;
      }
    }

    const key = `${trimmed},${size}`;
    let font = this.cachedFonts[key];
    if (font) {
      this.touchCachedFontKey(key);
    }
    if (!font) {
      console.info(`Font is not cached, creating font with name: ${trimmed} and size: ${size}`);
      font = CreateObject<ISGNFont>('roSGNode', 'Font');

      if (trimmed.includes(':')) {
        font.uri = trimmed;
      } else if (trimmed.includes('.ttf') || trimmed.includes('.otf')) {
        font.uri = trimmed;
      } else {
        this.fontLabel.font = `font:${trimmed}SystemFont`;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        font = this.fontLabel.font as any as ISGNFont;
      }

      if (font) {
        if (size !== -1) {
          font.size = size;
        }
        this.setCachedFontEntry(key, font);
      }
    }
    return font;
  }

  /**
   * Subscribes to font load events.
   * @param callback - Function called when a font load completes.
   */
  onFontLoad(callback: (fontUrl: string, success: boolean) => void): void {
    this.fontLoadCallbacks.push(callback);
  }

  /**
   * Removes a font load listener.
   * @param callback - The callback function to remove.
   */
  removeFontLoadListener(callback: (fontUrl: string, success: boolean) => void): void {
    const index = this.fontLoadCallbacks.indexOf(callback);
    if (index > -1) {
      this.fontLoadCallbacks.splice(index, 1);
    }
  }

  /**
   * Gets the load status of a font.
   * On web platform, delegates to WebFontService which is the authoritative source.
   * On other platforms (Roku), returns NotRegistered as fonts are handled differently.
   * @param fontUrl - The URL of the font.
   * @returns The load status of the font.
   */
  getFontStatus(fontUrl: string): FontLoadStatus {
    if (this.webGetFontStatus) {
      return this.webGetFontStatus(fontUrl);
    }

    return FontLoadStatus.NotRegistered;
  }
}
