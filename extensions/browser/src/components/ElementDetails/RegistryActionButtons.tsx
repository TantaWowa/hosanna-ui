import { type FC } from 'react';
import type { RegistryTreeNode } from '../../types/store';
import Tooltip from '../shared/Tooltip';
import { isArrayElementKey } from './utils/registryArrayUtils';

type RegistryActionButtonsProps = {
  selectedNode: RegistryTreeNode;
  onExportRegistry: () => void;
  onImportRegistry: () => void;
  onAddItem?: () => void;
  onDeleteClick: () => void;
  hasRegistryData?: boolean;
};

const RegistryActionButtons: FC<RegistryActionButtonsProps> = ({
  selectedNode,
  onExportRegistry,
  onImportRegistry,
  onAddItem,
  onDeleteClick,
  hasRegistryData = true,
}) => {
  // Determine if delete button should be enabled
  const isTopLevelSection = selectedNode.value === null &&
    !selectedNode.key.includes('.') &&
    !isArrayElementKey(selectedNode.key);
  const canDelete = selectedNode.id === 'registry-root' || !isTopLevelSection;
  const deleteTooltip = selectedNode.id === 'registry-root'
    ? "Clear Registry"
    : isTopLevelSection
      ? "A grouping only section node, cannot be deleted"
      : "Remove item";

  return (
    <div className="flex gap-2">
      {selectedNode.id === 'registry-root' && (
        <>
          <Tooltip content="Add Registry Item" delay={300}>
            <button
              onClick={onAddItem ? () => onAddItem() : undefined}
              className="border border-green-500/60 bg-green-500/10 hover:bg-green-500/20 text-green-400 hover:text-green-300 font-medium px-2 py-2 rounded-md transition-all duration-200 text-sm cursor-pointer flex-shrink-0"
            >
              {/* Add icon */}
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
            </button>
          </Tooltip>
          <Tooltip content={hasRegistryData ? "Export Registry" : "Registry is empty - nothing to export"} delay={300}>
            <button
              onClick={hasRegistryData ? onExportRegistry : undefined}
              disabled={!hasRegistryData}
              className={`border font-medium px-2 py-2 rounded-md transition-all duration-200 text-sm flex-shrink-0 ${
                hasRegistryData
                  ? 'border-blue-500/60 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 hover:text-blue-300 cursor-pointer'
                  : 'border-gray-500/60 bg-gray-500/10 text-gray-500 cursor-not-allowed opacity-50'
              }`}
            >
              {/* Export icon */}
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
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14,2 14,8 20,8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <polyline points="10,9 9,9 8,9"></polyline>
              </svg>
            </button>
          </Tooltip>
          <Tooltip content="Import Registry" delay={300}>
            <button
              onClick={onImportRegistry}
              className="border border-green-500/60 bg-green-500/10 hover:bg-green-500/20 text-green-400 hover:text-green-300 font-medium px-2 py-2 rounded-md transition-all duration-200 text-sm cursor-pointer flex-shrink-0"
            >
              {/* Import icon */}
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
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14,2 14,8 20,8"></polyline>
                <line x1="12" y1="18" x2="12" y2="12"></line>
                <line x1="9" y1="15" x2="15" y2="15"></line>
              </svg>
            </button>
          </Tooltip>
        </>
      )}
      {/* Always show delete button, but disable it when not deletable */}
      <Tooltip content={deleteTooltip} delay={300}>
        <button
          onClick={canDelete ? onDeleteClick : undefined}
          disabled={!canDelete}
          className={`border font-medium px-2 py-2 rounded-md transition-all duration-200 text-sm flex-shrink-0 ${
            canDelete
              ? 'border-red-500/60 bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 cursor-pointer'
              : 'border-gray-500/60 bg-gray-500/10 text-gray-500 cursor-not-allowed opacity-50'
          }`}
        >
          {/* Trash icon */}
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
            <path d="M3 6h18"></path>
            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
            <line x1="10" y1="11" x2="10" y2="17"></line>
            <line x1="14" y1="11" x2="14" y2="17"></line>
          </svg>
        </button>
      </Tooltip>
    </div>
  );
};

export default RegistryActionButtons;
