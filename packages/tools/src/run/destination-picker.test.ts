import { describe, expect, it, vi } from 'vitest';
import type { RunTarget } from './types';

const TARGETS: RunTarget[] = [
  {
    platform: 'browser',
    target: 'web',
    id: 'web',
    name: 'Web browser',
    formFactor: 'tv',
    source: 'builtin',
    online: true,
  },

];

describe('run destination picker', () => {

  it('rejects an invalid selection', async () => {
    const { chooseRunDestination } = await import('./destination-picker');
    await expect(chooseRunDestination({
      cwd: '/project',
      collectTargets: async () => TARGETS,
      prompt: async () => '99',
      writeLine: vi.fn(),
    })).rejects.toThrow('Invalid run destination selection: 99');
  });

  it('keeps target discovery useful when Roku device discovery is unavailable', async () => {
    const { collectAvailableRunDestinations } = await import('./destination-picker');
    const result = await collectAvailableRunDestinations({
      cwd: '/project',
      collectTargets: async options => {
        if (options.target === 'device') throw new Error('toolchain unavailable');
        return options.target === 'web' ? [TARGETS[0]!] : [];
      },
    });
    expect(result).toEqual(expect.arrayContaining([
      expect.objectContaining({ platform: 'browser', target: 'web', id: 'web' }),
    ]));
  });
});
