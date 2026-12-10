/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi, beforeAll } from 'vitest';

// Critical: File-level platform mocks to avoid IDE resolution issues
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { ViewBuilder } from './ViewBuilder';
import { InstancePool } from '../../lib/InstancePool';
import { BaseView } from './BaseView';
import { ViewState } from './view-api';
import { ViewManager } from '../../lib/ViewManager';
import { prepareUITestEnv } from '../../lib/test-utils';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

class TestView extends BaseView<ViewState> {}

describe('ViewBuilder', () => {
  let viewBuilder: ViewBuilder;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: {
          invalidateViewState: vi.fn(),
        } as Partial<ViewManager>,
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
    viewBuilder = new ViewBuilder();
    viewBuilder.instancePool = new InstancePool();
    // Register instancePool in the IoC container so @inject() can resolve it inside BaseView.onWillReuse
    (AppUtils.instance as any).__hs_global.__hs_container.instancePool = viewBuilder.instancePool;
  });

  it('should create a view with the specified initial state', () => {
    const initialState = { id: 'test-view' };
    const view = viewBuilder.createView(TestView, initialState);

    expect(view).toBeInstanceOf(TestView);
    expect(view.getField('id')).toBe('test-view');
  });

  //FIX THIS TEST
  it('should release a view back into the instance pool', () => {
    const view = new TestView();
    (view as any)._cacheKey = TestView.name;
    // spy on instancePool.release
    const spy = vi.spyOn(viewBuilder.instancePool as any, 'release');
    viewBuilder.release(view);
    expect(spy).toHaveBeenCalledWith(view);
  });
});
