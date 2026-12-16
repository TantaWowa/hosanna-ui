import { afterEach, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { AsyncCommandHandler } from '@hs-src/hosanna-ui/async/AsyncCommandHandler';
import { FileManager } from '@hs-src/hosanna-ui/lib/files/FileManager';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { TaskBridge } from './TaskBridge';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('waits for the native task and routes its file result through Hosanna by request ID', () => {
  prepareUITestEnv({});
  const sent: string[] = [];
  const bridge = new TaskBridge(command => sent.push(command));
  vi.stubGlobal('GetPlatform', () => 'Roku');
  vi.stubGlobal('CreateObject', (kind: string, name: string) => {
    if (kind === 'roSGNode' && name === 'AsyncManagerTask') return bridge.createTask();
    throw new Error(`Unexpected CreateObject(${kind}, ${name})`);
  });
  const timer = new TimerService();
  AppUtils.register('timerService', timer);
  const handler = new AsyncCommandHandler();
  AppUtils.register('asyncCommandHandler', handler);
  handler.start({ default: 1 });
  const args = { path: 'pkg:/live-title.txt' };
  const result = vi.fn();
  const second = vi.fn();
  const files = new FileManager();
  files.readFile(args).then(result);
  files.readFile({ path: 'pkg:/sky.json' }).then(second);
  timer._tick(16);
  expect(sent.map(value => JSON.parse(value))).toEqual([{ control: 'RUN', id: 'default-0' }]);

  bridge.receive(JSON.stringify({ id: 'default-0', type: 'TaskReady', state: 'Idle' }));
  timer._tick(16);
  const request = JSON.parse(sent[1]);
  expect(request).toEqual({ id: expect.any(String), scope: 'File', handler: 'ReadFile', taskId: 'default', args });
  const data = { success: true, text: 'THE NIGHT SKY' };
  const other = JSON.parse(sent[2]);
  bridge.receive(JSON.stringify({ id: other.id, state: 'Completed', data: { success: true, text: '{}' } }));
  expect(second).toHaveBeenCalledExactlyOnceWith({ success: true, text: '{}' });
  expect(result).not.toHaveBeenCalled();
  bridge.receive(JSON.stringify({ id: request.id, state: 'Completed', data }));
  expect(result).toHaveBeenCalledExactlyOnceWith(data);
});

it('ignores task events that arrive after the host closes', () => {
  const bridge = new TaskBridge(vi.fn());
  const observer = vi.fn();
  bridge.createTask().observeFieldScoped('event', observer);
  bridge.dispose();
  bridge.receive(JSON.stringify({ id: 'default-0', type: 'TaskReady', state: 'Idle' }));
  expect(observer).not.toHaveBeenCalled();
});

it('does not silently replace the default task with a second pool', () => {
  const bridge = new TaskBridge(vi.fn());
  bridge.createTask();
  expect(() => bridge.createTask()).toThrow(/one AsyncManagerTask/);
});
