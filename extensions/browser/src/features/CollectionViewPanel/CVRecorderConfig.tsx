import { useState } from 'react';
import { useCVRecorderStore } from '../../store/cv-recorder-store';
import { startCVRecording } from './CVRecorder';
import { CV_ROW_FIELDS, CV_CELL_FIELDS } from '../../types/store';
import type { CVRecorderPreset, CVRowField, CVCellField } from '../../types/store';

const PRESET_INFO: Record<CVRecorderPreset, { label: string; desc: string }> = {
  quick: { label: 'Quick', desc: 'Translation + visibility + cell count' },
  detailed: { label: 'Detailed', desc: '+ height, animation, focus, horizontal scroll' },
  full: { label: 'Full', desc: 'All row + cell fields (heaviest)' },
  custom: { label: 'Custom', desc: 'Pick exactly what to track' },
};

const CVRecorderConfig = () => {
  const config = useCVRecorderStore((s) => s.config);
  const setConfig = useCVRecorderStore((s) => s.setConfig);
  const applyPreset = useCVRecorderStore((s) => s.applyPreset);
  const setState = useCVRecorderStore((s) => s.setState);
  const [manualInput, setManualInput] = useState(config.manualRowIndices.join(', '));

  const handleStart = () => {
    if (config.rowMode === 'manual') {
      const indices = manualInput.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n) && n >= 0);
      useCVRecorderStore.getState().setConfig({ manualRowIndices: indices });
    }
    startCVRecording();
  };

  const toggleRowField = (field: CVRowField) => {
    const cur = config.rowFields;
    setConfig({ rowFields: cur.includes(field) ? cur.filter((f) => f !== field) : [...cur, field] });
  };

  const toggleCellField = (field: CVCellField) => {
    const cur = config.cellFields;
    setConfig({ cellFields: cur.includes(field) ? cur.filter((f) => f !== field) : [...cur, field] });
  };

  return (
    <div className="flex flex-col gap-2.5 p-3 border border-[var(--vscode-panel-border)] rounded bg-[var(--vscode-editor-background)]">
      <div className="text-xs font-semibold uppercase tracking-wide text-[var(--vscode-descriptionForeground)]">
        CV Recording Configuration
      </div>

      {/* Presets */}
      <div className="grid grid-cols-2 gap-1">
        {(Object.keys(PRESET_INFO) as CVRecorderPreset[]).map((p) => (
          <button
            key={p}
            onClick={() => applyPreset(p)}
            className={`text-left px-2 py-1 rounded border text-[11px] transition-colors ${
              config.preset === p
                ? 'border-blue-500 bg-blue-500/10 text-blue-400'
                : 'border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)]'
            }`}
          >
            <div className="font-semibold">{PRESET_INFO[p].label}</div>
            <div className="text-[var(--vscode-descriptionForeground)]">{PRESET_INFO[p].desc}</div>
          </button>
        ))}
      </div>

      {/* Row mode */}
      <div className="flex flex-col gap-1">
        <label className="text-[11px] text-[var(--vscode-foreground)] font-medium">Row Tracking</label>
        <div className="flex gap-3">
          <label className="flex items-center gap-1 text-[11px] cursor-pointer">
            <input type="radio" name="rowMode" checked={config.rowMode === 'auto'} onChange={() => setConfig({ rowMode: 'auto' })} className="accent-[var(--vscode-focusBorder)]" />
            Auto (focused ±2)
          </label>
          <label className="flex items-center gap-1 text-[11px] cursor-pointer">
            <input type="radio" name="rowMode" checked={config.rowMode === 'manual'} onChange={() => setConfig({ rowMode: 'manual' })} className="accent-[var(--vscode-focusBorder)]" />
            Manual
          </label>
        </div>
        {config.rowMode === 'manual' && (
          <input type="text" value={manualInput} onChange={(e) => setManualInput(e.target.value)} placeholder="0, 1, 2, 3, 4"
            className="px-2 py-1 text-[11px] rounded border border-[var(--vscode-input-border)] bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)] outline-none focus:border-[var(--vscode-focusBorder)]" />
        )}
      </div>

      {/* Row fields */}
      <div className="flex flex-col gap-1">
        <label className="text-[11px] text-[var(--vscode-foreground)] font-medium">Row Fields</label>
        <div className="flex flex-wrap gap-1">
          {CV_ROW_FIELDS.map((f) => (
            <label key={f} className="flex items-center gap-0.5 text-[10px] cursor-pointer">
              <input type="checkbox" checked={config.rowFields.includes(f)} onChange={() => toggleRowField(f)} className="accent-[var(--vscode-focusBorder)]" />
              {f}
            </label>
          ))}
        </div>
      </div>

      {/* Cell tracking */}
      <label className="flex items-center gap-2 text-[11px] cursor-pointer">
        <input type="checkbox" checked={config.watchCells} onChange={(e) => setConfig({ watchCells: e.target.checked })} className="accent-[var(--vscode-focusBorder)]" />
        Track cells
      </label>

      {/* Cell fields */}
      {config.watchCells && (
        <div className="flex flex-col gap-1">
          <label className="text-[11px] text-[var(--vscode-foreground)] font-medium">Cell Fields</label>
          <div className="flex flex-wrap gap-1.5">
            {CV_CELL_FIELDS.map((f) => (
              <label key={f} className="flex items-center gap-0.5 text-[10px] cursor-pointer">
                <input type="checkbox" checked={config.cellFields.includes(f)} onChange={() => toggleCellField(f)} className="accent-[var(--vscode-focusBorder)]" />
                {f}
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Animation frames */}
      <label className="flex items-center gap-2 text-[11px] cursor-pointer">
        <input type="checkbox" checked={config.captureAnimationFrames} onChange={(e) => setConfig({ captureAnimationFrames: e.target.checked })} className="accent-[var(--vscode-focusBorder)]" />
        Capture animation frames (heavier -- polls during settle window)
      </label>

      {/* Settle time */}
      <div className="flex items-center gap-2">
        <label className="text-[11px] whitespace-nowrap">Settle time:</label>
        <input type="number" min={50} max={2000} step={50} value={config.settleTimeMs}
          onChange={(e) => setConfig({ settleTimeMs: Math.max(50, parseInt(e.target.value, 10) || 300) })}
          className="w-16 px-1.5 py-0.5 text-[11px] rounded border border-[var(--vscode-input-border)] bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)] outline-none" />
        <span className="text-[10px] text-[var(--vscode-descriptionForeground)]">ms (wait after key press before capturing)</span>
      </div>

      {/* Actions */}
      <div className="flex gap-2 mt-1">
        <button onClick={handleStart} className="px-3 py-1 text-xs font-medium rounded bg-red-600 text-white hover:bg-red-700 transition-colors">
          Start Recording
        </button>
        <button onClick={() => setState('idle')} className="px-3 py-1 text-xs rounded border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors">
          Cancel
        </button>
      </div>
    </div>
  );
};

export default CVRecorderConfig;
