import { WebRoTimespan } from '../hosanna-bridge-targets/web/brs/WebRoTimespan';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '../hosanna-bridge-core/AppUtils';
import { HsCancellationToken } from '../hosanna-bridge-core/api';
import { PortPromise } from '../hosanna-bridge-core/Promises';
import { WebRoMessagePort } from '../hosanna-bridge-targets/web/brs/WebRoMessagePort';
import { WebRoUrlTransfer } from '../hosanna-bridge-targets/web/brs/WebRoUrlTransfer';
import { WebRoUrlEvent } from '../hosanna-bridge-targets/web/brs/WebRoUrlEvent';
import { HsFetch } from './HosannaFetch';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('HsFetch promise-chain lifetime', () => {
  it.each(['response', 'timeout', 'cancel-before-response', 'cancel-before-timeout'] as const)(
    'releases request registration and timer after %s', async outcome => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const timer = { registerTickable: vi.fn(), unregisterTickable: vi.fn() };
      vi.spyOn(AppUtils, 'resolve').mockReturnValue(timer);
      const port = new WebRoMessagePort();
      const transfer = new WebRoUrlTransfer();
      const start = vi.spyOn(transfer, 'AsyncGetToString').mockReturnValue(true);
      const cancel = vi.spyOn(transfer, 'AsyncCancel').mockReturnValue(true);
      vi.stubGlobal('CreateObject', (name: string) => {
        if (name === 'roTimespan') return new WebRoTimespan();
        if (name === 'roUrlTransfer') return transfer;
        if (name === 'roMessagePort') return port;
        throw new Error(`Unexpected component ${name}`);
      });
      const client = new HsFetch();
      const token = new HsCancellationToken();
      const request = client.fetch('https://memory-test.invalid/resource', { maxMs: 50 }, token);
      const result = Promise.resolve(request);
      await Promise.resolve();
      expect(start).toHaveBeenCalledOnce();
      expect(client.activeRequests.size).toBe(1);
      const pending = timer.registerTickable.mock.calls[0][0] as PortPromise<WebRoUrlEvent>;
      if (outcome.startsWith('cancel')) token.cancel();
      if (outcome.endsWith('response') || outcome === 'response') {
        port.pushMessage(new WebRoUrlEvent(transfer.GetIdentity(), '{"ok":true}', 200, 'OK', { 'Content-Type': 'application/json' }));
      }
      vi.advanceTimersByTime(50);
      pending._tick(50);
      if (outcome === 'response') await expect(result).resolves.toMatchObject({ ok: true, status: 200 });
      else if (outcome === 'cancel-before-response') await expect(result).rejects.toThrow('canceled');
      else await expect(result).rejects.toThrow('timed out');
      expect(timer.unregisterTickable).toHaveBeenCalledExactlyOnceWith(pending);
      expect(client.activeRequests.size).toBe(0);
      if (outcome.startsWith('cancel')) expect(cancel).toHaveBeenCalled();
      else expect(cancel).not.toHaveBeenCalled();
    }
  );
});
