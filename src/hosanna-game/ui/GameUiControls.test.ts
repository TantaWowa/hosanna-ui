import { describe, expect, it, vi } from 'vitest';
import { GameInput } from '../core/GameInput';
import { Button } from './Button';
import { Checkbox } from './Checkbox';
import { GameUiFocusManager } from './FocusManager';
import { HGroup, VGroup } from './Group';
import { Hs2dMenuLayer } from './Hs2dMenuLayer';
import { GameUiStyleResolver } from './StyleResolver';
import { TextInput } from './TextInput';
import { Slider } from './Slider';

function context() {
  return { styles: new GameUiStyleResolver() };
}

function stubCreateObject() {
  const created: Array<{
    Clear: ReturnType<typeof vi.fn>;
    DrawObject: ReturnType<typeof vi.fn>;
    DrawRect: ReturnType<typeof vi.fn>;
    DrawText: ReturnType<typeof vi.fn>;
  }> = [];
  vi.stubGlobal('CreateObject', vi.fn(() => {
    const surface = {
      Clear: vi.fn(),
      DrawObject: vi.fn(() => true),
      DrawRect: vi.fn(() => true),
      DrawText: vi.fn(() => true),
      GetWidth: vi.fn(() => 160),
      GetHeight: vi.fn(() => 48),
    };
    created.push(surface);
    return surface;
  }));
  return created;
}

describe('hosanna-game/ui controls', () => {
  it('lays out VGroup children with spacing and padding', () => {
    const ctx = context();
    const first = new Button({ text: 'One', width: 100, height: 40 }, ctx);
    const second = new Button({ text: 'Two', width: 120, height: 50 }, ctx);
    const group = new VGroup({ x: 10, y: 20, spacing: 5, padding: 2, children: [first, second] }, ctx);

    group.measure();
    group.layout();

    expect(group.width).toBe(124);
    expect(group.height).toBe(99);
    expect(first.bounds).toMatchObject({ x: 12, y: 22 });
    expect(second.bounds).toMatchObject({ x: 12, y: 67 });
  });

  it('lays out HGroup children with spacing and padding', () => {
    const ctx = context();
    const first = new Button({ text: 'One', width: 100, height: 40 }, ctx);
    const second = new Button({ text: 'Two', width: 120, height: 50 }, ctx);
    const group = new HGroup({ x: 10, y: 20, spacing: 5, padding: 2, children: [first, second] }, ctx);

    group.measure();
    group.layout();

    expect(group.width).toBe(229);
    expect(group.height).toBe(54);
    expect(first.bounds).toMatchObject({ x: 12, y: 22 });
    expect(second.bounds).toMatchObject({ x: 117, y: 22 });
  });

  it('reports button OK handling without invoking callbacks', () => {
    const button = new Button({ text: 'Open' }, context());

    expect(button.handleInput(new GameInput({ buttonCode: 6, press: true }))).toBe(true);
  });

  it('draws button text vertically centered within the button box', () => {
    const target = {
      DrawRect: vi.fn(),
      DrawText: vi.fn(),
    };
    const button = new Button({ text: 'Open', x: 10, y: 20, width: 120, height: 50, fontSize: 20 }, context());

    button.draw(target as never);

    expect(target.DrawText).toHaveBeenCalledWith('Open', expect.any(Number), 35, expect.any(Number), expect.anything());
  });

  it('toggles checkbox and reports changes', () => {
    const onChange = vi.fn();
    const checkbox = new Checkbox({ text: 'Enabled', checked: false, onChange }, context());

    checkbox.handleInput(new GameInput({ buttonCode: 6, press: true }));

    expect(checkbox.isChecked()).toBe(true);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('updates text input for basic text insertion and backspace', () => {
    const onChange = vi.fn();
    const input = new TextInput({ text: '', onChange }, context());

    input.insertText('abc');
    input.handleInput(new GameInput({ buttonCode: 0, press: true }));

    expect(input.getText()).toBe('ab');
    expect(onChange).toHaveBeenLastCalledWith('ab');
  });

  it('adjusts sliders with left/right while up/down still changes focus', () => {
    const ctx = context();
    const slider = new Slider({ label: 'Difficulty', minimum: 1, maximum: 5, value: 2 }, ctx);
    const button = new Button({ text: 'Play' }, ctx);
    const group = new VGroup({ children: [slider, button] }, ctx);
    const focus = new GameUiFocusManager();
    focus.setRoot(group);

    expect(focus.handleInput(new GameInput({ buttonCode: 5, press: true }))).toBe(true);
    expect(slider.getValue()).toBe(3);
    expect(slider.consumeChanged()).toBe(true);
    expect(focus.getFocusedNode()).toBe(slider);

    focus.handleInput(new GameInput({ buttonCode: 3, press: true }));
    expect(focus.getFocusedNode()).toBe(button);
  });

  it('keeps a snapped slider value within a non-divisible range', () => {
    const slider = new Slider({ minimum: 0, maximum: 10, step: 6, value: 10 }, context());

    expect(slider.getValue()).toBe(10);
    slider.setValue(9);
    expect(slider.getValue()).toBe(10);
  });

  it('moves focus through focusable children and reports focused OK handling', () => {
    const ctx = context();
    const first = new Button({ text: 'One' }, ctx);
    const second = new Button({ text: 'Two' }, ctx);
    const group = new VGroup({ children: [first, second] }, ctx);
    const focus = new GameUiFocusManager();

    focus.setRoot(group);
    focus.handleInput(new GameInput({ buttonCode: 3, press: true }));
    const didHandleOk = focus.handleInput(new GameInput({ buttonCode: 6, press: true }));

    expect(didHandleOk).toBe(true);
  });

  it('focuses and activates the button hit by a pointer press', () => {
    const ctx = context();
    const first = new Button({ id: 'first', text: 'One', width: 100, height: 40 }, ctx);
    const second = new Button({ id: 'second', text: 'Two', width: 100, height: 40 }, ctx);
    const group = new VGroup({ x: 10, y: 20, spacing: 5, children: [first, second] }, ctx);
    const focus = new GameUiFocusManager();
    group.measure();
    group.layout();
    focus.setRoot(group);

    const handled = focus.handleInput(new GameInput({
      buttonCode: 6,
      button: 'ok',
      control: 'pointer',
      deviceType: 'mouse',
      press: true,
      x: second.x + 10,
      y: second.y + 10,
    }));

    expect(handled).toBe(true);
    expect(focus.getFocusedNode()).toBe(second);
  });

  it('renders Hs2dMenuLayer as cached static content plus focused overlay', () => {
    const created = stubCreateObject();
    const ctx = context();
    const first = new Button({ id: 'first', text: 'First', width: 120, height: 44 }, ctx);
    const second = new Button({ id: 'second', text: 'Second', width: 120, height: 44 }, ctx);
    const group = new VGroup({ x: 10, y: 20, spacing: 8, children: [first, second] }, ctx);
    const target = {
      Clear: vi.fn(),
      DrawObject: vi.fn(() => true),
      DrawScaledObject: vi.fn(() => true),
      DrawRotatedObject: vi.fn(() => true),
      DrawText: vi.fn(() => true),
      DrawRect: vi.fn(() => true),
    };

    group.measure();
    group.layout();
    new Hs2dMenuLayer({ root: group }).draw(target, second);

    expect(created.length).toBeGreaterThanOrEqual(5);
    expect(target.DrawObject).toHaveBeenCalledWith(10, 20, expect.anything());
    expect(target.DrawObject).toHaveBeenCalledWith(second.x, second.y, expect.anything());
    expect(created.flatMap((item) => item.DrawRect.mock.calls)).toContainEqual([0, 0, 120, 4, 0xfacc15ff]);
    vi.unstubAllGlobals();
  });
});
