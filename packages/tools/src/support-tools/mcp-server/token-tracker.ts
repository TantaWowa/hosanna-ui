/**
 * Token Tracker — Lightweight in-memory counter for MCP tool response sizes.
 * Records bytes per tool call. Exposes session stats via get_token_stats() tool.
 * Zero overhead on response content — just counts bytes as they pass through.
 *
 * Memory model: running totals per tool are kept forever, but only the last
 * N raw calls are retained for `recentCalls`. This prevents unbounded growth
 * in long-running sessions while preserving full aggregate stats.
 */

interface RecentCall {
  tool: string;
  bytes: number;
  estimatedTokens: number;
  timestamp: number;
}

interface ToolStats {
  calls: number;
  totalBytes: number;
  totalTokens: number;
  avgTokens: number;
}

export interface TokenStats {
  sessionStartMs: number;
  sessionDurationMs: number;
  totalCalls: number;
  totalBytes: number;
  totalTokens: number;
  avgTokensPerCall: number;
  byTool: Record<string, ToolStats>;
  topOffenders: { tool: string; tokens: number; calls: number }[];
  recentCalls: { tool: string; tokens: number; timestamp: number }[];
}

const MAX_RECENT_CALLS = 50;

export class TokenTracker {
  private recentCalls: RecentCall[] = [];
  private runningTotals: Map<string, { calls: number; totalBytes: number; totalTokens: number }> = new Map();
  private totalCalls = 0;
  private totalBytes = 0;
  private totalTokens = 0;
  private sessionStart = Date.now();

  /**
   * Record a tool response. Call after every MCP tool returns.
   *
   * @param tool - Name of the MCP tool
   * @param responseText - Stringified response (bytes measured as UTF-8)
   */
  record(tool: string, responseText: string): void {
    const bytes = Buffer.byteLength(responseText, 'utf8');
    const estimatedTokens = Math.ceil(bytes / 4);

    // Update running totals (kept forever)
    let stats = this.runningTotals.get(tool);
    if (!stats) {
      stats = { calls: 0, totalBytes: 0, totalTokens: 0 };
      this.runningTotals.set(tool, stats);
    }
    stats.calls++;
    stats.totalBytes += bytes;
    stats.totalTokens += estimatedTokens;

    this.totalCalls++;
    this.totalBytes += bytes;
    this.totalTokens += estimatedTokens;

    // Bounded recent calls history
    this.recentCalls.push({ tool, bytes, estimatedTokens, timestamp: Date.now() });
    if (this.recentCalls.length > MAX_RECENT_CALLS) {
      this.recentCalls.shift();
    }
  }

  /**
   * Get session statistics.
   */
  getStats(): TokenStats {
    const now = Date.now();
    const byTool: Record<string, ToolStats> = {};

    for (const [tool, stats] of this.runningTotals) {
      byTool[tool] = {
        calls: stats.calls,
        totalBytes: stats.totalBytes,
        totalTokens: stats.totalTokens,
        avgTokens: stats.calls > 0 ? Math.round(stats.totalTokens / stats.calls) : 0,
      };
    }

    // Top offenders sorted by total tokens
    const topOffenders = Object.entries(byTool)
      .map(([tool, stats]) => ({ tool, tokens: stats.totalTokens, calls: stats.calls }))
      .sort((a, b) => b.tokens - a.tokens)
      .slice(0, 5);

    // Recent calls (last 10 of the bounded buffer)
    const recentCalls = this.recentCalls.slice(-10).map((c) => ({
      tool: c.tool,
      tokens: c.estimatedTokens,
      timestamp: c.timestamp,
    }));

    return {
      sessionStartMs: this.sessionStart,
      sessionDurationMs: now - this.sessionStart,
      totalCalls: this.totalCalls,
      totalBytes: this.totalBytes,
      totalTokens: this.totalTokens,
      avgTokensPerCall: this.totalCalls > 0 ? Math.round(this.totalTokens / this.totalCalls) : 0,
      byTool,
      topOffenders,
      recentCalls,
    };
  }

  reset(): void {
    this.recentCalls = [];
    this.runningTotals.clear();
    this.totalCalls = 0;
    this.totalBytes = 0;
    this.totalTokens = 0;
    this.sessionStart = Date.now();
  }
}

export const tokenTracker = new TokenTracker();
