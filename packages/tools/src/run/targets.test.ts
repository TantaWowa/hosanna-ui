import { describe, expect, it } from 'vitest';

describe('run targets', () => {

  it('requires platform-explicit launch but allows broad listing filters', async () => {
    const { collectRunTargets } = await import('./targets');

    const targets = await collectRunTargets({
      cwd: '/project',
      formFactor: 'tv',
      collectDevices: async () => new Map(),
    });

    expect(targets).toEqual([
      expect.objectContaining({
        platform: 'roku',
        target: 'web',
        id: 'roku-web',
        formFactor: 'tv',
      }),
    ]);
  });
});
