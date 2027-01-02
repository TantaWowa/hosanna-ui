import { ISGNStandardKeyboardDialog, ISGNTextEditBox } from '../../common/sg-api';
import { WebSGStandardModal } from './WebSGStandardModal';
import { bindKeyboardInputHistory, KeyboardHistoryBinding } from './WebSGKeyboardInputHistory';
import './KeyboardDialogStyle.css';
import { EmulatedKeyboardStyle, isTvEmulatedKeyboardStyle, resolveEmulatedKeyboardStyle } from '../keyboard-emulation/emulated-keyboard-style';
import { applyEmulatedKeyToInput, buildEmulatedKeyboardDom, EmulatedKeyboardViewHandle } from '../keyboard-emulation/EmulatedKeyboardView';
import { getTvKeyboardLayout } from '../keyboard-emulation/layouts';
import { EmulatedKeyboardLayout, EmulatedKeyDef } from '../keyboard-emulation/keyboard-layout-types';
import { TvKeyboardFocusController } from '../keyboard-emulation/TvKeyboardFocusController';

export class WebSGStandardKeyboardDialog extends WebSGStandardModal implements ISGNStandardKeyboardDialog {
  declare message: string[];
  declare textEditBox: ISGNTextEditBox;
  declare keyboardDomain: string;

  constructor(private readonly registered = false) {
    super('standardkeyboarddialog');
    this.textEditBox = CreateObject<ISGNTextEditBox>('roSGNode', 'Group');
  }

  // The keyboard utility opts into the desktop editor and its history
  // with explicit button roles. Plain JS uses the same node as Roku ZIPs.
  override get usesHostInput() {
    return !this.registered || this.hasField('buttonRoles');
  }

  _inputElement: HTMLInputElement | null = null;
  _titleElement: HTMLDivElement | null = null;
  _messageElement: HTMLDivElement | null = null;
  _containerElement: HTMLDivElement | null = null;
  _buttons: HTMLButtonElement[] = [];

  private isCreated = false;
  private focusedElement: 'input' | 'buttons' | 'grid' = 'input';
  private focusedButtonIndex: number = 0;
  private tvStyle?: EmulatedKeyboardStyle;
  private tvViewHandle?: EmulatedKeyboardViewHandle;
  private tvFocus?: TvKeyboardFocusController;
  private keydownHandler: ((event: KeyboardEvent) => void) | null = null;
  private keyupHandler: ((event: KeyboardEvent) => void) | null = null;
  private previouslyFocusedElement: Element | null = null;
  private focusRestoreTimer: ReturnType<typeof setTimeout> | null = null;
  private keyboardHistory: KeyboardHistoryBinding | null = null;

  override get _subType(): string {
    return 'StandardKeyboardDialog';
  }

  override render(): void {
    if (!this.usesHostInput) return super.render();
    if (!this.div) this.mount();

    if (!this.div) return;

    this.div.classList.remove('hs-std-dialog');
    this.div.style.display = '';
    this.div.classList.add('hsd-backdrop');
    this.div.classList.toggle('is-visible', !!this.visible);
    this.div.classList.toggle('is-hidden', !this.visible);

    console.debug(`KeyboardDialog render: visible=${this.visible}, close=${this.close}, keydownHandler=${!!this.keydownHandler}`);

    // Manage global keyboard event listener and focus
    if (this.visible && !this.close) {
      this.clearFocusRestoreTimer();
      if (!this.keydownHandler) {
        // Store the currently focused element before taking focus
        this.previouslyFocusedElement = document.activeElement;
        this.keydownHandler = this.handleDialogKeyDown.bind(this);
        this.keyupHandler = this.handleDialogKeyUp.bind(this);
        document.addEventListener('keydown', this.keydownHandler, true); // Use capture phase
        document.addEventListener('keyup', this.keyupHandler, true); // Use capture phase
        console.debug('KeyboardDialog opened, capturing keyboard events. Active element:', document.activeElement);
      }
    } else if (!this.visible || this.close) {
      // Clean up when not visible OR when close is requested
      const shouldRestoreFocus = !!this.keydownHandler || !!this.previouslyFocusedElement;
      const restoreTarget = this.previouslyFocusedElement;
      if (this.keydownHandler) {
        console.debug('KeyboardDialog closing, removing keyboard capture and restoring focus');
        document.removeEventListener('keydown', this.keydownHandler, true);
        document.removeEventListener('keyup', this.keyupHandler!, true);
        this.keydownHandler = null;
        this.keyupHandler = null;
        console.debug('KeyboardDialog event listeners removed');
      }
      this.previouslyFocusedElement = null;
      if (shouldRestoreFocus) {
        this.scheduleFocusRestore(restoreTarget);
      }
    }

    if (!this.isCreated && this.buttons?.length > 0) {
      this.createDialog();
      this.isCreated = true;
      return;
    }

    if (this.isCreated) {
      if (this._titleElement) this._titleElement.textContent = this.title;
      if (this._messageElement) this._messageElement.innerHTML = this.message.join('<br>');
      if (this._inputElement) {
        const secure = !!this.textEditBox?.secureMode;
        this._inputElement.type = secure ? 'password' : 'text';
        this._inputElement.classList.toggle('secure', secure);
        this._inputElement.value = this.text;
        this.keyboardHistory?.refresh({ secure });
      }

      // Set initial focus when dialog becomes visible — but never steal focus back from
      // the TV key grid or the button row mid-interaction (renders re-run on every text change).
      if (this.visible && this.focusedElement === 'input' && !this.div?.classList.contains('is-hidden')) {
        this.focusInput();
      }
    }
  }

  private createDialog(): void {
    const emulatedStyle = resolveEmulatedKeyboardStyle();
    if (isTvEmulatedKeyboardStyle(emulatedStyle)) {
      const layout = getTvKeyboardLayout(emulatedStyle!);
      if (layout) {
        this.createTvDialog(emulatedStyle!, layout);
        return;
      }
    }
    const root = this.div!;
    root.innerHTML = '';

    // Card container
    const containerDiv = document.createElement('div');
    containerDiv.className = 'hsd-card';
    this._containerElement = containerDiv;
    root.appendChild(containerDiv);

    // Title
    const titleDiv = document.createElement('div');
    titleDiv.className = 'hsd-title';
    titleDiv.textContent = this.title;
    containerDiv.appendChild(titleDiv);
    this._titleElement = titleDiv;

    // Message
    const messageDiv = document.createElement('div');
    messageDiv.className = 'hsd-message';
    messageDiv.innerHTML = this.message.join('<br>');
    containerDiv.appendChild(messageDiv);
    this._messageElement = messageDiv;

    // Input
    const fieldDiv = document.createElement('div');
    fieldDiv.className = 'hsd-field';
    const inputElement = document.createElement('input');
    inputElement.className = 'hsd-form-control';
    inputElement.type = this.textEditBox?.secureMode ? 'password' : 'text';
    inputElement.value = this.text;
    inputElement.oninput = () => { this.text = inputElement.value; };
    this.keyboardHistory = bindKeyboardInputHistory(inputElement, fieldDiv, { secure: this.textEditBox?.secureMode });
    // Keep internal focus state in sync with actual DOM focus
    inputElement.addEventListener('focus', () => {
      this.focusedElement = 'input';
      this.updateButtonFocus();
    });
    fieldDiv.appendChild(inputElement);
    containerDiv.appendChild(fieldDiv);
    this._inputElement = inputElement;

    // Buttons
    const buttonsDiv = document.createElement('div');
    buttonsDiv.className = 'hsd-btn-row';
    this._buttons = [];

    this.buttons.forEach((buttonText, idx) => {
      const buttonElement = document.createElement('button');
      const isCancel = /cancel|close/i.test(buttonText);
      const variant = isCancel ? 'hsd-btn-secondary' : (idx === 0 ? 'hsd-btn-primary' : 'hsd-btn-secondary');
      buttonElement.className = `hsd-btn ${variant}`;
      buttonElement.textContent = buttonText;
      buttonElement.onclick = this.handleButtonClick.bind(this, buttonElement);
      // Sync focus state if user tabs/clicks buttons
      buttonElement.addEventListener('focus', () => {
        this.focusedElement = 'buttons';
        this.focusedButtonIndex = idx;
        this.updateButtonFocus();
      });
      buttonsDiv.appendChild(buttonElement);
      this._buttons.push(buttonElement);
    });

    containerDiv.appendChild(buttonsDiv);
  }

  /**
   * Roku keyboard dialog.
   * Keeps the SG node contract (text/buttons/buttonSelected/close/secureMode) and the
   * document-capture key handling fully intact — only the DOM skin and focus model differ.
   */
  private createTvDialog(style: EmulatedKeyboardStyle, layout: EmulatedKeyboardLayout): void {
    const root = this.div!;
    root.innerHTML = '';

    const containerDiv = document.createElement('div');
    containerDiv.className = 'hsk-tv-dialog hsk-host-' + style;
    this._containerElement = containerDiv;
    root.appendChild(containerDiv);

    const titleDiv = document.createElement('div');
    titleDiv.className = 'hsk-tv-title';
    titleDiv.textContent = this.title;
    containerDiv.appendChild(titleDiv);
    this._titleElement = titleDiv;

    const messageDiv = document.createElement('div');
    messageDiv.className = 'hsk-tv-message';
    messageDiv.innerHTML = this.message.join('<br>');
    containerDiv.appendChild(messageDiv);
    this._messageElement = messageDiv;

    const fieldDiv = document.createElement('div');
    fieldDiv.className = 'hsk-tv-field';
    const inputElement = document.createElement('input');
    inputElement.className = 'hsk-tv-input';
    inputElement.type = this.textEditBox?.secureMode ? 'password' : 'text';
    inputElement.value = this.text;
    inputElement.style.width = '100%';
    inputElement.style.boxSizing = 'border-box';
    inputElement.oninput = () => { this.text = inputElement.value; };
    this.keyboardHistory = bindKeyboardInputHistory(inputElement, fieldDiv, { secure: this.textEditBox?.secureMode });
    inputElement.addEventListener('focus', () => {
      this.focusedElement = 'input';
      this.tvFocus?.clearFocus();
    });
    fieldDiv.appendChild(inputElement);
    containerDiv.appendChild(fieldDiv);
    this._inputElement = inputElement;

    const bodyDiv = document.createElement('div');
    bodyDiv.className = 'hsk-tv-body';
    containerDiv.appendChild(bodyDiv);

    const gridDiv = document.createElement('div');
    gridDiv.className = 'hsk-tv-grid';
    const d = this.getDpiScale();
    const gridHeight = layout.heightForSurface(0, 0) * d;
    gridDiv.style.height = gridHeight + 'px';
    gridDiv.style.fontSize = gridHeight / (layout.pages[0].rows.length * 2.6) + 'px';
    bodyDiv.appendChild(gridDiv);

    this.tvStyle = style;
    this.tvViewHandle = buildEmulatedKeyboardDom(gridDiv, {
      layout,
      onKey: (key, shifted) => this.handleTvKey(key, shifted),
    });

    const buttonsDiv = document.createElement('div');
    buttonsDiv.className = 'hsk-tv-buttons';
    this._buttons = [];
    this.buttons.forEach((buttonText) => {
      const buttonElement = document.createElement('button');
      buttonElement.className = 'hsk-tv-button';
      buttonElement.textContent = buttonText;
      buttonElement.onclick = this.handleButtonClick.bind(this, buttonElement);
      buttonsDiv.appendChild(buttonElement);
      this._buttons.push(buttonElement);
    });
    bodyDiv.appendChild(buttonsDiv);

    this.tvFocus = new TvKeyboardFocusController(
      () => this.tvViewHandle?.activePageKeys() ?? [],
      this._buttons,
      {
        onSelectKey: (def) => this.handleTvKey(def, this.tvViewHandle?.shifted === true),
        onSelectButton: (index) => {
          const button = this._buttons[index];
          if (button) {
            this.handleButtonClick(button);
          }
        },
        onExitTop: () => this.focusInput(),
      }
    );
  }

  private handleTvKey(key: EmulatedKeyDef, shifted: boolean): void {
    const handle = this.tvViewHandle;
    const input = this._inputElement;
    if (!handle || !input) {
      return;
    }
    if (key.action === 'shift') {
      // TV shift behaves like Roku's caps toggle: sticky until pressed again
      handle.setShiftState(!shifted);
      return;
    }
    if (key.action === 'page') {
      if (key.targetPageId !== undefined) {
        handle.setActivePage(key.targetPageId);
        this.tvFocus?.refresh();
      }
      return;
    }
    if (key.action === 'done') {
      this.keyboardHistory?.commit();
      this.buttonSelected = 0;
      this.close = true;
      return;
    }
    if (key.action === 'dismiss') {
      this.handleBackAction();
      return;
    }
    applyEmulatedKeyToInput(input, key, shifted);
  }

  private enterTvGrid(): void {
    if (!this.tvFocus) {
      return;
    }
    this.focusedElement = 'grid';
    this._inputElement?.blur();
    this.tvFocus.enterFromTop();
  }

  handleButtonClick(buttonElement: HTMLButtonElement) {
    this.keyboardHistory?.commit();
    this.buttonSelected = this._buttons.indexOf(buttonElement);
    this.close = true; // Close the dialog when a button is selected
    console.debug('KeyboardDialog button clicked, setting close=true. Button index:', this.buttonSelected);

    // Try to remove from scene immediately
    const globalAA = (globalThis as { GetGlobalAA?: () => { scene?: { dialog?: unknown } } }).GetGlobalAA?.();
    const scene = globalAA?.scene;
    if (scene && scene.dialog === this) {
      console.debug('KeyboardDialog removing from scene');
      scene.dialog = null;
    }
  }

  private focusInput(): void {
    if (this._inputElement) {
      this.focusedElement = 'input';
      this._inputElement.focus();
      this.updateButtonFocus();
    }
  }

  private focusButtons(): void {
    if (this._buttons.length > 0) {
      this.focusedElement = 'buttons';
      this.focusedButtonIndex = Math.min(this.focusedButtonIndex, this._buttons.length - 1);
      this.updateButtonFocus();
    }
  }

  private updateButtonFocus(): void {
    this._buttons.forEach((button, index) => {
      if (this.focusedElement === 'buttons' && index === this.focusedButtonIndex) {
        button.classList.add('focused');
        button.focus();
      } else {
        button.classList.remove('focused');
      }
    });
  }

  private navigateButtons(direction: 'left' | 'right'): void {
    if (this.focusedElement !== 'buttons' || this._buttons.length <= 1) return;

    if (direction === 'left') {
      this.focusedButtonIndex = Math.max(0, this.focusedButtonIndex - 1);
    } else {
      this.focusedButtonIndex = Math.min(this._buttons.length - 1, this.focusedButtonIndex + 1);
    }
    this.updateButtonFocus();
  }

  private handleDialogKeyDown(event: KeyboardEvent): void {
    const key = event.key;
    const isInputFocused = this._inputElement === document.activeElement || this.focusedElement === 'input';
    const isControlKey = key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Enter' || key === 'Escape' || key === 'Backspace' || key === 'Delete';

    // When typing in the input, allow normal text editing keys to pass through
    if (isInputFocused) {
      // Handle only dialog-navigation/confirm/cancel keys while input is focused
      if (key === 'ArrowDown') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        if (this.tvFocus) {
          this.enterTvGrid();
        } else {
          this.focusButtons();
        }
        return;
      }
      if (key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.keyboardHistory?.commit();
        this.buttonSelected = 0; // primary
        this.close = true;
        return;
      }
      if (key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.handleBackAction();
        return;
      }
      if (key === 'ArrowUp') {
        // Stay in input; do not consume
        return;
      }
      // Let everything else (characters, Backspace/Delete, etc.) go to the input
      return;
    }

    // TV skins: arrow keys drive the key grid / button column like a remote
    if (this.focusedElement === 'grid' && this.tvFocus) {
      if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        const direction = key === 'ArrowUp' ? 'up' : key === 'ArrowDown' ? 'down' : key === 'ArrowLeft' ? 'left' : 'right';
        this.tvFocus.move(direction);
        return;
      }
      if (key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.tvFocus.select();
        return;
      }
      if (key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.handleBackAction();
        return;
      }
      if (key === 'Backspace' || key === 'Delete') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        if (this._inputElement) {
          applyEmulatedKeyToInput(this._inputElement, { action: 'backspace' }, false);
        }
        return;
      }
      if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        // physical typing passthrough while the grid is focused — return focus to the field
        // so the character lands there
        this.focusInput();
        return;
      }
      return;
    }

    // If buttons are focused, consume navigation/confirm/cancel keys
    if (this.focusedElement === 'buttons') {
      if (key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.focusInput();
        return;
      }
      if (key === 'ArrowLeft') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.navigateButtons('left');
        return;
      }
      if (key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.navigateButtons('right');
        return;
      }
      if (key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        const btn = this._buttons[this.focusedButtonIndex];
        if (btn) this.handleButtonClick(btn);
        return;
      }
      if (key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.handleBackAction();
        return;
      }
      // Other keys while buttons are focused should not bubble to framework
      if (isControlKey) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      }
      return;
    }

    // Default: if nothing is focused inside, avoid leaking control keys to framework
    if (isControlKey) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (key === 'Escape') this.handleBackAction();
      if (key === 'Enter') {
        this.buttonSelected = 0;
        this.close = true;
      }
    }
  }

  private handleDialogKeyUp(event: KeyboardEvent): void {
    const key = event.key;
    const isInputFocused = this._inputElement === document.activeElement || this.focusedElement === 'input';
    const isControlKey = key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Enter' || key === 'Escape' || key === 'Backspace' || key === 'Delete';

    // Only consume keyup for dialog control keys; allow normal typing in input
    if (!isControlKey) return;
    if (isInputFocused && (key !== 'Enter' && key !== 'Escape' && key !== 'ArrowDown')) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  }

  private handleBackAction(): void {
    const cancelIndex = this.buttons.findIndex(b => /cancel|close/i.test(b));
    this.buttonSelected = cancelIndex >= 0 ? cancelIndex : Math.min(1, this.buttons.length - 1);
    this.close = true; // Close the dialog
  }

  private scheduleFocusRestore(target: Element | null): void {
    this.clearFocusRestoreTimer();
    this.focusRestoreTimer = setTimeout(() => {
      this.focusRestoreTimer = null;
      if (typeof document === 'undefined') return;
      if (target && 'focus' in target) {
        console.debug('Restoring focus to:', target);
        (target as HTMLElement).focus();
        console.debug('Active element after restore:', document.activeElement);
      } else {
        console.debug('No previously focused element to restore to, focusing document body');
        document.body?.focus();
        console.debug('Active element after body focus:', document.activeElement);
      }
    }, 10);
  }

  private clearFocusRestoreTimer(): void {
    if (this.focusRestoreTimer) {
      clearTimeout(this.focusRestoreTimer);
      this.focusRestoreTimer = null;
    }
  }

  override unmount(): void {
    this.clearFocusRestoreTimer();
    // Clean up event listeners when dialog is unmounted
    if (this.keydownHandler) {
      console.debug('KeyboardDialog unmounting, cleaning up event listeners');
      document.removeEventListener('keydown', this.keydownHandler, true);
      document.removeEventListener('keyup', this.keyupHandler!, true);
      this.keydownHandler = null;
      this.keyupHandler = null;
    }
    super.unmount();
  }

  override setPosition(): void {
    if (!this.usesHostInput) super.setPosition();
  }
}
