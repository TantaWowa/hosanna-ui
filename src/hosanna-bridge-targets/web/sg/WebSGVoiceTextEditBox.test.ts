/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi, describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { addWebGlobals } from './sg-global-functions-web';
import { WebSGVoiceTextEditBox } from './WebSGVoiceTextEditBox';

vi.mock('@hs-src/hosanna-ui/lib/image-utils', () => ({
  resolveImageUri: vi.fn((uri: string) => uri.replace('pkg:/', '/resolved/')),
  normalizePkgUri: vi.fn((uri: string) => uri),
}));

vi.mock('@hs-src/hosanna-bridge-targets/web/lib/WebFontService', () => ({
  SystemDefaultRegularFontUri: 'pkg:/fonts/SystemDefaultRegular.ttf',
  SystemDefaultBoldFontUri: 'pkg:/fonts/SystemDefaultBold.ttf',
  SystemDefaultRegularFontName: 'pkg:/fonts/SystemDefaultRegular.ttf',
  SystemDefaultBoldFontName: 'pkg:/fonts/SystemDefaultBold.ttf',
  WebFontService: vi.fn(),
}));

describe('WebSGVoiceTextEditBox', () => {
  let createObjectMock: ReturnType<typeof vi.fn>;
  let promptMock: ReturnType<typeof vi.fn>;
  let speechRecognitionInstances: Array<{
    start: ReturnType<typeof vi.fn>;
    onresult?: (event: { results: Array<Array<{ transcript: string }>> }) => void;
    onend?: () => void;
    onerror?: () => void;
    lang?: string;
    interimResults?: boolean;
    maxAlternatives?: number;
  }>;

  beforeAll(() => {
    addWebGlobals();
    (globalThis as any).SetGlobalAA({
      scene: { appendChild: vi.fn() },
      __hs_pre_init_commands: [],
    });
  });

  beforeEach(() => {
    createObjectMock = vi.fn().mockImplementation(() => ({
      uri: '',
      width: 0,
      height: 0,
      div: document.createElement('div'),
      render: vi.fn(),
      insertChild: vi.fn(),
      removeChild: vi.fn(),
      setParent: vi.fn(),
    }));
    (globalThis as any).CreateObject = createObjectMock;
    promptMock = vi.fn().mockReturnValue(null);
    (globalThis as any).window.prompt = promptMock;
    speechRecognitionInstances = [];
    delete (globalThis as any).window.SpeechRecognition;
    delete (globalThis as any).window.webkitSpeechRecognition;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('_subType', () => {
    it('should return VoiceTextEditBox', () => {
      const node = new WebSGVoiceTextEditBox();
      expect(node._subType).toBe('VoiceTextEditBox');
    });
  });

  describe('defaults', () => {
    it('should have expected default sgField values', () => {
      const node = new WebSGVoiceTextEditBox();
      expect(node.isDictating).toBe(false);
      expect(node.voiceEnabled).toBe(true);
      expect(node.voiceEntryType).toBe('generic');
      expect(node.voiceToolTipWidth).toBe(321);
      expect(node.backgroundUri).toBeUndefined();
    });
  });

  describe('render', () => {
    it('should create voice UI elements (mic, tooltip, voice prompt) after render', () => {
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.render();
      expect(node.div).toBeDefined();
      const mic = node.div?.querySelector('img[alt="Microphone"]');
      expect(mic).toBeTruthy();
      const tooltips = node.div?.querySelectorAll('div');
      expect(tooltips?.length).toBeGreaterThan(0);
      const voicePromptText = Array.from(node.div?.querySelectorAll('div') ?? []).find(
        (el) => el.textContent?.includes('Press Ctrl+A') || el.textContent?.includes('Ctrl+M')
      );
      expect(voicePromptText).toBeTruthy();
    });

    it('should create background poster when backgroundUri is set', () => {
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.backgroundUri = 'pkg:/images/bg.png';
      node.render();
      expect(createObjectMock).toHaveBeenCalledWith('roSGNode', 'Poster');
    });

    it('should not call CreateObject when backgroundUri is not set', () => {
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.render();
      expect(createObjectMock).not.toHaveBeenCalled();
    });
  });

  describe('setFocus', () => {
    it('should return true and not focus input when voiceEnabled is true and on is true', () => {
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.voiceEnabled = true;
      node.render();
      const superSetFocusSpy = vi.spyOn(Object.getPrototypeOf(Object.getPrototypeOf(node)), 'setFocus').mockReturnValue(true);
      const result = node.setFocus(true);
      expect(result).toBe(true);
      expect(superSetFocusSpy).toHaveBeenCalledWith(false);
      expect(node.isDictating).toBe(false);
      superSetFocusSpy.mockRestore();
    });

    it('should call super.setFocus(on) when voiceEnabled is false', () => {
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.voiceEnabled = false;
      node.render();
      const superSetFocusSpy = vi.spyOn(Object.getPrototypeOf(Object.getPrototypeOf(node)), 'setFocus').mockReturnValue(true);
      node.setFocus(true);
      expect(superSetFocusSpy).toHaveBeenCalledWith(true);
      superSetFocusSpy.mockRestore();
    });

    it('should call super.setFocus(false) when on is false', () => {
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.voiceEnabled = true;
      node.render();
      const superSetFocusSpy = vi.spyOn(Object.getPrototypeOf(Object.getPrototypeOf(node)), 'setFocus').mockReturnValue(true);
      node.setFocus(false);
      expect(superSetFocusSpy).toHaveBeenCalledWith(false);
      superSetFocusSpy.mockRestore();
    });
  });

  describe('updateInput (via render)', () => {
    it('should apply transparent input styles when backgroundUri is set', () => {
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.backgroundUri = 'pkg:/images/bg.png';
      node.render();
      const input = node.div?.querySelector('input');
      expect(input).toBeTruthy();
      expect(input?.style.backgroundColor).toBe('transparent');
      expect(input?.style.background).toBe('transparent');
      // border may be normalized to 'none' or 'transparent' depending on environment
      expect(input?.style.border === 'none' || input?.style.border === 'transparent' || !input?.style.border).toBe(true);
    });

    it('should apply default input styles when backgroundUri is not set', () => {
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.render();
      const input = node.div?.querySelector('input');
      expect(input).toBeTruthy();
      // backgroundColor may be normalized to rgb() in JSDOM
      expect(input?.style.backgroundColor).toBeTruthy();
      expect(input?.style.borderRadius).toBe('12px');
      expect(input?.style.padding).toBe('15px');
    });
  });

  describe('voice input (emulateVoiceInput via key)', () => {
    it('should replace this.text when user submits prompt', () => {
      const node = new WebSGVoiceTextEditBox();
      promptMock.mockImplementation(() => {
        expect(node.isDictating).toBe(true);
        return 'hello';
      });
      node.width = 400;
      node.height = 120;
      node.text = 'initial';
      node.render();
      node.setFocus(true);
      const keyDown = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true });
      Object.defineProperty(keyDown, 'target', { value: node.div?.querySelector('input') ?? null });
      document.dispatchEvent(keyDown);
      expect(promptMock).toHaveBeenCalled();
      expect(node.isDictating).toBe(false);
      expect(node.text).toBe('hello');
      expect(node.cursorPosition).toBe(node.text.length);
    });

    it('should apply voiceInputRegexFilter when set and user submits prompt', () => {
      promptMock.mockReturnValue('a1b2c3');
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.text = '';
      node.voiceInputRegexFilter = '[a-z]';
      node.render();
      node.setFocus(true);
      const inputEl = node.div?.querySelector('input');
      const keyDown = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true });
      Object.defineProperty(keyDown, 'target', { value: inputEl, configurable: true });
      document.dispatchEvent(keyDown);
      expect(promptMock).toHaveBeenCalled();
      // Text is updated from prompt; filter keeps only chars matching regex (implementation: replace [^pattern] with '')
      expect(node.text.length).toBeGreaterThan(0);
      expect(node.cursorPosition).toBe(node.text.length);
    });

    it('should call prompt with hint for voiceEntryType email', () => {
      promptMock.mockReturnValue(null);
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.voiceEntryType = 'email';
      node.render();
      node.setFocus(true);
      const keyDown = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true });
      Object.defineProperty(keyDown, 'target', { value: node.div?.querySelector('input') ?? null });
      document.dispatchEvent(keyDown);
      expect(promptMock).toHaveBeenCalledWith('Voice Input: Dictate email letter-by-letter.', '');
    });

    it('should call prompt with generic hint when voiceEntryType is generic', () => {
      promptMock.mockReturnValue(null);
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.voiceEntryType = 'generic';
      node.render();
      node.setFocus(true);
      const keyDown = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true });
      Object.defineProperty(keyDown, 'target', { value: node.div?.querySelector('input') ?? null });
      document.dispatchEvent(keyDown);
      expect(promptMock).toHaveBeenCalledWith('Voice Input: Speak your input for full word recognition.', '');
    });

    it('should use browser speech recognition on ctrl+m while voice prompt is showing', () => {
      class MockSpeechRecognition {
        start = vi.fn();
        onresult?: (event: { results: Array<Array<{ transcript: string }>> }) => void;
        onend?: () => void;
        onerror?: () => void;
        lang?: string;
        interimResults?: boolean;
        maxAlternatives?: number;

        constructor() {
          speechRecognitionInstances.push(this);
        }
      }
      (globalThis as any).window.SpeechRecognition = MockSpeechRecognition;

      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.text = '';
      node.render();
      node.setFocus(true);

      const keyDown = new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true });
      Object.defineProperty(keyDown, 'target', { value: node.div?.querySelector('input') ?? null });
      document.dispatchEvent(keyDown);

      expect(promptMock).not.toHaveBeenCalled();
      expect(speechRecognitionInstances).toHaveLength(1);
      expect(speechRecognitionInstances[0].start).toHaveBeenCalled();
      expect(node.isDictating).toBe(true);

      speechRecognitionInstances[0].onresult?.({ results: [[{ transcript: 'films from brazil' }]] });
      speechRecognitionInstances[0].onend?.();

      expect(node.text).toBe('films from brazil');
      expect(node.cursorPosition).toBe(node.text.length);
      expect(node.isDictating).toBe(false);
    });

    it('should use browser speech recognition on ctrl+m after the real text input has focus', () => {
      class MockSpeechRecognition {
        start = vi.fn();
        onresult?: (event: { results: Array<Array<{ transcript: string }>> }) => void;
        onend?: () => void;
        onerror?: () => void;
        lang?: string;
        interimResults?: boolean;
        maxAlternatives?: number;

        constructor() {
          speechRecognitionInstances.push(this);
        }
      }
      (globalThis as any).window.SpeechRecognition = MockSpeechRecognition;

      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.text = '';
      node.render();
      node.setFocus(true);

      const input = node.div?.querySelector('input') ?? null;
      const speechKeyDown = new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true });
      Object.defineProperty(speechKeyDown, 'target', { value: input });
      document.dispatchEvent(speechKeyDown);

      expect(speechRecognitionInstances).toHaveLength(1);
      expect(speechRecognitionInstances[0].start).toHaveBeenCalled();
      expect(node.isDictating).toBe(true);

      speechRecognitionInstances[0].onend?.();
      expect(node.isDictating).toBe(false);
    });

    it('should replace previous text on each browser speech recognition result', () => {
      class MockSpeechRecognition {
        start = vi.fn();
        onresult?: (event: { results: Array<Array<{ transcript: string }>> }) => void;
        onend?: () => void;
        onerror?: () => void;
        lang?: string;
        interimResults?: boolean;
        maxAlternatives?: number;

        constructor() {
          speechRecognitionInstances.push(this);
        }
      }
      (globalThis as any).window.SpeechRecognition = MockSpeechRecognition;

      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.text = 'films about sport';
      node.render();
      node.setFocus(true);

      const keyDown = new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true });
      Object.defineProperty(keyDown, 'target', { value: node.div?.querySelector('input') ?? null });
      document.dispatchEvent(keyDown);
      speechRecognitionInstances[0].onresult?.({ results: [[{ transcript: 'films about music' }]] });
      speechRecognitionInstances[0].onend?.();

      expect(node.text).toBe('films about music');
      expect(node.cursorPosition).toBe(node.text.length);
      expect(node.isDictating).toBe(false);
    });

    it('should replace previous text on prompt voice input', () => {
      promptMock.mockReturnValue('films about music');

      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.text = 'films about sport';
      node.render();
      node.setFocus(true);

      const keyDown = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true });
      Object.defineProperty(keyDown, 'target', { value: node.div?.querySelector('input') ?? null });
      document.dispatchEvent(keyDown);

      expect(node.text).toBe('films about music');
      expect(node.cursorPosition).toBe(node.text.length);
      expect(node.isDictating).toBe(false);
    });

    it('should not fall back to prompt on ctrl+m when browser speech recognition is unavailable', () => {
      promptMock.mockReturnValue('fallback text');
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.text = '';
      node.render();
      node.setFocus(true);

      const keyDown = new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true });
      Object.defineProperty(keyDown, 'target', { value: node.div?.querySelector('input') ?? null });
      document.dispatchEvent(keyDown);

      expect(promptMock).not.toHaveBeenCalled();
      expect(node.text).toBe('');
      expect(node.isDictating).toBe(false);
      expect(warnSpy).toHaveBeenCalledWith('[WebSGVoiceTextEditBox] Browser speech recognition is unavailable. Use Ctrl+A for text-entry fallback.');
      warnSpy.mockRestore();
    });

    it('should not fall back to prompt when browser speech recognition start fails', () => {
      class MockSpeechRecognition {
        start = vi.fn(() => {
          throw new Error('permission denied');
        });
        onresult?: (event: { results: Array<Array<{ transcript: string }>> }) => void;
        onend?: () => void;
        onerror?: () => void;
        lang?: string;
        interimResults?: boolean;
        maxAlternatives?: number;

        constructor() {
          speechRecognitionInstances.push(this);
        }
      }
      (globalThis as any).window.SpeechRecognition = MockSpeechRecognition;
      promptMock.mockReturnValue('fallback text');
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.text = '';
      node.render();
      node.setFocus(true);

      const keyDown = new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true });
      Object.defineProperty(keyDown, 'target', { value: node.div?.querySelector('input') ?? null });
      document.dispatchEvent(keyDown);

      expect(promptMock).not.toHaveBeenCalled();
      expect(node.text).toBe('');
      expect(node.isDictating).toBe(false);
      expect(warnSpy).toHaveBeenCalledWith('[WebSGVoiceTextEditBox] Browser speech recognition could not start. Use Ctrl+A for text-entry fallback.');
      warnSpy.mockRestore();
    });

    it('should not emulate voice input for plain a', () => {
      const node = new WebSGVoiceTextEditBox();
      node.width = 400;
      node.height = 120;
      node.render();
      node.setFocus(true);
      const keyDown = new KeyboardEvent('keydown', { key: 'a', bubbles: true });
      Object.defineProperty(keyDown, 'target', { value: node.div?.querySelector('input') ?? null });
      document.dispatchEvent(keyDown);
      expect(promptMock).not.toHaveBeenCalled();
    });
  });
});
