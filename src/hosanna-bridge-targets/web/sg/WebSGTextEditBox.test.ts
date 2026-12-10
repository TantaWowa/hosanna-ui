/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, beforeEach, expect, vi } from 'vitest';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../../hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { WebSGTextEditBox } from './WebSGTextEditBox';
import { addWebGlobals } from './sg-global-functions-web';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';

function createStyle(): CSSStyleDeclaration {
  const customProperties: Record<string, string> = {};
  return {
    setProperty: vi.fn((name: string, value: string) => {
      customProperties[name] = value;
    }),
    removeProperty: vi.fn((name: string) => {
      const previous = customProperties[name] ?? '';
      delete customProperties[name];
      return previous;
    }),
    getPropertyValue: vi.fn((name: string) => customProperties[name] ?? ''),
  } as unknown as CSSStyleDeclaration;
}

describe('WebSGTextEditBox', () => {
  beforeAll(() => {
    // Mock DOM for web environment
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      return {
        tagName,
        style: createStyle(),
        appendChild: vi.fn(),
        setAttribute: vi.fn(),
        removeAttribute: vi.fn(),
        getBoundingClientRect: vi.fn(() => ({ width: 0 })),
      };
    });

    // Mock document.body methods instead of replacing the entire object
    const originalAppendChild = document.body.appendChild;
    const originalRemoveChild = document.body.removeChild;
    document.body.appendChild = vi.fn();
    document.body.removeChild = vi.fn();

    addWebGlobals();
  });

  beforeEach(() => {
    (globalThis as any).SetGlobalAA({});
    _resetCachedDpiScale();
    vi.clearAllMocks();
  });

  describe('properties', () => {
    it('has default values', () => {
      const textEditBox = new WebSGTextEditBox();
      expect(textEditBox.text).toBe('');
      expect(textEditBox.active).toBe(true);
      expect(textEditBox.secureMode).toBe(false);
      expect(textEditBox.cursorPosition).toBe(0);
      expect(textEditBox.hintText).toBe('');
    });

    it('can set secureMode', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.secureMode = true;
      expect(textEditBox.secureMode).toBe(true);
    });

    it('can set text and cursorPosition', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.text = 'hello';
      textEditBox.cursorPosition = 3;
      expect(textEditBox.text).toBe('hello');
      expect(textEditBox.cursorPosition).toBe(3);
    });

    it('can set hintText', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.hintText = 'Enter text';
      expect(textEditBox.hintText).toBe('Enter text');
    });

    it('can set maxTextLength', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.maxTextLength = 100;
      expect(textEditBox.maxTextLength).toBe(100);
    });

    it('can set clearOnDownKey', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.clearOnDownKey = true;
      expect(textEditBox.clearOnDownKey).toBe(true);
    });

    it('scales inner input and cursor DOM when DPI is scaled', () => {
      (globalThis as any).SetGlobalAA({ __hs_dpi_scale: 2 });
      _resetCachedDpiScale();

      const textEditBox = new WebSGTextEditBox();
      textEditBox.width = 200;
      textEditBox.height = 50;
      textEditBox.render();

      const input = textEditBox['_inputElement']!;
      const cursor = textEditBox['_cursorElement']!;
      expect(textEditBox.div!.style.width).toBe('400px');
      expect(input.style.width).toBe('400px');
      expect(input.style.height).toBe('100px');
      expect(input.style.fontSize).toBe('48px');
      expect(cursor.style.width).toBe('6px');
      expect(cursor.style.height).toBe('60px');
    });

    it('scales configured multiline inset and line height with the design resolution', () => {
      (globalThis as any).SetGlobalAA({ __hs_dpi_scale: 2 });
      _resetCachedDpiScale();
      const textEditBox = new WebSGTextEditBox();
      textEditBox.multiline = true;
      textEditBox.textPadding = 16;
      textEditBox.textLineHeight = 24;
      textEditBox.textFontSize = 16;
      textEditBox.render();
      const input = textEditBox['_inputElement']!;
      expect(input.style.padding).toBe('32px');
      expect(input.style.lineHeight).toBe('48px');
      expect(input.style.fontSize).toBe('32px');
      textEditBox.textPadding = 0;
      expect(input.style.padding).toBe('0px');
      textEditBox.textPadding = undefined;
      textEditBox.textLineHeight = undefined;
      expect(input.style.padding).toBe('20px');
      expect(input.style.lineHeight).toBe('normal');
    });

    it('updates the inner DOM input when layout changes renderer width after render', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.width = 300;
      textEditBox.height = 40;
      textEditBox.render();

      textEditBox.width = 1200;
      textEditBox.height = 82;

      const input = textEditBox['_inputElement']!;
      expect(input.style.width).toBe('1200px');
      expect(input.style.height).toBe('82px');
    });

    it('focuses the inner DOM input when renderer focus is enabled', () => {
      const focus = vi.fn();
      const blur = vi.fn();
      vi.mocked(global.document.createElement).mockImplementation((tagName: string) => {
        return {
          tagName,
          style: createStyle(),
          appendChild: vi.fn(),
          setAttribute: vi.fn(),
          removeAttribute: vi.fn(),
          getBoundingClientRect: vi.fn(() => ({ width: 0 })),
          focus,
          blur,
        } as any;
      });

      const textEditBox = new WebSGTextEditBox();
      textEditBox.render();

      textEditBox.setFocus(true);
      textEditBox.setFocus(false);

      expect(focus).toHaveBeenCalled();
      expect(blur).toHaveBeenCalled();
    });

    it('does not cap native input length when maxTextLength is unset', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.render();

      const input = textEditBox['_inputElement']!;
      expect(input.removeAttribute).toHaveBeenCalledWith('maxlength');
      expect(input.maxLength).not.toBe(0);
    });

    it('applies maxTextLength when provided', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.maxTextLength = 12;
      textEditBox.render();

      expect(textEditBox['_inputElement']!.maxLength).toBe(12);
    });

    it('keeps a configured background transparent so the styled parent remains visible', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.backgroundUri = 'pkg:/assets/images/pixel_transparent.png';
      textEditBox.render();

      const input = textEditBox['_inputElement']!;
      expect(input.style.backgroundColor).toBe('transparent');
      expect(input.style.background).toBe('transparent');
      expect(input.style.border).toBe('none');
    });

    it('uses the configured solid background instead of the renderer fallback', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.backgroundColor = '#ffffff';
      textEditBox.textColor = '#272728';
      textEditBox.render();

      const input = textEditBox['_inputElement']!;
      const cursor = textEditBox['_cursorElement']!;
      expect(input.style.backgroundColor).toBe('rgba(255, 255, 255, 1)');
      expect(input.style.background).toBe('rgba(255, 255, 255, 1)');
      expect(input.style.border).toBe('none');
      expect(cursor.style.backgroundColor).toBe('rgba(39, 39, 40, 1)');

      textEditBox.textColor = undefined;
      textEditBox.render();
      expect(input.style.color).toBe('#ffffff');
      expect(cursor.style.backgroundColor).toBe('#ffffff');
    });

    it('accepts zero as a configured numeric background color', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.backgroundColor = 0;
      textEditBox.render();

      const input = textEditBox['_inputElement']!;
      expect(input.style.backgroundColor).toBe('rgba(0, 0, 0, 1)');
      expect(input.style.border).toBe('none');
    });

    it('accepts zero-valued text colors and clears the placeholder color when unset', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.textColor = 0;
      textEditBox.hintTextColor = 0;
      textEditBox.render();

      const input = textEditBox['_inputElement']!;
      const cursor = textEditBox['_cursorElement']!;
      expect(input.style.color).toBe('rgba(0, 0, 0, 1)');
      expect(cursor.style.backgroundColor).toBe('rgba(0, 0, 0, 1)');
      expect(input.style.getPropertyValue('--placeholder-color')).toBe('rgba(0, 0, 0, 1)');

      textEditBox.hintTextColor = undefined;
      textEditBox.render();
      expect(input.style.getPropertyValue('--placeholder-color')).toBe('');
    });

    it('does not reset native selection while the input is focused', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.text = 'hello';
      textEditBox.cursorPosition = 0;
      textEditBox.render();

      const input = textEditBox['_inputElement']!;
      input.selectionStart = 5;
      input.selectionEnd = 5;
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        value: input,
      });

      textEditBox.render();

      expect(input.selectionStart).toBe(5);
      expect(input.selectionEnd).toBe(5);
    });

    it('keeps native text input events out of remote key handling', () => {
      const textEditBox = new WebSGTextEditBox();
      textEditBox.render();

      const input = textEditBox['_inputElement']!;
      const keyEvent = { key: 'a', stopPropagation: vi.fn() };
      const pointerEvent = { stopPropagation: vi.fn() };

      input.onkeydown?.(keyEvent as any);
      input.onkeyup?.(keyEvent as any);
      input.onpointerdown?.(pointerEvent as any);
      input.onmousedown?.(pointerEvent as any);
      input.onclick?.(pointerEvent as any);
      input.ontouchstart?.(pointerEvent as any);

      expect(keyEvent.stopPropagation).toHaveBeenCalledTimes(2);
      expect(pointerEvent.stopPropagation).toHaveBeenCalledTimes(4);
    });
  });
});
