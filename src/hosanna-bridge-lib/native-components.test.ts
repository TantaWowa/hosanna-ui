import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import {
  hs_createNativeComponent, hs_disposeNativeComponent, hs_hasNativeComponent,
  hs_registerNativeComponent,
} from './native-components';

beforeEach(() => prepareUITestEnv({}));
afterEach(() => vi.unstubAllGlobals());

describe('native component creation boundary', () => {
  it('reports unregistered and unsupported components without trying CreateObject', () => {
    const create = vi.fn();
    vi.stubGlobal('CreateObject', create);
    vi.stubGlobal('__ROKU__', false);
    hs_registerNativeComponent('test.unsupported', {});
    expect(hs_hasNativeComponent('test.unregistered')).toBe(false);
    expect(hs_createNativeComponent('test.unsupported')).toBeUndefined();
    expect(create).not.toHaveBeenCalled();
  });

  it('only creates explicitly registered real SceneGraph components on Roku', () => {
    const removeChild = vi.fn();
    const node = { update: vi.fn(), getParent: () => ({ removeChild }) };
    const create = vi.fn(() => node);
    vi.stubGlobal('CreateObject', create);
    vi.stubGlobal('__ROKU__', true);
    hs_registerNativeComponent('test.roku-counterpart', { roku: { componentName: 'InstalledPicker' } });
    const result = hs_createNativeComponent('test.roku-counterpart', { fields: { selectedIndex: 2 } });
    expect(create).toHaveBeenCalledWith('roSGNode', 'InstalledPicker');
    expect(node.update).toHaveBeenCalledWith({ selectedIndex: 2 });
    expect(hs_hasNativeComponent('test.roku-counterpart')).toBe(true);
    hs_disposeNativeComponent(result!);
    expect(removeChild).toHaveBeenCalledWith(node);
  });

  it('rejects duplicate registrations instead of changing existing component contracts', () => {
    hs_registerNativeComponent('test.duplicate', {});
    expect(() => hs_registerNativeComponent('test.duplicate', {})).toThrow('already registered');
    expect(hs_createNativeComponent('toString')).toBeUndefined();
  });

  it('reports a registered Roku counterpart that fails to initialize', () => {
    vi.stubGlobal('__ROKU__', true);
    vi.stubGlobal('CreateObject', vi.fn(() => undefined));
    hs_registerNativeComponent('test.broken-roku-counterpart', { roku: { componentName: 'MissingInstalledPicker' } });
    expect(() => hs_createNativeComponent('test.broken-roku-counterpart')).toThrow('Native component initialization failed: MissingInstalledPicker');
  });
});
