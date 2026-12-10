
import { SimpleTransition } from './SimpleTransition';
import { TransitionState } from './TransitionState';
import { BaseView } from '../lib/BaseView';
import { describe, it, beforeEach, beforeAll, expect, vi } from 'vitest';
import jest from 'jest-mock';
import { ViewManager } from '../../lib/ViewManager';
import { prepareUITestEnv } from '../../lib/test-utils';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IHosannaView, ViewState } from '../lib/view-api';
import { IAggregateView } from './IAggregateView';

describe('SimpleTransition', () => {

  let owner: IAggregateView & IHosannaView<ViewState>;

  let source: BaseView<ViewState, ISGNGroup>;

  let target: BaseView<ViewState, ISGNGroup>;
  let transition: SimpleTransition;

  beforeAll(() => {


    //2. This adds global functions like CreateObject
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(), // Add mock ViewManager
      },
    });
    global.document.createElement = vi
      .fn()
      .mockImplementation((tagName: string) => {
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
    owner = {
      currentView: undefined,
      isManagingVisibilityCallbacks: true,
      tempTransition: undefined,
      transition: undefined,
      hideView: jest.fn(),
      transitionToView: jest.fn(),
      onShow: jest.fn(),
      onHide: jest.fn(),
      shouldRemoveFromAggregateView: false,
      isAutoFocusEnabled: false,
      isFocused: false,
      removeChild: jest.fn(),
      appendChild: jest.fn(),
      visible: true,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;
    source = new BaseView();
    target = new BaseView();
    transition = new SimpleTransition();
  });

  describe('begin', () => {
    it('should set state to InProgress and progress to 1.0 and call tranitition without animation', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const transitionSpy = jest.spyOn(transition as any, 'transitionWithoutAnimation').mockImplementation(() => { });
      //@ts-expect-error - protected method access
      transition.begin();

      expect(transition.state).toBe(TransitionState.InProgress);
      expect(transition.progress).toBe(1.0);
      expect(transitionSpy).toHaveBeenCalled();
    });

  });

});
