import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameInput } from '../core/GameInput';
import type { GameScreen } from '../core/types';
import { Hs2dSceneMenu } from './Hs2dSceneMenu';

function fakeSurface(width: number, height: number) {
  return {
    GetWidth: () => width,
    GetHeight: () => height,
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  };
}

function screen(): GameScreen {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  };
}

function press(button: 'up' | 'down' | 'ok'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true });
}

function createMenu(selections: string[]): Hs2dSceneMenu {
  return new Hs2dSceneMenu({
    x: 100,
    y: 80,
    title: 'Paused',
    footer: 'OK to confirm',
    items: [
      { id: 'continue', text: 'Continue' },
      { id: 'restart', text: 'Restart Level' },
      { id: 'quit', text: 'Quit' },
    ],
    panel: { x: 60, y: 40, width: 360, height: 280, color: 0x111827dd },
    onSelect: id => selections.push(id),
  });
}

describe('Hs2dSceneMenu', () => {
  beforeEach(() => {
    vi.stubGlobal('CreateObject', vi.fn((kind: string, options: { width: number; height: number }) => {
      if (kind === 'roBitmap') {
        return fakeSurface(options.width, options.height);
      }
      throw new Error('no platform objects in tests: ' + kind);
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('focuses the first item; title and footer labels are not focusable', () => {
    const menu = createMenu([]);

    expect(menu.getFocusedId()).toBe('continue');

    menu.handleInput(press('up'));
    expect(menu.getFocusedId()).toBe('quit'); // wraps over the labels
  });

  it('moves focus with up/down (wrapping) and fires onSelect with the focused id on OK', () => {
    const selections: string[] = [];
    const menu = createMenu(selections);

    expect(menu.handleInput(press('down'))).toBe(true);
    expect(menu.getFocusedId()).toBe('restart');
    expect(menu.handleInput(press('ok'))).toBe(true);
    expect(selections).toEqual(['restart']);

    menu.handleInput(press('down'));
    menu.handleInput(press('down'));
    expect(menu.getFocusedId()).toBe('continue');
  });

  it('moves once per debounced controller-stick gesture', () => {
    const menu = createMenu([]);
    const axis = (y: number, release = false): GameInput => new GameInput({
      buttonCode: 110,
      button: 'leftStick',
      held: !release,
      release,
      deviceId: 'phone-1',
      playerIndex: 0,
      axis: { name: 'leftStick', value: Math.abs(y), x: 0, y },
    });

    menu.handleInput(axis(0.8));
    expect(menu.getFocusedId()).toBe('restart');
    menu.handleInput(axis(0.9));
    expect(menu.getFocusedId()).toBe('restart');
    menu.handleInput(axis(0, true));
    menu.handleInput(axis(0.8));
    expect(menu.getFocusedId()).toBe('quit');
  });

  it('ignores horizontal controller-stick gestures in vertical menus', () => {
    const menu = createMenu([]);

    expect(menu.handleInput(new GameInput({
      buttonCode: 110,
      button: 'leftStick',
      held: true,
      deviceId: 'phone-1',
      playerIndex: 0,
      axis: { name: 'leftStick', value: 0.9, x: 0.9, y: 0.2 },
    }))).toBe(false);
    expect(menu.getFocusedId()).toBe('continue');
  });

  it('ignores releases and unhandled buttons', () => {
    const selections: string[] = [];
    const menu = createMenu(selections);

    expect(menu.handleInput(new GameInput({ buttonCode: -1, button: 'ok', press: false, release: true }))).toBe(false);
    expect(menu.handleInput(new GameInput({ buttonCode: -1, button: 'play', press: true }))).toBe(false);
    expect(selections).toEqual([]);
  });

  it('skips disabled items in focus order and keeps them selectable-proof', () => {
    const selections: string[] = [];
    const menu = new Hs2dSceneMenu({
      x: 10,
      y: 10,
      items: [
        { id: 'course-1', text: 'Course 1' },
        { id: 'course-2', text: 'Course 2  (locked)', disabled: true },
        { id: 'course-3', text: 'Course 3' },
      ],
      onSelect: id => selections.push(id),
    });

    expect(menu.getFocusedId()).toBe('course-1');
    menu.handleInput(press('down'));
    expect(menu.getFocusedId()).toBe('course-3'); // locked course skipped
    menu.handleInput(press('down'));
    expect(menu.getFocusedId()).toBe('course-1');
    menu.handleInput(press('ok'));
    expect(selections).toEqual(['course-1']);
  });

  it('draws the panel backdrop, the cached static surface, and the focused button', () => {
    const menu = createMenu([]);
    const target = screen();

    menu.draw(target);

    expect(target.DrawRect).toHaveBeenCalledWith(60, 40, 360, 280, 0x111827dd);
    // one blit for the prebuilt static surface, one for the focused button surface
    expect((target.DrawObject as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
  });

  it('setItemText re-rasterizes a row in place (dynamic shop rows)', () => {
    const menu = createMenu([]);
    menu.draw(screen()); // force the lazy build so the cached surface exists
    expect(menu.setItemText('restart', 'Restart Level (2)')).toBe(true);
    expect(menu.setItemText('missing', 'x')).toBe(false);
    // Drawing again re-composites the static surface without throwing.
    const target = screen();
    menu.draw(target);
    expect((target.DrawObject as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
  });

  it('focusItem moves focus to a row by id', () => {
    const menu = createMenu([]);
    expect(menu.getFocusedId()).toBe('continue');
    expect(menu.focusItem('quit')).toBe(true);
    expect(menu.getFocusedId()).toBe('quit');
    expect(menu.focusItem('missing')).toBe(false);
  });

  it('setItemDisabled toggles a row and removes it from focus order', () => {
    const menu = createMenu([]);
    menu.draw(screen());
    expect(menu.setItemDisabled('restart', true)).toBe(true);
    // 'restart' is now skipped: down from 'continue' lands on 'quit'.
    expect(menu.getFocusedId()).toBe('continue');
    menu.handleInput(press('down'));
    expect(menu.getFocusedId()).toBe('quit');
    // Re-enable restores it.
    menu.setItemDisabled('restart', false);
    menu.focusItem('continue');
    menu.handleInput(press('down'));
    expect(menu.getFocusedId()).toBe('restart');
  });
});
