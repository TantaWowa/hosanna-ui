import { ISGNDynamicMiniKeyboard, ISGNTextEditBox, SGDyanmicKeyboardEntryType } from '../../common/sg-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGStandardDialog } from './WebSGStandardDialog';
import { bindKeyboardInputHistory, KeyboardHistoryBinding } from './WebSGKeyboardInputHistory';

export class WebSGDynamicKeyboard extends WebSGStandardDialog implements ISGNDynamicMiniKeyboard {
  @sgField text: string = '';
  @sgField textEditBox!: ISGNTextEditBox;
  @sgField domain: string = 'generic';
  @sgField voiceEntryType = SGDyanmicKeyboardEntryType.AlphaNumeric;
  @sgField voiceEnabled = true;
  @sgField maxTextLength = 75;

  backgroundColor = '#ffffff';
  _inputElement: HTMLInputElement | null = null;
  _keyboardImageElement: HTMLImageElement | null = null;
  _containerElement: HTMLDivElement | null = null;
  private keyboardHistory: KeyboardHistoryBinding | null = null;

  private isCreated = false;

  override get _subType(): string {
    return 'DynamicKeyboard';
  }

  override render(): void {
    if (!this.div) {
      this.mount();
      this.textEditBox = CreateObject<ISGNTextEditBox>('roSGNode', 'Group');
    }
    if (this.div) {
      if (!this.isCreated) {
        this.createKeyboard();
        this.isCreated = true;
      } else {
        this._inputElement!.value = this.textEditBox.secureMode ? '*'.repeat(this.text.length) : this.text;
        this.keyboardHistory?.refresh({ secure: this.textEditBox.secureMode });
      }
    }
  }

  override setFocus(on: boolean): boolean {
    super.setFocus(on);
    //set focus on the keyboard
    if (on) {
      this._inputElement!.focus();
    } else {
      this._inputElement!.blur();
    }
    return true;
  }

  private createKeyboard(): void {
    const style = this._style;
    const d = this.getDpiScale();
    this.setScaleRotateCenter();
    this.setPosition();
    const div = this.div!;
    style.width = 'auto';
    style.height = 'auto';

    style.display = this.visible ? 'inline-block' : 'none';
    style.opacity = this.opacity.toString();
    style.visibility = this.visible ? 'visible' : 'hidden';

    // Clear existing content
    div.innerHTML = '';

    // Create and append container div
    const containerDiv = document.createElement('div');
    containerDiv.style.width = this.width ? `${this._width * d}px` : 'auto';
    containerDiv.style.height = this.height ? `${this._height * d}px` : 'auto';
    containerDiv.style.backgroundColor = this.backgroundColor;
    this._containerElement = containerDiv;
    div.appendChild(containerDiv);

    // Create and append input div
    const inputDiv = document.createElement('div');
    const inputElement = document.createElement('input');
    inputElement.value = this.text;
    inputElement.style.fontSize = `${24 * d}px`;
    inputElement.style.width = `${1395 * d}px`;
    inputElement.style.height = `${100 * d}px`;
    inputElement.style.boxSizing = 'border-box';
    inputDiv.appendChild(inputElement);
    containerDiv.appendChild(inputDiv);
    inputElement.oninput = () => {
      this.text = inputElement.value;
    };
    this.keyboardHistory = bindKeyboardInputHistory(inputElement, inputDiv, { secure: this.textEditBox.secureMode });
    inputElement.onkeydown = (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.stopPropagation();
        this._inputElement!.blur();
      } else if (e.key === 'ArrowLeft' && inputElement.selectionStart === 0) {
        e.stopPropagation();
        this._inputElement!.blur();
      } else if (e.key === 'ArrowRight' && inputElement.selectionStart === inputElement.value.length) {
        e.stopPropagation();
        this._inputElement!.blur();
      }
    };
    this._inputElement = inputElement;

    // Create and append keyboard image
    const keyboardImage = document.createElement('img');
    keyboardImage.src = 'assets/controls/FHDKeyboard.png'; // Updated image path
    keyboardImage.style.width = `${1395 * d}px`;
    keyboardImage.style.height = `${363 * d}px`;
    keyboardImage.style.marginTop = `${100 * d}px`;
    containerDiv.appendChild(keyboardImage);
    this._keyboardImageElement = keyboardImage;
  }

  override setPosition(): void { }
}
