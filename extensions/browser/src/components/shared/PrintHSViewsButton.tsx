import { type FC, type HTMLAttributes } from "react";
import { sendMessageToServer } from "../../utils/socketUtils";
import { WebSocketMessageEnum, type CustomEvent } from "../../types";
import { useEventsStore } from "../../store/events-store";
import { toast } from "react-hot-toast";
import { cn } from "../../utils";
import Tooltip from "./Tooltip";

interface PrintHSViewsButtonProps extends HTMLAttributes<HTMLButtonElement> {
  className?: string;
}

/** Sends printHSTree hosanna command (same as Events page Command tab) */
const PrintHSViewsButton: FC<PrintHSViewsButtonProps> = ({
  className,
  ...props
}) => {
  const addEventToHistory = useEventsStore((s) => s.addEventToHistory);

  const handleClick = () => {
    const commandEvent: CustomEvent = {
      type: "roInputEvent",
      data: { mediaType: "hosannaCommand", contentId: "printHSTree" },
    };
    sendMessageToServer(WebSocketMessageEnum.SendEvent, commandEvent);
    addEventToHistory(commandEvent);
    toast.success("Print HS views");
  };

  return (
    <Tooltip content="Print HS views" className="w-fit" delay={400}>
      <button
        {...props}
        onClick={handleClick}
        className={cn(
          "flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100",
          className
        )}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="0.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="relative z-10"
        >
          <line x1="4" y1="6" x2="18" y2="6" />
          <line x1="4" y1="10" x2="16" y2="10" />
          <line x1="4" y1="14" x2="14" y2="14" />
          <line x1="4" y1="18" x2="12" y2="18" />
          <text x="22" y="21" textAnchor="end" dominantBaseline="alphabetic" fill="currentColor" fontSize="12" fontWeight="bold" fontFamily="system-ui, sans-serif">H</text>
        </svg>
      </button>
    </Tooltip>
  );
};

export default PrintHSViewsButton;
