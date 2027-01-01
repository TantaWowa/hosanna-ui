import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGNode } from './WebSGNode';

export interface TargetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TargetLayout {
  rects: TargetRect[];
  focus: number;
  color: string;
}

export class WebSGTargetSet extends WebSGNode {
  @sgField targetRects: (TargetRect | [number, number, number, number])[] = [];
  @sgField focusIndex = -1;
  @sgField color = '#ffffff80';

  // Several lists can share the same TargetSet. Only active consumers need
  // to rebuild their layout when the application edits its rectangles.
  private listeners = new Set<() => void>();

  override get _subType(): string {
    return 'TargetSet';
  }

  listen(callback: () => void) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  protected override prepareRenderAfterFieldChange(fieldName?: string) {
    super.prepareRenderAfterFieldChange(fieldName);
    if (this.listeners) for (const callback of [...this.listeners]) callback();
  }

  layout(defaultFocus: number): TargetLayout {
    return {
      focus: this.focusIndex >= 0 ? this.focusIndex : defaultFocus,
      color: this.color.startsWith('#')
        ? '#' + this.color.slice(1).slice(-8)
        : '#' + (Number(this.color) >>> 0).toString(16).padStart(8, '0'),
      rects: this.targetRects.map(rect => {
        const [x, y, width, height] = Array.isArray(rect) ? rect : [rect.x, rect.y, rect.width, rect.height];
        return { x, y, width, height };
      }),
    };
  }
}
