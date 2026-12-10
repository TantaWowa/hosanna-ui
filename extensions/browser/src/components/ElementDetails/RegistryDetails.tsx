import { type FC, useState } from 'react';
import type { RegistryTreeNode } from '../../types/store';
import RegistryValueEditor from './RegistryValueEditor';
import RegistryActionButtons from './RegistryActionButtons';
import RegistryExportModal from '../modals/RegistryExportModal';
import RegistryImportModal from '../modals/RegistryImportModal';
import RegistryAddModal from '../modals/RegistryAddModal';
import RegistryDeleteModal from '../modals/RegistryDeleteModal';
import { useRegistryStore } from '../../store/registry-store';
import { WebSocketMessageEnum } from '../../types';
import { sendMessageToServer } from '../../utils/socketUtils';

type RegistryDetailsProps = {
  selectedId: string | null;
  selectedKey: string | null;
  registryTree: RegistryTreeNode | null;
  onChange: (field: string, value: unknown) => void;
  onRemove: (field: string) => void;
};

const RegistryDetails: FC<RegistryDetailsProps> = ({ selectedId, selectedKey, registryTree, onChange, onRemove }) => {
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ key: string; label: string } | null>(null);
  const [exportData, setExportData] = useState('');
  const [importData, setImportData] = useState('');
  const [modalMessage, setModalMessage] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [importConfirmed, setImportConfirmed] = useState(false);

  const handleExportRegistry = () => {
    try {
      const registryData = useRegistryStore.getState().registry;

      if (!registryData || registryData.length === 0) {
        setModalMessage({ type: 'info', text: 'Registry is empty' });
        return;
      }

      const data: Record<string, unknown> = {};
      registryData.forEach(item => {
        data[item.key] = item.value;
      });
      setExportData(JSON.stringify(data, null, 2));
      setExportModalOpen(true);
    } catch (e) {
      setModalMessage({ type: 'error', text: `Export failed: ${e}` });
    }
  };

  const [copySuccess, setCopySuccess] = useState(false);

  const handleDeleteClick = () => {
    if (!selectedKey || !registryTree) return;
    // Section-only key (no dot) - refuse to open delete modal to avoid accidental section deletion
    if (selectedId !== 'registry-root' && !selectedKey.includes('.')) return;

    let deleteKey = selectedKey;
    let displayLabel = selectedKey;

    if (selectedId === 'registry-root') {
      deleteKey = '__clear_all__';
      displayLabel = 'Entire Registry';
    } else {
      const findNode = (node: RegistryTreeNode, targetId: string): RegistryTreeNode | null => {
        if (node.id === targetId) return node;
        if (node.children && Array.isArray(node.children)) {
          for (const child of node.children) {
            const found = findNode(child, targetId);
            if (found) return found;
          }
        }
        return null;
      };

      const node = findNode(registryTree, selectedId || '');
      displayLabel = node?.label || selectedKey;
    }
    setDeleteTarget({ key: deleteKey, label: displayLabel });
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = () => {
    if (deleteTarget) {
      onRemove(deleteTarget.key);
      setDeleteModalOpen(false);
      setDeleteTarget(null);
    }
  };

  const handleAddRegistryItem = (key: string, value: unknown) => {
    try {
      sendMessageToServer(WebSocketMessageEnum.AddRegistryItem,
        { key, value });
      setModalMessage({ type: 'success', text: `Added registry item: ${key}` });
    } catch (error) {
      setModalMessage({ type: 'error', text: `Failed to add registry item: ${error}` });
    }
  };

  const handleCopyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(exportData);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch (error) {
      console.error('Failed to copy to clipboard:', error);
      setModalMessage({ type: 'error', text: 'Failed to copy to clipboard. Please try again or copy manually.' });
    }
  };

  const handleImportRegistry = () => {
    setImportData('');
    setImportConfirmed(false);
    setModalMessage(null);
    setImportModalOpen(true);
  };

  const handleConfirmImport = () => {
    const jsonInput = importData.trim();

    if (!jsonInput) {
      setModalMessage({ type: 'error', text: 'Please enter JSON data to import' });
      return;
    }

    try {
      const data = JSON.parse(jsonInput);
      if (typeof data !== 'object' || data === null) {
        throw new Error('Invalid JSON: Must be an object');
      }

      if (!importConfirmed) {
        setModalMessage({ type: 'info', text: `This will:\n\n• Clear all existing registry items\n\n• Add new items\n\n• Continue?` });
        setImportConfirmed(true);
        return;
      }

      setImportModalOpen(false);
      setImportConfirmed(false);
      sendMessageToServer(WebSocketMessageEnum.ClearRegistry);
      setTimeout(() => {
        Object.entries(data).forEach(([key, value], index) => {
          setTimeout(() => {
            sendMessageToServer(WebSocketMessageEnum.UpdateRegistry,
              { key, value });
          }, index * 100); 
        });
      }, 500); 

      setModalMessage({ type: 'success', text: 'Registry import started. Please wait for the operation to complete.' });

    } catch (e) {
      setModalMessage({ type: 'error', text: `Import failed: ${e}` });
      setImportConfirmed(false);
    }
  };

  if (!selectedId) {
    return (
      <div className="mt-4">
        <h3 className="text-lg font-semibold text-cyan-400 mb-3">Registry Properties</h3>
        <p className="text-gray-400">Select a registry item to view properties</p>
      </div>
    );
  }

  // If we have registry tree, find the selected node
  let selectedNode: RegistryTreeNode | null = null;
  if (registryTree) {
    const findNode = (node: RegistryTreeNode): RegistryTreeNode | null => {
      if (node.id === selectedId) return node;
      if (node.children && Array.isArray(node.children)) {
        for (const child of node.children) {
          const found = findNode(child);
          if (found) return found;
        }
      }
      return null;
    };
    selectedNode = findNode(registryTree);
  }

  // If we found the node and it has value data, show detailed info
  if (selectedNode && selectedNode.value !== undefined) {
    return (
      <>
        <div className="mt-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-lg font-semibold text-cyan-400 flex-1">
              {selectedNode.id === 'registry-root' ? 'Registry' : 'Registry Item Properties'}
            </h3>
            <RegistryActionButtons
              selectedNode={selectedNode}
              onExportRegistry={handleExportRegistry}
              onImportRegistry={handleImportRegistry}
              onAddItem={() => setAddModalOpen(true)}
              onDeleteClick={handleDeleteClick}
              hasRegistryData={(() => {
                const registry = useRegistryStore.getState().registry;
                return !!(registry && registry.length > 0);
              })()}
            />
          </div>
          <ul className="space-y-3">
            <li>
              <label className="block text-sm font-medium text-gray-300 mb-1">Key</label>
              <div className="bg-gray-700 p-3 rounded text-sm font-mono text-white">
                {selectedNode.key}
              </div>
            </li>
            {selectedNode.id !== 'registry-root' && selectedNode.key.includes('.') && (
              <li>
                <label className="block text-sm font-medium text-gray-300 mb-1">Value</label>
                <RegistryValueEditor
                  value={selectedNode.value}
                  field={selectedNode.key}
                  onChange={onChange}
                />
              </li>
            )}
            <li>
              <label className="block text-sm font-medium text-gray-300 mb-1">Type</label>
              <div className="bg-gray-700 p-3 rounded text-sm text-white">
                {Array.isArray(selectedNode.value) ? 'Array' :
                 selectedNode.value === null ? 'null' :
                 typeof selectedNode.value}
              </div>
            </li>
          </ul>
        </div>

        {selectedNode?.id === 'registry-root' && (
          <>
            <RegistryAddModal
              isOpen={addModalOpen}
              onClose={() => setAddModalOpen(false)}
              onAddItem={handleAddRegistryItem}
            />
            <RegistryExportModal
              isOpen={exportModalOpen}
              onClose={() => {
                setExportModalOpen(false);
                setModalMessage(null);
              }}
              exportData={exportData}
              copySuccess={copySuccess}
              modalMessage={modalMessage}
              onCopyToClipboard={handleCopyToClipboard}
              onClearMessage={() => setModalMessage(null)}
            />

            <RegistryImportModal
              isOpen={importModalOpen}
              onClose={() => {
                setImportModalOpen(false);
                setImportConfirmed(false);
                setModalMessage(null);
              }}
              importData={importData}
              modalMessage={modalMessage}
              onImportDataChange={setImportData}
              onConfirmImport={handleConfirmImport}
              onClearMessage={() => setModalMessage(null)}
            />
          </>
        )}

        <RegistryDeleteModal
          isOpen={deleteModalOpen}
          onClose={() => {
            setDeleteModalOpen(false);
            setDeleteTarget(null);
          }}
          deleteTarget={deleteTarget}
          onConfirmDelete={handleConfirmDelete}
        />
      </>
    );
  }
  
//fallback
  return (
      <div className="mt-4">
        <h3 className="text-lg font-semibold text-cyan-400 mb-3">Registry Details</h3>
        <p className="text-gray-400">Click on a registry to view properties</p>
      </div>
  );
};

export default RegistryDetails;
