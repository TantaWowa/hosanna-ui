import { useState, useRef, useMemo, useCallback } from 'react';
import { useScreenRecorderStore } from '../../store/screen-recorder-store';
import { resetScreenRecording } from './ScreenRecorder';
import type { ScreenDiff, ScreenHandlerEvent } from '../../types/store';

type BadgeType = 'FOCUS' | 'NAV' | 'CV' | 'HANDLER' | 'RENDER' | 'VIEW' | 'SG';
const BADGE_COLORS: Record<BadgeType, string> = {
  FOCUS: 'bg-blue-500/20 text-blue-400',
  NAV: 'bg-purple-500/20 text-purple-400',
  CV: 'bg-green-500/20 text-green-400',
  HANDLER: 'bg-red-500/20 text-red-400',
  RENDER: 'bg-yellow-500/20 text-yellow-400',
  VIEW: 'bg-orange-500/20 text-orange-400',
  SG: 'bg-cyan-500/20 text-cyan-400',
};
const BORDER_COLORS: Record<string, string> = {
  RENDER: 'border-l-red-500',
  NAV: 'border-l-purple-500',
  FOCUS: 'border-l-blue-500',
  CV: 'border-l-green-500',
  default: 'border-l-gray-600',
};

function getBadges(diff: ScreenDiff): BadgeType[] {
  const b: BadgeType[] = [];
  if (diff.focusChanged) b.push('FOCUS');
  if (diff.navChanged) b.push('NAV');
  if (diff.cvChanged) b.push('CV');
  if (diff.handlerCount > 0) b.push('HANDLER');
  if (diff.renderMutations > 0 || diff.renderRebuilds > 0) b.push('RENDER');
  if (diff.viewChanges) b.push('VIEW');
  if (diff.sgNodeChanges) b.push('SG');
  return b;
}

function getBorderColor(badges: BadgeType[]): string {
  if (badges.includes('RENDER')) return BORDER_COLORS.RENDER;
  if (badges.includes('NAV')) return BORDER_COLORS.NAV;
  if (badges.includes('FOCUS')) return BORDER_COLORS.FOCUS;
  if (badges.includes('CV')) return BORDER_COLORS.CV;
  return BORDER_COLORS.default;
}

const Badge = ({ type }: { type: BadgeType }) => (
  <span className={`px-1 py-0.5 text-[8px] font-bold rounded ${BADGE_COLORS[type]}`}>{type}</span>
);

const HandlerDetail = ({ events }: { events: ScreenHandlerEvent[] }) => (
  <div className="mt-1">
    <div className="text-[9px] font-semibold text-red-400 mb-0.5">Handlers:</div>
    {events.slice(0, 10).map((e, i) => (
      <div key={i} className="text-[9px] text-[var(--vscode-descriptionForeground)]">
        {e.handler} ({e.viewId}){e.eventData?.key ? ` key="${e.eventData.key}"` : ''}{e.eventData?.focusTarget ? ` → ${e.eventData.focusTarget}` : ''}
        {e.propertyWrites && e.propertyWrites.length > 0 && (
          <span className="text-orange-400"> wrote: {e.propertyWrites.map((w) => w.field).join(', ')}</span>
        )}
      </div>
    ))}
    {events.length > 10 && <div className="text-[9px] text-[var(--vscode-descriptionForeground)]">...+{events.length - 10} more</div>}
  </div>
);

const StepDetail = ({ diff }: { diff: ScreenDiff }) => (
  <div className="mb-2 text-[9px] font-mono border border-[var(--vscode-panel-border)] rounded p-2 bg-[var(--vscode-editor-background)]">
    {diff.focusChanged && (
      <div className="text-blue-400">Focus: {diff.focusBefore.name} ({diff.focusBefore.id}) → {diff.focusAfter.name} ({diff.focusAfter.id})</div>
    )}
    {diff.navChanges?.tabChanged && <div className="text-purple-400">Tab: {diff.navChanges.tabChanged.before} → {diff.navChanges.tabChanged.after}</div>}
    {diff.navChanges?.screenChanged && <div className="text-purple-400">Screen: {diff.navChanges.screenChanged.before} → {diff.navChanges.screenChanged.after}</div>}
    {diff.navChanges?.stackChanged && (
      <div className="text-purple-400">Stack: {diff.navChanges.stackChanged.before} → {diff.navChanges.stackChanged.after} ({diff.transitionType === 'push' ? 'PUSH' : diff.transitionType === 'pop' ? 'POP' : ''})</div>
    )}
    {diff.navChanges?.dialogChanged && <div className="text-purple-400">Dialog: {diff.navChanges.dialogChanged.before ? 'open' : 'closed'} → {diff.navChanges.dialogChanged.after ? 'open' : 'closed'}</div>}
    {diff.cvDiff && (
      <div className="text-green-400">
        CV: {diff.cvDiff.focusedRowDelta !== 0 ? `row Δ${diff.cvDiff.focusedRowDelta > 0 ? '+' : ''}${diff.cvDiff.focusedRowDelta}` : ''}
        {diff.cvDiff.virtualYDelta !== 0 ? ` vY ${diff.cvDiff.virtualYDelta > 0 ? '+' : ''}${diff.cvDiff.virtualYDelta}` : ''}
      </div>
    )}
    {diff.renderMutations > 0 && (
      <div className="text-yellow-400">Render: {diff.renderMutations} mutation(s), {diff.renderRebuilds} rebuild(s)</div>
    )}
    {diff.renderMutations === 0 && diff.renderRebuilds === 0 && diff.handlerCount > 0 && (
      <div className="text-[var(--vscode-descriptionForeground)]">Render: 0 mutations, 0 rebuilds</div>
    )}
    {diff.viewChanges && Object.entries(diff.viewChanges).map(([hid, props]) => (
      <div key={hid} className="text-orange-400">
        {Object.entries(props).map(([k, v]) => (
          <div key={k}>View {hid}: {k}: {JSON.stringify(v.before)} → {JSON.stringify(v.after)}</div>
        ))}
      </div>
    ))}
    {diff.sgNodeChanges && Object.entries(diff.sgNodeChanges).map(([id, props]) => (
      <div key={id} className="text-cyan-400">
        {Object.entries(props).map(([k, v]) => (
          <div key={k}>SG {id}: {k}: {JSON.stringify(v.before)} → {JSON.stringify(v.after)}</div>
        ))}
      </div>
    ))}
    {diff.handlerEvents && diff.handlerEvents.length > 0 && <HandlerDetail events={diff.handlerEvents} />}
  </div>
);

const DiffStep = ({ diff }: { diff: ScreenDiff }) => {
  const [expanded, setExpanded] = useState(false);
  const badges = getBadges(diff);
  const borderColor = getBorderColor(badges);

  const copyAsText = useCallback(() => {
    const lines = [`[${diff.step}] ${diff.key} +${diff.deltaMs}ms`];
    if (diff.focusChanged) lines.push(`  Focus: ${diff.focusBefore.id} → ${diff.focusAfter.id}`);
    if (diff.navChanges?.tabChanged) lines.push(`  Tab: ${diff.navChanges.tabChanged.before} → ${diff.navChanges.tabChanged.after}`);
    if (diff.navChanges?.stackChanged) lines.push(`  Stack: ${diff.navChanges.stackChanged.before} → ${diff.navChanges.stackChanged.after} (${diff.transitionType})`);
    if (diff.cvDiff) lines.push(`  CV: row Δ${diff.cvDiff.focusedRowDelta}, vY Δ${diff.cvDiff.virtualYDelta}`);
    if (diff.renderMutations > 0) lines.push(`  Render: ${diff.renderMutations} mutations, ${diff.renderRebuilds} rebuilds`);
    navigator.clipboard.writeText(lines.join('\n'));
  }, [diff]);

  return (
    <div className={`relative pl-4 pb-1 border-l-2 ${borderColor}`}>
      <button onClick={() => setExpanded(!expanded)} className="w-full text-left pb-1">
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-[10px] font-mono font-semibold text-[var(--vscode-foreground)]">[{diff.step}]</span>
          <span className="text-[10px] font-semibold text-[var(--vscode-foreground)]">{diff.key}</span>
          <span className="text-[9px] text-[var(--vscode-descriptionForeground)]">+{diff.deltaMs}ms</span>
          {badges.map((b) => <Badge key={b} type={b} />)}
          <button onClick={(e) => { e.stopPropagation(); copyAsText(); }} className="ml-auto text-[8px] text-[var(--vscode-descriptionForeground)] hover:text-[var(--vscode-foreground)]" title="Copy as text">
            Copy
          </button>
          <span className="text-[9px] text-[var(--vscode-descriptionForeground)]">{expanded ? '▼' : '▶'}</span>
        </div>
        <div className="flex flex-wrap gap-x-2 mt-0.5 text-[9px]">
          {diff.focusChanged && <span className="text-blue-400">{diff.focusBefore.id} → {diff.focusAfter.id}</span>}
          {diff.transitionType && <span className="text-purple-400 font-semibold">{diff.transitionType.toUpperCase()}</span>}
          {diff.cvDiff && <span className="text-green-400">row Δ{diff.cvDiff.focusedRowDelta} vY Δ{diff.cvDiff.virtualYDelta}</span>}
          {badges.length === 0 && <span className="text-[var(--vscode-descriptionForeground)]">no change</span>}
        </div>
      </button>
      {expanded && <StepDetail diff={diff} />}
    </div>
  );
};

const SummaryDashboard = () => {
  const summary = useScreenRecorderStore((s) => s.summary);
  if (!summary) return null;

  return (
    <div className="p-3 border-b border-[var(--vscode-panel-border)] bg-[var(--vscode-editor-background)] text-[10px] font-mono">
      <div className="font-semibold text-xs text-[var(--vscode-foreground)] mb-1.5">Recording Summary</div>
      <div className="grid grid-cols-3 gap-x-4 gap-y-0.5 text-[var(--vscode-descriptionForeground)]">
        <span>Duration: {(summary.duration / 1000).toFixed(1)}s</span>
        <span>Steps: {summary.stepCount}</span>
        <span>Focus changes: {summary.focusChanges}</span>
        <span>Tab switches: {summary.tabSwitches}</span>
        <span>CV scrolls: {summary.cvScrolls}</span>
        <span>Push/Pop: {summary.pushPops}</span>
        <span>Handlers: {summary.totalHandlerEvents}</span>
        <span>Mutations: {summary.totalRenderMutations === 0 ? '0' : <span className="text-yellow-400">{summary.totalRenderMutations}</span>}</span>
      </div>
      {summary.focusPath.length > 1 && (
        <div className="mt-1.5 text-[9px]">
          <span className="text-[var(--vscode-descriptionForeground)]">Focus: </span>
          <span className="text-blue-400">{summary.focusPath.join(' → ')}</span>
        </div>
      )}
      {summary.screensVisited.length > 0 && (
        <div className="text-[9px]">
          <span className="text-[var(--vscode-descriptionForeground)]">Screens: </span>
          <span className="text-purple-400">{summary.screensVisited.join(', ')}</span>
        </div>
      )}
      {summary.warnings.length > 0 && (
        <div className="mt-1 text-[9px] text-yellow-400">{summary.warnings.join('; ')}</div>
      )}
    </div>
  );
};

const FocusChainBar = () => {
  const summary = useScreenRecorderStore((s) => s.summary);
  if (!summary || summary.focusPath.length < 2) return null;

  return (
    <div className="px-3 py-1.5 border-b border-[var(--vscode-panel-border)] overflow-x-auto">
      <div className="flex items-center gap-1 text-[8px] font-mono whitespace-nowrap">
        {summary.focusPath.map((id, i) => (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && <span className="text-[var(--vscode-descriptionForeground)]">→</span>}
            <span className="px-1 py-0.5 rounded bg-blue-500/10 text-blue-400">{id}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

const ScreenRecorderTimeline = () => {
  const diffs = useScreenRecorderStore((s) => s.diffs);
  const snapshots = useScreenRecorderStore((s) => s.snapshots);
  const config = useScreenRecorderStore((s) => s.config);
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<Set<BadgeType>>(new Set());
  const [onlyChanges, setOnlyChanges] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const firstSnap = snapshots[0];
  const lastSnap = snapshots[snapshots.length - 1];

  const toggleFilter = useCallback((badge: BadgeType) => {
    setActiveFilters((prev) => {
      const next = new Set(prev);
      if (next.has(badge)) {
        next.delete(badge);
      } else {
        next.add(badge);
      }
      return next;
    });
  }, []);

  const filteredDiffs = useMemo(() => {
    return diffs.filter((diff) => {
      if (onlyChanges) {
        const badges = getBadges(diff);
        if (badges.length === 0) return false;
      }
      if (activeFilters.size > 0) {
        const badges = getBadges(diff);
        if (!badges.some((b) => activeFilters.has(b))) return false;
      }
      if (search) {
        const s = search.toLowerCase();
        if (
          !diff.key.toLowerCase().includes(s) &&
          !diff.focusBefore.id.toLowerCase().includes(s) &&
          !diff.focusAfter.id.toLowerCase().includes(s)
        ) return false;
      }
      return true;
    });
  }, [diffs, search, activeFilters, onlyChanges]);

  const handleExport = () => {
    const data = { config, snapshots, diffs, summary: useScreenRecorderStore.getState().summary };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `screen-recording-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
    a.click(); URL.revokeObjectURL(url);
  };

  const handleExportHTML = () => {
    const summary = useScreenRecorderStore.getState().summary;
    const lines = [
      '<html><head><style>body{font-family:monospace;background:#1e1e1e;color:#d4d4d4;padding:20px;font-size:12px}',
      '.step{border-left:3px solid #444;padding:4px 8px;margin:4px 0}.badge{display:inline-block;padding:1px 4px;border-radius:3px;font-size:9px;margin-right:3px}',
      '.focus{background:#1d3557;color:#60a5fa}.nav{background:#2d1b69;color:#a78bfa}.cv{background:#064e3b;color:#34d399}.handler{background:#7f1d1d;color:#f87171}.render{background:#713f12;color:#facc15}',
      '</style></head><body>',
      `<h2>Screen Recording Report</h2>`,
    ];
    if (summary) {
      lines.push(`<p>Duration: ${(summary.duration / 1000).toFixed(1)}s | Steps: ${summary.stepCount} | Focus changes: ${summary.focusChanges}</p>`);
      lines.push(`<p>Focus path: ${summary.focusPath.join(' → ')}</p>`);
      if (summary.warnings.length > 0) lines.push(`<p style="color:#facc15">Warnings: ${summary.warnings.join('; ')}</p>`);
    }
    for (const diff of diffs) {
      const badges = getBadges(diff);
      lines.push(`<div class="step">`);
      lines.push(`<b>[${diff.step}] ${diff.key}</b> +${diff.deltaMs}ms `);
      for (const b of badges) lines.push(`<span class="badge ${b.toLowerCase()}">${b}</span>`);
      if (diff.focusChanged) lines.push(`<br/>Focus: ${diff.focusBefore.id} → ${diff.focusAfter.id}`);
      if (diff.transitionType) lines.push(`<br/>${diff.transitionType.toUpperCase()}`);
      if (diff.cvDiff) lines.push(`<br/>CV: row Δ${diff.cvDiff.focusedRowDelta} vY Δ${diff.cvDiff.virtualYDelta}`);
      if (diff.renderMutations > 0) lines.push(`<br/><span style="color:#facc15">Render: ${diff.renderMutations} mutations</span>`);
      lines.push('</div>');
    }
    lines.push('</body></html>');
    const blob = new Blob([lines.join('\n')], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `screen-recording-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.html`;
    a.click(); URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result as string);
        if (data.snapshots && data.diffs) {
          resetScreenRecording();
          useScreenRecorderStore.setState({ state: 'stopped', snapshots: data.snapshots, diffs: data.diffs, summary: data.summary ?? null, config: data.config ?? useScreenRecorderStore.getState().config });
        }
      } catch { /* ignore */ }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const allBadgeTypes: BadgeType[] = ['FOCUS', 'NAV', 'CV', 'HANDLER', 'RENDER', 'VIEW', 'SG'];

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center justify-between p-2 border-b border-[var(--vscode-panel-border)] gap-1 flex-wrap">
        <span className="text-[10px] font-semibold text-[var(--vscode-foreground)]">
          {snapshots.length} snaps, {diffs.length} steps
          {firstSnap && lastSnap && ` (${((lastSnap.timestamp - firstSnap.timestamp) / 1000).toFixed(1)}s)`}
        </span>
        <div className="flex items-center gap-1">
          <button onClick={handleExport} className="px-1.5 py-0.5 text-[9px] rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)]">JSON</button>
          <button onClick={handleExportHTML} className="px-1.5 py-0.5 text-[9px] rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)]">HTML</button>
          <button onClick={() => fileInputRef.current?.click()} className="px-1.5 py-0.5 text-[9px] rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)]">Import</button>
          <input ref={fileInputRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
          <button onClick={() => { if (diffs.length === 0 || confirm('Discard this recording? Data is not saved unless you Export first.')) resetScreenRecording(); }} className="px-1.5 py-0.5 text-[9px] rounded border border-red-800 text-red-400 hover:bg-red-950/30" title="Discard recording (not saved unless exported)">Discard</button>
        </div>
      </div>

      {/* Persistence warning */}
      <div className="px-3 py-1 text-[9px] text-[var(--vscode-descriptionForeground)] border-b border-[var(--vscode-panel-border)] bg-yellow-950/10">
        Recording is in-memory only. Export to save before closing the panel.
      </div>

      {/* Summary */}
      <SummaryDashboard />

      {/* Focus chain */}
      <FocusChainBar />

      {/* Search + Filters */}
      <div className="px-3 py-1.5 border-b border-[var(--vscode-panel-border)] flex flex-col gap-1">
        <input
          type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search key, view id..."
          className="w-full px-2 py-1 text-[10px] rounded border border-[var(--vscode-input-border)] bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)] outline-none focus:border-[var(--vscode-focusBorder)]"
        />
        <div className="flex items-center gap-1 flex-wrap">
          {allBadgeTypes.map((b) => (
            <button key={b} onClick={() => toggleFilter(b)}
              className={`px-1 py-0.5 text-[8px] rounded font-bold transition-colors ${activeFilters.has(b) ? BADGE_COLORS[b] : 'bg-gray-700 text-gray-400'}`}>
              {b}
            </button>
          ))}
          <label className="flex items-center gap-1 text-[9px] ml-auto cursor-pointer text-[var(--vscode-descriptionForeground)]">
            <input type="checkbox" checked={onlyChanges} onChange={(e) => setOnlyChanges(e.target.checked)} className="accent-[var(--vscode-focusBorder)]" />
            Only changes
          </label>
          <span className="text-[9px] text-[var(--vscode-descriptionForeground)]">{filteredDiffs.length}/{diffs.length}</span>
        </div>
      </div>

      {/* Timeline */}
      <div className="flex-1 overflow-y-auto p-3">
        {filteredDiffs.length === 0 ? (
          <div className="text-xs text-[var(--vscode-descriptionForeground)] text-center py-8">
            {diffs.length === 0 ? 'No events captured.' : 'No steps match filters.'}
          </div>
        ) : (
          filteredDiffs.map((diff) => <DiffStep key={diff.step} diff={diff} />)
        )}
      </div>

      {/* End state */}
      {lastSnap && diffs.length > 0 && (
        <div className="px-3 py-1.5 text-[9px] font-mono border-t border-[var(--vscode-panel-border)] bg-[var(--vscode-editor-background)] text-[var(--vscode-descriptionForeground)]">
          End: focus={lastSnap.focus.id}
          {lastSnap.navigation ? ` | tab=${lastSnap.navigation.selectedTabId} screen=${lastSnap.navigation.activeScreenId} stack=${lastSnap.navigation.stackDepth}` : ''}
          {lastSnap.cv ? ` | CV row=${lastSnap.cv.focusedRowIndex}` : ''}
        </div>
      )}
    </div>
  );
};

export default ScreenRecorderTimeline;
