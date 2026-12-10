import { describe, expect, it, vi } from 'vitest';
import type { DriverRegistry } from '../device/driver-registry';
import type { Device, DeviceDriver } from '../device/types';
import type { HosannaTestSessionDescriptor } from './types';
import { relaunchRokuTestApp } from './physical-tv';

describe('physical Roku Hosanna test relaunch', () => {
  it('exits the running channel before returning Home and launching with fresh test arguments', async () => {
    const calls: string[] = [];
    const client = {
      exitChannel: vi.fn(async (channelId: string) => { calls.push(`exit:${channelId}`); }),
      sendKey: vi.fn(async (key: string) => { calls.push(`key:${key}`); }),
      launchChannel: vi.fn(async (channelId: string, params?: Record<string, string>) => {
        calls.push(`launch:${channelId}:${params?.defaultSpringboardRig ?? ''}`);
      }),
    };
    const settle = vi.fn(async (milliseconds: number) => {
      calls.push(`settle:${String(milliseconds)}`);
    });

    await relaunchRokuTestApp(
      client,
      'dev',
      { defaultSpringboardRig: 'Label Wrapping' },
      settle,
    );

    expect(calls).toEqual([
      'exit:dev',
      'key:Home',
      'settle:750',
      'launch:dev:Label Wrapping',
    ]);
  });

  it('falls through to Home and launch when exitChannel rejects', async () => {
    const calls: string[] = [];
    const client = {
      exitChannel: vi.fn(async () => {
        calls.push('exit:error');
        throw new Error('Failed to exit channel: 400');
      }),
      sendKey: vi.fn(async (key: string) => { calls.push(`key:${key}`); }),
      launchChannel: vi.fn(async (channelId: string) => { calls.push(`launch:${channelId}`); }),
    };
    const settle = vi.fn(async () => undefined);

    await relaunchRokuTestApp(client, 'dev', {}, settle);

    expect(calls).toEqual(['exit:error', 'key:Home', 'launch:dev']);
  });

  it('retries while Roku is still stopping the previous channel', async () => {
    const launchChannel = vi.fn()
      .mockRejectedValueOnce(new Error('Failed to launch channel: 503'))
      .mockResolvedValueOnce(undefined);
    const settle = vi.fn(async () => undefined);

    await relaunchRokuTestApp(
      { sendKey: vi.fn(async () => undefined), launchChannel },
      'dev',
      { defaultSpringboardRig: 'Label Wrapping' },
      settle,
    );

    expect(launchChannel).toHaveBeenCalledTimes(2);
    expect(settle).toHaveBeenNthCalledWith(1, 750);
    expect(settle).toHaveBeenNthCalledWith(2, 750);
  });
});
