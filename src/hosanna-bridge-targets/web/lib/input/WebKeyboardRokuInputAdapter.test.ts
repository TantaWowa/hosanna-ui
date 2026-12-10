import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HS_ROKU_GLOBAL_INPUT_MANAGER } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import { WebKeyboardRokuInputAdapter } from './WebKeyboardRokuInputAdapter';

describe('WebKeyboardRokuInputAdapter', () => {
  let addEventListenerSpy: ReturnType<typeof vi.fn>;
  let removeEventListenerSpy: ReturnType<typeof vi.fn>;
  let keydownHandler!: (event: KeyboardEvent) => void;
  let keyupHandler!: (event: KeyboardEvent) => void;
  let onKeyEvent: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    SetGlobalAA({});
    onKeyEvent = vi.fn();
    GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER] = { onKeyEvent };
    addEventListenerSpy = vi.fn().mockImplementation((type: string, handler: (event: KeyboardEvent) => void) => {
      if (type === 'keydown') keydownHandler = handler;
      if (type === 'keyup') keyupHandler = handler;
    });
    removeEventListenerSpy = vi.fn();
    vi.spyOn(document, 'addEventListener').mockImplementation(addEventListenerSpy as never);
    vi.spyOn(document, 'removeEventListener').mockImplementation(removeEventListenerSpy as never);
    vi.spyOn(window, 'addEventListener').mockImplementation(() => undefined);
    vi.spyOn(window, 'removeEventListener').mockImplementation(() => undefined);
  });

  afterEach(() => {
    document.body.textContent = '';
    vi.restoreAllMocks();
  });

  it('forwards browser keydown and keyup to the Roku input manager', () => {
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);

    keydownHandler({ key: 'ArrowRight', preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keyupHandler({ key: 'ArrowRight', preventDefault: vi.fn() } as unknown as KeyboardEvent);

    expect(onKeyEvent).toHaveBeenNthCalledWith(1, 'ArrowRight', true);
    expect(onKeyEvent).toHaveBeenNthCalledWith(2, 'ArrowRight', false);
  });

  it('forwards remote-style browser aliases without dispatching hsinput directly', () => {
    const dispatchInputEvent = vi.fn();
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({ dispatchInputEvent } as never);

    keydownHandler({ key: 'Enter', preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keyupHandler({ key: 'Enter', preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keydownHandler({ key: 'Backspace', preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keyupHandler({ key: 'Backspace', preventDefault: vi.fn() } as unknown as KeyboardEvent);

    expect(onKeyEvent.mock.calls).toEqual([
      ['Enter', true],
      ['Enter', false],
      ['Backspace', true],
      ['Backspace', false],
    ]);
    expect(dispatchInputEvent).not.toHaveBeenCalled();
  });

  it('does not intercept printable text keys for browser text input', () => {
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);
    const preventDefault = vi.fn();

    keydownHandler({ key: 'a', preventDefault } as unknown as KeyboardEvent);
    keyupHandler({ key: 'a', preventDefault } as unknown as KeyboardEvent);
    keydownHandler({ key: 'p', preventDefault } as unknown as KeyboardEvent);
    keyupHandler({ key: 'p', preventDefault } as unknown as KeyboardEvent);

    expect(onKeyEvent).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it('forwards Space as the Roku Play key while preserving its held lifecycle', () => {
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);

    keydownHandler({ key: ' ', code: 'Space', preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keydownHandler({ key: ' ', code: 'Space', repeat: true, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keyupHandler({ key: ' ', code: 'Space', preventDefault: vi.fn() } as unknown as KeyboardEvent);

    expect(onKeyEvent.mock.calls).toEqual([
      ['Space', true],
      ['Space', false],
    ]);
  });

  it('forwards browser media Play and Pause aliases to the Roku input manager', () => {
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);

    for (const key of ['MediaPlay', 'MediaPause', 'MediaPlayPause']) {
      keydownHandler({ key, code: key, preventDefault: vi.fn() } as unknown as KeyboardEvent);
      keyupHandler({ key, code: key, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    }
    keydownHandler({ key: 'Unidentified', code: 'MediaPlayPause', preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keyupHandler({ key: 'Unidentified', code: 'MediaPlayPause', preventDefault: vi.fn() } as unknown as KeyboardEvent);

    expect(onKeyEvent.mock.calls).toEqual([
      ['MediaPlay', true],
      ['MediaPlay', false],
      ['MediaPause', true],
      ['MediaPause', false],
      ['MediaPlayPause', true],
      ['MediaPlayPause', false],
      ['MediaPlayPause', true],
      ['MediaPlayPause', false],
    ]);
  });

  it('forwards a code-only media key globally and releases it after DOM focus changes', () => {
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);
    const input = document.createElement('input');
    const button = document.createElement('button');

    keydownHandler({
      key: 'Unidentified',
      code: 'MediaPlayPause',
      target: input,
      preventDefault: vi.fn(),
    } as unknown as KeyboardEvent);
    keyupHandler({
      key: 'Unidentified',
      code: 'MediaPlayPause',
      target: button,
      ctrlKey: true,
      preventDefault: vi.fn(),
    } as unknown as KeyboardEvent);

    expect(onKeyEvent.mock.calls).toEqual([
      ['MediaPlayPause', true],
      ['MediaPlayPause', false],
    ]);
  });

  it('maps shift+8 to the * remote key for both press and release', () => {
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);

    keydownHandler({ key: '8', code: 'Digit8', shiftKey: true, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keyupHandler({ key: '8', code: 'Digit8', shiftKey: true, preventDefault: vi.fn() } as unknown as KeyboardEvent);

    expect(onKeyEvent.mock.calls).toEqual([
      ['*', true],
      ['*', false],
    ]);
  });

  it('releases the * key by the recorded press even after shift is released first', () => {
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);

    keydownHandler({ key: '8', code: 'Digit8', shiftKey: true, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    // The 8 key is released after shift, so shiftKey is no longer set on keyup.
    keyupHandler({ key: '8', code: 'Digit8', shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent);

    expect(onKeyEvent.mock.calls).toEqual([
      ['*', true],
      ['*', false],
    ]);
  });

  it('does not emit a * release on a keyup whose keydown was never recorded', () => {
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);

    // No prior keydown was recorded (e.g. it landed on an excluded target or
    // while disabled), so the shift+8 keyup must not fabricate a release.
    keyupHandler({ key: '8', code: 'Digit8', shiftKey: true, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keyupHandler({ key: '*', preventDefault: vi.fn() } as unknown as KeyboardEvent);

    expect(onKeyEvent).not.toHaveBeenCalled();
  });

  it('does not emit a release on an unmatched non-character keyup', () => {
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);

    keyupHandler({ key: 'ArrowDown', preventDefault: vi.fn() } as unknown as KeyboardEvent);

    expect(onKeyEvent).not.toHaveBeenCalled();
  });

  it('ignores repeated browser keydown events so held keys can become Roku long presses', () => {
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);

    keydownHandler({ key: 'ArrowRight', repeat: false, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keydownHandler({ key: 'ArrowRight', repeat: true, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keydownHandler({ key: 'ArrowRight', repeat: true, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keyupHandler({ key: 'ArrowRight', preventDefault: vi.fn() } as unknown as KeyboardEvent);

    expect(onKeyEvent).toHaveBeenCalledTimes(2);
    expect(onKeyEvent).toHaveBeenNthCalledWith(1, 'ArrowRight', true);
    expect(onKeyEvent).toHaveBeenNthCalledWith(2, 'ArrowRight', false);
  });

  it('captures media before editable targets stop propagation while leaving their Space input untouched', () => {
    vi.restoreAllMocks();
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);
    const input = document.createElement('input');
    const button = document.createElement('button');
    const select = document.createElement('select');
    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { configurable: true, value: true });
    document.body.append(input, button, select, editable);
    input.addEventListener('keydown', event => event.stopPropagation());
    button.addEventListener('keyup', event => event.stopPropagation());

    try {
      input.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Unidentified', code: 'MediaPlayPause', bubbles: true, cancelable: true,
      }));
      button.dispatchEvent(new KeyboardEvent('keyup', {
        key: 'Unidentified', code: 'MediaPlayPause', bubbles: true, cancelable: true, metaKey: true,
      }));

      for (const target of [select, editable]) {
        target.dispatchEvent(new KeyboardEvent('keydown', {
          key: ' ', code: 'Space', bubbles: true, cancelable: true,
        }));
        target.dispatchEvent(new KeyboardEvent('keyup', {
          key: ' ', code: 'Space', bubbles: true, cancelable: true,
        }));
      }

      expect(onKeyEvent.mock.calls).toEqual([
        ['MediaPlayPause', true],
        ['MediaPlayPause', false],
      ]);
    } finally {
      adapter.detach();
    }
  });

  it('captures overlay navigation before editable targets and releases Back after capture closes', () => {
    vi.restoreAllMocks();
    let captureActive = true;
    onKeyEvent.mockImplementation((key: string, pressed: boolean) => {
      if (key === 'Escape' && pressed) captureActive = false;
      return true;
    });
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({ isSystemKeyCaptureActive: () => captureActive } as never);
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.addEventListener('keydown', event => event.stopPropagation());
    input.addEventListener('keyup', event => event.stopPropagation());

    try {
      for (const [key, code] of [
        ['ArrowRight', 'ArrowRight'],
        ['Enter', 'Enter'],
        ['Escape', 'Escape'],
      ]) {
        input.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
        input.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }));
      }

      expect(onKeyEvent.mock.calls).toEqual([
        ['ArrowRight', true], ['ArrowRight', false],
        ['Enter', true], ['Enter', false],
        ['Escape', true], ['Escape', false],
      ]);

      input.dispatchEvent(new KeyboardEvent('keydown', {
        key: ' ', code: 'Space', bubbles: true, cancelable: true,
      }));
      input.dispatchEvent(new KeyboardEvent('keyup', {
        key: ' ', code: 'Space', bubbles: true, cancelable: true,
      }));
      expect(onKeyEvent).toHaveBeenCalledTimes(6);
    } finally {
      adapter.detach();
    }
  });

  it('releases media holds on blur, hidden visibility, and detach before a later keyup', () => {
    vi.restoreAllMocks();
    const originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
    const adapter = new WebKeyboardRokuInputAdapter();
    adapter.attach({} as never);
    const mediaEvent = (type: 'keydown' | 'keyup') => new KeyboardEvent(type, {
      key: 'MediaPlay', code: 'MediaPlay', bubbles: true, cancelable: true,
    });

    try {
      document.body.dispatchEvent(mediaEvent('keydown'));
      window.dispatchEvent(new Event('blur'));
      document.body.dispatchEvent(mediaEvent('keyup'));

      document.body.dispatchEvent(mediaEvent('keydown'));
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      document.body.dispatchEvent(mediaEvent('keyup'));

      document.body.dispatchEvent(mediaEvent('keydown'));
      adapter.detach();
      document.body.dispatchEvent(mediaEvent('keyup'));

      expect(onKeyEvent.mock.calls).toEqual([
        ['MediaPlay', true], ['MediaPlay', false],
        ['MediaPlay', true], ['MediaPlay', false],
        ['MediaPlay', true], ['MediaPlay', false],
      ]);
    } finally {
      adapter.detach();
      if (originalHidden) Object.defineProperty(document, 'hidden', originalHidden);
      else Reflect.deleteProperty(document, 'hidden');
    }
  });
});
