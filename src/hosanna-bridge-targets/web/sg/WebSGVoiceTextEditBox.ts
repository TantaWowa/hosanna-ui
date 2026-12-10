import { resolveImageUri, normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNVoiceTextEditBox } from '../../common/sg-api';
import { SystemDefaultRegularFontUri } from '../lib/WebFontService';
import { WebSGTextEditBox } from './WebSGTextEditBox';
import { WebSGPoster } from './WebSGPoster';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const CreateObject: <T = any>(objectType: string, ...args: any[]) => T;
export class WebSGVoiceTextEditBox extends WebSGTextEditBox implements ISGNVoiceTextEditBox {
  @sgField isDictating: boolean = false;
  @sgField voiceEnabled: boolean = true;
  @sgField voiceEntryType: string = 'generic';
  @sgField voiceInputRegexFilter?: string;
  @sgField voiceToolTipWidth: number = 321; // FHD default
  @sgField backgroundUri?: string;
  @sgField backgroundBlendColor?: string;

  private _micIconElement: HTMLImageElement | null = null;
  private _tooltipElement: HTMLDivElement | null = null;
  private _voicePromptElement: HTMLDivElement | null = null;
  private _isPromptShowing = false;
  private _voiceKeyHandler: ((event: KeyboardEvent) => void) | null = null;
  private _backgroundPoster: WebSGPoster | null = null;
  private _speechRecognition: {
    lang?: string;
    interimResults?: boolean;
    maxAlternatives?: number;
    start: () => void;
    onresult?: (event: { results: Array<Array<{ transcript: string }>> }) => void;
    onend?: () => void;
    onerror?: () => void;
  } | null = null;

  override get _subType(): string {
    return 'VoiceTextEditBox';
  }

  override render(): void {
    if (this.backgroundUri) {
      // Optimization to avoid recreating on every render
      if (!this._backgroundPoster) {
        this._backgroundPoster = CreateObject<WebSGPoster>('roSGNode', 'Poster');
        this.insertChild(this._backgroundPoster, 0);
      }
      this._backgroundPoster.uri = this.backgroundUri;
      this._backgroundPoster.width = this.width;
      this._backgroundPoster.height = this.height;
      this._backgroundPoster.blendColor = this.backgroundBlendColor || '#ffffff';
      this._backgroundPoster.render();
      // Ensure background poster is behind input and centered relative to input
      if (this._backgroundPoster.div) {
        const d = this.getDpiScale();
        this._backgroundPoster.div.style.zIndex = '0';
        this._backgroundPoster.div.style.position = 'absolute';
        const posterWidth = this._backgroundPoster.width || this.width;
        const posterHeight = this._backgroundPoster.height || this.height;
        const leftOffset = (this.width - posterWidth) / 2;
        const topOffset = (this.height - posterHeight) / 2;
        this._backgroundPoster.div.style.left = `${leftOffset * d}px`;
        this._backgroundPoster.div.style.top = `${topOffset * d}px`;
      }
    } else if (this._backgroundPoster) {
      this.removeChild(this._backgroundPoster);
      this._backgroundPoster = null;
    }

    super.render();

    if (!this._micIconElement) {
      this.createVoiceUI();
    }
    this.updateVoiceUI();
  }

  override setFocus(on: boolean): boolean {
    if (on && this.voiceEnabled) {
      // For voice input, don't focus the text input, just show the voice UI
      super.setFocus(false); // Call parent but don't focus input
      this.updateVoiceUI(); // Make sure mic icon is visible
      if (!this._isPromptShowing) {
        this.showEmulateAudioPrompt();
      }
      return true;
    } else {
      this.hideVoicePrompt();
      // For regular text input, use normal focus behavior
      return super.setFocus(on);
    }
  }

  private createVoiceUI(): void {
    if (!this.div) return;
    const d = this.getDpiScale();

    // Microphone input icon
    const micIcon = document.createElement('img');
    const micIconUri = resolveImageUri('pkg:/assets/images/icons/microphone.png');
    micIcon.src = micIconUri;
    micIcon.style.position = 'absolute';
    micIcon.style.right = `${15 * d}px`;
    micIcon.style.top = `${30 * d}px`;
    micIcon.style.transform = 'translateY(-50%)';
    micIcon.style.width = `${24 * d}px`;
    micIcon.style.height = `${24 * d}px`;
    micIcon.alt = 'Microphone';
    this.div.appendChild(micIcon);
    this._micIconElement = micIcon;

    // Tooltip
    const tooltip = document.createElement('div');
    tooltip.style.position = 'absolute';
    tooltip.style.bottom = '100%';
    tooltip.style.right = `${10 * d}px`;
    tooltip.style.backgroundColor = '#333';
    tooltip.style.color = 'white';
    tooltip.style.padding = `${4 * d}px ${4 * d}px`;
    tooltip.style.borderRadius = `${4 * d}px`;
    tooltip.style.fontSize = `${12 * d}px`;
    tooltip.style.display = 'none';
    tooltip.textContent = 'Voice input enabled';
    this.div.appendChild(tooltip);
    this._tooltipElement = tooltip;

    // Voice prompt: white frame with transparent center so the input is visible
    const voicePrompt = document.createElement('div');
    voicePrompt.style.position = 'absolute';
    voicePrompt.style.top = `${-10 * d}px`;
    voicePrompt.style.height = `${180 * d}px`;
    voicePrompt.style.borderRadius = `${12 * d}px`;
    voicePrompt.style.left = '0';
    voicePrompt.style.width = `${this.width * d}px`;
    voicePrompt.style.pointerEvents = 'none';
    voicePrompt.style.zIndex = '-1';
    voicePrompt.style.display = 'none';
    voicePrompt.style.boxSizing = 'border-box';

    const frameThickness = 10 * d;
    const transparentAreaHeight = 50 * d;

    const topBar = document.createElement('div');
    topBar.style.position = 'absolute';
    topBar.style.left = '0';
    topBar.style.top = '0';
    topBar.style.right = '0';
    topBar.style.height = `${frameThickness}px`;
    topBar.style.backgroundColor = '#ffffff';
    topBar.style.borderRadius = `${12 * d}px ${12 * d}px 0 0`;
    voicePrompt.appendChild(topBar);

    const leftBar = document.createElement('div');
    leftBar.style.position = 'absolute';
    leftBar.style.left = '0';
    leftBar.style.top = '0';
    leftBar.style.width = `${frameThickness}px`;
    leftBar.style.bottom = '0';
    leftBar.style.backgroundColor = '#ffffff';
    voicePrompt.appendChild(leftBar);

    const rightBar = document.createElement('div');
    rightBar.style.position = 'absolute';
    rightBar.style.right = '0';
    rightBar.style.top = '0';
    rightBar.style.width = `${frameThickness}px`;
    rightBar.style.bottom = '0';
    rightBar.style.backgroundColor = '#ffffff';
    voicePrompt.appendChild(rightBar);

    const bottomBar = document.createElement('div');
    bottomBar.style.position = 'absolute';
    bottomBar.style.left = '0';
    bottomBar.style.right = '0';
    bottomBar.style.top = `${frameThickness + transparentAreaHeight}px`;
    bottomBar.style.bottom = '0';
    bottomBar.style.backgroundColor = '#ffffff';
    bottomBar.style.borderRadius = `0 0 ${12 * d}px ${12 * d}px`;
    voicePrompt.appendChild(bottomBar);


    // Text container at bottom of wrapper
    const textContainer = document.createElement('div');
    textContainer.style.position = 'absolute';
    textContainer.style.bottom = `${20 * d}px`;
    textContainer.style.left = '0';
    textContainer.style.right = '0';
    textContainer.style.color = '#000000';
    textContainer.style.fontSize = `${28 * d}px`;
    textContainer.style.fontWeight = 'semibold';
    textContainer.style.fontFamily = `'${normalizePkgUri(SystemDefaultRegularFontUri)}'`;
    textContainer.style.display = 'flex';
    textContainer.style.flexDirection = 'column';
    textContainer.style.alignItems = 'center';

    const micIconUriForPrompt = resolveImageUri('pkg:/assets/images/icons/microphone-square-outline.png');

    const firstLine = document.createElement('div');
    firstLine.style.textAlign = 'center';
    firstLine.textContent = 'Press Ctrl+A';
    textContainer.appendChild(firstLine);

    const secondLine = document.createElement('div');
    secondLine.style.display = 'flex';
    secondLine.style.justifyContent = 'center';
    secondLine.style.alignItems = 'center';
    secondLine.style.gap = `${12 * d}px`;
    secondLine.innerHTML = `<img src="${micIconUriForPrompt}" alt="Microphone" style="width: ${40 * d}px; height: ${40 * d}px; vertical-align: middle;"><span>Ctrl+M: use mic</span>`;
    textContainer.appendChild(secondLine);

    voicePrompt.appendChild(textContainer);
    this.div.appendChild(voicePrompt);
    this._voicePromptElement = voicePrompt;
  }

  private updateVoiceUI(): void {
    if (this._tooltipElement) {
      this._tooltipElement.style.maxWidth = `${this.voiceToolTipWidth * this.getDpiScale()}px`;
    }
    // Update voice prompt (white wrapper) size if it exists
    if (this._voicePromptElement) {
      const d = this.getDpiScale();
      this._voicePromptElement.style.width = `${this.width * d}px`;
      this._voicePromptElement.style.height = `${this.height * 2.5 * d}px`;
    }
    // Hide cursor when voice input is enabled
    if (this._cursorElement) {
      this._cursorElement.style.display = this.voiceEnabled ? 'none' : (this.isManualInputFocused() ? 'block' : 'none');
    }
  }

  private showEmulateAudioPrompt(): void {
    if (!this._voicePromptElement || this._isPromptShowing) return;

    // Show the white wrapper (text is already set in createVoiceUI)
    this._voicePromptElement.style.display = 'block';
    this._isPromptShowing = true;

    this.updateVoiceUI();
    this.updateInput();

    // Remove any previous listener (should not happen, but safe)
    this.removeVoiceKeyListener();

    // Add keyboard listeners only while this component has focus:
    // - Ctrl+A/Cmd+A: prompt-based text emulation
    // - Ctrl+M: browser speech recognition when available
    // Plain "a" must remain available to normal browser text inputs.
    const handleKeyPress = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const isPromptKey = key === 'a' && (event.ctrlKey || event.metaKey) && !event.altKey;
      const isSpeechKey = key === 'm' && event.ctrlKey && !event.metaKey && !event.altKey;
      if (!isPromptKey && !isSpeechKey) return;
      if (!this._isPromptShowing) return;
      if (this.isDictating) return;
      const target = event.target as HTMLElement | null;
      // If the key was pressed in a different input/textarea (e.g. login dialog), do not trigger voice.
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        if (!this.isOwnInputTarget(target)) return;
      }
      event.preventDefault();
      if (isSpeechKey) {
        this.emulateBrowserSpeechInput();
      } else {
        this.emulateVoiceInput();
      }
    };

    this._voiceKeyHandler = handleKeyPress;
    document.addEventListener('keydown', handleKeyPress);
  }

  private removeVoiceKeyListener(): void {
    if (this._voiceKeyHandler) {
      document.removeEventListener('keydown', this._voiceKeyHandler);
      this._voiceKeyHandler = null;
    }
  }

  private hideVoicePrompt(): void {
    this.removeVoiceKeyListener();
    if (this._voicePromptElement) {
      this._voicePromptElement.style.display = 'none';
    }
    this._isPromptShowing = false;
    this.isDictating = false;

    this.updateVoiceUI();
    this.updateInput();
  }

  private isManualInputFocused(): boolean {
    return this.isOwnInputTarget(document.activeElement);
  }

  private isOwnInputTarget(target: Element | null): boolean {
    return Boolean(target && this._inputElement?.isSameNode(target));
  }

  private emulateBrowserSpeechInput(): void {
    const recognitionCtor = this.getSpeechRecognitionConstructor();
    if (!recognitionCtor) {
      console.warn('[WebSGVoiceTextEditBox] Browser speech recognition is unavailable. Use Ctrl+A for text-entry fallback.');
      return;
    }

    const recognition = new recognitionCtor();
    this._speechRecognition = recognition;
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    this.isDictating = true;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) {
        this.applyVoiceInputText(transcript);
      }
    };
    recognition.onend = () => {
      this.isDictating = false;
      this._speechRecognition = null;
    };
    recognition.onerror = () => {
      this.isDictating = false;
      this._speechRecognition = null;
      console.warn('[WebSGVoiceTextEditBox] Browser speech recognition failed. Use Ctrl+A for text-entry fallback.');
    };

    try {
      recognition.start();
    } catch {
      this.isDictating = false;
      this._speechRecognition = null;
      console.warn('[WebSGVoiceTextEditBox] Browser speech recognition could not start. Use Ctrl+A for text-entry fallback.');
    }
  }

  private getSpeechRecognitionConstructor(): (new () => NonNullable<WebSGVoiceTextEditBox['_speechRecognition']>) | undefined {
    const speechWindow = window as typeof window & {
      SpeechRecognition?: new () => NonNullable<WebSGVoiceTextEditBox['_speechRecognition']>;
      webkitSpeechRecognition?: new () => NonNullable<WebSGVoiceTextEditBox['_speechRecognition']>;
    };
    return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
  }

  private emulateVoiceInput(): void {
    // Simulate voice input by prompting for text
    const hint = this.getVoiceEntryHint();
    this.isDictating = true;
    const userInput = window.prompt(`Voice Input: ${hint}`, '');

    if (userInput !== null) {
      let processedInput = userInput;
      if (this.voiceInputRegexFilter) {
        const regex = new RegExp(this.voiceInputRegexFilter);
        processedInput = processedInput.replace(new RegExp(`[^${regex.source}]`, 'g'), '');
      }

      this.applyVoiceInputText(processedInput);
    }

    this.isDictating = false;
  }

  private applyVoiceInputText(input: string): void {
    this.text = input;
    this.cursorPosition = this.text.length;

    // Update the input field immediately
    this.updateInput();
  }

  protected override updateInput(): void {
    super.updateInput();
    if (!this._inputElement) return;
    const input = this._inputElement;

    // When backgroundUri is set, make input transparent to show the background poster
    if (this.backgroundUri) {
      input.style.backgroundColor = 'transparent';
      input.style.background = 'transparent';
      input.style.border = 'none';
      input.style.borderColor = 'transparent';
      input.style.position = 'relative';
      input.style.top = 'auto';
      input.style.left = 'auto';

      // Check if poster exists and has DOM element (may not be rendered yet if updateInput is called before render completes)
      if (this._backgroundPoster?.div) {
        const d = this.getDpiScale();
        const posterWidth = this._backgroundPoster.width || this.width;
        const posterHeight = this._backgroundPoster.height || this.height;
        const leftOffset = (this.width - posterWidth) / 2;
        const topOffset = (this.height - posterHeight) / 2;
        this._backgroundPoster.div.style.left = `${leftOffset * d}px`;
        this._backgroundPoster.div.style.top = `${topOffset * d}px`;
      }
    } else {
      input.style.backgroundColor = '#2a323a';
      input.style.background = '#6b7280';
      input.style.border = this._isPromptShowing ? 'none' : '1px solid #d1d5db';
      // Reset to absolute positioning when no background
      if (this.div) {
        this.div.style.display = '';
        this.div.style.alignItems = '';
        this.div.style.justifyContent = '';
      }
      input.style.position = 'absolute';
      input.style.top = '0';
      input.style.left = '0';
    }

    const d = this.getDpiScale();
    input.style.borderRadius = `${12 * d}px`;
    input.style.padding = `${15 * d}px`;
    input.style.margin = '0';
    input.style.fontSize = `${(this.textFontSize ?? 24) * d}px`;
  }

  private getVoiceEntryHint(): string {
    switch (this.voiceEntryType) {
      case 'email':
        return 'Dictate email letter-by-letter.';
      case 'numeric':
        return 'Dictate numbers letter-by-letter.';
      case 'alphanumeric':
        return 'Dictate numbers and letters letter-by-letter.';
      case 'password':
        return 'Dictate password letter-by-letter.';
      default:
        return 'Speak your input for full word recognition.';
    }
  }
}
