/* eslint-disable @typescript-eslint/no-explicit-any */
import { mockPlatformModules } from '../../hosanna-ui/lib/test-utils';
mockPlatformModules();

import { describe, it, expect, beforeEach } from 'vitest';
import { prepareUITestEnv } from '../../hosanna-ui/lib/test-utils';
import { TimerService } from '../../hosanna-bridge-core/TimerService';
import { TaskControl } from '../../hosanna-bridge-targets/common/sg-api';
import {
  mountLibraryNode,
  runLibraryTask,
} from '../../hosanna-bridge-targets/web/sg/node-library-harness';
import { registerNodeLibraryMocks } from '../../../src-generated/node-library/register-node-library-mocks';
import { IVendorAnalytics } from './VendorAnalytics';
import { VendorAnalyticsTask } from './VendorAnalyticsTask';

describe('node library mocks (generated)', () => {
  let fakeNow = 0;
  const advanceClock = (ms: number) => {
    fakeNow += ms;
  };

  beforeEach(() => {
    const globalAA: any = {};
    prepareUITestEnv(globalAA);

    fakeNow = 0;
    globalAA.__hs_container.systemService = {
      _tick: () => {},
      now: () => fakeNow,
    };
    // construct after the fake clock is registered — TimerService reads
    // systemService.now() in its constructor
    globalAA.__hs_container.timerService = new TimerService();
    // @inject caches per class property, surviving across tests — push the
    // fresh service through the prototype setter so the cache is updated
    (VendorAnalyticsTask.prototype as any).timerService = globalAA.__hs_container.timerService;

    registerNodeLibraryMocks();
  });

  describe('VendorAnalytics (regular node)', () => {
    it('exposes top interface fields and delegates functions to the instance', () => {
      const analytics = mountLibraryNode<IVendorAnalytics>('VendorAnalytics', {
        writeKey: 'dev-key',
        enabled: true,
      });

      analytics.track('screen_view', { screen: 'home' });

      expect(analytics.lastEvent).toEqual({
        name: 'screen_view',
        properties: { screen: 'home' },
        writeKey: 'dev-key',
      });
      expect(analytics.flush()).toBe(1);
      expect(analytics.flush()).toBe(0);
    });

    it('notifies field observers when the instance writes through top', () => {
      const analytics = mountLibraryNode<IVendorAnalytics>('VendorAnalytics', {
        writeKey: 'dev-key',
        enabled: true,
      });

      const seen: unknown[] = [];
      (analytics as any).observeFieldScoped('lastEvent', () => {
        seen.push((analytics as any).lastEvent);
      });

      analytics.track('launch');
      expect(seen).toHaveLength(1);
    });

    it('keeps state and callFunc dispatch independent across instances of the same type', () => {
      const first = mountLibraryNode<any>('VendorAnalytics', { writeKey: 'key-1', enabled: true });
      const second = mountLibraryNode<any>('VendorAnalytics', { writeKey: 'key-2', enabled: true });

      first.callFunc('track', 'from-first');
      first.callFunc('track', 'again');
      second.callFunc('track', 'from-second');

      expect(first.lastEvent.name).toBe('again');
      expect(first.lastEvent.writeKey).toBe('key-1');
      expect(second.lastEvent.name).toBe('from-second');
      expect(second.lastEvent.writeKey).toBe('key-2');
      // queues are per-instance
      expect(first.callFunc('flush')).toBe(2);
      expect(second.callFunc('flush')).toBe(1);
    });

    it('supports callFunc like a Roku consumer', () => {
      const analytics = mountLibraryNode<any>('VendorAnalytics', {
        writeKey: 'prod',
        enabled: true,
      });

      analytics.callFunc('track', 'purchase', { sku: 'sku-1' });

      expect(analytics.lastEvent.name).toBe('purchase');
    });

    it('respects state the instance reads from top', () => {
      const analytics = mountLibraryNode<IVendorAnalytics>('VendorAnalytics', {
        writeKey: 'dev',
        enabled: false,
      });

      analytics.track('ignored');

      expect(analytics.lastEvent).toEqual({});
      expect(analytics.flush()).toBe(0);
    });
  });

  describe('VendorAnalyticsTask (task node)', () => {
    it('runs an HsPromise task to completion via the harness', async () => {
      const output = await runLibraryTask<Record<string, unknown>>(
        'VendorAnalyticsTask',
        { payload: { event: 'launch' } },
        { onTick: advanceClock }
      );

      expect(output).toEqual({ delivered: true, payload: { event: 'launch' } });
    });

    it('moves through run state and writes output and done state', async () => {
      const task = CreateObject<any>('roSGNode', 'VendorAnalyticsTask');
      const states: string[] = [];
      task.observeFieldScoped('state', () => states.push(task.state));

      task.args = { payload: { id: 7 } };
      task.control = TaskControl.Run;
      expect(task.state).toBe('run');

      // drive virtual time past the 50ms the task waits for
      const timerService = (GetGlobalAA() as any).__hs_ioc.resolve('timerService');
      for (let i = 0; i < 8; i++) {
        await Promise.resolve();
        advanceClock(16);
        timerService._tick(16);
      }
      // drain chained HsPromise.then continuations
      for (let i = 0; i < 8; i++) {
        await Promise.resolve();
      }

      expect(task.state).toBe('done');
      expect(task.output).toEqual({ delivered: true, payload: { id: 7 } });
      expect(states).toEqual(['run', 'done']);
    });

    it('does not run or write output when stopped before the macrotask fires', async () => {
      const task = CreateObject<any>('roSGNode', 'VendorAnalyticsTask');

      task.args = { payload: {} };
      task.control = TaskControl.Run;
      task.control = TaskControl.Stop;

      expect(task.state).toBe('stop');

      const timerService = (GetGlobalAA() as any).__hs_ioc.resolve('timerService');
      for (let i = 0; i < 8; i++) {
        await Promise.resolve();
        advanceClock(16);
        timerService._tick(16);
      }

      expect(task.state).toBe('stop');
      expect(task.output).toEqual({});
    });
  });
});
