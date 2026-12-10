import { ISGNDynamicMiniKeyboard, ISGNTextEditBox, SGDyanmicKeyboardEntryType } from '../../common/sg-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGStandardDialog } from './WebSGStandardDialog';
import { bindKeyboardInputHistory, KeyboardHistoryBinding } from './WebSGKeyboardInputHistory';

export class WebSGDynamicMiniKeyboard extends WebSGStandardDialog implements ISGNDynamicMiniKeyboard {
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
    return 'DynamicMiniKeyboard';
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
    style.width = `${582 * d}px`;
    style.height = `${830 * d}px`;

    style.display = this.visible ? 'inline-block' : 'none';
    style.opacity = this.opacity.toString();
    style.visibility = this.visible ? 'visible' : 'hidden';

    div.innerHTML = '';

    const containerDiv = document.createElement('div');
    containerDiv.style.width = this.width ? `${this._width * d}px` : 'auto';
    containerDiv.style.height = this.height ? `${this._height * d}px` : 'auto';
    containerDiv.style.backgroundColor = this.backgroundColor;
    this._containerElement = containerDiv;
    div.appendChild(containerDiv);

    const inputDiv = document.createElement('div');
    const inputElement = document.createElement('input');
    inputElement.value = this.text;
    inputElement.style.fontSize = `${24 * d}px`;
    inputElement.style.width = `${500 * d}px`;
    inputElement.style.height = `${41 * d}px`;
    inputElement.style.boxSizing = 'border-box';
    inputElement.style.position = 'absolute';
    inputElement.style.top = `${10 * d}px`;
    inputElement.style.left = `${10 * d}px`;
    inputElement.style.background = 'transparent'; // Hidden background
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

    const keyboardImage = document.createElement('img');
    keyboardImage.src = 'assets/controls/fake-mini-keyboard-fhd.png';
    keyboardImage.style.width = `${575 * d}px`;
    keyboardImage.style.height = `${721 * d}px`;
    containerDiv.appendChild(keyboardImage);
    this._keyboardImageElement = keyboardImage;
  }

  override setPosition(): void { }
}
