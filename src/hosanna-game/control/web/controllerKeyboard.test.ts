import { describe, expect, it } from 'vitest';
import { getDefaultControllerKeyBindings, resolveControllerKeyBinding } from './controllerKeyboard';

describe('controller keyboard bindings', () => {
  it('maps arrows and WASD to left-stick directions', () => {
    expect(resolveControllerKeyBinding('ArrowUp')).toMatchObject({ control: 'leftStick', x: 0, y: -1 });
    expect(resolveControllerKeyBinding('KeyA')).toMatchObject({ control: 'leftStick', x: -1, y: 0 });
  });

  it('maps action and back keys', () => {
    expect(resolveControllerKeyBinding('Enter')).toMatchObject({ control: 'a' });
    expect(resolveControllerKeyBinding('Space')).toMatchObject({ control: 'a' });
    expect(resolveControllerKeyBinding('Escape')).toMatchObject({ control: 'back' });
    expect(resolveControllerKeyBinding('Backspace')).toMatchObject({ control: 'back' });
  });

  it('allows custom bindings', () => {
    expect(resolveControllerKeyBinding('Digit1', [{ key: 'Digit1', control: 'start' }])).toMatchObject({ control: 'start' });
    expect(getDefaultControllerKeyBindings()).not.toBe(getDefaultControllerKeyBindings());
  });
});

