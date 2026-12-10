/* eslint-disable @typescript-eslint/no-explicit-any */
import { mockPlatformModules, prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
mockPlatformModules();

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AggregateViewHibernationPolicy } from '@hs-src/hosanna-ui/hosanna-api';
import { ViewPhase } from '../../lib/renderer-api';
import { AggregateViewTransition } from './AggregateViewTransition';
import { TransitionState } from './TransitionState';
import * as policyModule from './aggregate-transition-hibernation-policy';

vi.mock('./aggregate-transition-hibernation-policy', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./aggregate-transition-hibernation-policy')>();
  return {
    ...actual,
    getAggregateViewHibernationPolicyFromSettings: vi.fn(),
    isNavControllerUnderTabController: vi.fn(),
  };
});

class TestFinishTransition extends AggregateViewTransition {
  protected override begin(): void {
    this.state = TransitionState.InProgress;
  }

  public exposeFinish(): void {
    this.finish();
  }
}

describe('AggregateViewTransition.finish transition hibernation policy', () => {
  let transition: TestFinishTransition;
  const mockFocus = { setFocus: vi.fn() };

  beforeEach(() => {
    prepareUITestEnv({});
    vi.mocked(policyModule.getAggregateViewHibernationPolicyFromSettings).mockReturnValue(
      AggregateViewHibernationPolicy.Aggressive,
    );
    vi.mocked(policyModule.isNavControllerUnderTabController).mockReturnValue(false);
    mockFocus.setFocus.mockReset();
    transition = new TestFinishTransition();
    (transition as any).focusManager = mockFocus;
    transition.state = TransitionState.Started;
    transition.removeSourceWhenComplete = true;
  });

  it('calls hibernate and wake when policy applies', () => {
    const hibernateView = vi.fn();
    const wakeView = vi.fn();
    const source = {
      onDisappearFromAggregateView: vi.fn(),
      isPresented: true,
      hibernateView,
      onDidRemoveFromAggregateView: vi.fn(),
      isFocused: false,
      isInFocusChain: vi.fn(),
    } as any;
    const target = {
      viewPhase: ViewPhase.Mounted,
      onDidAddToAggregateView: vi.fn(),
      onDidAppearInAggregateView: vi.fn(),
      onDidReappearInAggregateView: vi.fn(),
      onAppear: vi.fn(),
      isPresented: false,
      wakeView,
    } as any;
    const owner = {
      isNavController: true,
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(),
      isFirstAppear: vi.fn().mockReturnValue(true),
    } as any;

    transition.owner = owner;
    transition.source = source;
    transition.target = target;
    transition.navStackDepthForPolicy = 4;

    transition.exposeFinish();

    expect(owner.isFirstAppear).toHaveBeenCalledWith(target);
    expect(target.onDidAppearInAggregateView).toHaveBeenCalledTimes(1);
    expect(target.onDidAppearInAggregateView).toHaveBeenCalledWith(owner);
    expect(target.onDidReappearInAggregateView).not.toHaveBeenCalled();
    expect(target.onAppear).not.toHaveBeenCalled();

    expect(source.onDisappearFromAggregateView).toHaveBeenCalledWith(owner);

    expect(hibernateView).toHaveBeenCalledTimes(1);
    expect(wakeView).toHaveBeenCalledTimes(1);
  });

  it('skips hibernate when policy is Never but still wakes target', () => {
    vi.mocked(policyModule.getAggregateViewHibernationPolicyFromSettings).mockReturnValue(
      AggregateViewHibernationPolicy.Never,
    );

    const hibernateView = vi.fn();
    const wakeView = vi.fn();
    const source = {
      onDisappearFromAggregateView: vi.fn(),
      isPresented: true,
      hibernateView,
      onDidRemoveFromAggregateView: vi.fn(),
      isFocused: false,
      isInFocusChain: vi.fn(),
    } as any;
    const target = {
      viewPhase: ViewPhase.Mounted,
      onDidAddToAggregateView: vi.fn(),
      onDidAppearInAggregateView: vi.fn(),
      onDidReappearInAggregateView: vi.fn(),
      onAppear: vi.fn(),
      isPresented: false,
      wakeView,
    } as any;
    const owner = {
      isNavController: true,
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(),
      isFirstAppear: vi.fn().mockReturnValue(true),
    } as any;

    transition.owner = owner;
    transition.source = source;
    transition.target = target;
    transition.navStackDepthForPolicy = 10;

    transition.exposeFinish();

    expect(target.onDidAppearInAggregateView).toHaveBeenCalledTimes(1);
    expect(target.onDidReappearInAggregateView).not.toHaveBeenCalled();
    expect(hibernateView).not.toHaveBeenCalled();
    expect(wakeView).toHaveBeenCalledTimes(1);
  });

  it('still wakes target when policy is Never and target is Hibernating', () => {
    vi.mocked(policyModule.getAggregateViewHibernationPolicyFromSettings).mockReturnValue(
      AggregateViewHibernationPolicy.Never,
    );

    const wakeView = vi.fn();
    const target = {
      viewPhase: ViewPhase.Hibernating,
      onDidAddToAggregateView: vi.fn(),
      onDidAppearInAggregateView: vi.fn(),
      onDidReappearInAggregateView: vi.fn(),
      onAppear: vi.fn(),
      isPresented: false,
      wakeView,
    } as any;
    const owner = {
      isNavController: true,
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(),
      isFirstAppear: vi.fn().mockReturnValue(true),
    } as any;

    transition.owner = owner;
    transition.source = undefined;
    transition.target = target;
    transition.navStackDepthForPolicy = 10;

    transition.exposeFinish();

    expect(target.onDidAppearInAggregateView).toHaveBeenCalledTimes(1);
    expect(target.onDidReappearInAggregateView).not.toHaveBeenCalled();
    expect(wakeView).toHaveBeenCalledTimes(1);
  });

  it('calls onDidReappearInAggregateView when NavController reports not first appear', () => {
    const wakeView = vi.fn();
    const target = {
      viewPhase: ViewPhase.Mounted,
      onDidAddToAggregateView: vi.fn(),
      onDidAppearInAggregateView: vi.fn(),
      onDidReappearInAggregateView: vi.fn(),
      onAppear: vi.fn(),
      isPresented: false,
      wakeView,
    } as any;
    const owner = {
      isNavController: true,
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(),
      isFirstAppear: vi.fn().mockReturnValue(false),
    } as any;

    transition.owner = owner;
    transition.source = undefined;
    transition.target = target;
    transition.navStackDepthForPolicy = 2;

    transition.exposeFinish();

    expect(owner.isFirstAppear).toHaveBeenCalledWith(target);
    expect(target.onDidAppearInAggregateView).not.toHaveBeenCalled();
    expect(target.onDidReappearInAggregateView).toHaveBeenCalledTimes(1);
    expect(target.onDidReappearInAggregateView).toHaveBeenCalledWith(owner);
    expect(target.onAppear).not.toHaveBeenCalled();
    expect(wakeView).toHaveBeenCalledTimes(1);
  });

  it('calls only onAppear when owner is not a NavController', () => {
    const wakeView = vi.fn();
    const target = {
      viewPhase: ViewPhase.Mounted,
      onDidAddToAggregateView: vi.fn(),
      onDidAppearInAggregateView: vi.fn(),
      onDidReappearInAggregateView: vi.fn(),
      onAppear: vi.fn(),
      isPresented: false,
      wakeView,
    } as any;
    const owner = {
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(),
    } as any;

    transition.owner = owner;
    transition.source = undefined;
    transition.target = target;
    transition.navStackDepthForPolicy = 1;

    transition.exposeFinish();

    expect(target.onAppear).toHaveBeenCalledTimes(1);
    expect(target.onDidAppearInAggregateView).not.toHaveBeenCalled();
    expect(target.onDidReappearInAggregateView).not.toHaveBeenCalled();
    expect(wakeView).toHaveBeenCalledTimes(1);
  });

  it('runs source teardown, target lifecycle, setFocus, then onTransitionRemoveView', () => {
    const callOrder: string[] = [];

    const hibernateView = vi.fn(() => callOrder.push('hibernateView'));
    const wakeView = vi.fn(() => callOrder.push('wakeView'));
    const source = {
      onDisappearFromAggregateView: vi.fn(() => callOrder.push('onDisappearFromAggregateView')),
      isPresented: true,
      hibernateView,
      onDidRemoveFromAggregateView: vi.fn(() => callOrder.push('onDidRemoveFromAggregateView')),
      isFocused: true,
      isInFocusChain: vi.fn(),
    } as any;
    const target = {
      viewPhase: ViewPhase.Mounted,
      onDidAddToAggregateView: vi.fn(() => callOrder.push('onDidAddToAggregateView')),
      onDidAppearInAggregateView: vi.fn(() => callOrder.push('onDidAppearInAggregateView')),
      onDidReappearInAggregateView: vi.fn(),
      onAppear: vi.fn(),
      isPresented: false,
      wakeView,
    } as any;
    const owner = {
      isNavController: true,
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(() => callOrder.push('onTransitionRemoveView')),
      isFirstAppear: vi.fn().mockReturnValue(true),
    } as any;

    mockFocus.setFocus.mockImplementation(() => {
      callOrder.push('setFocus');
    });

    transition.owner = owner;
    transition.source = source;
    transition.target = target;
    transition.navStackDepthForPolicy = 4;

    transition.exposeFinish();

    expect(callOrder).toEqual([
      'onDisappearFromAggregateView',
      'hibernateView',
      'onDidRemoveFromAggregateView',
      'onDidAddToAggregateView',
      'onDidAppearInAggregateView',
      'wakeView',
      'setFocus',
      'onTransitionRemoveView',
    ]);
    expect(mockFocus.setFocus).toHaveBeenCalledWith(target);
  });

  it('runs source teardown before target when hibernation policy skips hibernate', () => {
    vi.mocked(policyModule.getAggregateViewHibernationPolicyFromSettings).mockReturnValue(
      AggregateViewHibernationPolicy.Never,
    );

    const callOrder: string[] = [];
    const wakeView = vi.fn(() => callOrder.push('wakeView'));
    const source = {
      onDisappearFromAggregateView: vi.fn(() => callOrder.push('onDisappearFromAggregateView')),
      isPresented: true,
      hibernateView: vi.fn(() => callOrder.push('hibernateView')),
      onDidRemoveFromAggregateView: vi.fn(() => callOrder.push('onDidRemoveFromAggregateView')),
      isFocused: true,
      isInFocusChain: vi.fn(),
    } as any;
    const target = {
      viewPhase: ViewPhase.Mounted,
      onDidAddToAggregateView: vi.fn(() => callOrder.push('onDidAddToAggregateView')),
      onDidAppearInAggregateView: vi.fn(() => callOrder.push('onDidAppearInAggregateView')),
      onDidReappearInAggregateView: vi.fn(),
      onAppear: vi.fn(),
      isPresented: false,
      wakeView,
    } as any;
    const owner = {
      isNavController: true,
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(() => callOrder.push('onTransitionRemoveView')),
      isFirstAppear: vi.fn().mockReturnValue(true),
    } as any;

    mockFocus.setFocus.mockImplementation(() => {
      callOrder.push('setFocus');
    });

    transition.owner = owner;
    transition.source = source;
    transition.target = target;
    transition.navStackDepthForPolicy = 10;

    transition.exposeFinish();

    expect(callOrder).toEqual([
      'onDisappearFromAggregateView',
      'onDidRemoveFromAggregateView',
      'onDidAddToAggregateView',
      'onDidAppearInAggregateView',
      'wakeView',
      'setFocus',
      'onTransitionRemoveView',
    ]);
    expect(source.hibernateView).not.toHaveBeenCalled();
  });

  it('runs source teardown, setFocus on owner, then onTransitionRemoveView when there is no target (non-Nav owner)', () => {
    const callOrder: string[] = [];
    const source = {
      onDisappearFromAggregateView: vi.fn(() => callOrder.push('onDisappearFromAggregateView')),
      isPresented: true,
      hibernateView: vi.fn(() => callOrder.push('hibernateView')),
      onDidRemoveFromAggregateView: vi.fn(() => callOrder.push('onDidRemoveFromAggregateView')),
      isFocused: true,
      isInFocusChain: vi.fn(),
    } as any;
    const owner = {
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(() => callOrder.push('onTransitionRemoveView')),
    } as any;

    mockFocus.setFocus.mockImplementation(() => {
      callOrder.push('setFocus');
    });

    transition.owner = owner;
    transition.source = source;
    transition.target = undefined;
    transition.navStackDepthForPolicy = undefined;

    transition.exposeFinish();

    expect(callOrder).toEqual([
      'onDisappearFromAggregateView',
      'onDidRemoveFromAggregateView',
      'setFocus',
      'onTransitionRemoveView',
    ]);
    expect(mockFocus.setFocus).toHaveBeenCalledWith(owner);
  });

  it('does not setFocus on owner when NavController stack is empty and there is no target', () => {
    const callOrder: string[] = [];
    const source = {
      onDisappearFromAggregateView: vi.fn(() => callOrder.push('onDisappearFromAggregateView')),
      isPresented: true,
      hibernateView: vi.fn(() => callOrder.push('hibernateView')),
      onDidRemoveFromAggregateView: vi.fn(() => callOrder.push('onDidRemoveFromAggregateView')),
      isFocused: true,
      isInFocusChain: vi.fn(),
    } as any;
    const owner = {
      isNavController: true,
      numberOfViews: 0,
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(() => callOrder.push('onTransitionRemoveView')),
    } as any;

    mockFocus.setFocus.mockImplementation(() => {
      callOrder.push('setFocus');
    });

    transition.owner = owner;
    transition.source = source;
    transition.target = undefined;
    transition.navStackDepthForPolicy = undefined;

    transition.exposeFinish();

    expect(callOrder).toEqual([
      'onDisappearFromAggregateView',
      'onDidRemoveFromAggregateView',
      'onTransitionRemoveView',
    ]);
    expect(mockFocus.setFocus).not.toHaveBeenCalled();
  });

  it('notifies onViewAdded after an animated target mounts', () => {
    const onViewAdded = vi.fn();
    const wakeView = vi.fn();
    const target = {
      _hid: 'target',
      viewOwner: undefined,
      viewPhase: ViewPhase.Pending,
      onWillAddToAggregateView: vi.fn(),
      onDidAddToAggregateView: vi.fn(),
      onDidAppearInAggregateView: vi.fn(),
      onDidReappearInAggregateView: vi.fn(),
      onAppear: vi.fn(),
      isPresented: false,
      wakeView,
    } as any;
    const owner = {
      _hid: 'owner',
      isNavController: true,
      shouldRemoveFromAggregateView: false,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(),
      isFirstAppear: vi.fn().mockReturnValue(true),
      onViewAdded,
    } as any;

    transition.execute(owner, undefined, target, true, false);
    target.viewOwner = owner;
    target.viewPhase = ViewPhase.Mounted;

    transition.exposeFinish();

    expect(onViewAdded).toHaveBeenCalledTimes(1);
    expect(onViewAdded).toHaveBeenCalledWith(target);
    expect(target.onDidAddToAggregateView).toHaveBeenCalledWith(owner);
    expect(wakeView).toHaveBeenCalledTimes(1);
  });

  it('sets owner currentView to target when finish completes with a target', () => {
    const wakeView = vi.fn();
    const target = {
      viewPhase: ViewPhase.Mounted,
      onDidAddToAggregateView: vi.fn(),
      onDidAppearInAggregateView: vi.fn(),
      onDidReappearInAggregateView: vi.fn(),
      onAppear: vi.fn(),
      isPresented: false,
      wakeView,
    } as any;
    const owner = {
      isNavController: true,
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(),
      isFirstAppear: vi.fn().mockReturnValue(true),
    } as any;

    transition.owner = owner;
    transition.source = undefined;
    transition.target = target;
    transition.navStackDepthForPolicy = 1;

    transition.exposeFinish();

    expect(owner.currentView).toBe(target);
  });

  it('setsFocus on owner when NavController still has views and there is no target', () => {
    const callOrder: string[] = [];
    const source = {
      onDisappearFromAggregateView: vi.fn(() => callOrder.push('onDisappearFromAggregateView')),
      isPresented: true,
      hibernateView: vi.fn(() => callOrder.push('hibernateView')),
      onDidRemoveFromAggregateView: vi.fn(() => callOrder.push('onDidRemoveFromAggregateView')),
      isFocused: true,
      isInFocusChain: vi.fn(),
    } as any;
    const owner = {
      isNavController: true,
      numberOfViews: 2,
      shouldRemoveFromAggregateView: true,
      currentView: undefined,
      isFocused: false,
      isInFocusChain: vi.fn(),
      onTransitionRemoveView: vi.fn(() => callOrder.push('onTransitionRemoveView')),
    } as any;

    mockFocus.setFocus.mockImplementation(() => {
      callOrder.push('setFocus');
    });

    transition.owner = owner;
    transition.source = source;
    transition.target = undefined;
    transition.navStackDepthForPolicy = undefined;

    transition.exposeFinish();

    expect(callOrder).toEqual([
      'onDisappearFromAggregateView',
      'onDidRemoveFromAggregateView',
      'setFocus',
      'onTransitionRemoveView',
    ]);
    expect(mockFocus.setFocus).toHaveBeenCalledWith(owner);
  });

  it('clears source, target, and owner references after onTransitionRemoveView completes and remains reusable', () => {
    let seenSource: unknown;
    let seenTarget: unknown;
    let seenOwner: unknown;
    const source = {
      _hid: 'src-1',
      onDisappearFromAggregateView: vi.fn(),
      isPresented: true,
      hibernateView: vi.fn(),
      onDidRemoveFromAggregateView: vi.fn(),
      isFocused: false,
      isInFocusChain: vi.fn().mockReturnValue(false),
    } as any;
    const target = {
      _hid: 'tgt-1',
      viewPhase: ViewPhase.Initial,
      onDidAddToAggregateView: vi.fn(),
      onDisappearFromAggregateView: vi.fn(),
      hibernateView: vi.fn(),
      onDidRemoveFromAggregateView: vi.fn(),
      onAppear: vi.fn(),
      wakeView: vi.fn(),
      isPresented: false,
      isFocused: false,
      isInFocusChain: vi.fn().mockReturnValue(false),
    } as any;
    const owner = {
      isNavController: false,
      shouldRemoveFromAggregateView: true,
      currentView: source,
      isFocused: false,
      isInFocusChain: vi.fn().mockReturnValue(false),
      onTransitionRemoveView: vi.fn((t: AggregateViewTransition) => {
        seenSource = t.source;
        seenTarget = t.target;
        seenOwner = t.owner;
      }),
    } as any;

    transition.owner = owner;
    transition.source = source;
    transition.target = target;
    transition.navStackDepthForPolicy = 2;
    transition.navDirection = 'forward';

    transition.exposeFinish();

    expect(seenSource).toBe(source);
    expect(seenTarget).toBe(target);
    expect(seenOwner).toBe(owner);
    expect(transition.source).toBeUndefined();
    expect(transition.target).toBeUndefined();
    expect(transition.owner).toBeUndefined();
    expect(transition.navStackDepthForPolicy).toBeUndefined();
    expect(transition.navDirection).toBeUndefined();

    // Reuse the same transition instance for a second transition.
    const nextTarget = {
      _hid: 'tgt-2',
      viewPhase: ViewPhase.Initial,
      onDidAddToAggregateView: vi.fn(),
      onAppear: vi.fn(),
      wakeView: vi.fn(),
      isPresented: false,
    } as any;
    transition.owner = owner;
    transition.source = target;
    transition.target = nextTarget;
    transition.exposeFinish();

    expect(owner.currentView).toBe(nextTarget);
    expect(transition.source).toBeUndefined();
    expect(transition.target).toBeUndefined();
    expect(transition.owner).toBeUndefined();
  });
});
