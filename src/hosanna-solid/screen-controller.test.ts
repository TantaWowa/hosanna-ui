import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import type { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { SolidScreenView } from './SolidScreen';
import { mountHostedSolid } from './host';
import { hsChild, hsMount, hsView, onMount, useContext } from './bindings';
import { ScreenControllerContext, ScreenControllerProvider } from './navigation';
import type { Child } from './properties';
import { createEffect, createRoot, createSignal, onCleanup } from './solid';

type Screen = (() => Child) | null;
interface Controller {
  getScreen(): Child;
  pushScreen(factory: Screen): void;
  popScreen(): void;
  setScreen(factory: Screen): void;
  resetScreen(factory?: Screen): void;
  onScreenCovered(callback: () => void): void;
  onScreenUncovered(callback: () => void): void;
}

function screen(id: string) {
  return () => {
    const group = new WebSGGroup();
    group.id = id;
    return group;
  };
}

// Exercise the same public context and rendered children for each provider.
// Roku 2.20.0's Showcase registry resolves a missing id to a null factory.
describe.each([
  { name: 'standalone', hosted: false },
  { name: 'hosted', hosted: true },
])('$name ScreenController', ({ hosted }) => {
  beforeAll(() => {
    const instancePool = new InstancePool();
    prepareUITestEnv({ __hs_container: {
      instancePool,
      viewBuilder: { release: (view: BaseView<ViewState>) => instancePool.release(view) },
      viewManager: { registerForCleanup: (view: BaseView<ViewState>) => view.release() },
    } });
  });

  function mount(prepare?: (controller: Controller) => void) {
    let controller!: Controller;
    const host = new WebSGGroup();
    const render = () => hsView(ScreenControllerProvider, { fallback: screen('fallback') }, undefined, () => {
      controller = useContext(ScreenControllerContext) as Controller;
      prepare?.(controller);
      return hsChild(controller.getScreen);
    });
    const unmount = hosted ? mountHostedSolid(host, render, {
      owner: new SolidScreenView(),
      requestFocus: vi.fn(),
      screen: { launchArgs: {}, onKey: vi.fn(), dismiss: vi.fn() },
    }) : hsMount(host, render, [], []);
    onTestFinished(unmount);
    const region = host.getChild(0) as WebSGGroup;
    const names = () => Array.from({ length: region.getChildCount() }, (_, i) => region.getChild(i).id);
    return { controller, region, names, unmount };
  }

  it('isolates independent providers', () => {
    const first = mount();
    const second = mount();
    first.controller.pushScreen(screen('Home'));
    second.controller.pushScreen(screen('Browse'));
    first.controller.pushScreen(screen('Details'));
    second.controller.setScreen(screen('Search'));
    expect(first.names()).toEqual(['Home', 'Details']);
    first.unmount();
    expect(second.names()).toEqual(['Search']);
  });

  it.runIf(hosted)('renders a direct Hosanna pop from the same stack and releases each page once', () => {
    const push = vi.spyOn(NavControllerView.prototype, 'push');
    onTestFinished(() => { push.mockRestore(); });
    const { controller, names, unmount } = mount();
    const removed = vi.fn();
    const revealed = vi.fn();
    controller.pushScreen(screen('Home'));
    controller.onScreenUncovered(revealed);
    controller.pushScreen(() => {
      onCleanup(removed);
      return screen('Panel')();
    });
    const nav = push.mock.contexts[0] as NavControllerView;
    expect(nav.numberOfViews).toBe(2);
    nav.pop();
    expect(names()).toEqual(['Home']);
    expect(revealed).toHaveBeenCalledOnce();
    expect(nav.numberOfViews).toBe(1);
    controller.popScreen();
    expect(nav.numberOfViews).toBe(0);
    unmount();
    const next = mount();
    next.controller.pushScreen(screen('New'));
    expect(push.mock.contexts[2]).toBe(nav);
    controller.popScreen();
    expect(next.names()).toEqual(['New']);
    expect(removed).toHaveBeenCalledOnce();
  });

  it('rejects stale commands after provider disposal and controller reuse', () => {
    const old = mount();
    old.controller.pushScreen(screen('Old'));
    old.unmount();
    const next = mount();
    next.controller.pushScreen(screen('New'));
    const called = vi.fn();
    old.controller.onScreenCovered(called);
    old.controller.pushScreen(screen('Stale'));
    old.controller.popScreen();
    old.controller.resetScreen(screen('Stale'));
    old.controller.setScreen(screen('Stale'));
    expect(old.controller.getScreen()).toBeUndefined();
    expect(next.names()).toEqual(['New']);
    next.controller.pushScreen(screen('Panel'));
    expect(called).not.toHaveBeenCalled();
  });

  it('runs successive navigation commands from a cover callback without dropping a transition', () => {
    const { controller, names, unmount } = mount();
    const events: string[] = [];
    const page = (id: string) => () => {
      onCleanup(() => events.push('remove ' + id));
      return screen(id)();
    };
    controller.setScreen(page('Home'));
    controller.onScreenCovered(() => {
      events.push('covered');
      controller.setScreen(page('Player'));
      controller.popScreen();
    });
    controller.onScreenUncovered(() => events.push('uncovered'));
    controller.pushScreen(page('Details'));
    expect(names()).toEqual(['Home']);
    unmount();
    expect(events).toEqual(['covered', 'remove Details', 'remove Player', 'uncovered', 'remove Home']);
  });

  it('leaves an empty pop alone and creates one entry on an empty replacement', () => {
    const { controller, region, names } = mount();
    const fallback = region.getChild(0);
    controller.popScreen();
    expect(names()).toEqual(['fallback']);
    expect(region.getChild(0)).toBe(fallback);
    controller.setScreen(screen('Home'));
    expect(names()).toEqual(['Home']);
    controller.popScreen();
    expect(names()).toEqual(['fallback']);
  });

  it('mounts surviving entries bottom first when the stack changes before the first render', () => {
    const details = vi.fn(screen('Details'));
    const { names } = mount(controller => {
      controller.pushScreen(screen('Home'));
      controller.pushScreen(details);
      controller.setScreen(screen('Player'));
    });
    expect(names()).toEqual(['Home', 'Player']);
    expect(details).not.toHaveBeenCalled();
  });

  it('keeps the original Home and its state across Details → replace with Player → Back', () => {
    const { controller, region, names } = mount();
    const home = vi.fn(screen('Home'));
    controller.pushScreen(home);
    const original = region.getChild(0);
    original.setField('translation', [320, 0]);
    controller.pushScreen(screen('Details'));
    expect(names()).toEqual(['Home', 'Details']);
    controller.setScreen(screen('Player'));
    expect(names()).toEqual(['Home', 'Player']);
    controller.popScreen();
    expect(names()).toEqual(['Home']);
    expect(region.getChild(0)).toBe(original);
    expect(original.getField('translation')).toEqual([320, 0]);
    expect(home).toHaveBeenCalledOnce();
  });

  it('keeps null pushes and replacements at their own depth', () => {
    const { controller, region, names } = mount();
    controller.pushScreen(screen('Home'));
    controller.pushScreen(null);
    expect(names()).toEqual(['Home', 'fallback']);
    const first = region.getChild(1);
    controller.setScreen(null);
    expect(names()).toEqual(['Home', 'fallback']);
    expect(region.getChild(1)).not.toBe(first);
    controller.popScreen();
    expect(names()).toEqual(['Home']);
  });

  it('resets the entire stack to Player or one explicit fallback entry', () => {
    const { controller, region, names } = mount();
    controller.pushScreen(screen('Home'));
    controller.pushScreen(screen('Details'));
    controller.resetScreen(screen('Player'));
    expect(names()).toEqual(['Player']);
    controller.popScreen();
    expect(names()).toEqual(['fallback']);
    for (const reset of [() => controller.resetScreen(null), () => controller.resetScreen()]) {
      controller.pushScreen(screen('Home'));
      controller.pushScreen(screen('Details'));
      reset();
      expect(names()).toEqual(['fallback']);
      const fallback = region.getChild(0);
      controller.pushScreen(screen('Player'));
      expect(names()).toEqual(['fallback', 'Player']);
      controller.popScreen();
      expect(region.getChild(0)).toBe(fallback);
      controller.popScreen();
      expect(names()).toEqual(['fallback']);
      expect(region.getChild(0)).not.toBe(fallback);
    }
  });

  it('isolates repeated factories and only notifies the screen directly covered or revealed', () => {
    const { controller, region } = mount();
    const events: string[] = [];
    let next = 0;
    const factory = () => {
      const id = ++next;
      onMount(() => {
        controller.onScreenCovered(() => events.push('cover ' + id));
        controller.onScreenUncovered(() => events.push('uncover ' + id));
      });
      onCleanup(() => events.push('remove ' + id));
      return screen(String(id))();
    };
    controller.pushScreen(factory);
    const first = region.getChild(0);
    controller.pushScreen(factory);
    controller.pushScreen(factory);
    controller.setScreen(factory);
    controller.popScreen();
    controller.popScreen();
    expect(region.getChild(0)).toBe(first);
    expect(events).toEqual(['cover 1', 'cover 2', 'remove 3', 'remove 4', 'uncover 2', 'remove 2', 'uncover 1']);
  });

  it('unsubscribes disposed owners even while their screen is still on the stack', () => {
    const { controller } = mount();
    controller.pushScreen(screen('Home'));
    const live = vi.fn();
    controller.onScreenCovered(live);
    controller.onScreenUncovered(live);
    const stale = vi.fn();
    const dispose = createRoot(stop => {
      controller.onScreenCovered(stale);
      controller.onScreenUncovered(stale);
      return stop;
    });
    dispose();
    controller.pushScreen(screen('Details'));
    controller.popScreen();
    expect(stale).not.toHaveBeenCalled();
    expect(live).toHaveBeenCalledTimes(2);
  });

  it('releases removed screen effects on replace, pop, reset and provider disposal', () => {
    const { controller, unmount } = mount();
    const [value, update] = createSignal(0);
    const seen: string[] = [];
    const watch = (id: string) => () => {
      createEffect(() => { seen.push(id + value()); });
      return undefined;
    };
    controller.pushScreen(watch('Home'));
    controller.pushScreen(watch('Details'));
    controller.setScreen(watch('Player'));
    update(1);
    controller.popScreen();
    update(2);
    controller.pushScreen(watch('Details'));
    controller.resetScreen(watch('Player'));
    update(3);
    unmount();
    update(4);
    expect(seen).toEqual(['Home0', 'Details0', 'Player0', 'Home1', 'Player1', 'Home2', 'Details2', 'Player2', 'Player3']);
  });
});
