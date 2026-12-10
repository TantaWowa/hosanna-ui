/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, expect, vi } from 'vitest';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { prepareUITestEnv } from '../../lib/test-utils';
vi.mock('./Tag-generated-struct', () => ({ TagViewStruct: {}, Tag: {} }));
import { ViewManager } from '../../lib/ViewManager';
import { TagView } from './Tag';

describe('TagView animation bindings', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
      },
      __hs_ioc: {
        resolve: vi.fn().mockReturnValue(undefined),
      },
    });
    // JSDOM confirm mock per repo rules
    (global as any).confirm = vi.fn().mockReturnValue(true);
  });

  it('maps backgroundColor to backgroundImage subview color', () => {
    const view = new TagView();
    const bindings = view.getAnimationPropsForStateProperty('backgroundColor');
    expect(bindings).toBeDefined();
    expect(bindings![0].field).toBe('color');
  });

  it('returns default mapping for unknown property', () => {
    const view = new TagView();
    const bindings = view.getAnimationPropsForStateProperty('unknownProp');
    expect(bindings).toBeDefined();
  });
});