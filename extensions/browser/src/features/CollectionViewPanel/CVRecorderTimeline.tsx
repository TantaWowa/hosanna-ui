import { useState, useRef, useCallback } from 'react';
import { useCVRecorderStore } from '../../store/cv-recorder-store';
import { resetCVRecording } from './CVRecorder';
import { fetchMcpDiagnostics, type McpDiagnosticsResult } from './CVDiagnostics';
import type { CVDiff, CVAnimFrame } from '../../types/store';

const VERDICT_COLORS: Record<string, string> = {
  smooth: 'text-green-400',
  jump: 'text-red-400',
  overshoot: 'text-orange-400',
  no_change: 'text-[var(--vscode-descriptionForeground)]',
};

const AnimFrameTable = ({ frames }: { frames: CVAnimFrame[] }) => {
  const rowIndices = [...new Set(frames.flatMap((f) => f.rows.map((r) => r.index)))].sort((a, b) => a - b);

  return (
    <div className="mt-1.5 overflow-x-auto">
      <table className="text-[9px] font-mono border-collapse w-full">
        <thead>
          <tr className="text-[var(--vscode-descriptionForeground)]">
            <th className="text-left px-1 py-0.5 border-b border-[var(--vscode-panel-border)] whitespace-nowrap">Time</th>
            {rowIndices.map((ri) => (
              <th key={ri} className="text-right px-1 py-0.5 border-b border-[var(--vscode-panel-border)] whitespace-nowrap">R{ri} Y</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {frames.map((frame, fi) => (
            <tr key={fi} className={fi === frames.length - 1 ? 'text-[var(--vscode-foreground)] font-semibold' : 'text-[var(--vscode-descriptionForeground)]'}>
              <td className="px-1 py-0.5 border-b border-[var(--vscode-panel-border)]/30 whitespace-nowrap">{frame.timestamp_ms}ms</td>
              {rowIndices.map((ri) => {
                const row = frame.rows.find((r) => r.index === ri);
                const y = row ? Math.round(row.y) : '-';
                const prevFrame = fi > 0 ? frames[fi - 1] : undefined;
                const prevY = prevFrame?.rows.find((r) => r.index === ri)?.y;
                const moved = prevY !== undefined && row && Math.abs(row.y - prevY) > 0.5;
                return (
                  <td key={ri} className={`text-right px-1 py-0.5 border-b border-[var(--vscode-panel-border)]/30 whitespace-nowrap ${moved ? 'text-yellow-400' : ''}`}>
                    {y}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const DiffStep = ({ diff, snapshotIndex, forceExpanded }: { diff: CVDiff; snapshotIndex: number; forceExpanded: boolean | null }) => {
  const [localExpanded, setLocalExpanded] = useState(false);
  const expanded = forceExpanded !== null ? forceExpanded : localExpanded;
  const hasRowChanges = diff.rowChanges.length > 0;
  const snapshots = useCVRecorderStore((s) => s.snapshots);
  const snap = snapshots[snapshotIndex];

  return (
    <div className="relative pl-6 pb-1">
      <div
        className={`absolute left-1 top-1.5 w-[10px] h-[10px] rounded-full border-2 ${
          diff.focusChanged
            ? 'border-green-500 bg-green-500/30'
            : 'border-[var(--vscode-descriptionForeground)] bg-[var(--vscode-editor-background)]'
        }`}
      />

      <button onClick={() => setLocalExpanded(!localExpanded)} className="w-full text-left pb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono font-semibold text-[var(--vscode-foreground)]">[{diff.step}]</span>
          <span className="text-xs font-semibold text-[var(--vscode-foreground)]">{diff.key}</span>
          <span className="text-[10px] text-[var(--vscode-descriptionForeground)]">+{diff.deltaMs}ms</span>
          {snap?.animVerdict && (
            <span className={`text-[10px] font-medium ${VERDICT_COLORS[snap.animVerdict] ?? ''}`}>[{snap.animVerdict}]</span>
          )}
          {hasRowChanges && <span className="text-[9px] text-[var(--vscode-descriptionForeground)]">{diff.rowChanges.length} rows</span>}
          <span className="text-[10px] ml-auto text-[var(--vscode-descriptionForeground)]">{expanded ? '▼' : '▶'}</span>
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
          {diff.focusChanged && (
            <span className="text-[10px] text-green-400">
              row {diff.focusedRowBefore}→{diff.focusedRowAfter}
              {diff.focusedItemBefore !== diff.focusedItemAfter && `, cell ${diff.focusedItemBefore}→${diff.focusedItemAfter}`}
            </span>
          )}
          {diff.virtualYDelta !== 0 && (
            <span className="text-[10px] text-blue-400">virtualY {diff.virtualYDelta > 0 ? '+' : ''}{diff.virtualYDelta}</span>
          )}
          {!diff.focusChanged && diff.virtualYDelta === 0 && (
            <span className="text-[10px] text-[var(--vscode-descriptionForeground)]">no change</span>
          )}
        </div>
      </button>

      {expanded && (
        <div className="mb-2 ml-1 text-[10px] font-mono leading-relaxed border-l-2 border-[var(--vscode-panel-border)] pl-2">
          {/* Row changes */}
          {hasRowChanges && diff.rowChanges.map((rc) => (
            <div key={rc.index}>
              <div className="flex items-center gap-1">
                {rc.enteredScreen && <span className="text-green-400">▲</span>}
                {rc.exitedScreen && <span className="text-red-400">▼</span>}
                {!rc.enteredScreen && !rc.exitedScreen && <span className="text-[var(--vscode-descriptionForeground)]">·</span>}
                <span className="text-[var(--vscode-foreground)]">Row {rc.index} ({rc.label}):</span>
                <span className={Math.abs(rc.yDelta) > 0.5 ? 'text-yellow-400' : 'text-[var(--vscode-descriptionForeground)]'}>
                  Δy={rc.yDelta > 0 ? '+' : ''}{rc.yDelta}
                </span>
                {rc.cellCountBefore !== rc.cellCountAfter && (
                  <span className="text-orange-400">cells {rc.cellCountBefore}→{rc.cellCountAfter}</span>
                )}
              </div>
              {rc.fieldChanges.length > 0 && (
                <div className="ml-4 text-[9px]">
                  {rc.fieldChanges.map((fc) => (
                    <div key={fc.field} className="text-cyan-400">
                      {fc.field}: {JSON.stringify(fc.before) ?? 'n/a'} → {JSON.stringify(fc.after) ?? 'n/a'}
                    </div>
                  ))}
                </div>
              )}
              {rc.cellChanges.length > 0 && (
                <div className="ml-4 mt-0.5">
                  <div className="text-[9px] text-[var(--vscode-descriptionForeground)] mb-0.5">Cells ({rc.cellChanges.length} changed):</div>
                  {rc.cellChanges.map((cc) => (
                    <div key={cc.index} className="text-[9px] ml-2">
                      <span className="text-[var(--vscode-foreground)]">Cell {cc.index}:</span>
                      {(Math.abs(cc.xDelta) > 0.5 || Math.abs(cc.yDelta) > 0.5) && (
                        <span className="text-yellow-400 ml-1">
                          {Math.abs(cc.xDelta) > 0.5 ? `Δx=${cc.xDelta > 0 ? '+' : ''}${cc.xDelta}` : ''}
                          {Math.abs(cc.xDelta) > 0.5 && Math.abs(cc.yDelta) > 0.5 ? ' ' : ''}
                          {Math.abs(cc.yDelta) > 0.5 ? `Δy=${cc.yDelta > 0 ? '+' : ''}${cc.yDelta}` : ''}
                        </span>
                      )}
                      {cc.fieldChanges.map((fc) => (
                        <span key={fc.field} className="text-purple-400 ml-1">
                          {fc.field}: {JSON.stringify(fc.before)}→{JSON.stringify(fc.after)}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}

          {/* Animation frames table */}
          {snap?.animFrames && snap.animFrames.length > 1 && (
            <div className="mt-2">
              <div className="text-[9px] font-semibold text-[var(--vscode-descriptionForeground)] mb-0.5">
                Animation Frames ({snap.animFrames.length} samples, {snap.animFrames[snap.animFrames.length - 1].timestamp_ms}ms)
                {snap.animVerdict && <span className={`ml-1 ${VERDICT_COLORS[snap.animVerdict] ?? ''}`}>[{snap.animVerdict}]</span>}
              </div>
              <AnimFrameTable frames={snap.animFrames} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const CVRecorderTimeline = () => {
  const diffs = useCVRecorderStore((s) => s.diffs);
  const snapshots = useCVRecorderStore((s) => s.snapshots);
  const diagnosticResults = useCVRecorderStore((s) => s.diagnosticResults);
  const setDiagnosticResults = useCVRecorderStore((s) => s.setDiagnosticResults);
  const config = useCVRecorderStore((s) => s.config);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [expandAll, setExpandAll] = useState<boolean | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const firstSnapshot = snapshots[0];
  const lastSnapshot = snapshots[snapshots.length - 1];

  const [diagLoading, setDiagLoading] = useState(false);
  const [mcpStatus, setMcpStatus] = useState<McpDiagnosticsResult | null>(null);
  const [copied, setCopied] = useState(false);

  const handleInvestigate = useCallback(() => {
    setShowDiagnostics(true);
    setMcpStatus(null);
    setDiagnosticResults([]);

    // Fetch MCP diagnostics + cache report on proxy for agent
    setDiagLoading(true);
    fetchMcpDiagnostics(snapshots, diffs).then((result) => {
      setDiagLoading(false);
      setMcpStatus(result);
      if (result.checks.length > 0) {
        setDiagnosticResults([result.checks]);
      }

      // Build and copy agent prompt
      const issues = result.checks.filter((d) => d.status !== 'pass');
      const issueList = issues.length > 0
        ? issues.slice(0, 10).map((d) => `- [${d.confidence}] ${d.name}: ${d.message}`).join('\n')
        : 'No issues detected by MCP engine.';

      const prompt = result.connected
        ? `CV diagnostic report (${snapshots.length} snapshots, ${issues.length} issues).
Run get_cv_diagnostic_report() for full context, then investigate each issue using MCP tools and source code.

Issues found:
${issueList}${issues.length > 10 ? `\n... and ${issues.length - 10} more (see full report)` : ''}`
        : `CV recording captured ${snapshots.length} snapshots. MCP proxy was unavailable for analysis.
Run get_cv_diagnostic_report() to check if the report is cached, or ask me to analyze the recording manually.`;

      navigator.clipboard.writeText(prompt).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      });
    });
  }, [snapshots, diffs, setDiagnosticResults]);

  const handleExport = useCallback(() => {
    const data = { config, snapshots, diffs, diagnosticResults };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cv-recording-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [config, snapshots, diffs, diagnosticResults]);

  const handleImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result as string);
        if (data.snapshots && data.diffs) {
          const store = useCVRecorderStore.getState();
          store.reset();
          useCVRecorderStore.setState({
            state: 'stopped',
            snapshots: data.snapshots,
            diffs: data.diffs,
            diagnosticResults: data.diagnosticResults ?? null,
            config: data.config ?? store.config,
          });
        }
      } catch { /* ignore */ }
    };
    reader.readAsText(file);
    e.target.value = '';
  }, []);

  const failCount = diagnosticResults ? diagnosticResults.flat().filter((d) => d.status === 'fail').length : 0;
  const warnCount = diagnosticResults ? diagnosticResults.flat().filter((d) => d.status === 'warn').length : 0;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-2 border-b border-[var(--vscode-panel-border)] gap-1 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--vscode-foreground)]">
            Recording ({snapshots.length} snaps, {diffs.length} steps)
          </span>
          {firstSnapshot && lastSnapshot && (
            <span className="text-[10px] text-[var(--vscode-descriptionForeground)]">
              {Math.round((lastSnapshot.timestamp - firstSnapshot.timestamp) / 1000 * 10) / 10}s
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {diffs.length > 0 && (
            <>
              <button
                onClick={() => setExpandAll(true)}
                className="px-1.5 py-0.5 text-[10px] rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors"
                title="Expand all steps"
              >
                Expand All
              </button>
              <button
                onClick={() => setExpandAll(false)}
                className="px-1.5 py-0.5 text-[10px] rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors"
                title="Collapse all steps"
              >
                Collapse All
              </button>
            </>
          )}
          <button
            onClick={handleInvestigate}
            disabled={diagLoading}
            className="px-2 py-0.5 text-[10px] rounded border border-blue-800 text-blue-400 hover:bg-blue-950/30 transition-colors disabled:opacity-50"
            title="Analyze with MCP engine, copy prompt for agent investigation (paste into Cursor/Claude Code)"
          >
            {diagLoading ? 'Analyzing...' : copied ? 'Copied! Paste in agent chat' : 'Investigate'}
          </button>
          <button onClick={handleExport} className="px-2 py-0.5 text-[10px] rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors" title="Export as JSON">
            Export
          </button>
          <button onClick={() => fileInputRef.current?.click()} className="px-2 py-0.5 text-[10px] rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors" title="Import recording">
            Import
          </button>
          <input ref={fileInputRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
          <button
            onClick={() => { if (snapshots.length <= 1 || confirm('Discard this recording? Data is not saved unless you Export first.')) resetCVRecording(); }}
            className="px-2 py-0.5 text-[10px] rounded border border-red-800 text-red-400 hover:bg-red-950/30 transition-colors"
            title="Discard recording"
          >
            Discard
          </button>
        </div>
      </div>

      {/* Persistence warning */}
      <div className="px-3 py-1 text-[9px] text-[var(--vscode-descriptionForeground)] border-b border-[var(--vscode-panel-border)] bg-yellow-950/10">
        Recording is in-memory only. Export to save before closing the panel.
      </div>

      {/* Investigation results */}
      {showDiagnostics && (
        <div className="px-3 py-2 text-[10px] border-b border-[var(--vscode-panel-border)] bg-[var(--vscode-editor-background)]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--vscode-foreground)]">
              {diagLoading ? 'Analyzing...' : mcpStatus?.connected
                ? `MCP: ${failCount} error${failCount !== 1 ? 's' : ''}, ${warnCount} warning${warnCount !== 1 ? 's' : ''}`
                : 'MCP unavailable — paste prompt in agent chat for manual analysis'}
            </span>
            <button onClick={() => setShowDiagnostics(false)} className="text-[var(--vscode-descriptionForeground)] hover:text-[var(--vscode-foreground)]">✕</button>
          </div>
          {mcpStatus?.connected && diagnosticResults && (() => {
            const issues = diagnosticResults.flat().filter((d) => d.status !== 'pass');
            const confidenceColors: Record<string, string> = { definite: 'text-red-300', likely: 'text-orange-300', possible: 'text-[var(--vscode-descriptionForeground)]' };
            return issues.length > 0 ? (
              <div className="max-h-60 overflow-y-auto mt-1">
                {issues.map((d, i) => (
                  <div key={i} className={`mt-0.5 ${d.status === 'fail' ? 'text-red-400' : 'text-yellow-400'}`}>
                    {d.status === 'fail' ? '✗' : '⚠'}
                    {d.confidence && (
                      <span className={` ${confidenceColors[d.confidence] ?? ''}`} style={{ fontSize: '9px' }}> [{d.confidence}]</span>
                    )}
                    {' '}{d.name}: {d.message}
                    {d.suggestedFix && <div className="ml-4 text-[9px] text-[var(--vscode-descriptionForeground)]">Fix: {d.suggestedFix}</div>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-1 text-green-400">No issues detected. Prompt copied — paste in agent chat for deeper investigation if needed.</div>
            );
          })()}
          {copied && <div className="mt-1 text-[9px] text-blue-400">Prompt copied to clipboard — paste into Cursor or Claude Code chat</div>}
        </div>
      )}

      {/* Initial state */}
      {firstSnapshot && (
        <div className="px-3 py-2 text-[10px] font-mono border-b border-[var(--vscode-panel-border)] bg-[var(--vscode-editor-background)]">
          <span className="text-[var(--vscode-descriptionForeground)]">
            Start: row {firstSnapshot.focusedRowIndex}, cell {firstSnapshot.focusedItemIndex} |
            virtualY={Math.round(firstSnapshot.virtualY)} |
            visible=[{firstSnapshot.firstVisibleRow}..{firstSnapshot.lastVisibleRow}]
          </span>
        </div>
      )}

      {/* Timeline */}
      <div className="flex-1 overflow-y-auto p-3">
        {diffs.length === 0 ? (
          <div className="text-xs text-[var(--vscode-descriptionForeground)] text-center py-8">
            No navigation events captured.<br />Navigate the app to see changes here.
          </div>
        ) : (
          diffs.map((diff, i) => (
            <DiffStep key={diff.step} diff={diff} snapshotIndex={i + 1} forceExpanded={expandAll} />
          ))
        )}
      </div>

      {/* Final state */}
      {lastSnapshot && diffs.length > 0 && (
        <div className="px-3 py-2 text-[10px] font-mono border-t border-[var(--vscode-panel-border)] bg-[var(--vscode-editor-background)]">
          <span className="text-[var(--vscode-descriptionForeground)]">
            End: row {lastSnapshot.focusedRowIndex}, cell {lastSnapshot.focusedItemIndex} |
            virtualY={Math.round(lastSnapshot.virtualY)} |
            visible=[{lastSnapshot.firstVisibleRow}..{lastSnapshot.lastVisibleRow}]
          </span>
        </div>
      )}
    </div>
  );
};

export default CVRecorderTimeline;
