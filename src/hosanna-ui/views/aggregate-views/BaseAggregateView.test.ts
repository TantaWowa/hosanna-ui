 
import { describe, it, beforeEach, expect, beforeAll } from 'vitest';
import { vi } from 'vitest';
import { BaseView } from '../lib/BaseView';
import { ViewManager } from '../../lib/ViewManager';
import jest from 'jest-mock';
import { BaseAggregateViewView } from './BaseAggregateView';
import { prepareUITestEnv } from '../../lib/test-utils';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewState, ViewStruct } from '../lib/view-api';
import { Direction } from '@hs-src/hosanna-bridge-core/api';
import { ViewPhase } from '../../lib/renderer-api';
import { TransitionState } from './TransitionState';
// import { BaseAggregateViewState } from './BaseAggregateView';
import { BaseAggregateViewState } from '@hs-generated/hosanna-ui/views/aggregate-views/BaseAggregateView-generated-struct';

 

describe('BaseAggregateView', () => {
  let aggregateView: BaseAggregateViewView<BaseAggregateViewState>;
  let view: BaseView<ViewState, ISGNGroup>;

  beforeAll(() => {
    //1. This sets up the IOC CONTAINER.

    //2. This adds global functions like CreateObject
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(), // Add mock ViewManager
      },
    });
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      return {
        tagName,
        style: {},
        addSubView: vi.fn(),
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
    aggregateView = new BaseAggregateViewView();
    Object.defineProperty(aggregateView, 'transition', {
      get: () => {
        /* eslint-disable @typescript-eslint/no-explicit-any */
        return { execute: jest.fn() } as any;
      },
    });
    view = new BaseView();
  });

  it('delegates focus to the current view as receiver and rejects a missing implementation', () => {
    aggregateView.currentView = view;
    const event = { direction: Direction.Down, originView: aggregateView };
    const find = vi.spyOn(view, 'findNextFocusable').mockReturnValue(view);
    expect(aggregateView.findNextFocusable(event)).toBe(view);
    expect(find).toHaveBeenCalledWith(event);
    expect(find.mock.contexts[0]).toBe(view);

    Object.defineProperty(view, 'findNextFocusable', { value: undefined });
    expect(() => aggregateView.findNextFocusable(event)).toThrow(/findNextFocusable/);
  });

  describe('inflateViewFromViewStruct', () => {
    it('releases a consumed root struct exactly once after materializing it', () => {
      const struct = new ViewStruct<ViewState>({ id: 'root' });
      const release = vi.fn();
      (aggregateView as any).instancePool = { release };
      const buildView = vi.spyOn(aggregateView as any, 'buildView').mockReturnValue(view);

      const result = (aggregateView as any).inflateViewFromViewStruct(struct);

      expect(result).toBe(view);
      expect(buildView).toHaveBeenCalledWith(struct, undefined);
      expect(release).toHaveBeenCalledTimes(1);
      expect(release).toHaveBeenCalledWith(struct);
    });

    it('does not release an already materialized view', () => {
      const release = vi.fn();
      (aggregateView as any).instancePool = { release };

      const result = (aggregateView as any).inflateViewFromViewStruct(view);

      expect(result).toBe(view);
      expect(release).not.toHaveBeenCalled();
    });
  });

  describe('hideView', () => {
    it('should hide the view and remove it from the aggregate view', () => {
      aggregateView.currentView = view;
      aggregateView.removeChild = jest.fn();
      aggregateView.removeSubView = jest.fn();

      aggregateView.hideView(view);

      expect(aggregateView.currentView).toBeUndefined();
      expect(aggregateView.removeChild).toHaveBeenCalledWith(view);
      expect(aggregateView.removeSubView).toHaveBeenCalledWith(view);
    });
  });

  // removed out-of-date transition wiring test

  describe('onFocus', () => {
    it('should set focus to the current view if self-focused', () => {
      aggregateView.currentView = view;
      //@ts-expect-error access protected member
      aggregateView.focusManager = {} as IFocusManager;
      //@ts-expect-error access protected member
      aggregateView.focusManager.setFocus = jest.fn();
      aggregateView.onFocus();
      //@ts-expect-error access protected member
      expect(aggregateView.focusManager.setFocus).toHaveBeenCalledWith(view);
    });

    it('should not set focus to the current view if self-focused but transition state is started', () => {
      const aggregateView = new BaseAggregateViewView();
      Object.defineProperty(aggregateView, 'transition', {
        get: () => {
          /* eslint-disable @typescript-eslint/no-explicit-any */
          return { state: TransitionState.Started, execute: jest.fn() } as any;
        },
      });
      aggregateView.currentView = view;
      //@ts-expect-error access protected member
      aggregateView.focusManager = {} as IFocusManager;
      //@ts-expect-error access protected member
      aggregateView.focusManager.setFocus = jest.fn();
      aggregateView.onFocus();
      //@ts-expect-error access protected member
      expect(aggregateView.focusManager.setFocus).not.toHaveBeenCalled();
    });

    it('should not set focus if there is no current view', () => {
      aggregateView.currentView = undefined;
      //@ts-expect-error access protected member
      aggregateView.focusManager = {} as IFocusManager;
      //@ts-expect-error access protected member
      aggregateView.focusManager.setFocus = jest.fn();
      aggregateView.onFocus();
      //@ts-expect-error access protected member
      expect(aggregateView.focusManager.setFocus).not.toHaveBeenCalled();
    });
  });

  describe('isInFocusChain', () => {
    it('should return _isInFocusChain value directly', () => {
      (aggregateView as any)._isInFocusChain = true;
      expect(aggregateView.isInFocusChain()).toBe(true);

      (aggregateView as any)._isInFocusChain = false;
      expect(aggregateView.isInFocusChain()).toBe(false);
    });

    it('should return false by default for new aggregate views', () => {
      const newAggregateView = new BaseAggregateViewView();
      expect(newAggregateView.isInFocusChain()).toBe(false);
    });

    it('handles focus chain state during view transitions', () => {
      const view1 = new BaseView();
      const view2 = new BaseView();

      // Set up aggregate view with focus chain
      (aggregateView as any)._isInFocusChain = true;
      aggregateView.currentView = view1;

      // Transition to new view - focus chain should persist on aggregate view
      aggregateView.transitionToView(view2, false);
      expect(aggregateView.isInFocusChain()).toBe(true);
    });

    it('maintains focus chain isolation from managed views', () => {
      const managedView = new BaseView();
      aggregateView.currentView = managedView;

      // Set focus chain on managed view
      (managedView as any)._isInFocusChain = true;

      // Aggregate view should have independent focus chain state
      (aggregateView as any)._isInFocusChain = false;
      expect(aggregateView.isInFocusChain()).toBe(false);
      expect(managedView.isInFocusChain()).toBe(true);
    });

    it('focus chain persists through currentView changes', () => {
      (aggregateView as any)._isInFocusChain = true;

      // Change current view multiple times
      const view1 = new BaseView();
      const view2 = new BaseView();
      const view3 = new BaseView();

      aggregateView.currentView = view1;
      expect(aggregateView.isInFocusChain()).toBe(true);

      aggregateView.currentView = view2;
      expect(aggregateView.isInFocusChain()).toBe(true);

      aggregateView.currentView = view3;
      expect(aggregateView.isInFocusChain()).toBe(true);
    });

    it('handles focus chain with nested aggregate views', () => {
      const nestedAggregateView = new BaseAggregateViewView();
      const childView = new BaseView();

      aggregateView.currentView = nestedAggregateView;
      nestedAggregateView.currentView = childView;

      // Set focus chain on parent aggregate view
      (aggregateView as any)._isInFocusChain = true;

      // Nested aggregate view should have independent state
      (nestedAggregateView as any)._isInFocusChain = false;
      expect(aggregateView.isInFocusChain()).toBe(true);
      expect(nestedAggregateView.isInFocusChain()).toBe(false);
      expect(childView.isInFocusChain()).toBe(false);
    });

    it('focus chain state survives hideView operations', () => {
      const viewToHide = new BaseView();
      aggregateView.currentView = viewToHide;
      (aggregateView as any)._isInFocusChain = true;

      // Hide the current view
      aggregateView.hideView(viewToHide);

      // Aggregate view focus chain should persist
      expect(aggregateView.isInFocusChain()).toBe(true);
      expect(aggregateView.currentView).toBeUndefined();
    });

    it('handles rapid focus chain toggling during transitions', () => {
      const states = [true, false, true, false, true];
      const views = [new BaseView(), new BaseView(), new BaseView()];

      states.forEach((state, index) => {
        (aggregateView as any)._isInFocusChain = state;
        aggregateView.currentView = views[index % views.length];
        expect(aggregateView.isInFocusChain()).toBe(state);
      });
    });

    it('focus chain behavior with empty aggregate view', () => {
      // No current view
      aggregateView.currentView = undefined;

      (aggregateView as any)._isInFocusChain = true;
      expect(aggregateView.isInFocusChain()).toBe(true);

      (aggregateView as any)._isInFocusChain = false;
      expect(aggregateView.isInFocusChain()).toBe(false);
    });

    it('focus chain consistency during onFocus calls', () => {
      const currentView = new BaseView();
      aggregateView.currentView = currentView;

      // Mock focus manager
      const mockFocusManager = {
        setFocus: vi.fn(),
        focusedView: null
      };
      (aggregateView as any).focusManager = mockFocusManager;

    // Set focus chain before onFocus
      (aggregateView as any)._isInFocusChain = true;

      // onFocus should not affect _isInFocusChain
      aggregateView.onFocus();
      expect(aggregateView.isInFocusChain()).toBe(true);
      expect(mockFocusManager.setFocus).toHaveBeenCalledWith(currentView);
    });

    it('handles focus chain propagation in complex view hierarchies', () => {
      // Create a complex hierarchy: AggregateView -> AggregateView -> BaseView
      const parentAggregate = new BaseAggregateViewView();
      const childAggregate = new BaseAggregateViewView();
      const leafView = new BaseView();

      parentAggregate.currentView = childAggregate;
      childAggregate.currentView = leafView;

      // Set focus chain at different levels
      (parentAggregate as any)._isInFocusChain = true;
      (childAggregate as any)._isInFocusChain = false;
      (leafView as any)._isInFocusChain = true;

      expect(parentAggregate.isInFocusChain()).toBe(true);
      expect(childAggregate.isInFocusChain()).toBe(false);
      expect(leafView.isInFocusChain()).toBe(true);

      // Focus chain states should be independent
      (parentAggregate as any)._isInFocusChain = false;
      expect(parentAggregate.isInFocusChain()).toBe(false);
      expect(childAggregate.isInFocusChain()).toBe(false);
      expect(leafView.isInFocusChain()).toBe(true);
    });

    it('focus chain state isolation during transition execution', () => {
      const sourceView = new BaseView();
      const targetView = new BaseView();
      aggregateView.currentView = sourceView;

      // Create a new aggregate view instance to avoid property conflicts
      const testAggregateView = new BaseAggregateViewView();
      Object.defineProperty(testAggregateView, 'transition', {
        get: () => ({
          execute: vi.fn(),
          state: TransitionState.None
        }),
      });

      testAggregateView.currentView = sourceView;

      // Set focus chain before transition
      (testAggregateView as any)._isInFocusChain = true;

      // Execute transition
      testAggregateView.transitionToView(targetView, true);

      // Focus chain should persist through transition
      expect(testAggregateView.isInFocusChain()).toBe(true);
    });

    it('handles _isInFocusChain with viewOwner relationships', () => {
      const ownerView = new BaseView();
      const managedView = new BaseView();

      aggregateView.currentView = managedView;
      (managedView as any).viewOwner = aggregateView;
      (aggregateView as any).viewOwner = ownerView;

      // Set focus chain on owner
      (ownerView as any)._isInFocusChain = true;

      // Aggregate view should have independent state
      (aggregateView as any)._isInFocusChain = false;
      expect(aggregateView.isInFocusChain()).toBe(false);
      expect(ownerView.isInFocusChain()).toBe(true);
      expect(managedView.isInFocusChain()).toBe(false);
    });
  });

  describe('release back-reference cleanup', () => {
    it('clears currentView and transition references on release', () => {
      const view = new BaseAggregateViewView();
      const current = new BaseView();
      const transition = (view as any).defaultTransition;
      transition.source = current;
      transition.target = current;
      transition.owner = view;
      view.currentView = current;
      (view as any).currentTransition = transition;
      (view as any)._transition = transition;
      view.tempTransition = transition;
      view.viewPhase = ViewPhase.Mounted;
      (view as any).viewBuilder = { release: vi.fn() };

      view.release();

      expect(view.currentView).toBeUndefined();
      expect((view as any).currentTransition).toBeUndefined();
      expect((view as any)._transition).toBeUndefined();
      expect(view.tempTransition).toBeUndefined();
      expect(transition.source).toBeUndefined();
      expect(transition.target).toBeUndefined();
      expect(transition.owner).toBeUndefined();
    });
  });
});
