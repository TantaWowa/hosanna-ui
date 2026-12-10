import { useCallback, useState, type FC } from 'react';
import NumberInputComponent from './NumberInputComponent';
import {
  ApplyIconButton,
  ManualToggleIconButton,
  ResetIconButton,
} from '../shared/PropertyValueIconButtons';

export const SCALE_RESET: readonly [number, number] = [1, 1];
export const SCALE_ROTATE_CENTER_RESET: readonly [number, number] = [0, 0];

type NumericArrayInputProps = {
  value: number[];
  field: string;
  onChange: (field: string, value: unknown) => void;
  /** Short labels for each component (length 2–4). */
  labels: readonly string[];
  /** Default values applied by Reset (same length as labels). */
  reset: readonly number[];
  /** Hint for the manual comma-separated row, e.g. `1, 1`. */
  manualHint: string;
  /** Optional per-index drag sensitivity for NumberInputComponent. */
  dragSensitivity?: number;
  step?: number;
};

const NumericArrayInput: FC<NumericArrayInputProps> = ({
  value,
  field,
  onChange,
  labels,
  reset: resetValues,
  manualHint,
  dragSensitivity,
  step,
}) => {
  const n = labels.length;
  const [manualOpen, setManualOpen] = useState(false);
  const [manualText, setManualText] = useState('');

  const coerced = useCallback(
    (i: number) => {
      const v = value[i];
      return typeof v === 'number' && Number.isFinite(v) ? v : Number(resetValues[i]) || 0;
    },
    [value, resetValues]
  );

  const nums = Array.from({ length: n }, (_, i) => coerced(i));

  const updateAt = useCallback(
    (index: number, newVal: number) => {
      const next = Array.from({ length: n }, (_, i) => {
        if (i === index) return newVal;
        return coerced(i);
      });
      onChange(field, next);
    },
    [coerced, field, n, onChange]
  );

  const applyManual = useCallback(() => {
    const parts = manualText.split(',').map((s) => Number(String(s).trim()));
    if (parts.length < n || parts.some((x) => !Number.isFinite(x))) {
      return;
    }
    onChange(field, parts.slice(0, n));
  }, [field, manualText, n, onChange]);

  const toggleManual = useCallback(() => {
    setManualOpen((prev) => {
      const opening = !prev;
      if (opening) {
        setManualText(Array.from({ length: n }, (_, i) => coerced(i)).join(','));
      }
      return opening;
    });
  }, [coerced, n]);

  const doReset = useCallback(() => {
    onChange(field, [...resetValues]);
  }, [field, onChange, resetValues]);

  return (
    <div className="flex flex-col gap-1 w-full min-w-0">
      <div className="flex w-full min-w-0 items-center gap-1">
        <div className="flex items-center gap-1 flex-wrap min-w-0 flex-1">
          {labels.map((label, i) => (
            <div key={`${field}-${label}-${i}`} className="flex items-center gap-0.5 shrink-0">
              <span className="text-gray-400 text-xs font-medium shrink-0 w-4">{label}</span>
              <div className="w-[7ch] min-w-0">
                <NumberInputComponent
                  value={nums[i]}
                  onChange={(_, v) => updateAt(i, v)}
                  field={`${field}.${label}`}
                  dragSensitivity={dragSensitivity}
                  step={step}
                />
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-0.5 shrink-0 ml-auto">
          <ResetIconButton onClick={doReset} title={`Set to [${resetValues.join(', ')}]`} />
          <ManualToggleIconButton
            open={manualOpen}
            onClick={toggleManual}
            titleWhenClosed="Edit as comma-separated values"
            titleWhenOpen="Close manual entry"
          />
        </div>
      </div>
      {manualOpen && (
        <div className="flex w-full min-w-0 items-center gap-1">
          <span className="text-gray-500 text-xs shrink-0">{manualHint}</span>
          <input
            type="text"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyManual();
              }
            }}
            className="min-w-0 flex-1 px-1 py-0.5 text-xs font-mono bg-gray-700 border border-gray-500 rounded text-gray-100"
            placeholder={manualHint}
            aria-label={`${field} as comma-separated numbers`}
          />
          <ApplyIconButton onClick={applyManual} />
        </div>
      )}
    </div>
  );
};

export default NumericArrayInput;
