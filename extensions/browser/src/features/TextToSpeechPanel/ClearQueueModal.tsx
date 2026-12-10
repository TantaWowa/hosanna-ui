import { type FC } from 'react';
import { ConfirmActionModal } from './ConfirmActionModal';

type ClearQueueModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  queueLength: number;
};

export const ClearQueueModal: FC<ClearQueueModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  queueLength,
}) => {
  return (
    <ConfirmActionModal
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={onConfirm}
      title="Clear Text-to-Speech Queue"
      message="Are you sure you want to clear the queue? This will stop current speech and remove all {count} {label} from the queue. This action cannot be undone."
      confirmButtonText="Clear Queue"
      itemCount={queueLength}
      itemLabel="item"
    />
  );
};

