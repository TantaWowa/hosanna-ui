import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { hsChild, hsView, onMount, useContext } from './bindings';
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
  { name: 'standalone', provider: ScreenControllerProvider },
])('$name ScreenController', ({ provider }) => {
  beforeAll(() => { addWebGlobals(); });

  function mount(prepare?: (controller: Controller) => void) {
    let controller!: Controller;
    let unmount!: () => void;
    const region = createRoot(dispose => {
      unmount = dispose;
      onTestFinished(dispose);
      return hsView(provider, { fallback: screen('fallback') }, undefined, () => {
        controller = useContext(ScreenControllerContext) as Controller;
        prepare?.(controller);
        return hsChild(controller.getScreen);
      });
    }) as WebSGGroup;
    const names = () => Array.from({ length: region.getChildCount() }, (_, i) => region.getChild(i).id);
    return { controller, region, names, unmount };
  }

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
