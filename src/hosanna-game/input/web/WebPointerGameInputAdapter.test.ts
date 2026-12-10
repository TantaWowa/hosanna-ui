import { describe, expect, it, vi } from 'vitest';
import { GameInputAdapterManager } from '../GameInputAdapterManager';
import { WebPointerGameInputAdapter, type WebPointerInputTarget } from './WebPointerGameInputAdapter';

interface PointerEventLike {
  pointerId: number;
  pointerType?: string;
  clientX: number;
  clientY: number;
}

describe('WebPointerGameInputAdapter', () => {
  it('maps scaled pointer phases into logical game coordinates', () => {
    const listeners: Record<string, (event: PointerEventLike) => void> = {};
    const target: WebPointerInputTarget = {
      addEventListener: vi.fn((type: string, listener: (event: PointerEventLike) => void) => { listeners[type] = listener; }),
      removeEventListener: vi.fn(),
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 960, height: 540 }),
      setPointerCapture: vi.fn(),
      releasePointerCapture: vi.fn(),
    };
    const manager = new GameInputAdapterManager({ now: () => 123 });
    manager.registerAdapter(new WebPointerGameInputAdapter(target, 1920, 1080));

    listeners.pointerdown({ pointerId: 7, pointerType: 'mouse', clientX: 490, clientY: 290 });
    listeners.pointermove({ pointerId: 7, pointerType: 'mouse', clientX: 730, clientY: 425 });
    listeners.pointerup({ pointerId: 7, pointerType: 'mouse', clientX: 730, clientY: 425 });

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ press: true, x: 960, y: 540, control: 'pointer', deviceType: 'mouse' }),
      expect.objectContaining({ held: true, x: 1440, y: 810 }),
      expect.objectContaining({ release: true, x: 1440, y: 810 }),
    ]);
  });
});
