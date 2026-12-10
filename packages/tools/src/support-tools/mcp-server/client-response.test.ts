import { describe, expect, it, vi } from 'vitest';
import { HosannaDebuggerClient } from './client';
import { RemoteDebugCommand } from './types';

interface TestPendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timeout: NodeJS.Timeout;
  command: string;
  requestId: string;
  appId: string;
  startedAt: number;
}

interface TestClientInternals {
  pendingRequests: Map<string, TestPendingRequest>;
  handleMessage(bufferKey: string, message: Record<string, unknown>): void;
}

function clientInternals(client: HosannaDebuggerClient): TestClientInternals {
  return client as unknown as TestClientInternals;
}

function addPendingRequest(client: TestClientInternals, requestId: string) {
  const resolve = vi.fn();
  const reject = vi.fn();
  client.pendingRequests.set(requestId, {
    resolve,
    reject,
    timeout: setTimeout(() => {}, 30_000),
    command: RemoteDebugCommand.GetCollectionView,
    requestId,
    appId: 'client2',
    startedAt: Date.now(),
  });
  return { resolve, reject };
}

describe('HosannaDebuggerClient command responses', () => {
  it('rejects a correlated SetError response with the app error message', () => {
    const client = clientInternals(new HosannaDebuggerClient(1));
    const pending = addPendingRequest(client, 'req-error');

    client.handleMessage('__extension__', {
      id: 'req-error',
      command: RemoteDebugCommand.SetError,
      message: JSON.stringify({ error: 'Roku serializer failed' }),
    });

    expect(pending.resolve).not.toHaveBeenCalled();
    expect(pending.reject).toHaveBeenCalledOnce();
    expect(pending.reject.mock.calls[0][0]).toEqual(
      new Error('Command "GetCollectionView" failed: Roku serializer failed'),
    );
    expect(client.pendingRequests.has('req-error')).toBe(false);
  });

  it('continues resolving correlated successful responses', () => {
    const client = clientInternals(new HosannaDebuggerClient(1));
    const pending = addPendingRequest(client, 'req-success');
    const response = {
      id: 'req-success',
      command: RemoteDebugCommand.GetCollectionView,
      message: '[]',
    };

    client.handleMessage('__extension__', response);

    expect(pending.resolve).toHaveBeenCalledWith(response);
    expect(pending.reject).not.toHaveBeenCalled();
    expect(client.pendingRequests.has('req-success')).toBe(false);
  });
});
