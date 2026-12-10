import type { FC } from 'react';
import Modal from '../shared/Modal';

type RegistryDeleteModalProps = {
  isOpen: boolean;
  onClose: () => void;
  deleteTarget: { key: string; label: string } | null;
  onConfirmDelete: () => void;
};

const RegistryDeleteModal: FC<RegistryDeleteModalProps> = ({
  isOpen,
  onClose,
  deleteTarget,
  onConfirmDelete,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Confirm Deletion"
      actions={
        <>
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-300 hover:text-white hover:bg-gray-700 rounded-md transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={onConfirmDelete}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-md transition-colors cursor-pointer"
          >
            {deleteTarget?.key === '__clear_all__' ? 'Clear' : 'Delete'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="text-center">
          <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100 mb-4">
            <svg
              className="h-6 w-6 text-red-600"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="1.5"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
              />
            </svg>
          </div>
          <h3 className="text-lg font-medium text-gray-200 mb-2">
            {deleteTarget?.key === '__clear_all__' ? 'Clear Registry' : 'Delete Registry Item'}
          </h3>
          <p className="text-sm text-gray-400 mb-4">
            {deleteTarget?.key === '__clear_all__'
              ? 'Are you sure you want to clear the entire registry? This will remove ALL registry items and cannot be undone.'
              : 'Are you sure you want to delete this registry item? This action cannot be undone.'
            }
          </p>
          {deleteTarget && deleteTarget.key !== '__clear_all__' && (
            <div className="bg-gray-800 p-3 rounded-md border border-gray-600">
              <div className="text-sm text-gray-300">
                <strong>Key:</strong> <code className="text-cyan-400 font-mono">{deleteTarget.key}</code>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default RegistryDeleteModal;
