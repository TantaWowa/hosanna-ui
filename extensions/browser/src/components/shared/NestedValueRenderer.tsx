import { useState } from 'react';

// Separate component for rendering nested values without hooks
export function NestedValueRenderer({ value }: { value: unknown }) {
  if (value === null) return <span className="text-gray-500 italic">null</span>;
  if (value === undefined) return <span className="text-gray-500 italic">undefined</span>;

  if (typeof value === 'boolean') {
    return <span className={`font-mono ${value ? 'text-orange-300' : 'text-orange-700'}`}>{value.toString()}</span>;
  }

  if (typeof value === 'number') {
    return <span className="font-mono text-blue-500">{value}</span>;
  }

  if (typeof value === 'string') {
    return <span className="font-mono text-green-600">"{value}"</span>;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="text-gray-400">[ empty ]</span>;
    }

    return (
      <span className="font-mono">
        [
        {value.map((item, index) => (
          <span key={index}>
            {index > 0 && ', '}
            <NestedValueRenderer value={item} />
          </span>
        ))}
        ]
      </span>
    );
  }

  if (typeof value === 'object') {
    return <ObjectValueRenderer value={value} />;
  }

  return <span className="font-mono">{String(value)}</span>;
}

function ObjectValueRenderer({ value }: { value: unknown }) {
  const [isExpanded, setIsExpanded] = useState(false);

  // Always call hooks first, then handle the rendering logic
  const isObject = typeof value === 'object' && value !== null;
  const entries = isObject ? Object.entries(value) : [];

  if (!isObject) {
    return <span className="font-mono">{JSON.stringify(value)}</span>;
  }

  return (
    <div className="ml-4">
      <div
        className="flex items-center cursor-pointer hover:text-gray-300 transition-colors"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <span className="text-gray-400 mr-2">{isExpanded ? '▼' : '▶'}</span>
        {!isExpanded && <span className="text-gray-400">{'{'}</span>}
        {!isExpanded && <span className="text-gray-500 ml-1"> {entries.length === 0 ? 'empty' : '...'} </span>}
        {!isExpanded && <span className="text-gray-400">{'}'}</span>}
      </div>

      {isExpanded && (
        <div className="ml-4">
          {entries.map(([objKey, objValue]) => (
            <div key={objKey} className="ml-4 flex flex-row items">
              <span className=" font-bold text-[#99a1af]">"{objKey}": </span> {` `}
              <NestedValueRenderer value={objValue} />
            </div>
          ))}
          {entries.length === 0 && <span className="text-gray-400">{'{ empty }'}</span>}
        </div>
      )}
    </div>
  );
}
