/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock generated struct to avoid missing import errors during tests
import { vi } from 'vitest';
vi.mock('./NavController-generated-struct', () => ({
  NavControllerViewStruct: {},
  NavController: {},
  NavControllerState: {},
}));
import { NavControllerView } from './NavController';
import { describe, it, beforeEach, expect, beforeAll } from 'vitest';
import jest from 'jest-mock';
import { ViewManager } from '../../lib/ViewManager';

import { prepareUITestEnv } from '../../lib/test-utils';
import { BaseView } from '../lib/BaseView';
import { IHosannaView, ViewState } from '../lib/view-api';
import { ViewPhase } from '../../lib/renderer-api';
import { SimpleTransition } from './SimpleTransition';
import { TransitionState } from './TransitionState';
import { AggregateViewTransition } from './AggregateViewTransition';


function createMockView(id = 'mockView'): IHosannaView<ViewState> {
  return {
    id,
    _hid: id,
    visible: true,
    onWillAddToAggregateView: jest.fn(),
    onDidAddToAggregateView: jest.fn(),
    onWillRemoveFromAggregateView: jest.fn(),
    onDidRemoveFromAggregateView: jest.fn(),
    onAppear: jest.fn(),
    onDisappear: jest.fn(),
    onDidAppearInAggregateView: jest.fn(),
    onDidReappearInAggregateView: jest.fn(),
    onDisappearFromAggregateView: jest.fn(),
    onFirstAppear: jest.fn(),
    onAppearAgain: jest.fn(),
    setShowOnScreen: jest.fn(),
    canReceiveFocus: true,
    isFocused: false,
    onFocus: jest.fn(),
    onBlur: jest.fn(),
    viewPhase: ViewPhase.Mounted,
    onMount: jest.fn(),
    onUnmount: jest.fn(),
    setState: jest.fn(),
    addSubView: jest.fn(),
    removeSubView: jest.fn(),
    addChild: jest.fn(),
    removeChild: jest.fn(),
    getSubView: jest.fn(),
    getParent: jest.fn(),
    setParent: jest.fn(),
    getRoot: jest.fn(),
    setRoot: jest.fn(),
    getViewState: jest.fn(),
    setViewState: jest.fn(),
    getViewPhase: jest.fn(),
    setViewPhase: jest.fn()
  } as any;
}

function transitionWithTarget(
  target: IHosannaView<ViewState> | undefined,
  source?: IHosannaView<ViewState>,
  removeSourceWhenComplete: boolean = false,
): AggregateViewTransition {
  const t = new AggregateViewTransition();
  t.target = target;
  t.source = source;
  t.removeSourceWhenComplete = removeSourceWhenComplete;
  return t;
}

describe('NavController', () => {
  let navController: NavControllerView & { inflateViewFromViewStruct: jest.Mock };
  let mockView!: IHosannaView<ViewState>;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(), // Add mock ViewManager
      },
    });
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      return {
        tagName,
        style: {},
        appendChild: vi.fn(),
        remove: vi.fn(),
        setAttribute: vi.fn(),
      };
    });

    vi.mock('../../async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  beforeEach(() => {
    mockView = createMockView();
    navController = new NavControllerView() as unknown as NavControllerView & { inflateViewFromViewStruct: jest.Mock };
  });

  it('finds the closest navigation controller including the current view', () => {
    const child = new BaseView<ViewState>();
    const parent = new BaseView<ViewState>();
    child.parent = parent;
    expect(child.getNavController()).toBeUndefined();
    parent.parent = navController;
    navController.parent = new NavControllerView();
    expect(child.getNavController()).toBe(navController);
    expect(navController.getNavController()).toBe(navController);
  });

  describe('push', () => {
    it('should push a new view onto the stack', () => {
      const inflateView = jest.spyOn(navController, 'inflateViewFromViewStruct').mockReturnValue(mockView);
      const transitionToView = jest.spyOn(navController, 'transitionToView').mockImplementation(() => { });

      navController.push(mockView);

      expect(navController.viewStack.length).toBe(1);
      expect(navController.viewStack[0]).toBe(mockView);
      expect(inflateView).toHaveBeenCalledWith(mockView);
      expect(transitionToView).toHaveBeenCalledWith(mockView, true, false);
      // shouldRemoveFromAggregateView defaults to true on BaseAggregateViewView
    });

    it('should preserve an explicit non-animated push override', () => {
      jest.spyOn(navController, 'inflateViewFromViewStruct').mockReturnValue(mockView);
      const transitionToView = jest.spyOn(navController, 'transitionToView').mockImplementation(() => { });

      navController.push(mockView, false);

      expect(transitionToView).toHaveBeenCalledWith(mockView, false, false);
    });

    it('should not push an invalid view onto the stack', () => {
      navController.push(undefined as unknown as IHosannaView<ViewState>);

      expect(navController.viewStack.length).toBe(0);
    });
  });

  it('detaches the covered screen before its navigation renderer can be pooled', () => {
    const detail = createMockView('detail');
    navController.addChild(mockView);
    navController.addChild(detail);
    navController.viewStack = [mockView, detail];
    navController.onTransitionRemoveView(transitionWithTarget(detail, mockView));

    expect(navController.children.map(child => child.id)).toEqual(['detail']);
    expect(navController.viewStack[0]).toBe(mockView);
  });

  describe('reset', () => {
    it('should reset the stack to a new state', () => {
      const hideView = jest.spyOn(navController, 'hideView');

      navController.viewStack = [mockView];

      expect(navController.reset()).toBe(true);
      expect(hideView).toHaveBeenCalledWith(mockView);
      expect(navController.viewStack.length).toBe(0);
    });

    it('should return false and not modify the stack when a transition is already in progress', () => {
      (navController as any).currentTransition = { state: TransitionState.Started };
      navController.viewStack = [mockView];
      const hideView = jest.spyOn(navController, 'hideView');

      expect(navController.reset()).toBe(false);
      expect(navController.viewStack.length).toBe(1);
      expect(hideView).not.toHaveBeenCalled();
    });

    it('should call remove lifecycle and hideView for each popped view', () => {
      const v0 = createMockView('v0');
      const v1 = createMockView('v1');
      navController.viewStack = [v0, v1];
      const hideView = jest.spyOn(navController, 'hideView');

      expect(navController.reset()).toBe(true);

      expect(v1.onWillRemoveFromAggregateView).toHaveBeenCalledWith(navController);
      expect(v1.onDidRemoveFromAggregateView).toHaveBeenCalledWith(navController);
      expect(v0.onWillRemoveFromAggregateView).toHaveBeenCalledWith(navController);
      expect(v0.onDidRemoveFromAggregateView).toHaveBeenCalledWith(navController);
      expect(hideView).toHaveBeenCalledTimes(2);
      expect(hideView).toHaveBeenNthCalledWith(1, v1);
      expect(hideView).toHaveBeenNthCalledWith(2, v0);
    });

    it('should leave views at indices below endIndex and transition to the new top', () => {
      const v0 = createMockView('v0');
      const v1 = createMockView('v1');
      navController.viewStack = [v0, v1];
      const transitionToView = jest.spyOn(navController, 'transitionToView').mockImplementation(() => {});

      expect(navController.reset(1)).toBe(true);

      expect(navController.viewStack).toEqual([v0]);
      expect(transitionToView).toHaveBeenCalledWith(v0, false);
    });

    it('should inflate and push newFirstScreen when provided', () => {
      const v0 = createMockView('v0');
      const newRoot = createMockView('newRoot');
      navController.viewStack = [v0];
      const inflateSpy = jest.spyOn(navController, 'inflateViewFromViewStruct').mockReturnValue(newRoot);
      const pushSpy = jest.spyOn(navController, 'push').mockImplementation(() => {});

      expect(navController.reset(0, newRoot, true)).toBe(true);

      expect(inflateSpy).toHaveBeenCalledWith(newRoot);
      expect(pushSpy).toHaveBeenCalledWith(newRoot, true);
      expect(navController.viewStack.length).toBe(0);
    });

    it('should set tempTransition when transitionStyleKey is provided', () => {
      const fakeTransition = {} as any;
      const tryBuild = jest.spyOn(navController as any, 'tryBuildTransitionByStyleKey').mockReturnValue(fakeTransition);
      navController.viewStack = [mockView];
      jest.spyOn(navController, 'hideView');

      expect(navController.reset(0, undefined, false, 'controls.NavController.transition.custom')).toBe(true);

      expect(tryBuild).toHaveBeenCalledWith('controls.NavController.transition.custom');
      // Full pop leaves an empty stack; reset does not call transitionToView, so tempTransition is not consumed yet
      expect(navController.tempTransition).toBe(fakeTransition);
    });

    it('should clamp endIndex below -1 to -1', () => {
      navController.viewStack = [mockView];
      const hideView = jest.spyOn(navController, 'hideView');

      expect(navController.reset(-99)).toBe(true);
      expect(hideView).toHaveBeenCalledWith(mockView);
      expect(navController.viewStack.length).toBe(0);
    });

    it('registers popped views with viewManager for deferred cleanup', () => {
      const registerForCleanup = jest.fn();
      (navController as any).viewManager = { registerForCleanup };
      const v0 = createMockView('v0');
      const v1 = createMockView('v1');
      navController.viewStack = [v0, v1];
      jest.spyOn(navController, 'transitionToView').mockImplementation(() => {});

      expect(navController.reset(1)).toBe(true);

      expect(registerForCleanup).toHaveBeenCalledTimes(1);
      expect(registerForCleanup).toHaveBeenCalledWith(v1);
    });
  });

  describe('pop', () => {
    it.each([true, false])('cleans up a nested pop with a remaining root: %s', (hasRoot) => {
      const root = createMockView('root');
      Object.assign(root, { wakeView: vi.fn() });
      const intermediate = createMockView('intermediate');
      const player = createMockView('player');
      const cleanup = vi.fn();
      const setFocus = vi.fn();
      (navController as any).viewManager = { registerForCleanup: cleanup };
      (navController as any).appConfig = { get: () => ({ transitionType: 'Simple' }) };
      vi.spyOn(navController, 'addSubView').mockImplementation(() => {});
      vi.spyOn(navController, 'addChild').mockImplementation(() => {});
      vi.spyOn(navController, 'removeSubView').mockImplementation(() => {});
      vi.spyOn(navController as any, 'buildTransitionFromParams').mockImplementation(() => {
        const transition = new SimpleTransition();
        (transition as any).focusManager = { setFocus };
        return transition;
      });
      Object.assign(player, { isFocused: true });
      Object.assign(intermediate, {
        isFocused: true,
        onDidReappearInAggregateView: () => navController.pop(),
      });
      const lastRemoved = vi.fn();
      navController.onLastViewRemoved = lastRemoved;
      navController.viewStack = hasRoot ? [root, intermediate, player] : [intermediate, player];
      navController.currentView = player;
      navController.updateNavStackTopSeenForView(intermediate);

      navController.pop();

      expect(navController.viewStack).toEqual(hasRoot ? [root] : []);
      expect(navController.currentView).toBe(hasRoot ? root : undefined);
      expect(cleanup.mock.calls).toEqual([[intermediate], [player]]);
      expect(setFocus.mock.calls).toEqual(hasRoot ? [[root]] : []);
      expect(lastRemoved.mock.calls).toEqual(hasRoot ? [] : [[intermediate]]);
    });

    it('should pop the current view off the stack and transition to undefined when stack becomes empty', () => {
      navController.currentView = mockView;
      navController.viewStack = [mockView];

      const transitionToView = jest.spyOn(navController, 'transitionToView').mockImplementation(() => { });

      const poppedView = navController.pop();

      expect(poppedView).toBe(mockView);
      expect(navController.viewStack.length).toBe(0);
      expect(transitionToView).toHaveBeenCalledWith(undefined, true, true);
      expect(navController.shouldRemoveFromAggregateView).toBe(true);

    });

    it('should pop the current view off the stack and transition to next view if there are views on the stack', () => {
      navController.currentView = mockView;
      navController.viewStack = [mockView, mockView];

      const transitionToView = jest.spyOn(navController, 'transitionToView').mockImplementation(() => { });

      const poppedView = navController.pop();

      expect(poppedView).toBe(mockView);
      expect(navController.viewStack.length).toBe(1);
      expect(transitionToView).toHaveBeenCalledWith(mockView, true, true);
      expect(navController.shouldRemoveFromAggregateView).toBe(true);

    });

    it('should not call onLastViewRemoved handler if there are still views on the stack', () => {
      const anotherView = createMockView();
      navController.currentView = anotherView;
      navController.viewStack = [mockView, anotherView];

      const transitionToView = jest.spyOn(navController, 'transitionToView').mockImplementation(() => { });
      const onLastViewRemoved = jest.fn();
      navController.onLastViewRemoved = onLastViewRemoved;

      navController.pop();

      expect(navController.viewStack.length).toBe(1);
      expect(transitionToView).toHaveBeenCalledWith(mockView, true, true);
      expect(onLastViewRemoved).not.toHaveBeenCalled();
    });
  });

  describe('release', () => {
    it('releases hidden stack views that hideView detached from subViews', () => {
      // Views below the top of the stack are hidden (removed from subViews), so the
      // base release() recursion cannot reach them. Without the release() override
      // they leak notification subscriptions and timer registrations.
      const hiddenView = { ...createMockView('hiddenScreen'), _hid: 'screen-hidden', release: jest.fn() };
      const topView = { ...createMockView('topScreen'), _hid: 'screen-top', release: jest.fn() };
      navController.viewStack = [hiddenView, topView] as any;
      navController.currentView = topView as any;
      (navController as any).viewBuilder = { release: jest.fn() };

      navController.release();

      expect(hiddenView.release).toHaveBeenCalledTimes(1);
      // The top view is still attached as a subView — the base recursion owns it.
      expect(topView.release).not.toHaveBeenCalled();
      expect(navController.viewStack).toEqual([]);
    });
  });

  describe('nav stack first-appear / return-to-top tracking', () => {
    it('isFirstAppear is true until updateNavStackTopSeenForView marks the view', () => {
      const target = createMockView('screenA');
      expect(navController.isFirstAppear(target)).toBe(true);
      navController.updateNavStackTopSeenForView(target);
      expect(navController.isFirstAppear(target)).toBe(false);
    });

    it('onTransitionRemoveView records transition source as having been top when push covers (removeSourceWhenComplete false)', () => {
      const keeper = createMockView('keeper');
      navController.viewStack = [keeper];
      const source = createMockView('wasTop');
      expect(navController.isFirstAppear(source)).toBe(true);

      navController.onTransitionRemoveView(transitionWithTarget(undefined, source, false));

      expect(navController.isFirstAppear(source)).toBe(false);
    });

    it('onTransitionRemoveView does not re-mark source when pop removes it (removeSourceWhenComplete true)', () => {
      const v = createMockView('poppedTop');
      navController.updateNavStackTopSeenForView(v);
      expect(navController.isFirstAppear(v)).toBe(false);
      (navController as any).clearNavStackTopSeenForView(v);
      expect(navController.isFirstAppear(v)).toBe(true);

      navController.onTransitionRemoveView(transitionWithTarget(createMockView('under'), v, true));

      expect(navController.isFirstAppear(v)).toBe(true);
    });

    it('uses _hid and id in the seen key so pooled instances stay independent', () => {
      const a = createMockView('sharedId');
      (a as any)._hid = 'hid-a';
      const b = createMockView('sharedId');
      (b as any)._hid = 'hid-b';

      navController.updateNavStackTopSeenForView(a);
      expect(navController.isFirstAppear(a)).toBe(false);
      expect(navController.isFirstAppear(b)).toBe(true);
    });

    it('does not throw and handles last-view removal when target is undefined', () => {
      navController.viewStack = [];
      const onLastViewRemoved = jest.fn();
      navController.onLastViewRemoved = onLastViewRemoved;
      expect(() =>
        navController.onTransitionRemoveView(transitionWithTarget(undefined, mockView))
      ).not.toThrow();
      expect(onLastViewRemoved).toHaveBeenCalledWith(mockView);
      expect(navController.currentView).toBeUndefined();
    });

    it('onWillReuse clears top-seen tracking', () => {
      const target = createMockView('reuseKey');
      navController.updateNavStackTopSeenForView(target);
      expect(navController.isFirstAppear(target)).toBe(false);

      navController.onWillReuse();

      expect(navController.isFirstAppear(target)).toBe(true);
    });

    it('clears top-seen when a view is popped so the same instance can be first again (pool-safe)', () => {
      const v = createMockView('poolSafe');
      (v as any)._hid = 'stable-hid';
      navController.currentView = v;
      navController.viewStack = [v];
      jest.spyOn(navController, 'transitionToView').mockImplementation(() => {});

      navController.updateNavStackTopSeenForView(v);
      expect(navController.isFirstAppear(v)).toBe(false);

      navController.pop();

      expect(navController.isFirstAppear(v)).toBe(true);
    });

    it('invokes onLastViewRemoved when stack is empty and transition has a source', () => {
      const source = createMockView('popped');
      navController.viewStack = [];
      const onLastViewRemoved = jest.fn();
      navController.onLastViewRemoved = onLastViewRemoved;

      navController.onTransitionRemoveView(transitionWithTarget(undefined, source));

      expect(onLastViewRemoved).toHaveBeenCalledWith(source);
      expect(navController.currentView).toBeUndefined();
    });
  });

  describe('replace', () => {
    it('should replace the current view with a new view', () => {
      //@ts-expect-error access protected method
      const newView: IHosannaView<ViewState> = {
        id: 'newView',
        onWillRemoveFromAggregateView: jest.fn(),
        onWillAddToAggregateView: jest.fn(),
        onDidAddToAggregateView: jest.fn(),
        setShowOnScreen: jest.fn(),
        visible: false,
      };
      navController.viewStack = [mockView];
      navController.currentView = mockView;

      const transitionToView = jest.spyOn(navController, 'transitionToView').mockImplementation(() => { });

      const replacedView = navController.replace(newView);

      expect(replacedView).toBe(mockView);
      expect(navController.viewStack.length).toBe(1);
      expect(navController.viewStack[0]).toBe(newView);
      expect(transitionToView).toHaveBeenCalledWith(newView, false);
    });
  });
});
