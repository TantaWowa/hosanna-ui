import { describe, expect, it, vi } from 'vitest';
import { formatCompilerReleaseDate, loadCompilerReleaseChoices } from './compiler-release-catalog';

const metadata = {
  versions: {
    '1.54.1': {},
    '1.55.0': {},
    '1.56.0-rc.1': {},
    '1.53.0': { deprecated: 'use 1.54.1' },
  },
  time: { '1.54.1': '2026-11-13T12:30:00.000Z', '1.55.0': '2026-11-14T10:00:00.000Z' },
  'dist-tags': { latest: '1.54.1', next: '1.56.0-rc.1' },
};

describe('npm compiler release catalog', () => {
  it('reads public stable releases and timestamps without authentication, honoring latest', async () => {
    const fetchReleases = vi.fn(async () => new Response(JSON.stringify(metadata)));
    const result = await loadCompilerReleaseChoices({ fetchReleases });
    expect(result.source).toBe('npm');
    expect(result.choices).toEqual([
      { label: 'Stable 1.55.0', value: '1.55.0', releasedAt: metadata.time['1.55.0'] },
      { label: 'Stable 1.54.1', value: '1.54.1', releasedAt: metadata.time['1.54.1'], recommended: true },
    ]);
    expect(fetchReleases).toHaveBeenCalledWith(
      'https://registry.npmjs.org/%40tantawowa%2Fhsc',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
  });

  it('uses an empty offline fallback instead of offering unavailable Keygen versions', async () => {
    const result = await loadCompilerReleaseChoices({
      fetchReleases: async () => new Response(JSON.stringify({ error: 'not available' }), { status: 503 }),
    });
    expect(result.source).toBe('bundled');
    expect(result.choices).toEqual([]);
    expect(result.warnings[0]).toContain('Failed to load compiler releases from npm: not available');
  });

  it('reports missing releases without offering an unpublished version', async () => {
    const result = await loadCompilerReleaseChoices({ fetchReleases: async () => new Response('{}') });
    expect(result.choices).toEqual([]);
    expect(result.warnings[0]).toContain('no compiler releases returned');
  });

  it('limits releases after semver sorting', async () => {
    const result = await loadCompilerReleaseChoices({
      maxReleases: 1,
      fetchReleases: async () => new Response(JSON.stringify(metadata)),
    });
    expect(result.choices).toEqual([{ label: 'Stable 1.55.0', value: '1.55.0', releasedAt: metadata.time['1.55.0'], recommended: true }]);
  });

  it('formats release timestamps as stable UTC date-times', () => {
    expect(formatCompilerReleaseDate('2026-06-17T19:39:09.220Z')).toBe('Jun 17, 2026, 7:39 PM UTC');
  });
});
