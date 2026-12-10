import { ISGNDynamicPinPad, ISGNTextEditBox, SGDyanmicKeyboardEntryType } from '../../common/sg-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGStandardDialog } from './WebSGStandardDialog';

export class WebSGDynamicPinPad extends WebSGStandardDialog implements ISGNDynamicPinPad {
  @sgField text: string = '';
  @sgField textEditBox!: ISGNTextEditBox;
  @sgField domain: string = 'generic';
  @sgField voiceEntryType = SGDyanmicKeyboardEntryType.Numeric;
  @sgField voiceEnabled = true;
  @sgField maxTextLength = 4;


  backgroundColor = '#ffffff';
  _inputElement: HTMLInputElement | null = null;
  _keyboardImageElement: HTMLImageElement | null = null;
  _containerElement: HTMLDivElement | null = null;

  private isCreated = false;

  override get _subType(): string {
    return 'DynamicPinPad';
  }

  override render(): void {
    if (!this.div) {
      this.mount();
      this.textEditBox = CreateObject<ISGNTextEditBox>('roSGNode', 'Group');
    }
    if (this.div) {
      if (!this.isCreated) {
        this.createPinPad();
        this.isCreated = true;
      } else {
        this._inputElement!.value = this.textEditBox.secureMode ? '*'.repeat(this.text.length) : this.text;
      }
    }
  }

  private createPinPad(): void {
    const style = this.style;
    const d = this.getDpiScale();
    this.setScaleRotateCenter();
    this.setPosition();
    const div = this.div!;
    this.style.width = `${1920 * d}px`;
    this.style.height = `${1080 * d}px`;

    style.display = this.visible ? 'flex' : 'none';
    this.style.justifyContent = 'center';
    this.style.alignItems = 'center';
    this.style.opacity = this.opacity.toString();
    this.style.visibility = this.visible ? 'visible' : 'hidden';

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
    inputElement.style.width = '100%';
    inputElement.style.boxSizing = 'border-box';
    inputDiv.appendChild(inputElement);
    containerDiv.appendChild(inputDiv);
    inputElement.oninput = () => {
      this.text = inputElement.value;
    };
    this._inputElement = inputElement;

    // Create and append keyboard image
    const keyboardImage = document.createElement('img');
    keyboardImage.src = 'path/to/pinpad/image.png'; // Replace with actual image path
    keyboardImage.style.width = '100%';
    keyboardImage.style.height = 'auto';
    containerDiv.appendChild(keyboardImage);
    this._keyboardImageElement = keyboardImage;
  }

  override setPosition(): void { }
}
