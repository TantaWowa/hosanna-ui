import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IInstancePool } from '@hs-src/hosanna-ui/hosanna-api';
import { AggregateViewTransition } from '@hs-src/hosanna-ui/views/aggregate-views/AggregateViewTransition';
import type { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { NavigationOptions, NavigationTransition, Page, ScreenStack, StackChanged } from './navigation';
import { animatePages, type HostedPage } from './page-transition';
import { hsInvoke, type Child } from './properties';
import { createEffect, solidValueEqual, untrack } from './solid';

interface PendingTransition {
  source: HostedPage;
  target: HostedPage;
  backward: boolean;
  transition: NavigationTransition;
  duration: number;
  complete: () => void;
  animation?: ReturnType<typeof animatePages>;
}

// The Solid region renders the entries bottom first. A normal aggregate
// transition would mount a second renderer and hide the page underneath.
class SolidTransition extends AggregateViewTransition {
  private pending?: PendingTransition;

  constructor(private changed: StackChanged, private options: NavigationOptions | undefined) {
    super();
    if (options) {
      const enabled = options.enabled;
      createEffect(() => {
        if (!enabled()) untrack(() => this.settle(true));
      });
    }
  }

  override execute(owner: IAggregateView, source?: IHosannaView<ViewState>, target?: IHosannaView<ViewState>,
    animated = false, removeSourceWhenComplete = true): void {
    const backward = this.navDirection === 'backward';
    const leaving = source?.getCustomData<HostedPage>();
    const arriving = target?.getCustomData<HostedPage>();
    // Commit focus and history synchronously. A second command goes straight
    // to its destination instead of flashing a half-open page at full size.
    owner.currentView = target;
    this.clearReferences();
    const interrupted = this.settle(false);
    const complete = () => {
      if (source && removeSourceWhenComplete) source.onDidRemoveFromAggregateView(owner);
      this.source = source;
      this.target = target;
      this.removeSourceWhenComplete = removeSourceWhenComplete;
      owner.onTransitionRemoveView(this);
      this.clearReferences();
    };
    if (!interrupted && animated && leaving?.dispose && arriving && this.options && untrack(this.options.enabled)) {
      const transition = (backward ? leaving : arriving).transition ?? untrack(this.options.transition);
      const duration = typeof transition === 'object' ? transition.duration ?? 300 : 300;
      if (transition && transition !== 'none' && Number.isFinite(duration) && duration > 0) {
        this.pending = { source: leaving, target: arriving, backward, transition, duration, complete };
      }
    }
    if (this.pending) {
      // Retiring a page may synchronously disable motion and settle the transition.
      const retire = this.pending.source.retire;
      if (removeSourceWhenComplete && retire) retire();
    } else complete();
    const changed = this.changed;
    changed(removeSourceWhenComplete ? undefined : leaving, backward ? arriving : undefined);
  }

  present(page: HostedPage): Child {
    const pending = this.pending;
    if (!pending || !solidValueEqual(pending.target, page)) return page.layer ?? page.element;
    if (!pending.animation) {
      pending.animation = animatePages(pending.source, page, pending.transition, pending.backward, pending.duration,
        () => this.settle(true));
    }
    return pending.animation.layers;
  }

  settle(redraw: boolean): boolean {
    const pending = this.pending;
    if (!pending) return false;
    this.pending = undefined;
    const cancel = pending.animation?.stop;
    if (cancel) cancel();
    const complete = pending.complete;
    complete();
    const changed = this.changed;
    if (redraw) changed();
    return true;
  }
}

export function createHostedStack(changed: StackChanged, borrowed?: NavControllerView, options?: NavigationOptions): ScreenStack {
  const pool = AppUtils.resolve<IInstancePool>('instancePool');
  const nav = borrowed ?? pool.get<NavControllerView>('SolidNavController', NavControllerView);
  nav.shouldRemoveFromAggregateView = false;
  const transition = new SolidTransition(changed, options);
  nav.transition = transition;
  const entry = (page: Page) => {
    const view = pool.get<BaseView<ViewState>>('SolidPage', BaseView);
    view.customData = page;
    view.eventHandlers.onDidRemoveFromAggregateView = () => {
      view.customData = undefined;
      if (page.dispose) hsInvoke(page.dispose, []);
    };
    return view;
  };
  return {
    size: () => nav.numberOfViews,
    at: index => nav.viewStack[index]?.getCustomData<Page>(),
    present: options ? page => transition.present(page) : undefined,
    push: page => nav.push(entry(page), !!options),
    pop: () => { nav.pop(!!options); },
    replace: page => { nav.replace(entry(page), !!options); },
    reset: page => {
      transition.settle(false);
      nav.reset(0, entry(page), false);
    },
    release: () => {
      transition.settle(false);
      nav.reset();
      // A tab owns its controller, even while it is detached.
      if (!borrowed) nav.release();
    },
  };
}
