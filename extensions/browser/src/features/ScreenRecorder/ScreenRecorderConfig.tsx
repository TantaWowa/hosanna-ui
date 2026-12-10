import { useMemo, useState, useCallback } from 'react';
import { useScreenRecorderStore } from '../../store/screen-recorder-store';
import { useHosannaStore } from '../../store/hosanna-store';
import { useFocusManagerStore } from '../../store/focusManger-store';
import { sendMessageToServer } from '../../utils/socketUtils';
import { WebSocketMessageEnum } from '../../types';
import { startScreenRecording } from './ScreenRecorder';
import HosannaWatchTreePicker from './HosannaWatchTreePicker';
import {
  countShortTreeNodes,
  countShortTreeNodesWithHid,
  filterHosannaShortTreeForQuery,
} from './flattenHosannaTreeForWatch';
import type { ScreenRecorderPreset } from '../../types/store';

function mergeHidIntoCommaList(raw: string, hid: string): string {
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.includes(hid)) parts.push(hid);
  return parts.join(', ');
}

function formatFocusedHidTitle(fv: { name: string; id: string; _hid: string } | null): string {
  if (!fv?._hid?.trim()) return 'No focused view from device yet';
  const label = fv.name?.trim() || fv.id?.trim() || fv._hid;
  return `Add ${label} (${fv._hid})`;
}

const PROPERTY_OPTIONS = ['translation', 'visible', 'opacity', 'text', 'viewStatus', 'width', 'height'];

const PRESET_LABELS: Record<ScreenRecorderPreset, string> = {
  focusOnly: 'Focus Only',
  cvDebug: 'CV Debug',
  fullDebug: 'Full Debug',
  custom: 'Custom',
};

const PRESET_DESCRIPTIONS: Record<ScreenRecorderPreset, string> = {
  focusOnly: 'Focus + navigation context (lightest)',
  cvDebug: 'Focus + nav + CollectionView + cells',
  fullDebug: 'Everything: handlers, render trace, @state fields',
  custom: 'Configure manually below',
};

const ScreenRecorderConfig = () => {
  const config = useScreenRecorderStore((s) => s.config);
  const setConfig = useScreenRecorderStore((s) => s.setConfig);
  const applyPreset = useScreenRecorderStore((s) => s.applyPreset);
  const setState = useScreenRecorderStore((s) => s.setState);
  const [hidsInput, setHidsInput] = useState(config.watchViewHids.join(', '));
  const [sgInput, setSgInput] = useState(config.watchSGNodeIds.join(', '));
  const [hidPickFilter, setHidPickFilter] = useState('');

  const hosannaTree = useHosannaStore((s) => s.tree);
  const focusedView = useFocusManagerStore((s) => s.focusedView);

  const pickableHidCount = useMemo(() => countShortTreeNodesWithHid(hosannaTree), [hosannaTree]);
  const filteredTreeForStats = useMemo(
    () => filterHosannaShortTreeForQuery(hosannaTree, hidPickFilter),
    [hosannaTree, hidPickFilter],
  );
  const visibleTreeNodeCount = filteredTreeForStats ? countShortTreeNodes(filteredTreeForStats) : 0;

  const appendWatchHid = useCallback((hid: string) => {
    const t = hid.trim();
    if (!t) return;
    setHidsInput((prev) => mergeHidIntoCommaList(prev, t));
  }, []);

  const refreshHosannaTree = useCallback(() => {
    sendMessageToServer(WebSocketMessageEnum.GetHsViews);
  }, []);

  const appendFocusedDeviceHid = useCallback(() => {
    const hid = focusedView?._hid?.trim();
    if (hid) appendWatchHid(hid);
  }, [focusedView?._hid, appendWatchHid]);

  const handleStart = () => {
    const hids = hidsInput.split(',').map((s) => s.trim()).filter(Boolean);
    const sgIds = sgInput.split(',').map((s) => s.trim()).filter(Boolean);
    setConfig({ watchViewHids: hids, watchSGNodeIds: sgIds });
    startScreenRecording();
  };

  const toggleProperty = (prop: string) => {
    const cur = config.watchProperties;
    setConfig({ watchProperties: cur.includes(prop) ? cur.filter((p) => p !== prop) : [...cur, prop] });
  };

  const inputClass =
    'w-full px-3 py-2 text-sm rounded border border-[var(--vscode-input-border)] bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)] outline-none focus:border-[var(--vscode-focusBorder)]';
  const sectionClass =
    'rounded-lg border border-[var(--vscode-panel-border)] bg-[var(--vscode-sideBar-background)]/40 p-5 space-y-4';
  const sectionTitle = 'text-sm font-semibold text-[var(--vscode-foreground)]';
  const hintClass = 'text-xs text-[var(--vscode-descriptionForeground)] leading-relaxed';

  return (
    <div className="flex flex-col h-full min-h-0 overflow-y-auto">
      <div className="max-w-3xl w-full mx-auto px-6 py-6 space-y-6">
        <header className="space-y-1">
          <h2 className="text-base font-semibold text-[var(--vscode-foreground)]">Recording options</h2>
          <p className={hintClass}>
            Choose a preset or customize. You can refine watch lists after starting from the timeline export.
          </p>
        </header>

        {/* Presets */}
        <section className={sectionClass}>
          <h3 className={sectionTitle}>Quick start</h3>
          <p className={hintClass}>Presets set CollectionView and tracing; you can still edit fields below.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(Object.keys(PRESET_LABELS) as ScreenRecorderPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`text-left rounded-md border px-4 py-3 transition-colors ${
                  config.preset === preset
                    ? 'border-blue-500 bg-blue-500/15 ring-1 ring-blue-500/30'
                    : 'border-[var(--vscode-input-border)] hover:bg-[var(--vscode-list-hoverBackground)]'
                }`}
              >
                <div className="text-sm font-semibold text-[var(--vscode-foreground)]">{PRESET_LABELS[preset]}</div>
                <div className="mt-1 text-xs text-[var(--vscode-descriptionForeground)] leading-snug">{PRESET_DESCRIPTIONS[preset]}</div>
              </button>
            ))}
          </div>
        </section>

        {/* Always captured */}
        <section className={`${sectionClass} border-[var(--vscode-panel-border)] bg-blue-950/10`}>
          <h3 className={sectionTitle}>Always included in each snapshot</h3>
          <ul className={`${hintClass} list-disc pl-5 space-y-1.5`}>
            <li>Focused view (name, id, _hid)</li>
            <li>Navigation context: tab, active screen, stack depth, dialog</li>
            <li>Optional CollectionView slice and watched view/SG fields depending on options below</li>
          </ul>
          <p className={hintClass}>
            Handler and render tracing need device-side <code className="text-[var(--vscode-foreground)]">watch_hids</code>. Leave the watch list empty to auto-collect focused _hids as you move; add explicit HIDs for screen-level key handlers.
          </p>
        </section>

        {/* CV + Tracing */}
        <section className={sectionClass}>
          <h3 className={sectionTitle}>CollectionView</h3>
          <div className="flex flex-wrap gap-6">
            {(['auto', 'off', 'always'] as const).map((mode) => (
              <label key={mode} className="flex items-center gap-2 text-sm cursor-pointer text-[var(--vscode-foreground)]">
                <input
                  type="radio"
                  name="cvMode"
                  checked={config.cvMode === mode}
                  onChange={() => setConfig({ cvMode: mode })}
                  className="accent-[var(--vscode-focusBorder)] w-4 h-4"
                />
                {mode === 'auto' ? 'Auto' : mode === 'off' ? 'Off' : 'Always'}
              </label>
            ))}
          </div>

          <div className="border-t border-[var(--vscode-panel-border)] pt-4 space-y-3">
            <h4 className="text-sm font-medium text-[var(--vscode-foreground)]">Tracing</h4>
            <label className="flex items-start gap-3 text-sm cursor-pointer text-[var(--vscode-foreground)]">
              <input
                type="checkbox"
                checked={config.enableHandlerTracing}
                onChange={(e) => setConfig({ enableHandlerTracing: e.target.checked })}
                className="accent-[var(--vscode-focusBorder)] mt-0.5 w-4 h-4 shrink-0"
              />
              <span>
                <span className="font-medium">Handler tracing</span>
                <span className="block text-xs text-[var(--vscode-descriptionForeground)] mt-0.5">onKeyEvent, onFocus, onBlur, … (requires watch _hids on device)</span>
              </span>
            </label>
            <label className="flex items-start gap-3 text-sm cursor-pointer text-[var(--vscode-foreground)]">
              <input
                type="checkbox"
                checked={config.enableRenderTracing}
                onChange={(e) => setConfig({ enableRenderTracing: e.target.checked })}
                className="accent-[var(--vscode-focusBorder)] mt-0.5 w-4 h-4 shrink-0"
              />
              <span>
                <span className="font-medium">Render tracing</span>
                <span className="block text-xs text-[var(--vscode-descriptionForeground)] mt-0.5">@state mutations and rebuilds</span>
              </span>
            </label>
            <label className="flex items-start gap-3 text-sm cursor-pointer text-[var(--vscode-foreground)]">
              <input
                type="checkbox"
                checked={config.includeStateFields}
                onChange={(e) => setConfig({ includeStateFields: e.target.checked })}
                className="accent-[var(--vscode-focusBorder)] mt-0.5 w-4 h-4 shrink-0"
              />
              <span>
                <span className="font-medium">Include @state / @layoutState</span>
                <span className="block text-xs text-[var(--vscode-descriptionForeground)] mt-0.5">When fetching watched views</span>
              </span>
            </label>
          </div>
        </section>

        {/* Watch views */}
        <section className={sectionClass}>
          <div>
            <h3 className={sectionTitle}>Watch views (by _hid)</h3>
            <p className={`${hintClass} mt-1`}>
              Comma-separated list. Use the tree to see hierarchy (screen → control). Mix HIDs from different screens if needed.
            </p>
          </div>
          <input type="text" value={hidsInput} onChange={(e) => setHidsInput(e.target.value)} placeholder="e.g. 506, 452 — or pick from tree below" className={inputClass} />

          <div className="rounded-md border border-[var(--vscode-panel-border)] bg-[var(--vscode-editor-background)] p-4 space-y-3">
            <p className={hintClass}>
              Same Hosanna tree as the Hosanna tab. Breadcrumb lines show where each view lives. Click a row to append its _hid.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={refreshHosannaTree}
                className="px-3 py-1.5 text-sm rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors"
              >
                Refresh tree from device
              </button>
              <button
                type="button"
                onClick={appendFocusedDeviceHid}
                disabled={!focusedView?._hid}
                title={formatFocusedHidTitle(focusedView)}
                className="px-3 py-1.5 text-sm rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Add currently focused _hid
              </button>
            </div>
            <input
              type="search"
              value={hidPickFilter}
              onChange={(e) => setHidPickFilter(e.target.value)}
              placeholder="Filter by label, id, or _hid"
              className={inputClass}
            />
            <p className="text-xs text-[var(--vscode-descriptionForeground)]">
              {hosannaTree
                ? `${pickableHidCount} view(s) with _hid · ${visibleTreeNodeCount} node(s) shown${hidPickFilter.trim() ? ' (filter active)' : ''}`
                : 'No tree loaded yet — connect the device and click Refresh tree from device.'}
            </p>
            {hosannaTree ? <HosannaWatchTreePicker tree={hosannaTree} filterQuery={hidPickFilter} onPickHid={appendWatchHid} /> : null}
          </div>

          <div>
            <span className="text-xs font-medium text-[var(--vscode-foreground)]">Properties to diff on watched views</span>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
              {PROPERTY_OPTIONS.map((prop) => (
                <label key={prop} className="flex items-center gap-2 text-sm cursor-pointer text-[var(--vscode-foreground)]">
                  <input
                    type="checkbox"
                    checked={config.watchProperties.includes(prop)}
                    onChange={() => toggleProperty(prop)}
                    className="accent-[var(--vscode-focusBorder)] w-4 h-4"
                  />
                  {prop}
                </label>
              ))}
            </div>
          </div>
        </section>

        {/* SG */}
        <section className={sectionClass}>
          <h3 className={sectionTitle}>Watch SceneGraph nodes (optional)</h3>
          <p className={hintClass}>Comma-separated SG node ids for extra snapshots fields.</p>
          <input type="text" value={sgInput} onChange={(e) => setSgInput(e.target.value)} placeholder="_sg_1234, _sg_5678" className={inputClass} />
        </section>

        {/* Timing */}
        <section className={sectionClass}>
          <h3 className={sectionTitle}>Timing</h3>
          <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--vscode-foreground)]">
            <label className="flex items-center gap-2">
              <span className="text-[var(--vscode-descriptionForeground)]">Settle delay</span>
              <input
                type="number"
                min={50}
                max={2000}
                step={50}
                value={config.settleTimeMs}
                onChange={(e) => setConfig({ settleTimeMs: Math.max(50, parseInt(e.target.value, 10) || 300) })}
                className="w-24 px-3 py-2 rounded border border-[var(--vscode-input-border)] bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)] outline-none focus:border-[var(--vscode-focusBorder)]"
              />
              <span className="text-[var(--vscode-descriptionForeground)]">ms after key before snapshot</span>
            </label>
          </div>
          <div className="flex flex-wrap gap-6 items-center">
            <span className="text-sm text-[var(--vscode-descriptionForeground)]">Trigger:</span>
            <label className="flex items-center gap-2 text-sm cursor-pointer text-[var(--vscode-foreground)]">
              <input type="radio" name="trigger" checked={config.triggerMode === 'keyEvent'} onChange={() => setConfig({ triggerMode: 'keyEvent' })} className="accent-[var(--vscode-focusBorder)] w-4 h-4" />
              Key events
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer text-[var(--vscode-foreground)]">
              <input type="radio" name="trigger" checked={config.triggerMode === 'polling'} onChange={() => setConfig({ triggerMode: 'polling' })} className="accent-[var(--vscode-focusBorder)] w-4 h-4" />
              Polling
            </label>
            {config.triggerMode === 'polling' && (
              <label className="flex items-center gap-2 text-sm">
                <span className="text-[var(--vscode-descriptionForeground)]">Every</span>
                <input
                  type="number"
                  min={200}
                  max={5000}
                  step={100}
                  value={config.pollingIntervalMs}
                  onChange={(e) => setConfig({ pollingIntervalMs: Math.max(200, parseInt(e.target.value, 10) || 1000) })}
                  className="w-24 px-3 py-2 rounded border border-[var(--vscode-input-border)] bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)] outline-none"
                />
                <span className="text-[var(--vscode-descriptionForeground)]">ms</span>
              </label>
            )}
          </div>
        </section>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--vscode-panel-border)]">
          <button
            type="button"
            onClick={handleStart}
            className="px-5 py-2.5 text-sm font-semibold rounded-md bg-red-600 text-white hover:bg-red-700 transition-colors shadow-sm"
          >
            Start recording
          </button>
          <button
            type="button"
            onClick={() => setState('idle')}
            className="px-5 py-2.5 text-sm rounded-md border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

export default ScreenRecorderConfig;
