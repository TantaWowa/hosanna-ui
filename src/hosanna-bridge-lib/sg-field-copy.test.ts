import { describe, expect, it } from 'vitest';
import { VirtualSGNode } from '@hs-src/hosanna-bridge-targets/web/sg/VirtualSGNode';
import { copyOnReadForSGField } from './sg-field-copy';

describe('SG field container copying', () => {
  it('copies nested records and arrays while retaining shared SG nodes, including cyclic node graphs', () => {
    const context = new VirtualSGNode();
    const video = new VirtualSGNode();
    context.addField('video', 'node', false);
    context.setField('video', video);
    video.addField('context', 'node', false);
    video.setField('context', context);
    const original = { args: { context, nested: [{ video, position: 4 }] } };

    const copied = copyOnReadForSGField(original);
    expect(copied).not.toBe(original);
    expect(copied.args).not.toBe(original.args);
    expect(copied.args.nested).not.toBe(original.args.nested);
    expect(copied.args.context).toBe(context);
    expect(copied.args.nested[0].video).toBe(video);
    expect(copied.args.context.getField('video').getField('context')).toBe(context);
    copied.args.nested[0].position = 100;
    expect(original.args.nested[0].position).toBe(4);
  });

  it('retains undefined fields and class references consistently at every nesting level', () => {
    class NativeHandle {}
    const handle = new NativeHandle();
    const copied = copyOnReadForSGField({ empty: undefined, values: [handle, undefined] });
    expect(Object.prototype.hasOwnProperty.call(copied, 'empty')).toBe(true);
    expect(copied.values[0]).toBe(handle);
    expect(copied.values[1]).toBeUndefined();
  });
});
