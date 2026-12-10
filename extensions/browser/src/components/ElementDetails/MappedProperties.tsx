import { useElementPropertiesStore } from "../../store/elementProperties-store";
import { getSourceColor } from "./utils/sourceColorUtils";

const MappedProperties = () => {
  const mappedProperties = useElementPropertiesStore((state) => state.mappedProperties);

  if (!mappedProperties || mappedProperties.length === 0) {
    return null;
  }

  const formatCurrentValue = (value?: string | null | unknown) => {
    try {
      if (value === null || value === undefined) {
        return <span className="text-gray-400 italic">undefined</span>;
      }

      // Convert non-string values to string representation
      let stringValue: string;
      if (typeof value === 'string') {
        stringValue = value;
      } else if (typeof value === 'object') {
        // Handle objects and arrays
        try {
          stringValue = JSON.stringify(value);
        } catch {
          stringValue = String(value);
        }
      } else {
        // Handle numbers, booleans, etc.
        stringValue = String(value);
      }

      if (stringValue.startsWith('[Function:') || stringValue.startsWith('[Error:')) {
        return <span className="text-purple-300 font-mono text-sm">{stringValue}</span>;
      }

      // For all other values - one color, full text with title for long strings
      return (
        <span
          className="text-gray-200 font-mono text-sm break-all"
          title={stringValue.length > 50 ? stringValue : undefined}
        >
          {stringValue}
        </span>
      );
    } catch (error) {
      console.error('[MappedProperties] Error formatting currentValue:', error instanceof Error ? error.message : String(error), '| Value type:', typeof value, '| Value:', value);
      return (
        <span className="text-red-400 italic font-mono text-sm" title={`Error: ${error instanceof Error ? error.message : String(error)}`}>
          [Error]
        </span>
      );
    }
  };

  return (
    <div className="pt-2 pb-4">
      <h3 className="text-gray-200 text-lg py-3 font-bold">
        Mapped Properties
      </h3>
      <div className="space-y-2 text-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-gray-200 border-collapse">
            <thead>
              <tr className="border-b border-gray-600">
                <th className="text-left py-2 px-2 text-gray-400 font-medium">Property Name</th>
                <th className="text-left py-2 px-2 text-gray-400 font-medium">Source</th>
                <th className="text-left py-2 px-2 text-gray-400 font-medium">Path</th>
                <th className="text-left py-2 px-2 text-gray-400 font-medium">Current Value</th>
              </tr>
            </thead>
            <tbody>
              {mappedProperties.map((property, index) => (
                  <tr key={index} className="border-b border-gray-700 hover:bg-gray-800">
                    <td className="py-2 px-2 text-gray-200 font-mono">
                      {property.propertyName}
                    </td>
                    <td className="py-2 px-2">
                      <span className={`font-medium ${getSourceColor(property.source)}`}>
                        {typeof property.source === 'string' ? property.source.toUpperCase() : String(property.source)}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-gray-300 font-mono text-sm">
                      {typeof property.path === 'string' 
                        ? property.path 
                        : (() => {
                            try {
                              return JSON.stringify(property.path);
                            } catch {
                              return String(property.path);
                            }
                          })()}
                    </td>
                    <td className="py-2 px-2 max-w-xs">
                      {formatCurrentValue(property.currentValue)}
                    </td>
                  </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="text-xs text-gray-500 mt-2">
          <div className="flex items-center gap-6">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 bg-blue-400 rounded"></span>
              <span>DATA - from data source</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 bg-green-400 rounded"></span>
              <span>VIEW - from view properties</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 bg-purple-400 rounded"></span>
              <span>FN - from function calls</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MappedProperties;
