/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));
import { prepareUITestEnv } from './test-utils';
import {
  toggleNotificationSubscription,
  onNotification,
  INotificationClient,
  INotification
} from './notification-api';
import { NotificationCenter } from './NotificationCenter';

describe('toggleNotificationSubscription', () => {
  let notificationCenter: NotificationCenter;

  beforeAll(() => {
    notificationCenter = new NotificationCenter();
    prepareUITestEnv({
      __hs_container: {
        notificationCenter,
        systemService: {
          _tick: vi.fn(),
          now: () => Date.now()
        }
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'notificationCenter') return notificationCenter;
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    (notificationCenter as any).handlers = {};
  });

  function handlerCountFor(name: string): number {
    const h = (notificationCenter as any).handlers[name];
    return h ? h.length : 0;
  }

  it('unsubscribes using the same bound function reference as subscribe', () => {
    const calls: string[] = [];
    class C implements INotificationClient {
      notificationHandlers = [
        {
          name: 'TestNote',
          handler(n: INotification<{ msg: string }>) {
            calls.push(n.data.msg);
          }
        }
      ];
    }
    const target = new C();
    const raw = target.notificationHandlers![0].handler;

    toggleNotificationSubscription(target, true);
    expect(handlerCountFor('TestNote')).toBe(1);

    notificationCenter.dispatch({ name: 'TestNote', data: { msg: 'a' } });
    expect(calls).toEqual(['a']);

    toggleNotificationSubscription(target, false);
    expect(handlerCountFor('TestNote')).toBe(0);

    notificationCenter.dispatch({ name: 'TestNote', data: { msg: 'b' } });
    expect(calls).toEqual(['a']);

    // Unsubscribe with raw handler would not remove (proves we need bound ref) — center has none
    notificationCenter.unsubscribe('TestNote', raw as any);
    expect(handlerCountFor('TestNote')).toBe(0);
  });

  it('calling toggle true twice does not register duplicate handlers for the same name', () => {
    let invocations = 0;
    class C implements INotificationClient {
      notificationHandlers = [
        {
          name: 'Dup',
          handler() {
            invocations++;
          }
        }
      ];
    }
    const target = new C();

    toggleNotificationSubscription(target, true);
    toggleNotificationSubscription(target, true);

    expect(handlerCountFor('Dup')).toBe(1);
    notificationCenter.dispatch({ name: 'Dup', data: undefined });
    expect(invocations).toBe(1);
  });

  it('toggle false clears stored bound handlers so a later toggle true re-subscribes cleanly', () => {
    const calls: number[] = [];
    class C implements INotificationClient {
      notificationHandlers = [
        {
          name: 'Cycle',
          handler() {
            calls.push(1);
          }
        }
      ];
    }
    const target = new C();

    toggleNotificationSubscription(target, true);
    toggleNotificationSubscription(target, false);
    expect(handlerCountFor('Cycle')).toBe(0);

    toggleNotificationSubscription(target, true);
    expect(handlerCountFor('Cycle')).toBe(1);
    notificationCenter.dispatch({ name: 'Cycle', data: undefined });
    expect(calls).toEqual([1]);
  });

  it('rejects handlers with the wrong arity before registering them', () => {
    const target: INotificationClient = {};
    const decorate = onNotification('One');
    expect(() => decorate(target, 'empty', { value: () => undefined })).toThrow("Method 'empty' has 0.");
    expect(() => decorate(target, 'pair', { value: (a: string, b: string) => a + b })).toThrow("Method 'pair' has 2.");
    expect(target.notificationHandlers).toBeUndefined();
  });

  it('throws when two methods use the same notification name on one class', () => {
    expect(() => {
      class Bad {
        @onNotification('Same')
        one(_n: INotification) {}

        @onNotification('Same')
        two(_n: INotification) {}
      }
      void Bad;
    }).toThrow(/duplicate/);
  });
});
