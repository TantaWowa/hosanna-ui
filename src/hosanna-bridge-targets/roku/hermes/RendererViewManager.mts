import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import type { TmNodeRef } from '@hs-platform/RokuTree';
import type { DirectTree } from './DirectTree.mts';
import { lineHeight } from './TextMetrics.mts';

type View = Parameters<ViewManager['forceInvalidateViewState']>[0];
type Waiting = { views: Set<View>; remaining: number };

// A font may not become measurable until the first transaction using it
// has rendered. Rebuild the requesting control, which may use the measured
// size to construct children. Never poll a missing font indefinitely.
export class RendererViewManager extends ViewManager {
  private readonly waiting = new Map<TmNodeRef, Waiting>();

  constructor(private readonly tree: DirectTree) {
    super();
  }

  private readonly defer = (font: TmNodeRef) => {
    if (!this.currentView) return;
    let item = this.waiting.get(font);
    if (!item) {
      item = { views: new Set(), remaining: 8 };
      this.waiting.set(font, item);
    }
    item.views.add(this.currentView);
  };

  override _tick() {
    for (const [font, item] of this.waiting) {
      if (lineHeight(this.tree.metrics, font) > 0) {
        for (const view of item.views) {
          if (view.parent && view.viewPhase === ViewPhase.Mounted) this.forceInvalidateViewState(view);
        }
      } else if (--item.remaining > 0) continue;
      this.waiting.delete(font);
    }

    this.tree.onPendingFont = this.defer;
    try {
      super._tick();
    } finally {
      this.tree.onPendingFont = undefined;
    }
    if (this.waiting.size) this.frameClock?.requestFrame();
  }
}
