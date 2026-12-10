import { type ButtonHTMLAttributes, type FC } from "react";
import { cn } from "../../utils";
import Tooltip from "./Tooltip";

interface AutoRefreshButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  autoUpdate: boolean;
  onToggle: () => void;
  className?: string;
}

const AutoRefreshButton: FC<AutoRefreshButtonProps> = ({
  autoUpdate,
  onToggle,
  className,
  ...props
}) => {
  const tooltipContent = autoUpdate
    ? "Auto refresh (1s) – click to turn off"
    : "Auto refresh – click to turn on";

  return (
    <Tooltip content={tooltipContent} className="w-fit" delay={400}>
      <button
        {...props}
        type="button"
        aria-pressed={autoUpdate}
        aria-label={tooltipContent}
        onClick={onToggle}
        data-testid="auto-refresh-toggle"
        className={cn(
          "flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100",
          autoUpdate && "bg-cyan-500/20 border-cyan-400/60 text-cyan-100",
          className
        )}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="relative z-10"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      </button>
    </Tooltip>
  );
};

export default AutoRefreshButton;
