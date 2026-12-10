import { describe, expect, it, vi } from 'vitest';
import { findDragController } from './DragController';
import type { DragController } from './DragController';

function controller(): DragController {
  return {
    get isDragActive() { return false; },
    beginDrag: vi.fn(() => true),
    updateDrag: vi.fn(),
    endDrag: vi.fn(),
    cancelDrag: vi.fn(),
  };
}

describe('findDragController', () => {
  it('returns the nearest drag-capable ancestor and its view', () => {
    const outerController = controller();
    const innerController = controller();
    const outer = { getDragController: () => outerController };
    const inner = { parent: outer, getDragController: () => innerController };
    const leaf = { parent: inner };

    expect(findDragController(leaf as never)).toEqual({ controller: innerController, view: inner });
  });

  it('returns undefined when no view in the ancestry offers a controller', () => {
    expect(findDragController({ parent: { parent: undefined } } as never)).toBeUndefined();
  });
});
