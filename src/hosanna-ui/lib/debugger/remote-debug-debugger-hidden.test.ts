import { describe, it, expect, beforeEach } from 'vitest';
import { BaseView } from '../../views/lib/BaseView';
import { ViewState } from '../../views/lib/view-api';
import {
  setDebuggerHiddenSubtrees,
  isViewExcludedFromDebuggerHitTest,
  isDebuggerHiddenSubtreeRootView,
} from './remote-debug-utils';

describe('debugger hidden subtrees', () => {
  beforeEach(() => {
    setDebuggerHiddenSubtrees([]);
  });

  it('setDebuggerHiddenSubtrees replaces the hidden root set', () => {
    setDebuggerHiddenSubtrees(['x', 'y']);
    setDebuggerHiddenSubtrees(['z']);
    expect(isDebuggerHiddenSubtreeRootView(makeView({ _hid: 'z' }))).toBe(true);
    expect(isDebuggerHiddenSubtreeRootView(makeView({ _hid: 'x' }))).toBe(false);
  });

  it('isViewExcludedFromDebuggerHitTest is true on a hidden root', () => {
    setDebuggerHiddenSubtrees(['root']);
    const v = makeView({ _hid: 'root' });
    expect(isViewExcludedFromDebuggerHitTest(v)).toBe(true);
  });

  it('isViewExcludedFromDebuggerHitTest is true for a descendant of a hidden root', () => {
    setDebuggerHiddenSubtrees(['root']);
    const parent = makeView({ _hid: 'root' });
    const child = makeView({ _hid: 'child', parent });
    expect(isViewExcludedFromDebuggerHitTest(child)).toBe(true);
  });

  it('isDebuggerHiddenSubtreeRootView matches id fallback', () => {
    setDebuggerHiddenSubtrees(['only-id']);
    expect(isDebuggerHiddenSubtreeRootView(makeView({ id: 'only-id' }))).toBe(true);
  });
});

/** Plain object — avoids BaseView ctor (hs_native_roku in vitest). */
function makeView(partial: { _hid?: string; id?: string; parent?: BaseView<ViewState> }): BaseView<ViewState> {
  return {
    _hid: partial._hid,
    id: partial.id,
    parent: partial.parent,
  } as BaseView<ViewState>;
}
