import { type FC, type HTMLAttributes } from "react";
import { sendMessageToServer } from "../../utils/socketUtils";
import { WebSocketMessageEnum } from "../../types";
import { cn } from "../../utils";
import Tooltip from "./Tooltip";

interface ClearSelectedHighlightButtonProps
  extends HTMLAttributes<HTMLButtonElement> {
  className?: string;
}

const ClearSelectedHighlightButton: FC<ClearSelectedHighlightButtonProps> = ({
  className,
  ...props
}) => {
  const handleClearSelectedHighlight = () => {
    sendMessageToServer(WebSocketMessageEnum.HideSelectedElementHighlight);
  };

  return (
    <Tooltip
      content="Clear selected element highlight"
      className="w-fit"
      delay={400}
    >
      <button
        {...props}
        onClick={handleClearSelectedHighlight}
        className={cn(
          "flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-gray-800/80 disabled:hover:border-gray-600",
          className
        )}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="relative z-10"
        >
          <rect
            x="2"
            y="2"
            width="16"
            height="16"
            rx="1.5"
            ry="1.5"
            className=""
          />
          <path d="M6 6 L14 14 M14 6 L6 14" />
        </svg>
      </button>
    </Tooltip>
  );
};

export default ClearSelectedHighlightButton;
