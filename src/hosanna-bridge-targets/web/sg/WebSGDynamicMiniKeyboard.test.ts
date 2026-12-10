import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { WebSGDynamicMiniKeyboard } from './WebSGDynamicMiniKeyboard';
import { WebSGGroup } from './WebSGGroup';
import { addWebGlobals } from './sg-global-functions-web';

describe('WebSGDynamicMiniKeyboard', () => {
  const storage = new Map<string, string>();

  beforeEach(() => {
    document.body.innerHTML = '';
    storage.clear();
    Object.defineProperty(window, 'localStorage', {
      value: {
        clear: () => storage.clear(),
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
      },
      configurable: true,
    });
    addWebGlobals();
    SetGlobalAA({ scene: new WebSGGroup() });
  });

  it('renders a browser combo-box history for previously entered values', () => {
    window.localStorage.setItem('hosanna.web.sg.keyboardHistory', JSON.stringify(['kurosawa', 'bergman']));

    const keyboard = new WebSGDynamicMiniKeyboard();
    keyboard.render();

    const input = keyboard._inputElement!;
    expect(input.getAttribute('list')).toBe('hosanna-web-sg-keyboard-history');

    const options = Array.from(keyboard.div!.querySelectorAll('datalist option')).map(option => option.getAttribute('value'));
    expect(options).toEqual(['kurosawa', 'bergman']);
  });

  it('adds committed input values to browser history', () => {
    const keyboard = new WebSGDynamicMiniKeyboard();
    keyboard.render();

    const input = keyboard._inputElement!;
    input.value = 'varda';
    input.dispatchEvent(new Event('change'));

    expect(JSON.parse(window.localStorage.getItem('hosanna.web.sg.keyboardHistory')!)).toEqual(['varda']);
  });
});
