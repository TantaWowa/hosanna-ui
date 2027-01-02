/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { VirtualSGNode } from './VirtualSGNode';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { VirtualRoMessagePort } from '../brs/VirtualRoMessagePort';
import { IROSGNodeEvent } from '../../common/sg-api';

describe('VirtualSGNode addField copy-on-read', () => {
  beforeAll(() => {
    const globalAA: any = {};
    prepareUITestEnv(globalAA);
  });

  it('returns a copy for array fields - mutation of get result does not affect stored value', () => {
    const node = new VirtualSGNode();
    node.addField('translation', 'array', false);
    node.setField('translation', [10, 20]);

    const got = (node as any).translation;
    expect(got).toEqual([10, 20]);
    got[0] = 999;
    got[1] = 888;

    expect((node as any).translation).toEqual([10, 20]);
  });

  it('returns a copy for plain object fields - mutation does not affect stored value', () => {
    const node = new VirtualSGNode();
    node.addField('rect', 'assocarray', false);
    node.setField('rect', { x: 0, y: 0, width: 100, height: 100 });

    const got = (node as any).rect;
    expect(got).toEqual({ x: 0, y: 0, width: 100, height: 100 });
    got.width = 999;

    expect((node as any).rect).toEqual({ x: 0, y: 0, width: 100, height: 100 });
  });

  it('each get returns a new copy', () => {
    const node = new VirtualSGNode();
    node.addField('scale', 'array', false);
    node.setField('scale', [1, 1]);

    const copy1 = (node as any).scale;
    const copy2 = (node as any).scale;
    expect(copy1).not.toBe(copy2);
    expect(copy1).toEqual(copy2);
  });

  it('getField also returns copy for arrays', () => {
    const node = new VirtualSGNode();
    node.addField('translation', 'array', false);
    node.setField('translation', [5, 10]);

    const got = node.getField('translation');
    expect(got).toEqual([5, 10]);
    got[0] = 999;

    expect(node.getField('translation')).toEqual([5, 10]);
  });

  it('keeps native methods callable when a custom field has the same name', () => {
    const node = new VirtualSGNode();
    expect(node.getField('Keys')).toBeUndefined();
    expect(node.setField('Keys', [])).toBe(false);
    node.addField('Keys', 'stringarray', false);
    node.addField('Count', 'integer', false);
    node.addField('getField', 'string', false);
    const changes: string[] = [];
    for (const field of ['Keys', 'Count', 'getField']) {
      node.observeField(field, () => changes.push(field));
    }
    node.setField('Keys', ['OK', 'Down']);
    node.setFields({ Count: 7 });
    node.update({ getField: 'ready' });
    expect(changes).toEqual(['Keys', 'Count', 'getField']);
    expect(node.Keys()).toEqual(['Keys', 'Count', 'getField']);
    expect(node.Count()).toBe(3);
    node.getField('Keys').pop();
    expect(node.getField('Keys')).toEqual(['OK', 'Down']);
    expect(node.getField('Count')).toBe(7);
    expect(node.getField('getField')).toBe('ready');
    const peer = new VirtualSGNode();
    peer.addField('Count', 'integer', false);
    peer.setField('Count', 4);
    expect(peer.getField('Count')).toBe(4);
    expect(node.getField('Count')).toBe(7);
    node.removeField('Keys');
    expect(node.getField('Keys')).toBeUndefined();
    expect(node.Keys()).toEqual(['Count', 'getField']);
    node.AddReplace('Count', 8);
    expect(node.getField('Count')).toBe(8);
    node.Clear();
    expect(node.Count()).toBe(0);
    expect(node.getField('getField')).toBeUndefined();
  });

  it('does not read an inherited accessor while resolving ordinary writes', () => {
    class Meter extends VirtualSGNode {
      writes = 0;
      get progress(): number {
        throw new Error('unexpected read');
      }
      set progress(value: number) {
        this.writes += value;
      }
    }
    const node = new Meter();
    node.setField('progress', 1);
    node.update({ progress: 2 });
    expect(node.writes).toBe(3);
  });

  it('returns node fields by reference - same instance via addField/setField', () => {
    const parent = new VirtualSGNode();
    const child = new VirtualSGNode();
    parent.addField('childNode', 'node', false);
    parent.setField('childNode', child);

    const retrieved = parent.getField('childNode');
    expect(retrieved).toBe(child);
    expect(child.isSameNode(retrieved)).toBe(true);
  });

  it('keeps command events as snapshots while retaining their shared node handles', () => {
    const context = new VirtualSGNode();
    const video = new VirtualSGNode();
    const port = new VirtualRoMessagePort();
    context.addField('command', 'assocarray', true);
    context.observeFieldScopedEx('command', port);
    const command = { sequence: 1, video };
    context.setField('command', command);
    command.sequence = 2;
    expect(context.getField('command').sequence).toBe(1);
    context.setField('command', command);
    const first = port.GetMessage() as IROSGNodeEvent<typeof command>;
    const second = port.GetMessage() as IROSGNodeEvent<typeof command>;
    expect(first.getData()).toEqual({ sequence: 1, video });
    expect(second.getData()).toEqual({ sequence: 2, video });
    expect(first.getData().video).toBe(video);
    second.getData().sequence = 99;
    expect(second.getData().sequence).toBe(2);
    expect(context.getField('command').sequence).toBe(2);
  });

  it('stores an explicit reference while keeping snapshots and later ordinary writes isolated', () => {
    const node = new VirtualSGNode();
    node.addField('payload', 'assocarray', false);
    const port = new VirtualRoMessagePort();
    node.observeFieldScopedEx('payload', port);
    const original = { nested: { value: 1 } };
    expect(node.CanGetRef('payload')).toBe(false);
    expect(node.SetRef('Payload', original)).toBe(true);
    expect(node.GetRef('payload')).toBe(original);
    const snapshot = node.getField('payload');
    original.nested.value = 2;
    expect(node.getField('payload').nested.value).toBe(2);
    expect(snapshot.nested.value).toBe(1);
    expect((port.GetMessage() as IROSGNodeEvent<typeof original>).getData()).toEqual(snapshot);
    expect(node.MoveFromField('payload')).toBeUndefined();
    expect(node.CanGetRef('payload')).toBe(true);
    node.setField('payload', original);
    original.nested.value = 3;
    expect(node.GetRef('payload')).toBeUndefined();
    expect(node.getField('payload').nested.value).toBe(2);
    expect(node.SetRef('payload', original)).toBe(true);
    node.removeField('payload');
    expect(node.GetRef('payload')).toBeUndefined();
  });

  it('moves cyclic field contents once, preserves nodes and leaves the declaration in place', () => {
    const node = new VirtualSGNode();
    const child = new VirtualSGNode();
    node.addField('payload', 'assocarray', false);
    node.addField('other', 'array', false);
    const original: Record<string, unknown> = { child };
    original.loop = original;
    expect(node.SetRef('other', original)).toBe(false);
    expect(node.SetRef('payload', [])).toBe(false);
    expect(node.MoveIntoField('other', original)).toBe(-1);
    expect(node.MoveIntoField('missing', original)).toBe(-1);
    expect(node.MoveIntoField('payload', child)).toBe(-1);
    const locked = Object.seal({ value: 3 });
    expect(node.MoveIntoField('payload', locked)).toBe(-1);
    expect(locked.value).toBe(3);
    expect(original.child).toBe(child);
    expect(node.SetRef('payload', { old: true })).toBe(true);
    const observed: boolean[] = [];
    node.observeField('payload', () => {
      observed.push(!node.CanGetRef('payload') && Object.keys(original).length === 0);
    });
    expect(node.MoveIntoField('payload', original)).toBe(0);
    expect(original).toEqual({});
    const result = node.MoveFromField('payload') as typeof original;
    expect(result.loop).toBe(result);
    expect(result.child).toBe(child);
    expect(node.getField('payload')).toBeUndefined();
    expect(node.MoveFromField('payload')).toBeUndefined();
    expect(node.hasField('payload')).toBe(true);
    expect(observed).toEqual([true, true]);
  });

  // A physical Roku OS 15.3 probe emitted one event for every container write
  // below with either alwaysNotify setting. Equal primitives are different.
  it.each([
    { kind: 'assocarray', alwaysNotify: false },
    { kind: 'array', alwaysNotify: false },
    { kind: 'assocarray', alwaysNotify: true },
    { kind: 'array', alwaysNotify: true },
  ])('matches Roku $kind writes with alwaysNotify=$alwaysNotify', ({ kind, alwaysNotify }) => {
    const node = new VirtualSGNode();
    const port = new VirtualRoMessagePort();
    node.addField('payload', kind, alwaysNotify);
    node.observeFieldScopedEx('payload', port);
    const original = kind === 'array' ? [1] : { value: 1 };
    const initial = kind === 'array' ? [1] : { value: 1 };
    const changed = kind === 'array' ? [2] : { value: 2 };
    const events: Array<IROSGNodeEvent<typeof original>> = [];
    const write = (operation: string, value: typeof original, expected: typeof original): void => {
      node.setField('payload', value);
      const event: IROSGNodeEvent<typeof original> = port.GetMessage();
      expect(event?.getData(), operation).toEqual(expected);
      expect(port.GetMessage(), operation).toBeNull();
      events.push(event);
    };

    write('initial', original, initial);
    write('same original unchanged', original, initial);
    write('fresh equal', kind === 'array' ? [1] : { value: 1 }, initial);
    if (Array.isArray(original)) original[0] = 2;
    else original.value = 2;
    expect(node.getField('payload')).toEqual(initial);
    write('original mutated and reassigned', original, changed);
    write('same mutated original unchanged', original, changed);
    const fieldRead: typeof original = node.getField('payload');
    write('field read reassigned', fieldRead, changed);

    if (Array.isArray(fieldRead)) fieldRead[0] = 3;
    else fieldRead.value = 3;
    expect(node.getField('payload')).toEqual(changed);
    expect(events.map(event => event.getData())).toEqual([
      initial, initial, initial, changed, changed, changed,
    ]);
  });

  it('matches Roku suppression of an unchanged primitive string', () => {
    const node = new VirtualSGNode();
    const port = new VirtualRoMessagePort();
    node.addField('payload', 'string', false);
    node.observeFieldScopedEx('payload', port);
    node.setField('payload', 'unchanged');
    const first: IROSGNodeEvent<string> = port.GetMessage();
    expect(first.getData()).toBe('unchanged');
    node.setField('payload', 'unchanged');
    expect(port.GetMessage()).toBeNull();
  });

  it('observes repeated semaphore writes only when alwaysNotify is enabled', () => {
    const context = new VirtualSGNode();
    const port = new VirtualRoMessagePort();
    context.addField('stop', 'boolean', true);
    context.observeFieldScopedEx('stop', port);
    context.setField('stop', true);
    context.setField('stop', true);
    expect((port.GetMessage() as IROSGNodeEvent<boolean>).getData()).toBe(true);
    expect((port.GetMessage() as IROSGNodeEvent<boolean>).getData()).toBe(true);
    expect(port.GetMessage()).toBeNull();
    context.addField('running', 'boolean', false);
    context.observeFieldScopedEx('running', port);
    context.setField('running', false);
    context.setField('running', false);
    expect((port.GetMessage() as IROSGNodeEvent<boolean>).getData()).toBe(false);
    expect(port.GetMessage()).toBeNull();
  });
});

describe('VirtualSGNode child removal', () => {
  beforeAll(() => {
    const globalAA: any = {};
    prepareUITestEnv(globalAA);
  });

  it('clears parent links when removing a child by index', () => {
    const parent = new VirtualSGNode();
    const child = new VirtualSGNode();
    parent.appendChild(child);

    expect(parent.removeChildIndex(0)).toBe(true);
    expect(parent.getChildCount()).toBe(0);
    expect(child.getParent()).toBeUndefined();
  });

  it('clears parent links for every child removed by range', () => {
    const parent = new VirtualSGNode();
    const first = new VirtualSGNode();
    const second = new VirtualSGNode();
    const retained = new VirtualSGNode();
    parent.appendChildren([first, second, retained]);

    expect(parent.removeChildrenIndex(2, 0)).toBe(true);
    expect(parent.getChildren(-1, 0)).toEqual([retained]);
    expect(first.getParent()).toBeUndefined();
    expect(second.getParent()).toBeUndefined();
    expect(retained.getParent()).toBe(parent);
  });
});

class OptionalShapeNode extends VirtualSGNode {
  @sgField shapeStyleKey?: string;
}

describe('VirtualSGNode optional fragment fields', () => {
  it('accepts the first mapped style and a cleared/rebound style on a native node', () => {
    prepareUITestEnv({});
    const node = new OptionalShapeNode();

    expect(node.setField('shapeStyleKey', 'statusInfo')).toBe(true);
    expect(node.shapeStyleKey).toBe('statusInfo');
    expect(node.setField('shapeStyleKey', undefined)).toBe(true);
    expect(node.shapeStyleKey).toBeUndefined();
    expect(node.setField('shapeStyleKey', 'statusLive')).toBe(true);
    expect(node.shapeStyleKey).toBe('statusLive');
    expect(node.setField('notADeclaredField', 'value')).toBe(false);
  });
});
