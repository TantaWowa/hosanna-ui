import { useState, useEffect, type FC } from 'react';
import Modal from '../shared/Modal';

type RegistryAddModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onAddItem: (key: string, value: unknown) => void;
};

const RegistryAddModal: FC<RegistryAddModalProps> = ({
  isOpen,
  onClose,
  onAddItem,
}) => {
  const [singleKey, setSingleKey] = useState('');
  const [singleValue, setSingleValue] = useState('');
  const [jsonObject, setJsonObject] = useState('');
  const [activeTab, setActiveTab] = useState<'single' | 'import'>('single');
  const [modalMessage, setModalMessage] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSingleKey('');
      setSingleValue('');
      setJsonObject('');
      setActiveTab('single');
      setModalMessage(null);
    }
  }, [isOpen]);

  const parseSingleValue = (valueStr: string): unknown => {
    const trimmed = valueStr.trim();

    // Handle empty string
    if (!trimmed) {
      return '';
    }

    // If it starts and ends with quotes, remove them and treat as string
    if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length > 1) {
      return trimmed.slice(1, -1);
    }

    // Check if it contains commas (indicating multiple values)
    if (trimmed.includes(',')) {
      // Split by comma and create an array of trimmed strings
      const items = trimmed.split(',').map(item => item.trim()).filter(item => item.length > 0);
      if (items.length > 1) {
        return items;
      }
      // If only one item after splitting, treat as single string
      return items[0] || '';
    }

    // Try to parse as JSON first (for arrays, objects, numbers, booleans)
    try {
      return JSON.parse(trimmed);
    } catch {
      // If JSON parsing fails, treat as string
      return trimmed;
    }
  };

  const parseBulkJson = (jsonStr: string): Record<string, unknown> => {
    const trimmed = jsonStr.trim();

    if (!trimmed) {
      throw new Error('Input cannot be empty. Please enter a JSON object or key-value pairs.');
    }

    let jsonToParse = trimmed;

    // If it looks like a single key-value pair without braces, wrap it in an object
    if (!trimmed.startsWith('{') && !trimmed.endsWith('}') && trimmed.includes(':')) {
      jsonToParse = `{${trimmed}}`;
    }
    // If it's just text without any JSON structure, show a helpful error
    else if (!trimmed.startsWith('{') && !trimmed.includes(':')) {
      throw new Error('Invalid format. Please enter either:\n• A JSON object: {"key": "value"}\n• A key-value pair: "key": "value"');
    }

    try {
      const parsed = JSON.parse(jsonToParse);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('Must be a JSON object with key-value pairs');
      }
      return parsed as Record<string, unknown>;
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error(`Invalid JSON format. Expected format: {"key": "value"} or just "key": "value"`);
      }
      if (error instanceof Error) {
        throw error;
      }
      throw new Error('Invalid JSON format');
    }
  };

  const handleAdd = () => {
    try {
      if (activeTab === 'single') {
        // Handle single key-value pair
        const trimmedKey = singleKey.trim();

        if (!trimmedKey) {
          setModalMessage({ type: 'error', text: 'Key cannot be empty' });
          return;
        }

        // Validate key format (should contain dots for sections)
        if (!trimmedKey.includes('.')) {
          setModalMessage({ type: 'error', text: 'Key must be in format: section.key (e.g., app.setting)' });
          return;
        }

        const parsedValue = parseSingleValue(singleValue);
        onAddItem(trimmedKey, parsedValue);
        setModalMessage({ type: 'success', text: 'Registry item added successfully' });

      } else {
        // Handle JSON import
        const parsedObject = parseBulkJson(jsonObject);

        // Add each key-value pair
        Object.entries(parsedObject).forEach(([key, value], index) => {
          setTimeout(() => {
            onAddItem(key, value);
          }, index * 100); // Small delay between additions
        });

        const itemCount = Object.keys(parsedObject).length;
        setModalMessage({
          type: 'success',
          text: `${itemCount} registry item${itemCount > 1 ? 's' : ''} added successfully`
        });
      }

      // Close modal after short delay to show success message
      setTimeout(() => {
        onClose();
      }, 500);

    } catch (error) {
      setModalMessage({ type: 'error', text: `Failed to parse: ${error}` });
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      handleAdd();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add Registry Item"
      headerAction={
        <button
          onClick={handleAdd}
          className="px-3 py-1.5 bg-gray-700/50 text-green-400 hover:bg-gray-700 rounded-md transition-all duration-200 cursor-pointer flex items-center gap-1.5 text-sm"
          title="Add registry item (Ctrl+Enter)"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>Add Item</span>
        </button>
      }
      maxWidth="700px"
    >
      <div className="space-y-4">
        {modalMessage && (
          <div className={`p-3 rounded-md text-sm flex items-center justify-between ${
            modalMessage.type === 'error' ? 'bg-red-900/50 border border-red-700 text-red-200' :
            modalMessage.type === 'success' ? 'bg-green-900/50 border border-green-700 text-green-200' :
            'bg-blue-900/50 border border-blue-700 text-blue-200'
          }`}>
            <span>{modalMessage.text}</span>
            <button
              onClick={() => setModalMessage(null)}
              className="text-gray-400 hover:text-white ml-2 cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
        )}

        <div className="flex gap-2 mb-4">
          <button
            onClick={() => setActiveTab('single')}
            className={`px-3 py-1 rounded-md text-sm font-medium transition-all ${
              activeTab === 'single'
                ? 'bg-blue-600 text-white'
                : 'bg-gray-600 text-gray-300'
            }`}
          >
            Single Item
          </button>
          <button
            onClick={() => setActiveTab('import')}
            className={`px-3 py-1 rounded-md text-sm font-medium transition-all ${
              activeTab === 'import'
                ? 'bg-blue-600 text-white'
                : 'bg-gray-600 text-gray-300'
            }`}
          >
            JSON Import
          </button>
        </div>

        <div className="space-y-4">
          {activeTab === 'single' ? (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Key <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={singleKey}
                  onChange={(e) => setSingleKey(e.target.value)}
                  onKeyDown={handleKeyPress}
                  placeholder="section.key (e.g., screen.lastvisitedscreens)"
                  className="w-full bg-gray-900 border border-gray-600 rounded-md p-3 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
                <p className="text-xs text-gray-400 mt-1">
                  Use dot notation: section.key
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Value
                </label>
                <input
                  type="text"
                  value={singleValue}
                  onChange={(e) => setSingleValue(e.target.value)}
                  onKeyDown={handleKeyPress}
                  placeholder='"my value" or item1, item2'
                  className="w-full bg-gray-900 border border-gray-600 rounded-md p-3 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
                <p className="text-xs text-gray-400 mt-1">
                  Use commas to create arrays (e.g., "Screen 1, Screen 2" → ["Screen 1", "Screen 2"]). Quotes around strings will be removed automatically.
                </p>
              </div>
            </>
          ) : (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                JSON Import <span className="text-red-400">*</span>
              </label>
              <textarea
                value={jsonObject}
                onChange={(e) => setJsonObject(e.target.value)}
                onKeyDown={handleKeyPress}
                placeholder={`"Enter JSON object with "key": "value" pairs"`}
                className="w-full h-48 bg-gray-900 border border-gray-600 rounded-md p-3 text-white font-mono text-sm resize-none focus:border-blue-500 focus:outline-none"
              />
              <p className="text-xs text-gray-400 mt-1">
                Enter a JSON object with multiple key-value pairs, or just a single "key": "value" pair. All keys must be in section.key format.
              </p>
            </div>
          )}
        </div>

        <div className="bg-gray-800/50 p-3 rounded-md">
          <h4 className="text-sm font-medium text-gray-300 mb-2">Examples:</h4>
          {activeTab === 'single' ? (
            <div className="text-xs text-gray-400 space-y-1">
              <div><code className="bg-gray-700 px-1 rounded">settings.enabled</code> → <code className="bg-gray-700 px-1 rounded">true</code></div>
              <div><code className="bg-gray-700 px-1 rounded">springboardscreen.lastvisitedscreens</code> → <code className="bg-gray-700 px-1 rounded">Screen 1, Screen 2, Screen 3</code></div>
              <div><code className="bg-gray-700 px-1 rounded">user.value</code> → <code className="bg-gray-700 px-1 rounded">Single Value</code></div>
            </div>
          ) : (
            <div className="text-xs text-gray-400 space-y-1 font-mono">
              <div className="mb-3">
                <div className="font-medium mb-1">Full JSON object:</div>
                <div className="whitespace-pre-line bg-gray-700/50 p-2 rounded text-xs">
{`{
  "springboardscreen.lastvisitedscreens": [
    "Screen 1",
    "Screen 2",
    "Screen 3"
  ],
  "app.lastshownscreen": "1.0",
  "settings.enabled": true
}`}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default RegistryAddModal;
