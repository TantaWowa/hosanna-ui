import { IFontService } from '@hs-src/hosanna-bridge-lib/IFontService';
import { FontLoadStatus } from '../../common/sg-api';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';

// Mocking the default system font uris, unable to ascertain the actual values
export const SystemDefaultRegularFontUri = 'pkg:/assets/fonts-web/NotoSans_Condensed-Regular.ttf';
export const SystemDefaultBoldFontUri = 'pkg:/assets/fonts-web/NotoSans_Condensed-Bold.ttf';
export const SystemDefaultRegularFontName = SystemDefaultRegularFontUri;
export const SystemDefaultBoldFontName = SystemDefaultBoldFontUri;

/** Font URIs used by app config (pkg:/) - explicitly registered so they resolve correctly */
const APP_CONFIG_FONT_URIS = [
  'pkg:/assets/fonts/Roboto-Bold.ttf',
  'pkg:/assets/fonts/Roboto-Regular.ttf',
];

export class WebFontService implements IFontService {
  async registerDefaultFont(fontName: string, fontUrl: string): Promise<void> {
    return registerFont(fontName, fontUrl);
  }

  async registerOtherFonts(): Promise<void[]> {
    const fontFiles = import.meta.glob('/assets/fonts/*.{ttf,otf}', { as: 'url' });
    const promises: Promise<void>[] = [];
    for (const [, loader] of Object.entries(fontFiles)) {
      const fontUrl = await loader();
      promises.push(registerFont(fontUrl, fontUrl));
    }
    return Promise.all(promises);
  }

  /**
   * Registers fonts referenced by app config (e.g. theme.fonts, style keys).
   *
   * App config uses font keys like `roboto-bold-54` that point to `pkg:/assets/fonts/...` URIs.
   * This method registers those fonts under their pkg:/ URI so config lookups resolve correctly.
   * Uses Vite's `import.meta.glob` to resolve font files at build time; fonts must live in
   * `assets/fonts/` at project root. Only fonts listed in `APP_CONFIG_FONT_URIS` are registered.
   *
   * @returns Promises that resolve when each font is loaded
   */
  async registerAppConfigFonts(): Promise<void[]> {
    const fontUrlMap = import.meta.glob('/assets/fonts/*.{ttf,otf}', { as: 'url' });
    const promises: Promise<void>[] = [];
    for (const pkgUri of APP_CONFIG_FONT_URIS) {
      const fileName = pkgUri.replace('pkg:/assets/fonts/', '');
      const match = Object.keys(fontUrlMap).find((k) => k.includes(fileName));
      if (match) {
        const loader = fontUrlMap[match];
        const fontUrl = await (loader as () => Promise<string>)();
        promises.push(registerFont(pkgUri, fontUrl));
      }
    }
    return Promise.all(promises);
  }

  async loadAllFonts(): Promise<void> {
    await Promise.all([
      this.registerDefaultFont(SystemDefaultRegularFontUri, SystemDefaultRegularFontUri),
      this.registerDefaultFont(SystemDefaultBoldFontUri, SystemDefaultBoldFontUri),
      this.registerAppConfigFonts(),
      ...(await this.registerOtherFonts()),
    ]);
  }
}


/**
 * Subscribes to font load events.
 * Type for font load callback functions.
 * @param fontUrl - The URL of the font that was loaded.
 * @param success - Whether the font loaded successfully.
 */
type FontLoadCallback = (fontUrl: string, success: boolean) => void;

/**
 * Set of registered fonts.
 */
const registeredFonts = new Set<string>();
const pendingFonts = new Map<string, { promise: Promise<void>; ready: Set<() => void> }>();

// Unlike the long-lived error reporter, layout only waits for a specific
// in-flight face. The subscription ends on settlement, reassignment or unmount.
export function onPendingFont(fontName: string, callback: () => void): (() => void) | undefined {
  const load = pendingFonts.get(normalizePkgUri(fontName));
  if (!load) return;
  load.ready.add(callback);
  return () => load.ready.delete(callback);
}

/**
 * Set of failed fonts.
 */
const failedFonts = new Set<string>();
const fontLoadCallbacks: FontLoadCallback[] = [];

export function onFontLoad(callback: FontLoadCallback): void {
  fontLoadCallbacks.push(callback);
}

export function removeFontLoadListener(callback: FontLoadCallback): void {
  const index = fontLoadCallbacks.indexOf(callback);
  if (index > -1) {
    fontLoadCallbacks.splice(index, 1);
  }
}

/**
 * Registers a font.
 * @param fontName - The name of the font.
 * @param fontUrl - The URL of the font.
 * @returns A promise that resolves when the font is registered.
 */
export function registerFont(fontName: string, fontUrl: string): Promise<void> {
  const normalizedFontName = normalizePkgUri(fontName);
  if (registeredFonts.has(normalizedFontName)) {
    return Promise.resolve();
  }

  const pending = pendingFonts.get(normalizedFontName);
  if (pending) return pending.promise;

  const normalizedFontUrl = normalizePkgUri(fontUrl);
  // Keep the public system-font identity while loading its bytes from the SDK.
  // Vite serves these relative assets in development and emits them for production.
  let assetUrl = normalizedFontUrl;
  if (normalizedFontUrl === normalizePkgUri(SystemDefaultRegularFontUri)) {
    assetUrl = new URL('../assets/fonts/NotoSans_Condensed-Regular.ttf', import.meta.url).href;
  } else if (normalizedFontUrl === normalizePkgUri(SystemDefaultBoldFontUri)) {
    assetUrl = new URL('../assets/fonts/NotoSans_Condensed-Bold.ttf', import.meta.url).href;
  }
  const fontFace = new FontFace(normalizedFontName, `url(${assetUrl})`);
  const ready = new Set<() => void>();
  const promise = fontFace
    .load()
    .then((loadedFontFace) => {
      document.fonts.add(loadedFontFace);
      registeredFonts.add(normalizedFontName);
      failedFonts.delete(normalizedFontUrl);
      failedFonts.delete(normalizedFontName);
      return true;
    })
    .catch((error) => {
      console.error(`Failed to load font ${normalizedFontName}:`, error);
      failedFonts.add(normalizedFontUrl);
      return false;
    })
    .then(success => {
      pendingFonts.delete(normalizedFontName);
      try {
        fontLoadCallbacks.slice().forEach(callback => callback(normalizedFontUrl, success));
        if (success) ready.forEach(callback => callback());
      } finally {
        ready.clear();
      }
    });
  pendingFonts.set(normalizedFontName, { promise, ready });
  return promise;
}

export function isFontRegistered(fontUrl: string): boolean {
  return registeredFonts.has(normalizePkgUri(fontUrl));
}

/**
 * Gets the load status of a font.
 * @param fontUrl - The URL of the font to check.
 * @returns The load status of the font.
 */
export function getFontStatus(fontUrl: string): FontLoadStatus {
  const normalizedUrl = normalizePkgUri(fontUrl);
  if (failedFonts.has(normalizedUrl)) {
    return FontLoadStatus.FailedToLoad;
  }
  if (registeredFonts.has(normalizedUrl)) {
    return FontLoadStatus.Ready;
  }
  return FontLoadStatus.NotRegistered;
}

// Keep old function as alias for backward compatibility
export function isFontFailed(fontUrl: string): boolean {
  return getFontStatus(fontUrl) === FontLoadStatus.FailedToLoad;
}

// Export internal state for testing purposes
export const __test__ = {
  registeredFonts,
  failedFonts,
  fontLoadCallbacks,
};
