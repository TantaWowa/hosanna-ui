/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../../hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { WebRenderThreadQueue } from './WebRenderThreadQueue';

describe('WebRenderThreadQueue', () => {
  let rtq: WebRenderThreadQueue;

  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {},
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'timerService') {
            return {
              setTimeout: vi.fn(),
              clearTimeout: vi.fn(),
              setInterval: vi.fn(),
              clearInterval: vi.fn(),
            };
          }
          return undefined;
        })
      }
    });

    rtq = new WebRenderThreadQueue();
    (globalThis as any).GetGlobalAA = () => ({ scene: {} });
    // install roUtils.DeepCopy used by CopyMessage
    (globalThis as any).roUtils = { DeepCopy: (x: any) => JSON.parse(JSON.stringify(x)) };
  });

  it('AddMessageHandler registers handler name and returns mapping', () => {
    const res = rtq.AddMessageHandler('evt', 'onEvt');
    expect(res).toEqual({ message_id: 'evt', handler: 'onEvt' });
  });

  it('PostMessage calls scene handler if function is present', () => {
    const calls: any[] = [];
    (globalThis as any).GetGlobalAA = () => ({ scene: { onEvt: (d: any) => calls.push(d) } });
    rtq.AddMessageHandler('evt', 'onEvt');
    rtq.PostMessage('evt', { a: 1 });
    expect(calls[0]).toEqual({ a: 1 });
    expect(rtq.NumCopies()).toBe(1);
  });

  it('CopyMessage posts a deep copied payload', () => {
    const seen: any[] = [];
    (globalThis as any).GetGlobalAA = () => ({ scene: { onEvt: (d: any) => seen.push(d) } });
    rtq.AddMessageHandler('evt', 'onEvt');
    const payload: any = { a: { b: 2 } };
    rtq.CopyMessage('evt', payload);
    expect(seen[0]).toEqual(payload);
    // mutation should not affect sent copy
    payload.a.b = 3;
    expect(seen[0].a.b).toBe(2);
  });
});


