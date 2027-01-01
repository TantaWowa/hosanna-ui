import { sgField, sgFieldReadOnly } from '@hs-src/hosanna-bridge-lib/decorators';
import { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNLabel, SGHorizontalAlignment, SGVerticalAlignment, ISGNFont, FontLoadStatus, ISGROSGNode } from '../../common/sg-api';
import { DebugErrorFieldOwner } from '../../common/debug/debug-utils-api';
import { WebSGGroup } from './WebSGGroup';
import { getResolvableFont, WebSGFont } from './WebSGFont';
import { SystemDefaultBoldFontUri, SystemDefaultRegularFontUri, onFontLoad, getFontStatus } from '../lib/WebFontService';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';

export class WebSGLabel extends WebSGGroup implements ISGNLabel {
  @sgField color = '#ffffff';
  @sgField ellipsisText = '\u2026';
  @sgField ellipsizeOnBoundary = false;
  @sgField height = 0;
  @sgField horizAlign = SGHorizontalAlignment.Left;
  @sgFieldReadOnly isTextEllipsized = false;
  @sgField maxLines = 0;
  @sgField numLines = 0;
  @sgField text = '';
  @sgField vertAlign = SGVerticalAlignment.Top;
  @sgField width = 0;
  @sgField wordBreakChars = '';
  @sgField wrap = false;
  @sgField displayPartialLines = false;
  @sgField leadingEllipsis = false;
  @sgField lineSpacing = 12;
  @sgField truncateOnDelimiter = '';
  @sgField monospacedDigits = false; // monospacedDigits = true works only for system default fonts

  @sgField
  get font(): ISGNFont | string | undefined {
    return this._font;
  }

  set font(newVal: ISGNFont | string | undefined) {
    // Remove the callback from the previous font to avoid memory leaks
    // This only removes THIS label's callback, not callbacks from other labels sharing the font
    if (this._fontChangeCallbackRemover) {
      this._fontChangeCallbackRemover();
      this._fontChangeCallbackRemover = undefined;
    }

    if (typeof newVal === 'string') {
      this._font = getResolvableFont(newVal);
    } else {
      this._font = newVal as unknown as ISGNFont;
    }

    // Register callback on the new font to trigger re-render when font properties change
    // Multiple labels can share the same font, so we add (not replace) the callback
    if (this._font instanceof WebSGFont) {
      this._fontChangeCallbackRemover = this._font.addOnChangeCallback(() => {
        // Only call render if div exists to prevent early mount during construction
        // This matches the guard in the font setter itself (line 58)
        if (this.render && this.div) {
          this.render();
        }
      });
    }

    const usesRenderBarrier = this.constructor === WebSGLabel;
    if (usesRenderBarrier) {
      this.hasPendingFullRender = true;
    }

    // Invalidate layout
    this['nodeFieldObserverManager']?.notifyChange('font', newVal);
    if (this.render && this.div) {
      if (usesRenderBarrier) {
        this.flushPendingFullRender();
      } else {
        this.render();
      }
    } else if (usesRenderBarrier) {
      this.hasPendingFullRender = false;
    }
  }

  protected _font: ISGNFont = getResolvableFont(undefined);
  private _fontChangeCallbackRemover?: () => void; // Function to remove the font change callback
  private _fullNumLines: number = 1; // real numLines for the text, not equal to visible number of lines
  private _lineHeight: number = this._font.size!;
  private _height: number | undefined = undefined; //calculated height of the label (equal to undefined if height = 0)
  private _text: string = ''; // text content of the label (modified by wordBreakChars if any)
  private _letterSpacing: string = 'normal'; // letter spacing of the label
  private _fontLoadListenerSetup = false; // whether font load listener has been set up
  private _lastFontUri: string | undefined = undefined; // track font URI for error handling
  private hasPendingFullRender = false;

  get numWrappedLines(): number {
    return this.text && this.wrap ? this._fullNumLines : 0;
  }

  override get _subType(): string {
    return 'Label';
  }

  constructor() {
    super();
    this.font = new WebSGFont();
    this.font.size = 34;
  }

  override mount(): void {
    const createsVisualBacking = !this.div;
    super.mount();
    if (createsVisualBacking && this.constructor === WebSGLabel) {
      this.hasPendingFullRender = true;
    }
  }

  /**
   * Apply transform-only geometry before observers and mark full label work so
   * a synchronous bounds read can flush it. Label subtypes retain their
   * existing full-render behavior until they are audited independently.
   */
  protected override prepareRenderAfterFieldChange(fieldName?: string): void {
    if (this.constructor !== WebSGLabel) {
      super.prepareRenderAfterFieldChange(fieldName);
      return;
    }

    if (!this.div) {
      this.hasPendingFullRender = true;
      return;
    }

    switch (fieldName) {
      case 'color':
      case 'opacity':
      case 'visible':
        return;
      case 'translation':
        this.setPosition();
        return;
      case 'rotation':
      case 'scale':
        this.setRotationAndScale();
        return;
      case 'scaleRotateCenter':
        this.setScaleRotateCenter();
        return;
      default:
        this.hasPendingFullRender = true;
    }
  }

  /**
   * Paint-only and already-applied transform fields do not invalidate text
   * layout. All other fields preserve the existing synchronous full render.
   */
  protected override renderAfterFieldChange(fieldName?: string): void {
    if (this.constructor !== WebSGLabel) {
      super.renderAfterFieldChange();
      return;
    }

    if (this.hasPendingFullRender) {
      this.flushPendingFullRender();
      return;
    }

    switch (fieldName) {
      case 'color':
        this.setStyleValue('color', this.color);
        return;
      case 'opacity':
        this.setStyleValue('opacity', this.opacity.toString());
        return;
      case 'visible':
        this.setStyleValue('visibility', this.visible ? 'visible' : 'hidden');
        return;
      case 'translation':
      case 'rotation':
      case 'scale':
      case 'scaleRotateCenter':
        return;
      default:
        this.flushPendingFullRender();
    }
  }

  private flushPendingFullRender(): void {
    if (!this.hasPendingFullRender) {
      return;
    }

    if (!this.div) {
      return;
    }
    this.hasPendingFullRender = false;
    this.render();
  }

  override localBoundingRect(): I2DRectangle {
    this.flushPendingFullRender();
    return super.localBoundingRect();
  }

  override boundingRect(): I2DRectangle {
    this.flushPendingFullRender();
    return super.boundingRect();
  }

  override sceneBoundingRect(): I2DRectangle {
    this.flushPendingFullRender();
    return super.sceneBoundingRect();
  }

  override ancestorBoundingRect(ancestor: ISGROSGNode | undefined | null): I2DRectangle {
    this.flushPendingFullRender();
    return super.ancestorBoundingRect(ancestor);
  }

  override render(): void {
    if (!this.div) {
      this.mount();
    }
    this.hasPendingFullRender = false;

    this.resolveFont();
    this.setupFontErrorMonitoring();

    if (this.div) {
      const style = this._style;
      const d = this.getDpiScale();
      this.setScaleRotateCenter();
      this.setRotationAndScale();
      this.setPosition();
      if (this.wordBreakChars) {
        this._text = this.text.replace(new RegExp(this.wordBreakChars, 'g'), this.wordBreakChars + '\u200B');
      } else {
        this._text = this.text || '';
      }
      this.div.textContent = this._text;
      this._letterSpacing = this.calculateLetterSpacing(this._font);
      style.letterSpacing = this.calculateLetterSpacing(this._font, d);
      style.width = this.width ? this.width * d + 'px' : 'auto';
      this._fullNumLines = this.calculateNumLines(this.width ? this.width + 'px' : 'auto');
      this._lineHeight = this.calculateLineHeight();
      style.height = this.calculateHeight(d);
      style.display = 'flex';
      style.alignItems = this.getAlignItemsValue(this.vertAlign);
      style.justifyContent = this.getJustifyContentValue(this.horizAlign);
      style.textAlign = this.horizAlign;
      if (this._font) {
        this.applyDomFontAndLineHeight(style, this._lineHeight * d);
      }
      this.isTextEllipsized = this.determineIsTextEllipsized(style);
      this.applyWrappingStyles(style, this.wrap);
      style.overflow = this._height && this._height >= this._lineHeight ? 'hidden' : 'visible';
      style.color = this.color;
      style.visibility = this.visible ? 'visible' : 'hidden';
      style.opacity = this.opacity.toString();

      if (this.truncateOnDelimiter) {
        this.applyTruncateOnDelimiter();
      } else if (this.isTextEllipsized) {
        this.applyEllipsisText(style);
      }
    }
  }

  /** Font shorthand + line-height applied to the label div (subclasses e.g. MonoSpaceLabel may extend the family stack). */
  protected applyDomFontAndLineHeight(style: CSSStyleDeclaration, lineHeightPx: number): void {
    const d = this.getDpiScale();
    if (d !== 1) {
      const fontStr = this._font.toFontString();
      style.font = fontStr.replace(/^(\d+(?:\.\d+)?)px/, (_, n) => (parseFloat(n) * d) + 'px');
    } else {
      style.font = this._font.toFontString();
    }
    style.lineHeight = lineHeightPx + 'px';
  }

  /** Font string used for canvas/DOM measurement paths so ellipsis and line counts match the painted label. */
  protected getFontMeasureString(): string {
    return this._font.toFontString();
  }

  private calculateHeight(dpiScale = 1): string {
    if (this.height) {
      this._height = this.height;
    } else if (this.numLines) {
      this._height = this._lineHeight * this.numLines;
    } else if (this.maxLines) {
      this._height = this._fullNumLines <= this.maxLines ? this._fullNumLines * this._lineHeight : this.maxLines * this._lineHeight;
    } else {
      return 'auto';
    }
    this._height += 0.0001;
    return this._height * dpiScale + 'px';
  }

  private applyEllipsisText(style: CSSStyleDeclaration): void {
    if (!this._text) {
      this.div!.textContent = '';
      return;
    }
    const tempDiv = this.wrap === false ? this.createSingleLineEllipsisDiv(style) : this.createMultiLineEllipsisDiv(style);
    const createEllipsisString = this.ellipsizeOnBoundary ? (this.leadingEllipsis ? (str: string) => this.ellipsisText + ' ' + str : (str: string) => str + ' ' + this.ellipsisText) : this.leadingEllipsis ? (str: string) => this.ellipsisText + str : (str: string) => str + this.ellipsisText;

    if (this.wrap === false) {
      // Fast path: single-line truncation using binary search
      const isOverflow = () => tempDiv.clientWidth > this.width && this.width > 0;
      // Choose tokenization strategy: words for boundary truncation, else characters
      const tokens = this.ellipsizeOnBoundary ? this._text.split(' ') : Array.from(this._text);
      const buildCandidate = (k: number): string => {
        if (this.leadingEllipsis) {
          // keep suffix
          const slice = tokens.slice(tokens.length - k);
          return this.ellipsizeOnBoundary ? slice.join(' ') : slice.join('');
        } else {
          // keep prefix
          const slice = tokens.slice(0, k);
          return this.ellipsizeOnBoundary ? slice.join(' ') : slice.join('');
        }
      };

      let low = 0;
      let high = tokens.length;
      let best = 0;
      // If even 0 tokens with ellipsis overflows, bail out to original loop fallback
      tempDiv.textContent = createEllipsisString('');
      if (isOverflow()) {
        // Fallback: extremely constrained width; use minimal loop with hard guard
        let truncatedText = this._text;
        const trancateText = this.ellipsizeOnBoundary ? (this.leadingEllipsis ? (str: string) => str.split(' ').slice(1).join(' ') : (str: string) => str.split(' ').slice(0, -1).join(' ')) : this.leadingEllipsis ? (str: string) => str.slice(1) : (str: string) => str.slice(0, -1);
        const maxIterations = 128;
        let iterationCount = 0;
        let previous = '';
        while (truncatedText.length > 0 && iterationCount < maxIterations) {
          previous = truncatedText;
          truncatedText = trancateText(truncatedText);
          tempDiv.textContent = createEllipsisString(truncatedText);
          if (!isOverflow()) break;
          if (truncatedText === previous) break;
          iterationCount++;
        }
        this.div!.textContent = createEllipsisString(truncatedText);
        document.body.removeChild(tempDiv);
        return;
      }

      while (low <= high) {
        const mid = (low + high) >>> 1; // floor((low+high)/2)
        const candidate = buildCandidate(mid);
        tempDiv.textContent = createEllipsisString(candidate);
        if (!isOverflow()) {
          best = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      const finalText = buildCandidate(best);
      this.div!.textContent = createEllipsisString(finalText);
      document.body.removeChild(tempDiv);
      return;
    }

    // Multiline path (rare): fall back to safe iterative reduction with guard
    const determineIsEllipsized = () => !!this._height && tempDiv.clientHeight > this._height;
    const trancateText = this.ellipsizeOnBoundary ? (this.leadingEllipsis ? (str: string) => str.split(' ').slice(1).join(' ') : (str: string) => str.split(' ').slice(0, -1).join(' ')) : this.leadingEllipsis ? (str: string) => str.slice(1) : (str: string) => str.slice(0, -1);
    let truncatedText = this._text;
    tempDiv.textContent = truncatedText;
    let isEllipsized = determineIsEllipsized();
    let iterations = 0;
    const maxIterations = 2000;
    while (isEllipsized && truncatedText.length > 0 && iterations < maxIterations) {
      const previous = truncatedText;
      truncatedText = trancateText(truncatedText);
      if (truncatedText === previous) break;
      tempDiv.textContent = createEllipsisString(truncatedText);
      isEllipsized = determineIsEllipsized();
      iterations++;
    }
    this.div!.textContent = createEllipsisString(truncatedText);
    document.body.removeChild(tempDiv);
  }

  private applyTruncateOnDelimiter(): void {
    if (this.width > 0 && this.truncateOnDelimiter && this.isTextEllipsized) {
      const lastLine = this.getLastLineOfText();
      const lastLineIndex = this._text.lastIndexOf(lastLine);
      const textBeforeLastLine = lastLineIndex !== -1 ? this._text.substring(0, lastLineIndex) : this._text;
      const delimiterIndex = lastLine.indexOf(this.truncateOnDelimiter);
      const textAfterDelimiter = delimiterIndex !== 1 ? lastLine.substring(0, delimiterIndex) : ' ';
      this.div!.textContent = textAfterDelimiter ? textBeforeLastLine + textAfterDelimiter : textBeforeLastLine + '\n';
    }
  }

  private resolveFont() {
    const resolvedFont = getResolvableFont(this.font);

    // If resolveFont returns a different font object, we need to maintain the callback chain
    if (resolvedFont !== this._font) {
      // Remove callback from old font
      if (this._fontChangeCallbackRemover) {
        this._fontChangeCallbackRemover();
        this._fontChangeCallbackRemover = undefined;
      }

      // Update to new font
      this._font = resolvedFont;

      // Register callback on new font to trigger re-render when font properties change
      if (this._font instanceof WebSGFont) {
        this._fontChangeCallbackRemover = this._font.addOnChangeCallback(() => {
          if (this.render && this.div) {
            this.render();
          }
        });
      }
    }
  }

  private getAlignItemsValue(vertAlign: string): string {
    const alignItemsMap: { [key: string]: string } = {
      top: 'flex-start',
      center: 'center',
      bottom: 'flex-end',
    };
    return alignItemsMap[vertAlign] || 'flex-start';
  }

  private getJustifyContentValue(horizAlign: string): string {
    const justifyContentMap: { [key: string]: string } = {
      left: 'flex-start',
      center: 'center',
      right: 'flex-end',
    };
    return justifyContentMap[horizAlign] || 'flex-start';
  }

  private calculateLineHeight(): number {
    const zeroItemSpacingLineHeight = this.measureLineHieght();
    let visibleNumLines = this.numLines ? this.numLines : this.maxLines ? Math.min(this.maxLines, this._fullNumLines) : this._fullNumLines;
    if (visibleNumLines === 0) visibleNumLines = 1;
    return zeroItemSpacingLineHeight + (1 - 1 / visibleNumLines) * this.lineSpacing;
  }

  private calculateLetterSpacing(font: ISGNFont, dpiScale = 1): string {
    if ((font.uri === SystemDefaultRegularFontUri || font.uri === SystemDefaultBoldFontUri) && font.size) {
      return (font.size * 0.074 * dpiScale).toFixed(2) + 'px';
    }
    return 'normal';
  }

  private determineIsTextEllipsized(style: CSSStyleDeclaration): boolean {
    if (style.width === 'auto') return false;
    if (style.height === 'auto' && this.wrap) return false;
    if (this.displayPartialLines && this._fullNumLines > 1) return false;
    if (this.wrap === false) {
      return this.determineIsTextEllipsizedForSingleLine(style);
    } else {
      return this.determineIsTextEllipsizedForMultiLine(style);
    }
  }

  private determineIsTextEllipsizedForSingleLine(style: CSSStyleDeclaration): boolean {
    if (!this._text) {
      return false;
    }
    const tempDiv = this.createSingleLineEllipsisDiv(style);
    tempDiv.textContent = this._text || ' ';
    const isEllipsized = tempDiv.clientWidth > this.width && this.width > 0;
    document.body.removeChild(tempDiv);
    return isEllipsized;
  }

  private createSingleLineEllipsisDiv(style: CSSStyleDeclaration): HTMLDivElement {
    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.visibility = 'hidden';
    tempDiv.style.width = 'auto';
    tempDiv.style.font = this.getFontMeasureString();
    tempDiv.style.fontFamily = style.fontFamily;
    tempDiv.style.letterSpacing = this._letterSpacing;
    this.applyWrappingStyles(tempDiv.style, false);
    document.body.appendChild(tempDiv);
    return tempDiv;
  }

  private determineIsTextEllipsizedForMultiLine(style: CSSStyleDeclaration): boolean {
    if (!this._text) {
      return false;
    }
    const tempDiv = this.createMultiLineEllipsisDiv(style);
    tempDiv.textContent = this._text || ' ';
    const isEllipsized = !!this._height && tempDiv.clientHeight > this._height;
    document.body.removeChild(tempDiv);
    return isEllipsized;
  }

  private createMultiLineEllipsisDiv(style: CSSStyleDeclaration): HTMLDivElement {
    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.visibility = 'hidden';
    tempDiv.style.width = this.width ? this.width + 'px' : 'auto';
    tempDiv.style.lineHeight = this._lineHeight + 'px';
    tempDiv.style.font = this.getFontMeasureString();
    tempDiv.style.fontFamily = style.fontFamily;
    tempDiv.style.letterSpacing = this._letterSpacing;
    this.applyWrappingStyles(tempDiv.style, true);
    document.body.appendChild(tempDiv);
    return tempDiv;
  }

  private calculateNumLines(width: string): number {
    const tempDiv = document.createElement('div');
    const fontSize = this._font.size ?? 0;
    tempDiv.textContent = this._text;
    tempDiv.style.position = 'absolute';
    tempDiv.style.visibility = 'hidden';
    tempDiv.style.width = width;
    tempDiv.style.font = this.getFontMeasureString();
    tempDiv.style.lineHeight = fontSize + 'px';
    tempDiv.style.letterSpacing = this._letterSpacing;
    this.applyWrappingStyles(tempDiv.style, this.wrap);
    document.body.appendChild(tempDiv);
    const numLines = Math.ceil(tempDiv.clientHeight / fontSize);
    document.body.removeChild(tempDiv);
    return numLines ?? 1;
  }

  private measureLineHieght(text: string = 'M'): number {
    // Increase the font size by 1 for system default fonts to get the correct line height
    if (this._font.uri === SystemDefaultRegularFontUri || this._font.uri === SystemDefaultBoldFontUri) return this._font.size! + 1;
    // Measure the font bounding box to get the line height for custom fonts
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D context not available');
    context.font = this.getFontMeasureString();
    const metrics = context.measureText(text);
    return metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent;
  }

  private getLastLineOfText(): string {
    const element = this.div!;
    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.visibility = 'hidden';
    tempDiv.style.width = this.width ? this.width + 'px' : element.clientWidth / this.getDpiScale() + 'px';
    tempDiv.style.font = this.getFontMeasureString();
    tempDiv.style.letterSpacing = this._letterSpacing;
    this.applyWrappingStyles(tempDiv.style, this.wrap);
    document.body.appendChild(tempDiv);

    const text = element.textContent || '';
    const words = text.split(' ');
    let line = '';
    let lastLine = '';
    let previousHeight = tempDiv.clientHeight;

    for (const word of words) {
      const testLine = line + word + ' ';
      tempDiv.textContent = testLine;
      const currentHeight = tempDiv.clientHeight;

      if (currentHeight > previousHeight) {
        lastLine = line.trim();
        line = word + ' ';
        previousHeight = currentHeight;
      } else {
        line = testLine;
      }
    }
    document.body.removeChild(tempDiv);
    return line.trim() || lastLine;
  }

  private applyWrappingStyles(style: CSSStyleDeclaration, wrap: boolean): void {
    if (wrap === false) {
      style.whiteSpace = 'pre';
      style.wordBreak = 'normal';
    } else {
      style.whiteSpace = 'pre-wrap';
      style.overflowWrap = 'break-word';
      style.wordBreak = 'keep-all';
      style.wordWrap = 'break-word';
    }
  }

  /**
   * Sets up font load error monitoring (similar to WebSGPoster image error handling).
   * This is an unobtrusive approach - the SG node handles error reporting, not the Label view.
   */
  private setupFontErrorMonitoring(): void {
    if (this._fontLoadListenerSetup) return;
    this._fontLoadListenerSetup = true;

    onFontLoad((fontUrl: string, success: boolean) => {
      if (!success) {
        this.handleFontLoadError(fontUrl);
      } else {
        this.clearFontError(fontUrl);
      }
    });
  }

  /**
   * Handles font load error by registering it with the bound view.
   */
  private handleFontLoadError(fontUrl: string): void {
    const fontUri = this._font?.uri;
    if (!fontUri) return;

    const normalizedFontUri = normalizePkgUri(fontUri);
    const normalizedFontUrl = normalizePkgUri(fontUrl);

    if (normalizedFontUri !== normalizedFontUrl) return;

    if (getFontStatus(normalizedFontUrl) !== FontLoadStatus.FailedToLoad) return;

    const hosannaView = this.boundView;
    if (!hosannaView) return;

    const errorField = {
      [DebugErrorFieldOwner.Hosanna]: 'fontKey',
      [DebugErrorFieldOwner.SG]: 'font',
    };
    hosannaView.registerControlWithKnownError(`Font failed to load: ${fontUrl}`, errorField);
    this._lastFontUri = normalizedFontUri;
  }

  /**
   * Clears font error when font loads successfully.
   */
  private clearFontError(fontUrl: string): void {
    if (!this._lastFontUri) return;

    const normalizedFontUrl = normalizePkgUri(fontUrl);
    if (this._lastFontUri !== normalizedFontUrl) return;

    const hosannaView = this.boundView;
    if (!hosannaView) return;

    const errorField = {
      [DebugErrorFieldOwner.Hosanna]: 'fontKey',
      [DebugErrorFieldOwner.SG]: 'font',
    };
    hosannaView.clearErrorByErrorField(errorField);
    this._lastFontUri = undefined;
  }
}
