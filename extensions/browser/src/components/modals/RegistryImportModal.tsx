import type { FC } from 'react';
import Modal from '../shared/Modal';

type RegistryImportModalProps = {
  isOpen: boolean;
  onClose: () => void;
  importData: string;
  modalMessage: { type: 'error' | 'success' | 'info'; text: string } | null;
  onImportDataChange: (value: string) => void;
  onConfirmImport: () => void;
  onClearMessage: () => void;
};

const RegistryImportModal: FC<RegistryImportModalProps> = ({
  isOpen,
  onClose,
  importData,
  modalMessage,
  onImportDataChange,
  onConfirmImport,
  onClearMessage,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Registry Import"
      headerAction={
        <button
          onClick={onConfirmImport}
          className="px-3 py-1.5 bg-gray-700/50 text-green-400 hover:bg-gray-700 rounded-md transition-all duration-200 cursor-pointer flex items-center gap-1.5 text-sm"
          title="Import registry data"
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
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="7,10 12,15 17,10"></polyline>
            <line x1="12" y1="15" x2="12" y2="3"></line>
          </svg>
          <span className="font-medium">Import</span>
        </button>
      }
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
              onClick={onClearMessage}
              className="text-gray-400 hover:text-white ml-2 cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
        )}
        <p className="text-gray-300 text-sm">
          Paste JSON data to import into the registry. This will replace all existing registry data.
        </p>
        <div className="relative">
          <textarea
            value={importData}
            onChange={(e) => onImportDataChange(e.target.value)}
            placeholder={`{"key1": "value1", "key2": "value2", ...}`}
            className="w-full h-64 bg-gray-900 border border-gray-600 rounded-md p-3 text-white font-mono text-sm resize-none"
          />
        </div>
      </div>
    </Modal>
  );
};

export default RegistryImportModal;
