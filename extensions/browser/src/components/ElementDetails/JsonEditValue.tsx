import { useState, useRef, useEffect, type FC } from 'react';

type JsonEditValueProps = {
  value: unknown;
  field: string;
  onChange: (field: string, value: unknown) => void;
  displayText: string;
  className?: string;
};

/**
 * Renders a compact display that switches to JSON edit mode on double-click.
 * Used for objects (including empty {}), arrays of primitives, and empty arrays.
 */
const JsonEditValue: FC<JsonEditValueProps> = ({
  value,
  field,
  onChange,
  displayText,
  className = 'text-blue-400 underline cursor-pointer hover:text-blue-500',
}) => {
  const safeStringify = (v: unknown) => {
    try {
      return JSON.stringify(v, null, 2);
    } catch {
      return '{}';
    }
  };
  const [isEditing, setIsEditing] = useState(false);
  const [jsonText, setJsonText] = useState(() => safeStringify(value));
  const [parseError, setParseError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  const handleDoubleClick = () => {
    setJsonText(safeStringify(value));
    setParseError(null);
    setIsEditing(true);
  };

  const tryParseJson = (text: string): unknown => {
    const trimmed = text.trim();
    try {
      return JSON.parse(trimmed);
    } catch {
      // Fallback: treat unquoted bare words as string literals (e.g. "control", "play")
      if (trimmed.length === 0) return '';
      if (!/^[{["'\d-]|^(true|false|null)$/i.test(trimmed)) return trimmed;
      throw new Error('Invalid JSON');
    }
  };

  const handleCommit = () => {
    try {
      const parsed = tryParseJson(jsonText);
      onChange(field, parsed);
      setParseError(null);
      setIsEditing(false);
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Invalid JSON');
    }
  };

  const handleCancel = () => {
    setJsonText(safeStringify(value));
    setParseError(null);
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <div className="flex flex-col gap-1 w-full">
        <textarea
          ref={textareaRef}
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          aria-label={`Edit ${field} as JSON`}
          title="Edit as JSON. Bare words (e.g. control, play) = string. Enter to save, Escape to cancel."
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              handleCancel();
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleCommit();
            }
          }}
          onBlur={handleCommit}
          className="w-full min-h-[80px] p-2 text-sm font-mono text-gray-100 bg-gray-700 border border-gray-500 rounded focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-none resize-y"
          spellCheck={false}
        />
        {parseError && (
          <span className="text-red-400 text-xs">{parseError}</span>
        )}
      </div>
    );
  }

  return (
    <span
      role="button"
      tabIndex={0}
      className={className}
      onDoubleClick={handleDoubleClick}
      onKeyDown={(e) => e.key === 'Enter' && handleDoubleClick()}
      title="Double-click to edit as JSON"
    >
      {displayText}
    </span>
  );
};

export default JsonEditValue;
