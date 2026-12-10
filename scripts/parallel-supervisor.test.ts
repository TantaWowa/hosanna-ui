import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runParallelCommands } from './parallel-supervisor.mjs';

const tempDirs: string[] = [];

afterEach(() => {
  for (const directory of tempDirs.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

describe('parallel validation supervisor', () => {
  it('waits for every successful lane', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-parallel-success-'));
    tempDirs.push(cwd);

    const result = await runParallelCommands([
      nodeLane('fast', "setTimeout(() => require('fs').writeFileSync('fast.done', 'done'), 40)", cwd),
      nodeLane('slow', "setTimeout(() => require('fs').writeFileSync('slow.done', 'done'), 120)", cwd),
    ], { logger: () => undefined });

    expect(result.map(lane => lane.name).sort()).toEqual(['fast', 'slow']);
    expect(result.every(lane => lane.exitCode === 0)).toBe(true);
    expect(fs.existsSync(path.join(cwd, 'fast.done'))).toBe(true);
    expect(fs.existsSync(path.join(cwd, 'slow.done'))).toBe(true);
  });

  it('cancels sibling process groups on the first failure', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-parallel-failure-'));
    tempDirs.push(cwd);
    const startedAt = Date.now();

    await expect(runParallelCommands([
      nodeLane('failure', 'setTimeout(() => process.exit(7), 120)', cwd),
      nodeLane('sibling', [
        "require('fs').writeFileSync('sibling.started', 'started')",
        "setTimeout(() => require('fs').writeFileSync('sibling.completed', 'completed'), 2500)",
      ].join(';'), cwd),
    ], { logger: () => undefined, forceKillAfterMs: 500 })).rejects.toMatchObject({
      lane: 'failure',
      exitCode: 7,
    });

    expect(Date.now() - startedAt).toBeLessThan(1800);
    expect(fs.existsSync(path.join(cwd, 'sibling.started'))).toBe(true);
    expect(fs.existsSync(path.join(cwd, 'sibling.completed'))).toBe(false);
  });
});

function nodeLane(name: string, source: string, cwd: string) {
  return { name, command: process.execPath, args: ['-e', source], cwd, env: {} };
}
