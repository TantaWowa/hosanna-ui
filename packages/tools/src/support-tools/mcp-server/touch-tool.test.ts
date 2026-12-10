/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from 'vitest';
import { registerTools } from './tools.js';
import { RemoteDebugCommand, type AppInfo } from './types.js';

function createTouchTool(commandResponse: unknown) {
  const handlers = new Map<string, (...args: any[]) => any>();
  const server = {
    tool: vi.fn((name: string, ...args: any[]) => {
      handlers.set(name, args.at(-1));
    }),
  };
  const app: AppInfo = {
    appId: 'roku-emulator',
    appType: 'device',
    port: 59152,
    connected: true,
  };
  const client = {
    getConnectedApps: vi.fn().mockResolvedValue([app]),
    getFirstConnectedApp: vi.fn().mockResolvedValue(app),
    getAppStatus: vi.fn().mockResolvedValue(app),
    executeCommand: vi.fn().mockResolvedValue(commandResponse),
    on: vi.fn(),
  };

  registerTools(server as any, client as any, {} as any, {} as any, '/app');
  return {
    run: handlers.get('touch')!,
    executeCommand: client.executeCommand,
  };
}

describe('touch MCP tool', () => {
  it('accepts a correlated positive acknowledgement', async () => {
    const { run, executeCommand } = createTouchTool({
      command: RemoteDebugCommand.SendTouchSequence,
      message: JSON.stringify({ success: true }),
    });

    const result = await run({ gesture: 'tap', x: 10, y: 20 });

    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.content[0].text)).toMatchObject({
      success: true,
      gesture: 'tap',
      repetitions: 1,
    });
    expect(executeCommand).toHaveBeenCalledWith(
      'roku-emulator',
      RemoteDebugCommand.SendTouchSequence,
      expect.objectContaining({ coordinateSpace: 'scene' }),
      5_050,
    );
  });

  it.each([
    ['a SetError envelope', {
      command: RemoteDebugCommand.SetError,
      message: JSON.stringify({ error: 'Touch input is unavailable' }),
    }, 'Touch input is unavailable'],
    ['a raw proxy error', 'ServerError', 'ServerError'],
    ['an unparseable proxy envelope', {
      command: 'ServerError',
      message: 'Target app disconnected',
    }, 'Target app disconnected'],
    ['a response without a positive acknowledgement', {
      command: RemoteDebugCommand.SendTouchSequence,
      message: JSON.stringify({}),
    }, 'positive acknowledgement'],
  ])('rejects %s', async (_label, response, expectedMessage) => {
    const { run } = createTouchTool(response);

    const result = await run({ gesture: 'tap', x: 10, y: 20 });

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text).error).toContain(expectedMessage);
  });
});
