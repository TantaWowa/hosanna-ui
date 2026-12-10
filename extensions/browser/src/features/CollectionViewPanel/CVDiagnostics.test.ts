import { describe, expect, it, vi } from 'vitest';
import { fetchMcpDiagnostics, getMcpDiagnosticsUrl } from './CVDiagnostics';

describe('CVDiagnostics MCP endpoint configuration', () => {
  it('builds the MCP diagnostics URL from host and port options', () => {
    expect(getMcpDiagnosticsUrl({ host: 'debug-proxy.local', port: 59160 })).toBe(
      'http://debug-proxy.local:59160/tools/analyze_cv_recording'
    );
  });

  it('uses the configured endpoint when fetching MCP diagnostics', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        engineVersion: 1,
        snapshotsAnalyzed: 0,
        summary: { totalIssues: 0, errors: 0, warnings: 0, byType: {} },
        issues: [],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await fetchMcpDiagnostics([], [], { host: 'debug-proxy.local', port: 59160 });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://debug-proxy.local:59160/tools/analyze_cv_recording',
      expect.objectContaining({ method: 'POST' })
    );
  });
});
