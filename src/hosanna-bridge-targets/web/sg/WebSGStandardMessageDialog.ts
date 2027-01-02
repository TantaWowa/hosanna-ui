import { ISGNStandardMessageDialog } from '../../common/sg-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGStandardDialog } from './WebSGStandardDialog';
import type { WebSGSceneSurface } from './WebSGSceneSurface';
import './KeyboardDialogStyle.css';

export class WebSGStandardMessageDialog extends WebSGStandardDialog implements ISGNStandardMessageDialog {
  @sgField title: string = '';
  @sgField message: string[] = [];
  @sgField bulletText: string[] = [];
  @sgField bulletType: string = 'bullet';
  @sgField bottomMessage: string[] = [];
  @sgField buttons: string[] = [];
  @sgField buttonSelected: number = 0;

  backgroundColor = '#ffffff';
  _titleElement: HTMLDivElement | null = null;
  _messageElement: HTMLDivElement | null = null;
  _bulletTextElement: HTMLDivElement | null = null;
  _bottomMessageElement: HTMLDivElement | null = null;
  _containerElement: HTMLDivElement | null = null;
  _buttons: HTMLButtonElement[] = [];

  private isCreated = false;
  private focusedButtonIndex: number = 0;
  private keydownHandler: ((event: KeyboardEvent) => void) | null = null;
  private keyupHandler: ((event: KeyboardEvent) => void) | null = null;
  private previouslyFocusedElement: Element | null = null;
  private focusRestoreTimer: ReturnType<typeof setTimeout> | null = null;

  override get _subType(): string {
    return 'StandardMessageDialog';
  }

  override render(): void {
    if (!this.div) {
      this.mount();
    }
    if (this.div) {
      this.div.classList.add('hsd-backdrop');
      this.div.classList.toggle('is-visible', !!this.visible);
      this.div.classList.toggle('is-hidden', !this.visible);

      console.info(`MessageDialog render: visible=${this.visible}, close=${this.close}, keydownHandler=${!!this.keydownHandler}`);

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
          console.info('MessageDialog opened, capturing keyboard events. Active element:', document.activeElement);
        }
      } else if (!this.visible || this.close) {
        // Clean up when not visible OR when close is requested
        const shouldRestoreFocus = !!this.keydownHandler || !!this.previouslyFocusedElement;
        const restoreTarget = this.previouslyFocusedElement;
        if (this.keydownHandler) {
          console.info('MessageDialog closing, removing keyboard capture and restoring focus');
          document.removeEventListener('keydown', this.keydownHandler, true);
          document.removeEventListener('keyup', this.keyupHandler!, true);
          this.keydownHandler = null;
          this.keyupHandler = null;
          console.info('MessageDialog event listeners removed');
        }
        this.previouslyFocusedElement = null;
        if (shouldRestoreFocus) {
          this.scheduleFocusRestore(restoreTarget);
        }
      }

      if (!this.isCreated && this.buttons?.length > 0) {
        this.createDialog();
        this.isCreated = true;
      } else if (this.isCreated) {
        if (this._titleElement) this._titleElement.textContent = this.title;
        if (this._messageElement) this._messageElement.innerHTML = this.message.join('<br>');
        if (this._bulletTextElement) this._bulletTextElement.innerHTML = this.bulletText.join('<br>');
        if (this._bottomMessageElement) this._bottomMessageElement.innerHTML = this.bottomMessage.join('<br>');

        // Set initial focus when dialog becomes visible
        if (this.visible && !this.div?.classList.contains('is-hidden')) {
          this.focusButtons();
        }
      }
    }
  }

  protected override refreshPalette(): void {
    if (this._containerElement) {
      this.paintMessagePalette(
        this._containerElement,
        [this._titleElement, this._messageElement, this._bulletTextElement, this._bottomMessageElement],
        this.getScene() as WebSGSceneSurface,
      );
    }
  }

  private createDialog(): void {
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

    // Bullet text (use message styling)
    if (this.bulletText.length > 0) {
      const bulletTextDiv = document.createElement('div');
      bulletTextDiv.className = 'hsd-message';
      bulletTextDiv.innerHTML = this.bulletText.join('<br>');
      containerDiv.appendChild(bulletTextDiv);
      this._bulletTextElement = bulletTextDiv;
    }

    // Bottom message (use message styling)
    if (this.bottomMessage.length > 0) {
      const bottomMessageDiv = document.createElement('div');
      bottomMessageDiv.className = 'hsd-message';
      bottomMessageDiv.innerHTML = this.bottomMessage.join('<br>');
      containerDiv.appendChild(bottomMessageDiv);
      this._bottomMessageElement = bottomMessageDiv;
    }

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
      buttonsDiv.appendChild(buttonElement);
      this._buttons.push(buttonElement);
    });

    containerDiv.appendChild(buttonsDiv);
    this.refreshPalette();
  }

  handleButtonClick(buttonElement: HTMLButtonElement) {
    this.buttonSelected = this._buttons.indexOf(buttonElement);
    this.close = true; // Close the dialog when a button is selected
    console.info('MessageDialog button clicked, setting close=true. Button index:', this.buttonSelected);

    // Try to remove from scene immediately
    const globalAA = (globalThis as { GetGlobalAA?: () => { scene?: { dialog?: unknown } } }).GetGlobalAA?.();
    const scene = globalAA?.scene;
    if (scene && scene.dialog === this) {
      console.info('MessageDialog removing from scene');
      scene.dialog = null;
    }
  }

  private focusButtons(): void {
    if (this._buttons.length > 0) {
      this.focusedButtonIndex = Math.min(this.focusedButtonIndex, this._buttons.length - 1);
      this.updateButtonFocus();
    }
  }

  private updateButtonFocus(): void {
    this._buttons.forEach((button, index) => {
      if (index === this.focusedButtonIndex) {
        button.classList.add('focused');
        button.focus();
      } else {
        button.classList.remove('focused');
      }
    });
  }

  private navigateButtons(direction: 'left' | 'right'): void {
    if (this._buttons.length <= 1) return;

    if (direction === 'left') {
      this.focusedButtonIndex = Math.max(0, this.focusedButtonIndex - 1);
    } else {
      this.focusedButtonIndex = Math.min(this._buttons.length - 1, this.focusedButtonIndex + 1);
    }
    this.updateButtonFocus();
  }

  private handleDialogKeyDown(event: KeyboardEvent): void {
    console.info(`MessageDialog: Keydown event intercepted: ${event.key}`);

    // Prevent event from bubbling to the framework
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    console.info(`MessageDialog: Keydown prevented and stopped, processing: ${event.key}`);

    switch (event.key) {
      case 'ArrowLeft':
        this.navigateButtons('left');
        break;

      case 'ArrowRight':
        this.navigateButtons('right');
        break;

      case 'Enter':
        if (this._buttons[this.focusedButtonIndex]) {
          this.handleButtonClick(this._buttons[this.focusedButtonIndex]);
        }
        break;

      case 'Escape':
        this.handleBackAction();
        break;
    }
  }

  private handleDialogKeyUp(event: KeyboardEvent): void {
    console.info(`MessageDialog: Keyup event intercepted: ${event.key}`);

    // Prevent event from bubbling to the framework
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    console.info(`MessageDialog: Keyup prevented and stopped: ${event.key}`);
    // For modal dialogs, we want to prevent ALL keyup events from reaching the framework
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
        console.info('Restoring focus to:', target);
        (target as HTMLElement).focus();
        console.info('Active element after restore:', document.activeElement);
      } else {
        console.info('No previously focused element to restore to, focusing document body');
        document.body?.focus();
        console.info('Active element after body focus:', document.activeElement);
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
      console.info('MessageDialog unmounting, cleaning up event listeners');
      document.removeEventListener('keydown', this.keydownHandler, true);
      document.removeEventListener('keyup', this.keyupHandler!, true);
      this.keydownHandler = null;
      this.keyupHandler = null;
    }
    super.unmount();
  }

  override setPosition(): void {}
}
