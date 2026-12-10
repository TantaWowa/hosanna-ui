import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { VirtualRoMessagePort } from '@hs-src/hosanna-bridge-targets/web/brs/VirtualRoMessagePort';
import { AsyncTaskMessageLoop } from './AsyncTaskMessageLoop';

class TaskClock implements ISystemService {
  id = 'systemService';
  milliseconds = 0;
  now(): number { return this.milliseconds; }
  _tick(delta: number): void { this.milliseconds += delta; }
}

describe('AsyncTaskMessageLoop', () => {
  let clock: TaskClock;
  let timers: TimerService;
  let port: VirtualRoMessagePort;
  let taskScope: { isAsyncManagerTask: boolean; __hs_container: Record<string, unknown> };

  beforeEach(() => {
    clock = new TaskClock();
    taskScope = { isAsyncManagerTask: true, __hs_container: { systemService: clock } };
    vi.stubGlobal('GetGlobalAA', () => taskScope);
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    timers = new TimerService();
    taskScope.__hs_container.timerService = timers;
    port = new VirtualRoMessagePort();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function tick(): void {
    clock._tick(16);
    timers._tick(16);
  }

  it('yields browser execution, bounds each batch and leaves later messages untouched after stop', () => {
    const received: number[] = [];
    const loop = new AsyncTaskMessageLoop<number>(port, message => {
      received.push(message);
      if (message === 64) loop.stop();
    });
    for (let index = 0; index < 70; index++) port.pushMessage(index);
    const completed = vi.fn();

    const result = loop.run();
    result.then(completed);
    expect(loop.run()).toBe(result);
    expect(received).toEqual([]);
    tick();
    expect(received).toHaveLength(32);
    tick();
    expect(received).toHaveLength(64);
    tick();
    tick();
    expect(received).toEqual(Array.from({ length: 65 }, (_, index) => index));
    expect(completed).toHaveBeenCalledOnce();
    expect(port.GetMessage()).toBe(65);
  });

  it('makes stop before run terminal without registering timers or consuming input', () => {
    const receive = vi.fn();
    const register = vi.spyOn(timers, 'registerTickable');
    const loop = new AsyncTaskMessageLoop(port, receive);
    port.pushMessage('queued');
    loop.stop();
    loop.stop();
    const complete = vi.fn();
    loop.run().then(complete);
    tick();
    expect(complete).toHaveBeenCalledOnce();
    expect(register).not.toHaveBeenCalled();
    expect(receive).not.toHaveBeenCalled();
    expect(port.GetMessage()).toBe('queued');
  });

  it.each([PlatformType.Web])(
    'finishes the active message before running cleanup on %s', platform => {
      vi.mocked(AppUtils.getPlatform).mockReturnValue(platform);
      const order: string[] = [];
      const loop = new AsyncTaskMessageLoop<string>(port, () => {
        order.push('message-start');
        loop.stop();
        order.push('message-end');
      });
      loop.run().then(() => { order.push('cleanup'); });
      port.pushMessage('stop');
      port.pushMessage('next-session');

      tick();
      tick();

      expect(order).toEqual(['message-start', 'message-end', 'cleanup']);
      expect(port.GetMessage()).toBe('next-session');
    },
  );

  it.each([PlatformType.Web, PlatformType.Roku])(
    'rejects when the stopping message still throws on %s', platform => {
      vi.mocked(AppUtils.getPlatform).mockReturnValue(platform);
      if (platform === PlatformType.Roku) {
        vi.stubGlobal('CreateObject', () => ({ Mark() {}, TotalMilliseconds: () => 16 }));
        vi.spyOn(port, 'WaitMessage').mockImplementation(() => port.GetMessage());
      }
      const failure = new Error('Failed after requesting stop');
      const loop = new AsyncTaskMessageLoop<string>(port, () => {
        loop.stop();
        throw failure;
      });
      const complete = vi.fn();
      const reject = vi.fn();
      port.pushMessage('stop');
      port.pushMessage('next-session');

      loop.run().then(complete, reject);
      if (platform !== PlatformType.Roku) tick();
      loop.stop();

      expect(complete).not.toHaveBeenCalled();
      expect(reject).toHaveBeenCalledExactlyOnceWith(failure);
      expect(port.GetMessage()).toBe('next-session');
    },
  );

  it('rejects callback failures, unregisters and allows a new session on the same task', () => {
    const failure = new Error('invalid session command');
    const receive = vi.fn(() => { throw failure; });
    const loop = new AsyncTaskMessageLoop(port, receive);
    const rejected = vi.fn();
    const unregister = vi.spyOn(timers, 'unregisterTickable');
    loop.run().catch(rejected);
    port.pushMessage('bad');
    port.pushMessage('next-session');
    tick();
    tick();
    expect(rejected).toHaveBeenCalledWith(failure);
    expect(receive).toHaveBeenCalledOnce();
    expect(unregister).toHaveBeenCalledOnce();

    const nextReceive = vi.fn(() => next.stop());
    const next = new AsyncTaskMessageLoop(port, nextReceive);
    next.run();
    tick();
    expect(nextReceive).toHaveBeenCalledExactlyOnceWith('next-session');
  });

  it('rejects use on the foreground instead of blocking its render loop', () => {
    taskScope.isAsyncManagerTask = false;
    const receive = vi.fn();
    const rejected = vi.fn();
    new AsyncTaskMessageLoop(port, receive).run().catch(rejected);
    tick();
    expect(rejected.mock.calls[0][0].message).toContain('inside a Hosanna command Task');
    expect(receive).not.toHaveBeenCalled();
  });

  it('waits on the private Roku port while progressing task timers and their stop callback', () => {
    vi.mocked(AppUtils.getPlatform).mockReturnValue(PlatformType.Roku);
    const timespan = { Mark: vi.fn(), TotalMilliseconds: () => 16 };
    vi.stubGlobal('CreateObject', () => timespan);
    const wait = vi.spyOn(port, 'WaitMessage').mockImplementation(() => port.GetMessage());
    const receive = vi.fn();
    const loop = new AsyncTaskMessageLoop(port, receive);
    port.pushMessage('first');
    timers.setTimeout(() => loop.stop(), 48);
    const completed = vi.fn();

    loop.run().then(completed);
    expect(wait.mock.calls).toEqual([[16], [16], [16]]);
    expect(receive).toHaveBeenCalledExactlyOnceWith('first');
    expect(clock.now()).toBe(48);
    expect(completed).toHaveBeenCalledOnce();
  });

  it('does not deliver a Roku message after a runtime timer stops the session', () => {
    vi.mocked(AppUtils.getPlatform).mockReturnValue(PlatformType.Roku);
    vi.stubGlobal('CreateObject', () => ({ Mark() {}, TotalMilliseconds: () => 16 }));
    vi.spyOn(port, 'WaitMessage').mockReturnValue('late');
    const receive = vi.fn();
    const loop = new AsyncTaskMessageLoop(port, receive);
    timers.setTimeout(() => loop.stop(), 16);
    loop.run();
    expect(receive).not.toHaveBeenCalled();
  });
});
