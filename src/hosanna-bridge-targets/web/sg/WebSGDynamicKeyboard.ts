import { entryScale } from './WebSGEntry';
import { WebSGDynamicEntry } from './WebSGDynamicEntry';
import { bindKeyboardInputHistory, type KeyboardHistoryBinding } from './WebSGKeyboardInputHistory';

// The JS host lets developers click the non-secure strip and type directly.
// ZIP channels never construct this browser editor or access its history.
export class WebSGDynamicKeyboard extends WebSGDynamicEntry {
  _inputElement?: HTMLInputElement;
  private history?: KeyboardHistoryBinding;

  constructor(kind: 'dynamickeyboard' | 'dynamicminikeyboard' = 'dynamickeyboard') {
    super(kind);
    this.textEditBox.editorChanged = () => this.syncEditor();
  }

  override render() {
    super.render();
    this.syncEditor();
  }

  private syncEditor() {
    if (this.textEditBox.secureMode || this.hideTextBox) {
      this.removeEditor();
      return;
    }
    if (!this.div) return;
    if (!this._inputElement) {
      const input = document.createElement('input');
      this._inputElement = input;
      input.className = 'hs-entry-manual';
      input.setAttribute('aria-label', 'Type with computer keyboard');
      input.addEventListener('input', () => {
        this.text = input.value;
        this.textEditBox.cursorPosition = input.selectionStart ?? input.value.length;
      });
      input.addEventListener('keydown', event => {
        event.stopPropagation();
        if (
          event.key === 'ArrowUp' ||
          event.key === 'ArrowDown' ||
          (event.key === 'ArrowLeft' && input.selectionStart === 0) ||
          (event.key === 'ArrowRight' && input.selectionEnd === input.value.length)
        )
          input.blur();
      });
      this.div.append(input);
      this.history = bindKeyboardInputHistory(input, this.div);
    }
    const input = this._inputElement;
    if (input.value !== this.text) input.value = this.text;
    input.maxLength = Math.max(0, this.maxTextLength ?? 75);
    input.style.height = this.toCssPx(48 * entryScale()) + 'px';
    input.style.fontSize = this.toCssPx(23 * entryScale()) + 'px';
  }

  private removeEditor() {
    this.history?.dispose();
    this.history = undefined;
    this._inputElement?.remove();
    this._inputElement = undefined;
  }

  override unmount() {
    this.removeEditor();
    super.unmount();
  }
}
