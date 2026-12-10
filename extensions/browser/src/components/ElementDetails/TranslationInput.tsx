import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import NumberInputComponent from './NumberInputComponent';
import {
  ApplyIconButton,
  ManualToggleIconButton,
  ResetIconButton,
} from '../shared/PropertyValueIconButtons';

export const TRANSLATION_RESET_2: readonly [number, number] = [0, 0];
export const TRANSLATION_RESET_3: readonly [number, number, number] = [0, 0, 0];

type TranslationInputProps = {
  value: number[];
  field: string;
  onChange: (field: string, value: unknown) => void;
};

const TranslationInput: FC<TranslationInputProps> = ({ value, field, onChange }) => {
  const x = Number(value[0]) || 0;
  const y = Number(value[1]) || 0;
  const z = value.length >= 3 ? Number(value[2]) || 0 : null;

  const dragStartRef = useRef<{ x: number; y: number; values: [number, number, number | null] } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualText, setManualText] = useState('');

  const updateTranslation = useCallback(
    (newX: number, newY: number, newZ: number | null) => {
      if (newZ !== null) {
        onChange(field, [newX, newY, newZ]);
      } else {
        onChange(field, [newX, newY]);
      }
    },
    [field, onChange]
  );

  const handleXChange = useCallback(
    (_: string, v: number) => updateTranslation(v, y, z),
    [y, z, updateTranslation]
  );

  const handleYChange = useCallback(
    (_: string, v: number) => updateTranslation(x, v, z),
    [x, z, updateTranslation]
  );

  const handleDragHandleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        values: [x, y, z],
      };
      setIsDragging(true);
    },
    [x, y, z]
  );

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: MouseEvent) => {
      const start = dragStartRef.current;
      if (!start) return;
      const deltaX = e.clientX - start.x;
      const deltaY = e.clientY - start.y;
      const [sx, sy, sz] = start.values;
      const newX = sx + deltaX;
      const newY = sy + deltaY;
      const newZ = sz !== null ? sz : null;
      updateTranslation(newX, newY, newZ);
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        values: [newX, newY, newZ],
      };
    };

    const handleUp = () => {
      dragStartRef.current = null;
      setIsDragging(false);
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleUp);
    };

    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleUp);
    return () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleUp);
    };
  }, [isDragging, updateTranslation]);

  const applyManual = useCallback(() => {
    const parts = manualText.split(',').map((s) => Number(String(s).trim()));
    const need = z !== null ? 3 : 2;
    if (parts.length < need || parts.some((n) => !Number.isFinite(n))) {
      return;
    }
    if (need === 3) {
      onChange(field, [parts[0], parts[1], parts[2]]);
    } else {
      onChange(field, [parts[0], parts[1]]);
    }
  }, [field, manualText, onChange, z]);

  const toggleManual = useCallback(() => {
    setManualOpen((prev) => {
      const opening = !prev;
      if (opening) {
        setManualText(z !== null ? `${x},${y},${z}` : `${x},${y}`);
      }
      return opening;
    });
  }, [x, y, z]);

  const resetTranslation = useCallback(() => {
    if (z !== null) {
      onChange(field, [...TRANSLATION_RESET_3]);
    } else {
      onChange(field, [...TRANSLATION_RESET_2]);
    }
  }, [field, onChange, z]);

  return (
    <div className="flex flex-col gap-1 w-full min-w-0">
      <div className="flex w-full min-w-0 items-center gap-1">
        <div className="flex items-center gap-1 flex-wrap min-w-0 flex-1">
          <div className="flex items-center gap-0.5 shrink-0">
            <span className="text-gray-500 text-xs shrink-0 w-4">x</span>
            <div className="w-[7ch] min-w-0">
              <NumberInputComponent
                value={x}
                onChange={handleXChange}
                field={`${field}.x`}
                dragSensitivity={1}
              />
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <span className="text-gray-500 text-xs shrink-0 w-4">y</span>
            <div className="w-[7ch] min-w-0">
              <NumberInputComponent
                value={y}
                onChange={handleYChange}
                field={`${field}.y`}
                dragSensitivity={1}
              />
            </div>
          </div>
          {z !== null && (
            <div className="flex items-center gap-0.5 shrink-0">
              <span className="text-gray-500 text-xs shrink-0 w-4">z</span>
              <div className="w-[7ch] min-w-0">
                <NumberInputComponent
                  value={z}
                  onChange={(_, v) => updateTranslation(x, y, v)}
                  field={`${field}.z`}
                  dragSensitivity={1}
                />
              </div>
            </div>
          )}
          <button
            type="button"
            onMouseDown={handleDragHandleMouseDown}
            className="shrink-0 p-1 rounded-md border border-gray-600 bg-gray-700/90 text-gray-400 hover:text-cyan-400 hover:bg-gray-600 hover:border-gray-500 transition-colors cursor-grab active:cursor-grabbing select-none touch-none"
            title="Click and drag to adjust x, y"
            aria-label="Drag to adjust translation"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-4 h-4"
            >
              <path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20" />
            </svg>
          </button>
        </div>
        <div className="flex items-center gap-0.5 shrink-0 ml-auto">
          <ResetIconButton
            onClick={resetTranslation}
            title={z !== null ? 'Set to [0, 0, 0]' : 'Set to [0, 0]'}
          />
          <ManualToggleIconButton
            open={manualOpen}
            onClick={toggleManual}
            titleWhenClosed={`Edit as comma-separated x, y${z !== null ? ', z' : ''}`}
            titleWhenOpen="Close manual entry"
          />
        </div>
      </div>
      {manualOpen && (
        <div className="flex w-full min-w-0 items-center gap-1">
          <span className="text-gray-500 text-xs shrink-0">{z !== null ? 'x,y,z' : 'x,y'}</span>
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
            placeholder={z !== null ? '0, 0, 0' : '0, 0'}
            aria-label="Translation as comma-separated numbers"
          />
          <ApplyIconButton onClick={applyManual} />
        </div>
      )}
    </div>
  );
};

export default TranslationInput;
