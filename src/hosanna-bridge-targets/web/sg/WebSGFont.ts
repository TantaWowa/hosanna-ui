import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { ISGNFont } from '../../common/sg-api';
import {
  registerFont,
  SystemDefaultBoldFontUri,
  SystemDefaultRegularFontUri,
} from '../lib/WebFontService';
import { WebSGNode } from './WebSGNode';

export const defaultSystemFontSize = 34;
export const defaultSystemFontsProps: Record<
  string,
  { size: number; uri: string }
> = {
  'font:LargeSystemFont': { size: 45, uri: SystemDefaultRegularFontUri },
  'font:MediumSystemFont': { size: 36, uri: SystemDefaultRegularFontUri },
  'font:SmallSystemFont': { size: 33, uri: SystemDefaultRegularFontUri },
  'font:SmallestSystemFont': { size: 27, uri: SystemDefaultRegularFontUri },
  'font:LargeBoldSystemFont': { size: 45, uri: SystemDefaultBoldFontUri },
  'font:MediumBoldSystemFont': { size: 36, uri: SystemDefaultBoldFontUri },
  'font:SmallBoldSystemFont': { size: 33, uri: SystemDefaultBoldFontUri },
  'font:SmallestBoldSystemFont': { size: 27, uri: SystemDefaultBoldFontUri },
};
export class WebSGFont extends WebSGNode implements ISGNFont {
  @sgField size: number = 1;
  @sgField uri?: string = '';
  @sgField fallbackGlyph?: string = '';

  private _onChangeCallbacks = new Set<() => void>();
  private _propertiesWrapped = false; // Track if properties have been wrapped to avoid re-wrapping

  override get _subType(): string {
    return 'Font';
  }

  toFontString(): string {
    return `${this.size}px '${normalizePkgUri(this.uri)}'`;
  }

  /**
   * Adds a callback to be invoked when font properties (size or uri) change.
   * This allows parent labels to re-render when font properties are modified directly.
   * Multiple callbacks can be registered (e.g., when multiple labels share the same font).
   * Properties are lazily wrapped on first callback registration to avoid overhead for fonts that never have callbacks.
   * @returns A function that can be called to remove this specific callback.
   */
  addOnChangeCallback(callback: () => void): () => void {
    this._onChangeCallbacks.add(callback);
    // Lazy initialization: only wrap properties when first callback is registered
    if (!this._propertiesWrapped) {
      this._wrapPropertySetter('size');
      this._wrapPropertySetter('uri');
      this._propertiesWrapped = true;
    }
    // Return a function to remove this specific callback
    return () => {
      this._onChangeCallbacks.delete(callback);
    };
  }

  /**
   * Removes a specific onChange callback.
   * This should be called when a label no longer uses this font to prevent memory leaks.
   */
  removeOnChangeCallback(callback: () => void): void {
    this._onChangeCallbacks.delete(callback);
  }

  constructor() {
    super();
  }

  /**
   * Wraps a property setter to call the onChange callback after the @sgField setter executes.
   * This creates an instance property that shadows the prototype property to intercept setter calls on this specific instance.
   */
  private _wrapPropertySetter(propertyName: 'size' | 'uri'): void {
    // Get descriptor from class prototype (where @sgField creates it)
    const prototype = WebSGFont.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, propertyName);

    if (!descriptor || !descriptor.set) {
      // Property not found - this shouldn't happen with @sgField, but handle gracefully
      return;
    }

    // Check if property is already wrapped on this instance to avoid redundant re-wrapping
    const existingDescriptor = Object.getOwnPropertyDescriptor(this, propertyName);
    if (existingDescriptor && existingDescriptor.set) {
      // Property already wrapped - no need to wrap again
      // The existing wrapper already calls all callbacks in _onChangeCallbacks
      return;
    }

    const originalGetter = descriptor.get;
    const originalSetter = descriptor.set;

    // Create an instance property that shadows the prototype property to wrap the setter
    Object.defineProperty(this, propertyName, {
      get: originalGetter ? function (this: WebSGFont) {
        return originalGetter!.call(this);
      } : undefined,
      set: function (this: WebSGFont, value: number | string | undefined) {
        // Call the original @sgField setter
        originalSetter!.call(this, value);
        // Then call all registered onChange callbacks
        this._onChangeCallbacks.forEach(callback => {
          callback();
        });
      },
      enumerable: descriptor.enumerable ?? true,
      configurable: true,
    });
  }

  render(): void { }
  mount(): void { }
  unmount(): void { }

  showDebugBounds(show: boolean): void { }
}

export function getResolvableFont(
  font: ISGNFont | string | undefined
): WebSGFont {
  if (typeof font === 'string') {
    return getSystemFont(font);
  } else if (font === undefined) {
    return getDefaultSystemFont();
  } else if (font instanceof WebSGFont) {
    if (font.uri) registerFont(font.uri, font.uri);
    return font.uri ? font : createFont(font.size, SystemDefaultRegularFontUri);
  }
  return getDefaultSystemFont();
}

function getSystemFont(fontAsString: string): WebSGFont {
  const defaultSystemFontProps = defaultSystemFontsProps[fontAsString];
  if (defaultSystemFontProps) {
    return createFont(defaultSystemFontProps.size, defaultSystemFontProps.uri);
  }
  console.error(`System font error ${fontAsString}: not found`);
  return getDefaultSystemFont();
}

function getDefaultSystemFont(): WebSGFont {
  return createFont(defaultSystemFontSize, SystemDefaultRegularFontUri);
}

function createFont(size: number, fontUrl: string): WebSGFont {
  const font = new WebSGFont(); // Use the new keyword to create an instance of WebSGFont
  font.size = size;
  font.uri = fontUrl;
  return font;
}
