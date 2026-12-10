/* eslint-disable @typescript-eslint/no-explicit-any */
import { mockPlatformModules, prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
mockPlatformModules();

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FadeTransition } from './FadeTransition';
import { TransitionState } from './TransitionState';

class TestFadeTransition extends FadeTransition {
  finishCalls = 0;

  override finish(): void {
    this.finishCalls++;
    this.state = TransitionState.Finished;
  }
}

function makeView(id: string) {
  return {
    id,
    _hid: id,
    renderer: {},
    onWillAddToAggregateView: vi.fn(),
    setState: vi.fn(),
  } as any;
}

describe('FadeTransition one-sided animation', () => {
  beforeEach(() => {
    prepareUITestEnv({});
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('finishes an empty-to-empty no-op immediately', () => {
    const transition = new TestFadeTransition({ duration: 320 });

    transition.execute({} as any, undefined, undefined, true, true);

    expect(transition.state).toBe(TransitionState.Finished);
    expect(transition.finishCalls).toBe(1);
  });

  it.each(['first presentation', 'final dismissal'] as const)('animates %s', (scenario) => {
    const transition = new TestFadeTransition({ duration: 320 });
    const fadeRectangle = { opacity: 0, mount: vi.fn() } as any;
    (transition as any).nodePool = {
      get: vi.fn().mockReturnValue(fadeRectangle),
      release: vi.fn(),
    };
    const owner = {
      renderer: { appendChild: vi.fn(), removeChild: vi.fn() },
      children: [] as any[],
      insertSubView: vi.fn(),
      insertChild: vi.fn(),
    } as any;
    const source = scenario === 'final dismissal' ? makeView('source') : undefined;
    const target = scenario === 'first presentation' ? makeView('target') : undefined;

    transition.execute(owner, source, target, true, true);

    expect(transition.state).toBe(TransitionState.InProgress);
    expect(transition.finishCalls).toBe(0);

    vi.advanceTimersByTime(8);
    expect(fadeRectangle.opacity).toBeGreaterThan(0);
    expect(fadeRectangle.opacity).toBeLessThan(1);

    vi.advanceTimersByTime(152);
    if (target) {
      expect(owner.insertSubView).toHaveBeenCalledWith(target, 0);
      expect(target.setState).toHaveBeenCalledWith({ opacity: 1, visible: true });
    } else {
      expect(source?.setState).toHaveBeenCalledWith({ opacity: 0 });
    }
    expect(transition.finishCalls).toBe(0);

    vi.runAllTimers();
    expect(transition.finishCalls).toBe(1);
  });

  it('releases fadeRectangle and clears references when owner renderer is missing', () => {
    const transition = new FadeTransition({ duration: 320 });
    const fadeRectangle = { opacity: 0, mount: vi.fn() } as any;
    const release = vi.fn();
    (transition as any).nodePool = {
      get: vi.fn().mockReturnValue(fadeRectangle),
      release,
    };
    const owner = { renderer: undefined } as any;
    const source = makeView('source');
    const target = makeView('target');

    transition.execute(owner, source, target, true, true);

    expect(release).toHaveBeenCalledWith(fadeRectangle);
    expect(transition.source).toBeUndefined();
    expect(transition.target).toBeUndefined();
    expect(transition.owner).toBeUndefined();
  });

  it('stops active fade interval and releases fadeRectangle when clearReferences runs mid-transition', () => {
    const transition = new TestFadeTransition({ duration: 320 });
    const fadeRectangle = { opacity: 0, mount: vi.fn() } as any;
    const release = vi.fn();
    (transition as any).nodePool = {
      get: vi.fn().mockReturnValue(fadeRectangle),
      release,
    };
    const removeChild = vi.fn();
    const owner = {
      renderer: { appendChild: vi.fn(), removeChild },
      children: [] as any[],
      insertSubView: vi.fn(),
      insertChild: vi.fn(),
    } as any;

    transition.execute(owner, makeView('source'), makeView('target'), true, true);
    vi.advanceTimersByTime(32);

    transition.clearReferences();
    expect(() => vi.runAllTimers()).not.toThrow();

    expect(removeChild).toHaveBeenCalledWith(fadeRectangle);
    expect(release).toHaveBeenCalledWith(fadeRectangle);
    expect(transition.finishCalls).toBe(0);
    expect(transition.source).toBeUndefined();
    expect(transition.target).toBeUndefined();
    expect(transition.owner).toBeUndefined();
  });
});
