import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const createBuildPlan = vi.fn(() => ({
  schemaVersion: 1,
  cwd: process.cwd(),
  inputs: { argv: ['roku', 'dev', 'device'] },
  resolved: { platform: 'roku', env: 'dev', target: 'device' },
  sources: {},
  actions: [],
  shellPreview: [],
}));
const executeRunPlan = vi.fn(async () => ({
  status: 'started' as const,
  platform: 'roku' as const,
  target: 'device' as const,
  appName: 'fixture-app',
  artifactPath: path.resolve('/tmp/hosanna-tv/fixture.zip'),
}));

vi.mock('./run/planner.js', () => ({
  createBuildPlan,
  createRunPlan: vi.fn(),
}));
vi.mock('./run/executor.js', () => ({ executeRunPlan }));

describe('CLI TV build output', () => {
  const originalArgv = process.argv.slice();

  beforeEach(() => {
    vi.resetModules();
    process.env.VITEST = '1';
    process.argv = ['node', 'hst', 'build', 'roku', 'dev', 'device', '--non-interactive'];
  });

  afterEach(() => {
    process.argv = originalArgv.slice();
    delete process.env.VITEST;
    vi.restoreAllMocks();
  });

  it('prints the absolute package path returned by a successful build', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    await import('./cli');
    await vi.waitFor(() => expect(executeRunPlan).toHaveBeenCalled());

    expect(info.mock.calls.map(call => call.join(' ')).join('\n')).toContain(
      `hst build: package created at ${path.resolve('/tmp/hosanna-tv/fixture.zip')}`,
    );
  });
});
