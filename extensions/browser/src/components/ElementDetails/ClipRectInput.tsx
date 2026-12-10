import { useCallback, useState, type FC } from 'react';
import NumberInputComponent from './NumberInputComponent';
import {
  ApplyIconButton,
  ManualToggleIconButton,
  ResetIconButton,
} from '../shared/PropertyValueIconButtons';

/** Effectively "no clip" in JS; matches max-integer style reset the runtime accepts over the wire. */
export const CLIP_RECT_RESET: readonly [number, number, number, number] = [
  0,
  0,
  Number.MAX_SAFE_INTEGER,
  Number.MAX_SAFE_INTEGER,
];

/** Normalize clip rect from array [x,y,w,h] or object {x,y,width,height} to {x,y,w,h} */
function toXYWH(value: unknown): { x: number; y: number; w: number; h: number } {
  if (Array.isArray(value) && value.length >= 4) {
    return {
      x: Number(value[0]) || 0,
      y: Number(value[1]) || 0,
      w: Number(value[2]) || 0,
      h: Number(value[3]) || 0,
    };
  }
  if (typeof value === 'object' && value !== null) {
    const o = value as Record<string, unknown>;
    const w = (o.w ?? o.width) as number;
    const h = (o.h ?? o.height) as number;
    return {
      x: Number(o.x) || 0,
      y: Number(o.y) || 0,
      w: Number(w) || 0,
      h: Number(h) || 0,
    };
  }
  return { x: 0, y: 0, w: 0, h: 0 };
}

function isArrayFormat(value: unknown): boolean {
  return Array.isArray(value) && value.length >= 4;
}

type ClipRectInputProps = {
  value: unknown;
  field: string;
  onChange: (field: string, value: unknown) => void;
};

const ClipRectInput: FC<ClipRectInputProps> = ({ value, field, onChange }) => {
  const { x, y, w, h } = toXYWH(value);
  const outputArray = isArrayFormat(value);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualText, setManualText] = useState('');

  const update = useCallback(
    (newX: number, newY: number, newW: number, newH: number) => {
      if (outputArray) {
        onChange(field, [newX, newY, newW, newH]);
      } else {
        onChange(field, { x: newX, y: newY, width: newW, height: newH });
      }
    },
    [field, onChange, outputArray]
  );

  const applyManual = useCallback(() => {
    const parts = manualText.split(',').map((s) => Number(String(s).trim()));
    if (parts.length < 4 || parts.some((n) => !Number.isFinite(n))) {
      return;
    }
    update(parts[0], parts[1], parts[2], parts[3]);
  }, [manualText, update]);

  const openManual = useCallback(() => {
    setManualOpen((prev) => {
      const next = !prev;
      if (next) {
        setManualText(`${x},${y},${w},${h}`);
      }
      return next;
    });
  }, [x, y, w, h]);

  const reset = useCallback(() => {
    update(CLIP_RECT_RESET[0], CLIP_RECT_RESET[1], CLIP_RECT_RESET[2], CLIP_RECT_RESET[3]);
  }, [update]);

  return (
    <div className="flex flex-col gap-1 w-full min-w-0">
      <div className="flex w-full min-w-0 items-center gap-1">
        <div className="flex items-center gap-1 flex-wrap min-w-0 flex-1">
          <div className="flex items-center gap-0.5 shrink-0">
            <span className="text-gray-400 text-xs font-medium shrink-0 w-4">x</span>
            <div className="w-[7ch] min-w-0">
              <NumberInputComponent
                value={x}
                onChange={(_, v) => update(v, y, w, h)}
                field={`${field}.x`}
                dragSensitivity={1}
              />
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <span className="text-gray-400 text-xs font-medium shrink-0 w-4">y</span>
            <div className="w-[7ch] min-w-0">
              <NumberInputComponent
                value={y}
                onChange={(_, v) => update(x, v, w, h)}
                field={`${field}.y`}
                dragSensitivity={1}
              />
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <span className="text-gray-400 text-xs font-medium shrink-0 w-4">w</span>
            <div className="w-[7ch] min-w-0">
              <NumberInputComponent
                value={w}
                onChange={(_, v) => update(x, y, v, h)}
                field={`${field}.w`}
                dragSensitivity={1}
              />
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <span className="text-gray-400 text-xs font-medium shrink-0 w-4">h</span>
            <div className="w-[7ch] min-w-0">
              <NumberInputComponent
                value={h}
                onChange={(_, v) => update(x, y, w, v)}
                field={`${field}.h`}
                dragSensitivity={1}
              />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0 ml-auto">
          <ResetIconButton
            onClick={reset}
            title="Set to [0, 0, MAX_SAFE_INTEGER, MAX_SAFE_INTEGER] (effectively no clipping)"
          />
          <ManualToggleIconButton
            open={manualOpen}
            onClick={openManual}
            titleWhenClosed="Edit as comma-separated x, y, w, h"
            titleWhenOpen="Close manual entry"
          />
        </div>
      </div>
      {manualOpen && (
        <div className="flex w-full min-w-0 items-center gap-1">
          <span className="text-gray-500 text-xs shrink-0">x,y,w,h</span>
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
            placeholder="0, 0, 1920, 1080"
            aria-label="Clipping rect as four comma-separated numbers"
          />
          <ApplyIconButton onClick={applyManual} />
        </div>
      )}
    </div>
  );
};

export default ClipRectInput;
