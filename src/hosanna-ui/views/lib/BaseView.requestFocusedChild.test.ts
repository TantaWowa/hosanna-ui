/* eslint-disable @typescript-eslint/no-explicit-any */
import { mockPlatformModules, prepareUITestEnv } from '../../lib/test-utils';
mockPlatformModules();

import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { BaseView } from './BaseView';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ChildFocusTarget } from './view-api';
import type { ViewState } from './view-api';

function makeChild(id: string, opts: { canReceiveFocus?: boolean; visible?: boolean } = {}): BaseView<ViewState> {
  const v = new BaseView() as any;
  v.id = id;
  v.canReceiveFocus = opts.canReceiveFocus !== false;
  v.visible = opts.visible !== false;
  return v;
}

beforeAll(() => {
  prepareUITestEnv({});
});

describe('BaseView.requestFocusedChild', () => {
  let parent: BaseView<ViewState>;
  let setFocus: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setFocus = vi.fn();
    parent = new BaseView() as any;
    parent['focusManager'] = { setFocus } as unknown as IFocusManager;
    const a = makeChild('a');
    const b = makeChild('b');
    const c = makeChild('c');
    parent.children = [a, b, c];
    parent['childrenById'] = { a, b, c };
    parent._isInFocusChain = false;
  });

  it('Default clears focusedChildId without calling setFocus', () => {
    parent.focusedChildId = 'b';
    parent.requestFocusedChild(ChildFocusTarget.Default);
    expect(parent.focusedChildId).toBeUndefined();
    expect(setFocus).not.toHaveBeenCalled();
  });

  it('First sets focusedChildId when not in focus chain', () => {
    parent.requestFocusedChild(ChildFocusTarget.First);
    expect(parent.focusedChildId).toBe('a');
    expect(setFocus).not.toHaveBeenCalled();
  });

  it('Last sets focusedChildId to last focusable child', () => {
    parent.requestFocusedChild(ChildFocusTarget.Last);
    expect(parent.focusedChildId).toBe('c');
  });

  it('Specific calls setFocus when in focus chain', () => {
    parent._isInFocusChain = true;
    const b = parent['childrenById']['b'];
    parent.requestFocusedChild(ChildFocusTarget.Specific, 'b');
    expect(setFocus).toHaveBeenCalledWith(b);
  });

  it('Specific sets focusedChildId when not in focus chain', () => {
    parent.requestFocusedChild(ChildFocusTarget.Specific, 'b');
    expect(parent.focusedChildId).toBe('b');
    expect(setFocus).not.toHaveBeenCalled();
  });

  it('First skips non-focusable direct children', () => {
    const a = makeChild('a', { canReceiveFocus: false });
    const b = makeChild('b');
    parent.children = [a, b];
    parent['childrenById'] = { a, b };
    parent.requestFocusedChild(ChildFocusTarget.First);
    expect(parent.focusedChildId).toBe('b');
  });

  it('First skips invisible direct children', () => {
    const a = makeChild('a', { visible: false });
    const b = makeChild('b');
    parent.children = [a, b];
    parent['childrenById'] = { a, b };
    parent.requestFocusedChild(ChildFocusTarget.First);
    expect(parent.focusedChildId).toBe('b');
  });

  it('Specific logs error when child id is not found', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    parent.requestFocusedChild(ChildFocusTarget.Specific, 'missing');
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it('Specific requires childId', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    (parent as any).requestFocusedChild(ChildFocusTarget.Specific);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it('setFocusedSubview delegates to Specific', () => {
    (parent as any).setFocusedSubview('c');
    expect(parent.focusedChildId).toBe('c');
  });
});
