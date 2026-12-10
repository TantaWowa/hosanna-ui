// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { LabelViewStruct, Label } from '@hs-generated/hosanna-ui/views/primitives/Label-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { LabelState } from '@hs-generated/hosanna-ui/views/primitives/Label-generated-struct';
export { LabelViewStruct, Label }

import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { SGHorizontalAlignment, ISGNLabel, SGVerticalAlignment, ISGNFont } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IFontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { IDebugErrorFieldMap, DebugErrorFieldOwner } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import { IStyle } from '../lib/AppConfig';
import { MeasurementUtils } from '../../lib/MeasurementUtils';
import { IAudioGuideItem } from '../../hosanna-api';
import { needsRokuRtlTransform, shapeRokuRtlText, shapeRokuWrappedRtlText } from '../../lib/text/RokuRtlTextShaper';


/**
 * LabelView is a primitive view for displaying text labels with rich font, color, alignment, and ellipsis/wrapping options.
 *
 * @remarks
 * - Supports custom fonts and font styles via fontKey and fontStyleKey.
 * - Handles text measurement and layout.
 * - Integrates with the font manager for font resolution.
 * - Provides error handling for missing fonts.
 */
@view('Label')
export class LabelView<T extends LabelState = LabelState, R extends ISGNLabel = ISGNLabel> extends BaseView<T, R> {
  @state text = '';
  @state font?: ISGNFont | string;
  @state color = '#ffffff';
  /** The ellipsis character to use when text overflows. */
  @state ellipsisText = '\u2026';
  /** Whether to ellipsize on the boundary. */
  @state ellipsizeOnBoundary = false;
  /** The horizontal alignment of the label text. */
  @state horizontalAlignment = SGHorizontalAlignment.Left;
  /** The maximum number of lines to display. */
  @state maxLines = 0;
  /** The number of lines to use for the label. */
  @state numLines = 0;
  /** The vertical alignment of the label text. */
  @state verticalAlignment = SGVerticalAlignment.Top;
  /** Characters to use for word breaking. */
  @state wordBreakChars = '';
  /** Whether to wrap text. */
  @state wrap = false;
  /** Whether to display partial lines. */
  @state displayPartialLines = false;
  /** Whether to show a leading ellipsis. */
  @state leadingEllipsis = false;
  /** The spacing between lines. */
  @state lineSpacing = 12;
  /** Delimiter to use for truncation. */
  @state truncateOnDelimiter = '';
  /** The key for the font to use. */
  @state fontKey = '';
  /** The key for the font style to use. */
  @state fontStyleKey = '';
  /** Whether to use monospaced digits. monospacedDigits = true works only for system default fonts */
  @state monospacedDigits = false;
  /** Utility for measuring text size. */
  @inject({ eager: true }) private measurementUtils!: MeasurementUtils;

  /** The currently active font key or style. */
  private activeFontKey: IStyle = '';

  /** Font manager for resolving fonts. */
  @inject({ eager: true }) fontManager!: IFontManager;
  /** The currently active font object. */
  activeFont?: ISGNFont;
  /** Whether the label can receive focus. */
  canReceiveFocus = false;
  /** Whether this is a composite view. */
  compositeView = false

  /**
   * Creates the native renderer for this label view.
   * @returns The native label renderer instance.
   */
  protected override createRenderer(): R {
    return this.reserveRenderer('Label') as R;
  }

  override onWillReuse(): void {
    super.onWillReuse();
    this.activeFontKey = '';
    this.activeFont = undefined;
  }

  protected formatTextForRenderer(text: string): string {
    if (!__ROKU__) {
      return text;
    }
    if (!needsRokuRtlTransform(text)) {
      return text;
    }
    const readingDirection = this.appConfig?.getReadingDirection?.();
    if (this.wrap && this.width > 0 && this.measurementUtils) {
      return shapeRokuWrappedRtlText(
        text,
        this.width,
        (visualLine: string) => this.measurementUtils.getTextSize({
          text: visualLine,
          fontKey: this.fontKey,
          fontStyleKey: this.fontStyleKey,
          wrap: false,
          maxLines: 1,
          numLines: 1,
          size: [0, 0],
          lineSpacing: this.lineSpacing,
          monospacedDigits: this.monospacedDigits,
          skipRokuRtlShaping: true,
        }).width,
        readingDirection,
      );
    }
    return shapeRokuRtlText(text, readingDirection);
  }

  /**
   * Renders the label with the given state changes.
   * Handles alignment, font resolution, and passes changes to the base render method.
   * @param changes The state changes to apply.
   */
  override render(changes: Partial<T>): void {
    if (changes.horizontalAlignment) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (changes as any).horizAlign = changes.horizontalAlignment;
    }
    if (changes.verticalAlignment) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (changes as any).vertAlign = changes.verticalAlignment;
    }
    if (changes.fontStyleKey && changes.fontStyleKey !== this.activeFontKey) {
      this.activeFontKey = this.getStyle(changes.fontStyleKey);
      if (typeof this.activeFontKey === 'string') {
        this.activeFont = this.getFontWithKey(this.activeFontKey);
      }
    }
    if (changes.fontKey && changes.fontKey !== this.activeFontKey) {
      this.activeFont = this.getFontWithKey(changes.fontKey);
      this.activeFontKey = changes.fontKey;
    }
    if (this.activeFont) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (changes as any).font = this.
        activeFont;
    }
    if (__ROKU__) {
      const sourceText = typeof changes.text === 'string'
        ? changes.text
        : (this.wrap && (changes.width !== undefined || changes.wrap !== undefined) && needsRokuRtlTransform(this.text)
          ? this.text
          : undefined);
      if (sourceText !== undefined) {
        const shaped = this.formatTextForRenderer(sourceText);
        if (shaped !== changes.text) {
          super.render({ ...changes, text: shaped });
          return;
        }
      }
    }
    // console.info(' AA rendering label with ', changes);
    super.render(changes);
  }

  /**
   * Lays out the label at the specified position and size within its parent.
   * @param x The x-coordinate.
   * @param y The y-coordinate.
   * @param parentWidth The width of the parent container.
   * @param parentHeight The height of the parent container.
   */
  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number) {
    // console.info('layout', this.constructor.name, 'at', x, y, 'parent', parentWidth, parentHeight, 'size', this.width, this.height)
    this.calculatedX = x;
    this.calculatedY = y;

    if (this.renderer) {
      if (!this.activeAnimation?.ownsField(this, 'translation')) this.renderer.translation = [x, y];
      this._rendereredTranslation = [x, y];
      if (this.width && !this.activeAnimation?.ownsField(this, 'width')) {
        this.renderer.width = this.width;
      }
      if (this.height && !this.activeAnimation?.ownsField(this, 'height')) {
        this.renderer.height = this.height;
      }
    }
  }

  /**
   * Resolves a font object using the given key, with error handling.
   * @param key The font key to resolve.
   * @returns The resolved ISGNFont object, or undefined if not found.
   */
  protected getFontWithKey(key: string): ISGNFont | undefined {
    const errorField: IDebugErrorFieldMap = {
      [DebugErrorFieldOwner.Hosanna]: 'fontKey',
      [DebugErrorFieldOwner.SG]: 'font',
    };
    try {
      const font = this.fontManager.getFontWithKey(key);
      if (!font) {
        this.registerControlWithKnownError('Font not found!', errorField);
      } else {
        this.clearErrorByErrorField(errorField);
      }
      return font;
    } catch (e) {
      console.info('Error in font determination', e);
      this.registerControlWithErrorMessage('Unknown error in font determination', errorField);
      return undefined;
    }
  }

  /**
   * Measures the size of the label based on its text, font, and wrapping options.
   * Sets the calculatedWidth and calculatedHeight properties.
   */
  override measure() {

    //override this
    let w = this.width;
    let h = this.height;
    if (w === 0 || h === 0) {
      const size = this.measurementUtils.getTextSize({
        text: this.text,
        fontKey: this.fontKey,
        fontStyleKey: this.fontStyleKey,
        wrap: this.wrap,
        maxLines: this.maxLines,
        numLines: this.numLines,
        size: [w, h],
        lineSpacing: this.lineSpacing,
        monospacedDigits: this.monospacedDigits
      });
      if (w === 0) {
        w = size.width;
      }

      if (h === 0) {
        h = size.height;
      }
    }
    this.calculatedWidth = w;
    this.calculatedHeight = h;
    this.isLayoutDirty = false;
  }

  override getAudioGuideItem(): IAudioGuideItem {
    return this.configureAudioGuideItem(this.audioGuideItem || this.text);
  }
}
