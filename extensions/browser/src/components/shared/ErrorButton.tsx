import { type FC, type HTMLAttributes } from "react";
import { useErrorsStore } from "../../store/errors-store";
import { cn } from "../../utils";
import Tooltip from "./Tooltip";

interface ErrorButtonProps extends HTMLAttributes<HTMLButtonElement> {
  className?: string;
}

const ErrorButton: FC<ErrorButtonProps> = ({ className, ...props }) => {
  const errors = useErrorsStore((state) => state.errors);
  const showErrorsPanel = useErrorsStore((state) => state.showErrorsPanel);
  const setShowErrorsPanel = useErrorsStore((state) => state.setShowErrorsPanel);
  const setErrorsDismissed = useErrorsStore((state) => state.setErrorsDismissed);

  const handleClick = () => {
    if (showErrorsPanel) {
      setShowErrorsPanel(false);
      setErrorsDismissed(true);
    } else {
      setShowErrorsPanel(true);
      setErrorsDismissed(false);
    }
  };

  const disabled = errors.length === 0;
  const tooltipContent =
    errors.length > 0
      ? showErrorsPanel
        ? `Hide Errors (${errors.length})`
        : `Show Errors (${errors.length})`
      : "No errors";

  return (
    <Tooltip content={tooltipContent} className="w-fit" delay={400}>
      <button
        {...props}
        onClick={handleClick}
        disabled={disabled}
        title={tooltipContent}
        className={cn(
          "flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-red-200 border border-gray-600 hover:bg-gray-700 hover:border-red-400/50 hover:text-red-100 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-gray-800/80 disabled:hover:border-gray-600",
          showErrorsPanel && !disabled && "border-red-400/60 bg-red-900/20",
          className
        )}
      >
        <span className="text-lg relative z-10" aria-hidden>
          ⚠
        </span>
      </button>
    </Tooltip>
  );
};

export default ErrorButton;
