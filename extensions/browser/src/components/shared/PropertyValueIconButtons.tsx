import type { FC, ReactNode } from 'react';

const iconBtnClass =
  'inline-flex items-center justify-center p-1 rounded-md border border-gray-600 bg-gray-700/90 text-gray-400 hover:text-cyan-400 hover:bg-gray-600 hover:border-gray-500 transition-colors shrink-0';

type IconBtnProps = {
  onClick: () => void;
  title: string;
  'aria-label': string;
  children: ReactNode;
};

const IconButton: FC<IconBtnProps> = ({ onClick, title, 'aria-label': ariaLabel, children }) => (
  <button type="button" className={iconBtnClass} onClick={onClick} title={title} aria-label={ariaLabel}>
    {children}
  </button>
);

/** Restore default values (refresh / reset). */
export const ResetIconButton: FC<{ onClick: () => void; title: string }> = ({ onClick, title }) => (
  <IconButton onClick={onClick} title={title} aria-label="Reset to default">
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
      />
    </svg>
  </IconButton>
);

/** Toggle comma-separated manual entry: pencil when closed, × when open. */
export const ManualToggleIconButton: FC<{
  onClick: () => void;
  open: boolean;
  titleWhenClosed: string;
  titleWhenOpen: string;
}> = ({ onClick, open, titleWhenClosed, titleWhenOpen }) => (
  <IconButton
    onClick={onClick}
    title={open ? titleWhenOpen : titleWhenClosed}
    aria-label={open ? 'Close manual entry' : 'Edit as comma-separated values'}
  >
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      {open ? (
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
      ) : (
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
        />
      )}
    </svg>
  </IconButton>
);

const applyBtnClass =
  'inline-flex items-center justify-center p-1 rounded-md border border-cyan-700/80 bg-cyan-950/60 text-cyan-400 hover:text-cyan-300 hover:bg-cyan-900/50 hover:border-cyan-600 transition-colors shrink-0';

/** Apply manual text (check). */
export const ApplyIconButton: FC<{ onClick: () => void; title?: string }> = ({
  onClick,
  title = 'Apply values',
}) => (
  <button type="button" className={applyBtnClass} onClick={onClick} title={title} aria-label="Apply">
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
    </svg>
  </button>
);
