 
import { describe, it, expect } from 'vitest';
import type { ShortTreeNodeType } from '../types';
import {
  filterShortTreeChildrenForDebugger,
  getDebuggerTreeNodeId,
  shouldOmitDebuggerTreeChild,
} from './debuggerHiddenTree';

describe('debuggerHiddenTree', () => {
  it('getDebuggerTreeNodeId prefers _hid over id', () => {
    expect(getDebuggerTreeNodeId({ _hid: 'a', id: 'b' })).toBe('a');
    expect(getDebuggerTreeNodeId({ id: 'b' })).toBe('b');
  });

  it('shouldOmitDebuggerTreeChild when path to parent includes a hidden root', () => {
    const hidden = ['hid-root'];
    expect(shouldOmitDebuggerTreeChild([], { _hid: 'hid-root' }, hidden)).toBe(true);
    expect(shouldOmitDebuggerTreeChild(['hid-root'], { _hid: 'child' }, hidden)).toBe(true);
    expect(shouldOmitDebuggerTreeChild([], { _hid: 'other' }, hidden)).toBe(false);
  });

  it('filterShortTreeChildrenForDebugger removes descendants under a hidden root', () => {
    const tree: ShortTreeNodeType = {
      id: 'r',
      _hid: 'r',
      label: 'root',
      children: [
        { id: 'a', _hid: 'a', label: 'A', children: [{ id: 'leaf', _hid: 'leaf', label: 'L', children: [] }] },
      ],
      isCompositeView: false,
    };
    const hidden = ['a'];
    const kids = filterShortTreeChildrenForDebugger(tree, [], hidden);
    expect(kids).toHaveLength(1);
    expect(kids[0]._hid).toBe('a');
    const grand = filterShortTreeChildrenForDebugger(kids[0], [getDebuggerTreeNodeId(tree)], hidden);
    expect(grand).toHaveLength(0);
  });
});
