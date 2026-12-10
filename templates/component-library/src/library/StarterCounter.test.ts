import { mockPlatformModules, prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
mockPlatformModules();

import { beforeEach, describe, expect, it } from 'vitest';
import { mountLibraryNode } from '@hs-src/hosanna-bridge-targets/web/sg/node-library-harness';
import { registerNodeLibraryMocks } from '../../src-generated/node-library/register-node-library-mocks';
import type { IStarterCounter } from './StarterCounter';

beforeEach(() => {
  prepareUITestEnv({});
  registerNodeLibraryMocks();
});

describe('StarterCounter public SceneGraph contract', () => {
  it('exposes fields and callFunc methods with independent instance state', () => {
    const first = mountLibraryNode<IStarterCounter>('StarterCounter');
    const second = mountLibraryNode<IStarterCounter>('StarterCounter');
    expect(first.value).toBe(0);
    expect(first.callFunc('increment')).toBe(1);
    expect(first.callFunc('increment')).toBe(2);
    expect(second.value).toBe(0);
    first.callFunc('reset');
    expect(first.value).toBe(0);
  });

  it('notifies consumers when its public field changes', () => {
    const counter = mountLibraryNode<IStarterCounter>('StarterCounter');
    const observed: number[] = [];
    counter.observeFieldScoped('value', () => { observed.push(counter.value); });
    counter.increment();
    counter.reset();
    expect(observed).toEqual([1, 0]);
  });
});
