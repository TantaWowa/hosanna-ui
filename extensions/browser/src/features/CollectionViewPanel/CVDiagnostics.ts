import type { CVSnapshot, CVDiagnosticCheck } from '../../types/store';
import { DEBUGGER_HOST, DEBUGGER_MANAGEMENT_PORT } from '../../utils/debuggerConfig';

/**
 * MCP diagnostic result from the debug proxy endpoint.
 */
interface McpDiagnosticResult {
  type: string;
  severity: 'error' | 'warning' | 'info';
  confidence: 'definite' | 'likely' | 'possible';
  step: number;
  message: string;
  suggestedFix?: string;
  occurrences?: number;
  steps?: number[];
}

interface McpAnalyzeResponse {
  engineVersion: number;
  snapshotsAnalyzed: number;
  summary: { totalIssues: number; errors: number; warnings: number; definite?: number; likely?: number; byType: Record<string, number> };
  issues: McpDiagnosticResult[];
}

export interface McpDiagnosticsResult {
  connected: boolean;
  checks: CVDiagnosticCheck[];
  engineVersion?: number;
  summary?: McpAnalyzeResponse['summary'];
}

export interface McpDiagnosticsEndpointOptions {
  host?: string;
  port?: number;
}

export function getMcpDiagnosticsUrl(options: McpDiagnosticsEndpointOptions = {}): string {
  const host = options.host ?? DEBUGGER_HOST;
  const port = options.port ?? DEBUGGER_MANAGEMENT_PORT;
  return `http://${host}:${port}/tools/analyze_cv_recording`;
}

/**
 * Fetch MCP-level diagnostics from the debug proxy HTTP endpoint.
 * Retries once on failure. Returns connection status so UI can show it.
 */
export async function fetchMcpDiagnostics(
  snapshots: CVSnapshot[],
  diffs: unknown[] = [],
  endpoint: McpDiagnosticsEndpointOptions | number = {}
): Promise<McpDiagnosticsResult> {
  const url = getMcpDiagnosticsUrl(
    typeof endpoint === 'number' ? { port: endpoint } : endpoint
  );
  const body = JSON.stringify({ snapshots, diffs });
  const headers = { 'Content-Type': 'application/json' };

  // Try up to 2 attempts
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(5000),
      });

      if (!resp.ok) continue;

      const data: McpAnalyzeResponse = await resp.json();

      const severityMap: Record<string, 'pass' | 'warn' | 'fail'> = {
        error: 'fail',
        warning: 'warn',
        info: 'pass',
      };

      const checks: CVDiagnosticCheck[] = data.issues.map((issue) => ({
        name: issue.type,
        status: severityMap[issue.severity] ?? 'warn',
        message: issue.message,
        source: 'mcp' as const,
        suggestedFix: issue.suggestedFix,
        confidence: issue.confidence,
        occurrences: issue.occurrences,
        steps: issue.steps,
      }));

      return { connected: true, checks, engineVersion: data.engineVersion, summary: data.summary };
    } catch {
      if (attempt === 0) await new Promise((r) => setTimeout(r, 500));
    }
  }

  return { connected: false, checks: [] };
}
