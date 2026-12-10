import { useState, type FC } from 'react';
import { cn } from '../../utils';

type RegistryValueEditorProps = {
  value: unknown;
  field: string;
  onChange: (field: string, value: unknown) => void;
};

const RegistryValueEditor: FC<RegistryValueEditorProps> = ({ value, field, onChange }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState('');
  const [isHovered, setIsHovered] = useState(false);

  const handleStartEdit = () => {
    if (typeof value === 'string') {
      setEditValue(value);
    } else {
      setEditValue(JSON.stringify(value, null, 2));
    }
    setIsEditing(true);
  };

  const [jsonError, setJsonError] = useState<string | null>(null);

  const handleSave = () => {
    const trimmedValue = editValue.trim();

    if (!trimmedValue) {
      setJsonError('Value cannot be empty');
      return;
    }

    try {
      const parsed = JSON.parse(editValue);
      onChange(field, parsed);
      setIsEditing(false);
      setJsonError(null);
    } catch {
      if (typeof value === 'string') {
        let cleanText = editValue;
        if (cleanText.startsWith('"') && cleanText.endsWith('"')) {
          cleanText = cleanText.slice(1, -1);
        }
        onChange(field, cleanText);
        setIsEditing(false);
        setJsonError(null);
      } else {
        setJsonError('Invalid JSON: SyntaxError: JSON format or plain text for string values');
      }
    }
  };

  const handleCancel = () => {
    setIsEditing(false);
    setEditValue('');
    setJsonError(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      handleSave();
    } else if (e.key === 'Enter' && !e.shiftKey) {
      // Simple Enter to save (but allow Shift+Enter for new lines)
      e.preventDefault();
      handleSave();
    } else if (e.key === 'Escape') {
      handleCancel();
    }
  };

  const formatDisplayValue = (val: unknown): string => {
    return JSON.stringify(val, null, 2);
  };

  if (isEditing) {
    return (
      <div className="space-y-2">
        <textarea
          value={editValue}
          onChange={(e) => {
            setEditValue(e.target.value);
            setJsonError(null); // Clear error on change
          }}
          onKeyDown={handleKeyDown}
          className={cn(
            "w-full bg-gray-800 text-gray-100 font-mono text-sm p-4 rounded-lg border-2 resize-none min-h-[120px]",
            jsonError
              ? "border-red-500 focus:border-red-400"
              : "border-cyan-500 focus:border-cyan-400",
            "focus:outline-none placeholder-gray-500"
          )}
          style={{ minWidth: '500px' }}
          placeholder="Enter value..."
          autoFocus
          spellCheck={false}
        />
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={handleSave}
            disabled={!!jsonError}
            className={cn(
              "flex items-center gap-1 px-3 py-1.5 rounded-md transition-colors duration-200 font-medium",
              jsonError
                ? "bg-gray-600 text-gray-400 cursor-not-allowed"
                : "bg-cyan-600 hover:bg-cyan-500 text-white"
            )}
          >
            <span>✓</span>
            {jsonError ? 'Fix JSON to save' : 'Save (Enter)'}
          </button>
          <button
            onClick={handleCancel}
            className="flex items-center gap-1 px-3 py-1.5 bg-gray-600 hover:bg-gray-500 text-gray-200 rounded-md transition-colors duration-200"
          >
            <span>✕</span>
            Cancel (Esc)
          </button>
        
        </div>
        {jsonError && (
          <div className="text-red-400 text-xs bg-red-900/20 border border-red-500/30 rounded px-2 py-1">
            {jsonError}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative group cursor-pointer transition-all duration-200",
        "bg-gray-700/50 hover:bg-gray-700 rounded-lg p-3 border border-transparent",
        isHovered && "border-cyan-500/30 bg-gray-700"
      )}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={handleStartEdit}
    >
      <pre className="text-gray-100 font-mono text-sm whitespace-pre-wrap break-all">
        {formatDisplayValue(value)}
      </pre>

      {/* Action hint */}
      <div className={cn(
        "absolute bottom-1 right-2 text-xs font-medium transition-colors duration-200",
        "text-gray-500 group-hover:text-gray-400"
      )}>
        Click to edit
      </div>
    </div>
  );
};

export default RegistryValueEditor;
