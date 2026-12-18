import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IInstancePool } from '@hs-src/hosanna-ui/hosanna-api';
import { AggregateViewTransition } from '@hs-src/hosanna-ui/views/aggregate-views/AggregateViewTransition';
import type { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { Page, ScreenStack, StackChanged } from './navigation';
import { hsInvoke } from './properties';

// The Solid region renders the entries bottom first. A normal aggregate
// transition would mount a second renderer and hide the page underneath.
class SolidTransition extends AggregateViewTransition {
  constructor(private changed: StackChanged) { super(); }

  override execute(owner: IAggregateView, source?: IHosannaView<ViewState>, target?: IHosannaView<ViewState>,
    animated = false, removeSourceWhenComplete = true): void {
    const covered = !removeSourceWhenComplete ? source?.getCustomData<Page>() : undefined;
    const revealed = this.navDirection === 'backward' ? target?.getCustomData<Page>() : undefined;
    owner.currentView = target;
    if (source && removeSourceWhenComplete) source.onDidRemoveFromAggregateView(owner);
    this.source = source;
    this.target = target;
    this.removeSourceWhenComplete = removeSourceWhenComplete;
    owner.onTransitionRemoveView(this);
    this.clearReferences();
    // Complete synchronously, even when rendering or a callback navigates again.
    const changed = this.changed;
    changed(covered, revealed);
  }
}

export function createHostedStack(changed: StackChanged, borrowed?: NavControllerView): ScreenStack {
  const pool = AppUtils.resolve<IInstancePool>('instancePool');
  const nav = borrowed ?? pool.get<NavControllerView>('SolidNavController', NavControllerView);
  nav.shouldRemoveFromAggregateView = false;
  nav.transition = new SolidTransition(changed);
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
    push: page => nav.push(entry(page), false),
    pop: () => { nav.pop(false); },
    replace: page => { nav.replace(entry(page), false); },
    reset: page => { nav.reset(0, entry(page), false); },
    release: () => {
      nav.reset();
      // A tab owns its controller, even while it is detached.
      if (!borrowed) nav.release();
    },
  };
}
