import { describe, it, expect } from 'vitest';
import {
  field,
  getNodeLibraryMetadata,
  node,
  nodeFunction,
  sgContextNode,
  sgField,
  sgTop,
  taskNode,
} from './decorators';

/**
 * Minimal test class using @sgField to verify copy-on-read behavior.
 * Matches Roku SceneGraph: node.translation returns a deep copy,
 * so node.translation[1] = x mutates the copy, not the node.
 */
class TestSGFieldNode {
  @sgField translation: [number, number] = [0, 0];
  @sgField scale: [number, number] = [1, 1];
  @sgField clippingRect: [number, number, number, number] = [0, 0, 0, 0];
}

class MountedPlainSGFieldNode {
  renderCount = 0;
  div = {};
  @sgField value = 0;

  render(): void {
    this.renderCount++;
  }
}

describe('sgField copy-on-read', () => {
  it('returns a copy for array fields - mutation of get result does not affect stored value', () => {
    const node = new TestSGFieldNode();
    node.translation = [10, 20];

    const got = node.translation;
    expect(got).toEqual([10, 20]);
    got[0] = 999;
    got[1] = 888;

    expect(node.translation).toEqual([10, 20]);
  });

  it('returns a copy for scale array - mutation does not affect stored value', () => {
    const node = new TestSGFieldNode();
    node.scale = [2, 3];

    const got = node.scale;
    got[0] = 99;

    expect(node.scale).toEqual([2, 3]);
  });

  it('returns a copy for clippingRect - mutation does not affect stored value', () => {
    const node = new TestSGFieldNode();
    node.clippingRect = [0, 0, 100, 100];

    const got = node.clippingRect;
    got[2] = 999;

    expect(node.clippingRect).toEqual([0, 0, 100, 100]);
  });

  it('each get returns a new copy', () => {
    const node = new TestSGFieldNode();
    node.translation = [5, 10];

    const copy1 = node.translation;
    const copy2 = node.translation;
    expect(copy1).not.toBe(copy2);
    expect(copy1).toEqual(copy2);
  });

  it('keeps immediate render fallback for mounted non-VirtualSGNode consumers', () => {
    const node = new MountedPlainSGFieldNode();
    node.renderCount = 0;

    node.value = 42;

    expect(node.value).toBe(42);
    expect(node.renderCount).toBe(1);
  });
});

describe('node library decorators', () => {
  it('records explicitly exposed node metadata', () => {
    @node('AnalyticsNode', 'Group')
    class AnalyticsNode {
      @sgTop top: unknown;
      @sgContextNode context: unknown;
      @field('string') trackingId = '';

      @nodeFunction()
      trackEvent(_name: string) {}
    }

    expect(getNodeLibraryMetadata(AnalyticsNode)).toEqual({
      kind: 'node',
      name: 'AnalyticsNode',
      extendsNode: 'Group',
      fields: [{ name: 'trackingId', type: 'string' }],
      functions: [{ name: 'trackEvent' }],
      injections: [
        { name: 'top', source: 'top' },
        { name: 'context', source: 'context' },
      ],
    });
  });

  it('records task node metadata with default Task base', () => {
    @taskNode('AnalyticsTask')
    class AnalyticsTask {
      @field('assocarray') args = {};
    }

    expect(getNodeLibraryMetadata(AnalyticsTask)).toEqual({
      kind: 'taskNode',
      name: 'AnalyticsTask',
      extendsNode: 'Task',
      fields: [{ name: 'args', type: 'assocarray' }],
      functions: [],
      injections: [],
    });
  });
});
