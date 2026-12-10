import { ISGNStandardPinPadDialog, ISGNTextEditBox } from '../../common/sg-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGStandardDialog } from './WebSGStandardDialog';

export class WebSGStandardPinPadDialog extends WebSGStandardDialog implements ISGNStandardPinPadDialog {
  @sgField title: string = '';
  @sgField message: string[] = [];
  @sgField buttons: string[] = [];
  @sgField textEditBox!: ISGNTextEditBox;
  @sgField pin: string = '';
  @sgField buttonSelected: number = 0;

  backgroundColor = '#ffffff';
  _inputElement: HTMLInputElement | null = null;
  _titleElement: HTMLDivElement | null = null;
  _messageElement: HTMLDivElement | null = null;
  _containerElement: HTMLDivElement | null = null;
  _buttons: HTMLButtonElement[] = [];

  private isCreated = false;

  override get _subType(): string {
    return 'StandardPinPadDialog';
  }

  override render(): void {
    if (!this.div) {
      this.mount();
      this.textEditBox = CreateObject<ISGNTextEditBox>('roSGNode', 'Group');
    }
    if (this.div) {
      if (!this.isCreated && this.buttons?.length > 0) {
        this.createDialog();
        this.isCreated = true;
      } else if (this.isCreated) {
        this._titleElement!.textContent = this.title;
        this._messageElement!.innerHTML = this.message.join('<br>');
        this._inputElement!.value = this.textEditBox.secureMode ? '*'.repeat(this.pin.length) : this.pin;
      }
      //update other dialog fields here because it's hidden
    }
  }

  private createDialog(): void {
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

    // Create and append title div
    const titleDiv = document.createElement('div');
    titleDiv.style.fontSize = `${24 * d}px`;
    titleDiv.textContent = this.title;
    containerDiv.appendChild(titleDiv);
    this._titleElement = titleDiv;

    // Create and append message div
    const messageDiv = document.createElement('div');
    messageDiv.style.fontSize = `${24 * d}px`;
    messageDiv.innerHTML = this.message.join('<br>');
    containerDiv.appendChild(messageDiv);
    this._messageElement = messageDiv;

    // Create and append input div
    const inputDiv = document.createElement('div');
    const inputElement = document.createElement('input');
    inputElement.value = this.pin;
    inputElement.style.fontSize = `${24 * d}px`;
    inputElement.style.width = '100%';
    inputElement.style.boxSizing = 'border-box';
    inputDiv.appendChild(inputElement);
    containerDiv.appendChild(inputDiv);
    inputElement.oninput = () => {
      this.pin = inputElement.value;
    };
    this._inputElement = inputElement;

    // Create and append buttons div
    const buttonsDiv = document.createElement('div');
    buttonsDiv.style.display = 'flex'; // Add this line to display buttons in a row
    buttonsDiv.style.justifyContent = 'space-between'; // Optional: Add this line to space buttons evenly
    this._buttons = [];
    this.buttons.forEach((buttonText) => {
      const buttonElement = document.createElement('button');
      buttonElement.onclick = this.handleButtonClick.bind(this, buttonElement);
      buttonElement.style.fontSize = `${24 * d}px`;
      buttonElement.textContent = buttonText;
      buttonsDiv.appendChild(buttonElement);
      this._buttons.push(buttonElement);
    });
    containerDiv.appendChild(buttonsDiv);
  }

  handleButtonClick(buttonElement: HTMLButtonElement) {
    console.info('pin pad button selected:  text ', this.buttonSelected);
    this.buttonSelected = this._buttons.indexOf(buttonElement);
  }

  override setPosition(): void { }
}
