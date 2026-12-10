import { type FC, type HTMLAttributes } from "react";
import { sendMessageToServer } from "../../utils/socketUtils";
import { WebSocketMessageEnum } from "../../types";
import { cn } from "../../utils";
import Tooltip from "./Tooltip";

interface SetFocusButtonProps extends HTMLAttributes<HTMLButtonElement> {
  selectedId: string | null;
  selectedHid: string | null;
  className?: string;
}

const SetFocusButton: FC<SetFocusButtonProps> = ({
  selectedId,
  selectedHid,
  className,
  ...props
}) => {
  const handleSetFocus = () => {
    if (!selectedId) return;
    const payload = {
      _hid: selectedHid || selectedId,
      id: selectedId,
    };
    sendMessageToServer(WebSocketMessageEnum.SetFocusedView, payload);
  };

  const disabled = !selectedId;

  return (
    <Tooltip content="Set Focus" className="w-fit" delay={400}>
      <button
        {...props}
        onClick={handleSetFocus}
        disabled={disabled}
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
          <circle cx="10" cy="10" r="6" />
          <path d="M10 6 L10 14 M6 10 L14 10" />
          <circle cx="10" cy="10" r="1.5" fill="currentColor" stroke="none" />
        </svg>
      </button>
    </Tooltip>
  );
};

export default SetFocusButton;
