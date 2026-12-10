import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { WebFileSystem } from '@hs-src/hosanna-bridge-targets/web/device/WebFileSystem';
import { probeStorageService, renderProbeRows } from './core-system-probes';

vi.mock('@hs-src/hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: {
    inject: vi.fn(),
  },
}));

describe('core system probes', () => {
  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {
        fileSystem: new WebFileSystem(),
      },
    });
  });

  it('reports storage conformance results for SceneGraph filesystem operations', () => {
    const results = probeStorageService();

    expect(results.map(result => result.status)).toEqual(['pass', 'pass', 'pass']);
    expect(results.map(result => result.label)).toEqual([
      'tmp:/ file lifecycle',
      'cachefs:/ file lifecycle',
      'common:/ file lifecycle',
    ]);
  });

  it('renders probe rows as stable text', () => {
    expect(renderProbeRows([
      { label: 'Network status', status: 'pass', detail: 'wifi' },
      { label: 'Launch URL', status: 'unsupported', detail: 'not available' },
    ])).toBe('PASS: Network status - wifi\nUNSUPPORTED: Launch URL - not available');
  });
});
