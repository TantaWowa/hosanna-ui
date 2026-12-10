import { spawn, type ChildProcess } from 'child_process';
import { afterEach, describe, expect, it } from 'vitest';

describe('run process utilities', () => {
  let child: ChildProcess | undefined;

  afterEach(() => {
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
    }
    child = undefined;
  });

  it('waits for a terminated process to exit', async () => {
    child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      stdio: 'ignore',
    });
    await new Promise<void>((resolve, reject) => {
      child?.once('spawn', resolve);
      child?.once('error', reject);
    });
    const exited = new Promise<void>((resolve, reject) => {
      child?.once('exit', () => resolve());
      child?.once('error', reject);
    });

    const { terminateProcess } = await import('./process-utils');
    await terminateProcess(child.pid as number, 1_000);
    await exited;

    expect(child.exitCode !== null || child.signalCode !== null).toBe(true);
  });
});
