import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebRoBitmap } from './WebRoBitmap';
import { WebRoRegion } from './WebRoRegion';
import { WebRoMessagePort } from './WebRoMessagePort';
import { WebRoScreen } from './WebRoScreen';

interface MockCanvas {
  width: number;
  height: number;
  style: Record<string, string>;
  getContext: ReturnType<typeof vi.fn>;
}

function createContext(canvas: MockCanvas) {
  return {
    canvas,
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    fillText: vi.fn(),
    fillStyle: '',
    font: '',
    textBaseline: '',
  };
}

function createCanvas() {
  const canvas = {
    width: 0,
    height: 0,
    style: {},
    getContext: vi.fn(),
  } as MockCanvas;
  const context = createContext(canvas);
  canvas.getContext.mockReturnValue(context);
  return { canvas, context };
}

describe('WebRoScreen', () => {
  let visible: ReturnType<typeof createCanvas>;
  let back: ReturnType<typeof createCanvas>;
  let listeners: Record<string, EventListener>;

  beforeEach(() => {
    visible = createCanvas();
    back = createCanvas();
    listeners = {};

    Object.defineProperty(global.document, 'createElement', {
      value: vi.fn().mockImplementation(() => back.canvas),
      configurable: true,
    });
    Object.defineProperty(global.window, 'addEventListener', {
      value: vi.fn((type: string, listener: EventListener) => {
        listeners[type] = listener;
      }),
      configurable: true,
    });
    Object.defineProperty(global.window, 'removeEventListener', {
      value: vi.fn(),
      configurable: true,
    });
  });

  it('uses a back buffer and swaps it to the visible canvas', () => {
    const screen = new WebRoScreen(320, 180, visible.canvas as unknown as HTMLCanvasElement);

    expect(screen.GetWidth()).toBe(320);
    expect(screen.GetHeight()).toBe(180);
    expect(screen.GetAlphaEnable()).toBe(true);

    screen.SwapBuffers();

    expect(visible.context.drawImage).toHaveBeenCalledWith(back.canvas, 0, 0);
  });

  it('retains a message port and pushes Roku-style key events', () => {
    const screen = new WebRoScreen(320, 180, visible.canvas as unknown as HTMLCanvasElement);
    const port = new WebRoMessagePort();
    screen.SetMessagePort(port);

    expect(screen.GetMessagePort()).toBe(port);

    listeners.keydown(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    listeners.keydown(new KeyboardEvent('keydown', { key: 'ArrowUp', repeat: true }));
    listeners.keyup(new KeyboardEvent('keyup', { key: 'ArrowUp' }));

    expect(port.GetMessage().GetInt()).toBe(2);
    expect(port.GetMessage().GetInt()).toBe(1002);
    expect(port.GetMessage().GetInt()).toBe(102);
  });

  it('maps MacBook-friendly transport keys into Roku-style key events', () => {
    const screen = new WebRoScreen(320, 180, visible.canvas as unknown as HTMLCanvasElement);
    const port = new WebRoMessagePort();
    screen.SetMessagePort(port);

    listeners.keydown(new KeyboardEvent('keydown', { key: ',' }));
    listeners.keyup(new KeyboardEvent('keyup', { key: ',' }));
    listeners.keydown(new KeyboardEvent('keydown', { key: '.' }));
    listeners.keyup(new KeyboardEvent('keyup', { key: '.' }));
    listeners.keydown(new KeyboardEvent('keydown', { key: '<' }));
    listeners.keydown(new KeyboardEvent('keydown', { key: '>' }));

    expect(port.GetMessage().GetInt()).toBe(8);
    expect(port.GetMessage().GetInt()).toBe(108);
    expect(port.GetMessage().GetInt()).toBe(9);
    expect(port.GetMessage().GetInt()).toBe(109);
    expect(port.GetMessage().GetInt()).toBe(8);
    expect(port.GetMessage().GetInt()).toBe(9);
  });

  it('exposes an emulated Roku compositor without drawing it during Present', () => {
    const screen = new WebRoScreen(320, 180, visible.canvas as unknown as HTMLCanvasElement);
    const bitmap = new WebRoBitmap({ width: 16, height: 16 });
    const region = new WebRoRegion(bitmap, 0, 0, 16, 16);

    screen.GetCompositor().NewSprite(12, 18, region, 1);
    screen.Present();

    expect(back.context.drawImage).not.toHaveBeenCalledWith(bitmap.getCanvas(), 0, 0, 16, 16, 12, 18, 16, 16);
    expect(visible.context.drawImage).toHaveBeenCalledWith(back.canvas, 0, 0);

    screen.GetCompositor().Draw();

    expect(back.context.drawImage).toHaveBeenCalledWith(bitmap.getCanvas(), 0, 0, 16, 16, 12, 18, 16, 16);
  });

  it('draws direct screen primitives using Roku RGBA channel order', () => {
    const screen = new WebRoScreen(320, 180, visible.canvas as unknown as HTMLCanvasElement);

    screen.DrawRect(10, 20, 30, 40, 0xfacc15ff);
    expect(back.context.fillStyle).toBe('rgba(250, 204, 21, 1)');

    screen.DrawText('Focused', 12, 34, 0x0f172aff, {
      toFontString: () => 'bold 18px Arial',
      GetAscent: () => 18,
    } as never);

    expect(back.context.fillStyle).toBe('rgba(15, 23, 42, 1)');
    expect(back.context.fillText).toHaveBeenCalledWith('Focused', 12, 52);
  });
});
