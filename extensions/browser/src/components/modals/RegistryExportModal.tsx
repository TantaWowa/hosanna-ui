import type { FC } from 'react';
import Modal from '../shared/Modal';

type RegistryExportModalProps = {
  isOpen: boolean;
  onClose: () => void;
  exportData: string;
  copySuccess: boolean;
  modalMessage: { type: 'error' | 'success' | 'info'; text: string } | null;
  onCopyToClipboard: () => void;
  onClearMessage: () => void;
};

const RegistryExportModal: FC<RegistryExportModalProps> = ({
  isOpen,
  onClose,
  exportData,
  copySuccess,
  modalMessage,
  onCopyToClipboard,
  onClearMessage,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Registry Export"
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
        <div className="relative">
          <textarea
            value={exportData}
            readOnly
            className="w-full h-80 bg-gray-900 border border-gray-600 rounded-md p-3 pr-12 text-white font-mono text-sm resize-none"
            placeholder="Registry data will appear here..."
          />
          <button
            onClick={onCopyToClipboard}
            className="absolute top-3 right-3 p-2 text-gray-400 hover:text-cyan-400 hover:bg-gray-700 rounded-md transition-all duration-200 cursor-pointer"
            title="Copy to clipboard"
          >
            {copySuccess ? (
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-green-400"
              >
                <polyline points="20,6 9,17 4,12"></polyline>
              </svg>
            ) : (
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
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default RegistryExportModal;
