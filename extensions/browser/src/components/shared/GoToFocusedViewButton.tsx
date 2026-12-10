import { type FC, type HTMLAttributes } from "react";
import { sendMessageToServer } from "../../utils/socketUtils";
import { WebSocketMessageEnum } from "../../types";
import { useNavStore } from "../../store/nav-store";
import { cn } from "../../utils";
import Tooltip from "./Tooltip";

interface GoToFocusedViewButtonProps extends HTMLAttributes<HTMLButtonElement> {
  /** Panel to navigate to when focused view is received: 'hs' | 'sg' | 'cv' */
  panel: "hs" | "sg" | "cv";
  className?: string;
}

const GoToFocusedViewButton: FC<GoToFocusedViewButtonProps> = ({
  panel,
  className,
  ...props
}) => {
  const setPendingGoToFocusedViewPanel = useNavStore(
    (state) => state.setPendingGoToFocusedViewPanel
  );

  const handleGoToFocusedView = () => {
    setPendingGoToFocusedViewPanel(panel);
    sendMessageToServer(WebSocketMessageEnum.GetFocusedView);
  };

  return (
    <Tooltip content="Go to Focused View" className="w-fit" delay={400}>
      <button
        {...props}
        onClick={handleGoToFocusedView}
        className={cn(
          "flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100",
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
          <circle cx="10" cy="10" r="5" />
          <path d="M10 6 L10 14 M6 10 L14 10" />
          <path d="M3 3 L9 9 M9 9 L6 9 M9 9 L9 6" />
        </svg>
      </button>
    </Tooltip>
  );
};

export default GoToFocusedViewButton;
