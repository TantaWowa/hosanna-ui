/* eslint-disable @typescript-eslint/no-explicit-any */
import { mockPlatformModules, prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
mockPlatformModules();

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SlideTransition } from './SlideTransition';
import { TransitionState } from './TransitionState';

class TestSlideTransition extends SlideTransition {
  finishCalls = 0;
  override finish(): void {
    // Stub the heavy base-class finish (focus, hibernation) — these are covered by
    // AggregateViewTransition.test.ts; here we only verify the slide mechanics.
    this.finishCalls++;
    this.state = TransitionState.Finished;
  }
  exposeBegin(): void {
    (this as any).begin();
  }
}

function makeView(id: string, translation: number[] = [0, 0]) {
  return {
    id,
    _hid: `hid-${id}`,
    translation,
    renderer: { translation: [translation[0], translation[1]] },
    setState: vi.fn(),
    setShowOnScreen: vi.fn(),
    wakeView: vi.fn(),
    isFocused: false,
    isInFocusChain: vi.fn().mockReturnValue(false),
  } as any;
}

function makeOwner(width: number, children: any[]) {
  return {
    id: 'owner',
    _hid: 'hid-owner',
    calculatedWidth: width,
    width,
    children,
    addSubView: vi.fn(),
    addChild: vi.fn(),
    insertSubView: vi.fn(),
    insertChild: vi.fn(),
    sendChildBehindOtherChild: vi.fn(),
    shouldRemoveFromAggregateView: true,
    onTransitionRemoveView: vi.fn(),
    isFocused: false,
    isInFocusChain: vi.fn().mockReturnValue(false),
  } as any;
}

describe('SlideTransition', () => {
  beforeEach(() => {
    prepareUITestEnv({});
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('animates the first target from the right', () => {
    const transition = new TestSlideTransition({ duration: 160 });
    const target = makeView('target');
    const owner = makeOwner(400, []);
    transition.owner = owner;
    transition.target = target;

    transition.exposeBegin();

    expect(owner.insertSubView).toHaveBeenCalledWith(target, 0);
    expect(target.renderer.translation).toEqual([400, 0]);
    expect(transition.state).toBe(TransitionState.InProgress);
    expect(transition.finishCalls).toBe(0);

    vi.runAllTimers();

    expect(target.renderer.translation).toEqual([0, 0]);
    expect(transition.finishCalls).toBe(1);
  });

  it('animates the final source off to the right', () => {
    const transition = new TestSlideTransition({ duration: 160 });
    const source = makeView('source');
    transition.owner = makeOwner(400, [source]);
    transition.source = source;
    transition.navDirection = 'backward';

    transition.exposeBegin();

    expect(transition.state).toBe(TransitionState.InProgress);
    expect(transition.finishCalls).toBe(0);

    vi.advanceTimersByTime(80);
    expect(source.renderer.translation[0]).toBeGreaterThan(0);

    vi.runAllTimers();
    expect(transition.finishCalls).toBe(1);
  });

  it('forward: starts target one slide-width right, ends at base with source hidden at parallax-restored base', () => {
    const transition = new TestSlideTransition({ duration: 160, parallax: 0.3 });
    const source = makeView('source');
    const target = makeView('target');
    const owner = makeOwner(400, [source]);
    transition.owner = owner;
    transition.source = source;
    transition.target = target;
    transition.navDirection = 'forward';

    transition.exposeBegin();

    // target mounted on top, positioned offscreen right in state and on the renderer
    expect(owner.insertSubView).toHaveBeenCalledWith(target, 1);
    expect(target.setState).toHaveBeenCalledWith({ opacity: 1, visible: true, translation: [400, 0] });
    expect(target.renderer.translation).toEqual([400, 0]);
    expect(transition.state).toBe(TransitionState.InProgress);

    vi.advanceTimersByTime(80);
    // mid-flight: target moving left from 400, source moving left from 0
    expect(target.renderer.translation[0]).toBeGreaterThan(0);
    expect(target.renderer.translation[0]).toBeLessThan(400);
    expect(source.renderer.translation[0]).toBeLessThan(0);

    vi.advanceTimersByTime(160);
    // completion: target persisted at base, source hidden and renderer restored to base
    expect(target.setState).toHaveBeenCalledWith({ translation: [0, 0] });
    expect(target.renderer.translation).toEqual([0, 0]);
    expect(source.setState).toHaveBeenCalledWith({ visible: false });
    expect(source.renderer.translation).toEqual([0, 0]);
    expect(transition.finishCalls).toBe(1);
  });

  it('backward: reveals target beneath source at parallax offset and slides source off right', () => {
    const transition = new TestSlideTransition({ duration: 160, parallax: 0.3 });
    const target = makeView('under');
    const source = makeView('top');
    const owner = makeOwner(400, [target, source]);
    transition.owner = owner;
    transition.source = source;
    transition.target = target;
    transition.navDirection = 'backward';

    transition.exposeBegin();

    expect(target.wakeView).toHaveBeenCalledTimes(1);
    expect(owner.sendChildBehindOtherChild).toHaveBeenCalledWith(target, source);
    expect(target.setState).toHaveBeenCalledWith({ opacity: 1, visible: true, translation: [-120, 0] });
    expect(target.renderer.translation).toEqual([-120, 0]);

    vi.advanceTimersByTime(240);

    // completion: source slid fully off right and restored to base for reuse; target at base
    expect(target.setState).toHaveBeenCalledWith({ translation: [0, 0] });
    expect(target.renderer.translation).toEqual([0, 0]);
    expect(source.renderer.translation).toEqual([0, 0]);
    // backward pop removes the source; it must not be state-hidden
    expect(source.setState).not.toHaveBeenCalledWith({ visible: false });
    expect(transition.finishCalls).toBe(1);
  });

  it('skips animation when source and target are the same instance', () => {
    const transition = new TestSlideTransition();
    const view = makeView('same');
    const owner = makeOwner(400, [view]);
    transition.owner = owner;
    transition.source = view;
    transition.target = view;

    transition.exposeBegin();

    expect(transition.finishCalls).toBe(1);
    expect(owner.insertSubView).not.toHaveBeenCalled();
  });

  it('stops active slide interval when clearReferences runs mid-transition', () => {
    const transition = new TestSlideTransition({ duration: 240 });
    const source = makeView('source');
    const target = makeView('target');
    const owner = makeOwner(400, [source]);
    transition.owner = owner;
    transition.source = source;
    transition.target = target;

    transition.exposeBegin();
    vi.advanceTimersByTime(48);

    transition.clearReferences();
    expect(() => vi.runAllTimers()).not.toThrow();

    expect(transition.finishCalls).toBe(0);
    expect(transition.source).toBeUndefined();
    expect(transition.target).toBeUndefined();
    expect(transition.owner).toBeUndefined();
  });
});
