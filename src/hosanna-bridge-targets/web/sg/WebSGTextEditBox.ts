import { IColor } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNTextEditBox } from '../../common/sg-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGGroup } from './WebSGGroup';
import { colorToCSSRGBA } from '../utils/colorUtils';

export class WebSGTextEditBox extends WebSGGroup implements ISGNTextEditBox {
  @sgField width: number = 0;
  @sgField height: number = 0;
  @sgField text: string = '';
  @sgField active: boolean = true;
  @sgField backgroundColor?: IColor;
  @sgField backgroundUri?: string;
  @sgField clearOnDownKey: boolean = false;
  @sgField cursorPosition: number = 0;
  @sgField hintText: string = '';
  @sgField hintTextColor?: IColor;
  @sgField leadingEllipsis: boolean = false;
  @sgField maxTextLength?: number;
  @sgField secureMode: boolean = false;
  @sgField multiline: boolean = false;
  @sgField textFontSize?: number;
  @sgField textPadding?: number;
  @sgField textLineHeight?: number;
  @sgField textColor?: IColor;
  /** True while the DOM input has focus — mirrors the native isEditing contract for keyboard avoidance. */
  @sgField isEditing: boolean = false;
  /** Incremented on Enter / emulated-keyboard Done — mirrors the VoiceTextEditBox submit contract. */
  @sgField submitCount: number = 0;

  protected _inputElement: HTMLInputElement | HTMLTextAreaElement | null = null;
  protected _cursorElement: HTMLDivElement | null = null;
  private _releasingInput = false;
  protected useBrowserEditor = true;

  override get _subType(): string {
    return 'TextEditBox';
  }

  override render(): void {
    if (this._releasingInput) return;
    super.render();
    if (!this.useBrowserEditor) return;
    const input = this._inputElement;
    const needsTextarea = this.multiline && !this.secureMode;
    const wasFocused = input === document.activeElement;
    if (input && (input.tagName.toLowerCase() === 'textarea') !== needsTextarea) {
      this.releaseInput();
    }
    if (this.div && !this._inputElement) {
      const created = this.createInput();
      if (wasFocused) created.focus({ preventScroll: true });
    }
    this.updateInput();
  }

  override unmount(): void {
    this.releaseInput();
    super.unmount();
  }

  private releaseInput(): void {
    this._releasingInput = true;
    const input = this._inputElement;
    input?.blur();
    if (input) {
      input.oninput = null;
      input.onkeydown = null;
      input.onkeyup = null;
      input.onpointerdown = null;
      input.onmousedown = null;
      input.onclick = null;
      input.ontouchstart = null;
      input.onfocus = null;
      input.onblur = null;
      input.remove();
    }
    this._inputElement = null;
    this._cursorElement?.remove();
    this._cursorElement = null;
    this._releasingInput = false;
  }

  override setFocus(on: boolean): boolean {
    super.setFocus(on);

    if (on) {
      this._inputElement?.focus();
    } else {
      this._inputElement?.blur();
    }

    // Update cursor visibility
    this.updateCursor();
    return true;
  }

  private createInput(): HTMLInputElement | HTMLTextAreaElement {
    const div = this.div!;
    const input = this.multiline && !this.secureMode
      ? document.createElement('textarea')
      : document.createElement('input');
    if (input.tagName.toLowerCase() === 'input') (input as HTMLInputElement).type = this.secureMode ? 'password' : 'text';
    input.value = this.text;
    input.placeholder = this.hintText;
    this.applyMaxTextLength(input);

    input.oninput = () => {
      this.text = input.value;
      this.cursorPosition = input.selectionStart || 0;
      this.updateCursor();
    };

    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'ArrowDown' && this.clearOnDownKey) {
        this.text = '';
        input.value = '';
        this.cursorPosition = 0;
        this.updateCursor();
      }
      if (e.key === 'Enter' && !(this.multiline && !this.secureMode)) {
        this.submitCount = this.submitCount + 1;
      }
    };
    input.onkeyup = (e) => e.stopPropagation();
    input.onpointerdown = (e) => e.stopPropagation();
    input.onmousedown = (e) => e.stopPropagation();
    input.onclick = (e) => e.stopPropagation();
    input.ontouchstart = (e) => e.stopPropagation();

    input.onfocus = () => {
      this.isEditing = true;
      this.updateCursor();
    };

    input.onblur = () => {
      this.isEditing = false;
      this.updateCursor();
    };

    div.appendChild(input);
    this._inputElement = input;

    // Create cursor element
    const d = this.getDpiScale();
    const cursor = document.createElement('div');
    cursor.style.position = 'absolute';
    cursor.style.top = `${10 * d}px`;
    cursor.style.width = `${3 * d}px`;
    cursor.style.height = `${(this.height - 20) * d}px`;
    cursor.style.backgroundColor = 'white';
    cursor.style.pointerEvents = 'none';
    cursor.style.zIndex = '1';
    cursor.style.display = 'block'; // Hidden by default
    div.appendChild(cursor);
    this._cursorElement = cursor;
    return input;
  }

  protected updateInput(): void {
    if (!this._inputElement) return;
    const input = this._inputElement;
    if (input.tagName.toLowerCase() === 'input') (input as HTMLInputElement).type = this.secureMode ? 'password' : 'text';
    if (input.value !== this.text) {
      input.value = this.text;
    }
    input.placeholder = this.hintText;
    this.applyMaxTextLength(input);
    const isFocused = input === document.activeElement;
    if (!isFocused) {
      input.selectionStart = this.cursorPosition;
      input.selectionEnd = this.cursorPosition;
    }

    // Update sizing and appearance styles
    const d = this.getDpiScale();
    input.style.position = 'absolute';
    input.style.top = '0';
    input.style.left = '0';
    input.style.width = `${this.width * d}px`;
    input.style.height = `${this.height * d}px`;
    const hasBackgroundColor = this.backgroundColor !== undefined;
    if (this.backgroundUri || hasBackgroundColor) {
      const background = this.backgroundUri
        ? 'transparent'
        : colorToCSSRGBA(this.backgroundColor!);
      input.style.backgroundColor = background;
      input.style.background = background;
      input.style.border = 'none';
      input.style.borderRadius = '0';
    } else {
      input.style.backgroundColor = '#2a323a';
      input.style.background = '#6b7280';
      input.style.border = '1px solid #d1d5db';
      input.style.borderRadius = `${12 * d}px`;
    }
    const multiline = this.multiline && !this.secureMode;
    const padding = multiline && this.textPadding !== undefined && this.textPadding >= 0 ? this.textPadding : 10;
    input.style.padding = `${padding * d}px`;
    input.style.boxSizing = 'border-box';
    input.style.margin = '0';
    input.style.outline = 'none';
    input.style.fontSize = `${(this.textFontSize && this.textFontSize > 0 ? this.textFontSize : 24) * d}px`;
    input.style.resize = 'none';
    input.style.lineHeight = multiline && this.textLineHeight !== undefined && this.textLineHeight > 0
      ? `${this.textLineHeight * d}px` : 'normal';
    input.style.overflowY = 'auto';
    input.style.fontFamily = 'inherit';
    input.style.display = 'block';

    const textColor = this.textColor !== undefined
      ? colorToCSSRGBA(this.textColor)
      : '#ffffff';
    input.style.color = textColor;
    if (this._cursorElement) {
      this._cursorElement.style.backgroundColor = textColor;
    }
    if (this.hintTextColor !== undefined) {
      input.style.setProperty('--placeholder-color', colorToCSSRGBA(this.hintTextColor));
    } else {
      input.style.removeProperty('--placeholder-color');
    }

    // Update cursor position
    this.updateCursor();
  }

  private measureTextWidth(text: string): number {
    if (!this._inputElement) return 0;

    // Create a temporary span with the same font styling to measure text
    const measureSpan = document.createElement('span');
    measureSpan.style.fontSize = this._inputElement.style.fontSize;
    measureSpan.style.fontFamily = this._inputElement.style.fontFamily;
    measureSpan.style.fontWeight = this._inputElement.style.fontWeight || 'normal';
    measureSpan.style.position = 'absolute';
    measureSpan.style.visibility = 'hidden';
    measureSpan.style.whiteSpace = 'pre';
    measureSpan.textContent = text;

    document.body.appendChild(measureSpan);
    const width = measureSpan.getBoundingClientRect().width;
    document.body.removeChild(measureSpan);

    return width;
  }

  private applyMaxTextLength(input: HTMLInputElement | HTMLTextAreaElement): void {
    if (typeof this.maxTextLength === 'number' && this.maxTextLength >= 0) {
      input.maxLength = this.maxTextLength;
      return;
    }

    input.removeAttribute('maxlength');
  }

  private updateCursor(): void {
    if (!this._cursorElement || !this._inputElement) return;

    const cursor = this._cursorElement;
    const input = this._inputElement;
    if (this.multiline && !this.secureMode) {
      // The native textarea caret follows wrapped lines and scrolling.
      cursor.style.display = 'none';
      return;
    }

    // Update cursor height (account for 10px padding top and bottom)
    const d = this.getDpiScale();
    cursor.style.height = `${(this.height - 20) * d}px`;

    // Get text up to cursor position
    const textBeforeCursor = this.secureMode ? '*'.repeat(this.cursorPosition) : this.text.substring(0, this.cursorPosition);

    // Measure width of text before cursor
    const textWidth = this.measureTextWidth(textBeforeCursor);

    // Position cursor (add 10px for left padding)
    cursor.style.left = `${textWidth + 10 * d}px`;

    // Show cursor when input is focused (check both document.activeElement and a custom focus flag)
    const isFocused = input === document.activeElement;
    cursor.style.display = isFocused ? 'block' : 'none';
  }
}
