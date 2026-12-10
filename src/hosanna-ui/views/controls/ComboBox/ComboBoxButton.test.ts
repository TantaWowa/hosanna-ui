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

import { prepareUITestEnv } from '../../../lib/test-utils';
import { ViewManager } from '../../../lib/ViewManager';
vi.mock('./ComboBoxButton-generated-struct', () => ({ ComboBoxButtonViewStruct: {}, ComboBoxButton: {} }));
import { ComboBoxButtonView } from './ComboBoxButton';

describe('ComboBoxButtonView animation bindings', () => {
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

  it('maps color to label subview color', () => {
    const view = new ComboBoxButtonView();
    const bindings = view.getAnimationPropsForStateProperty('color');
    expect(bindings).toBeDefined();
    expect(bindings![0].field).toBe('color');
  });

  it('maps backgroundColor to backgroundImage subview color', () => {
    const view = new ComboBoxButtonView();
    const bindings = view.getAnimationPropsForStateProperty('backgroundColor');
    expect(bindings).toBeDefined();
    expect(bindings![0].field).toBe('color');
  });

  it('maps iconColor to iconImage subview color', () => {
    const view = new ComboBoxButtonView();
    const bindings = view.getAnimationPropsForStateProperty('iconColor');
    expect(bindings).toBeDefined();
    expect(bindings![0].field).toBe('color');
  });

  it('returns default mapping for unknown property', () => {
    const view = new ComboBoxButtonView();
    const bindings = view.getAnimationPropsForStateProperty('unknownProp');
    expect(bindings).toBeDefined();
  });
});