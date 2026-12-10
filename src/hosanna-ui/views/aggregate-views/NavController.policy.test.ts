/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi } from 'vitest';
vi.mock('./NavController-generated-struct', () => ({
  NavControllerViewStruct: {},
  NavController: {},
  NavControllerState: {},
}));
vi.mock('./BaseAggregateView-generated-struct', () => ({
  BaseAggregateViewViewStruct: {},
  BaseAggregateView: {},
  BaseAggregateViewState: {},
}));

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { NavControllerView } from './NavController';
import { AggregateViewTransition } from './AggregateViewTransition';
import { prepareUITestEnv } from '../../lib/test-utils';
import { ViewManager } from '../../lib/ViewManager';
import { TransitionState } from './TransitionState';

describe('NavController transition stack depth hint', () => {
  let nav: NavControllerView;
  let capturedDepth: number | undefined;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return { setFocus: vi.fn(), focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) } };
          }
          return undefined;
        }),
      },
    });
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => ({
      tagName,
      style: {},
      addSubView: vi.fn(),
      remove: vi.fn(),
      setAttribute: vi.fn(),
    }));
    global.confirm = vi.fn().mockReturnValue(true);
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'debug').mockImplementation(() => {});
  });

  beforeEach(() => {
    capturedDepth = undefined;
    vi.spyOn(AggregateViewTransition.prototype, 'execute').mockImplementation(function (this: AggregateViewTransition) {
      capturedDepth = this.navStackDepthForPolicy;
      this.state = TransitionState.Finished;
    });
    nav = new NavControllerView();
    (nav as any).focusManager = { setFocus: vi.fn(), focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) } };
    (nav as any).viewManager = new ViewManager();
    (nav as any).appConfig = { get: vi.fn().mockReturnValue({ transitionType: 'fade' }) };
    (nav as any)._transition = new AggregateViewTransition();
    (nav as any)._createdTransitionStyleKey = '';
  });

  it('sets navStackDepthForPolicy to viewStack.length after push', () => {
    const a = { id: 'a', __isViewStruct: false } as any;
    const b = { id: 'b', __isViewStruct: false } as any;
    nav.viewStack = [a];
    nav.currentView = a;
    nav.push(b, false);
    expect(capturedDepth).toBe(2);
  });

  it('sets navStackDepthForPolicy to viewStack.length + 1 after pop', () => {
    const a = { id: 'a', __isViewStruct: false } as any;
    const b = { id: 'b', __isViewStruct: false } as any;
    nav.viewStack = [a, b];
    nav.currentView = b;
    nav.pop(false);
    expect(capturedDepth).toBe(2);
  });
});
