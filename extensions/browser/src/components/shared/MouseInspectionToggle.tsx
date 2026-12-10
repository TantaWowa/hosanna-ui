import { useEffect, type FC } from "react";
import { useInspectionManager } from "../../store/inspection-manager";
import { useSettingsStore } from "../../store/settings-store";
import { useHosannaStore } from "../../store/hosanna-store";
import { useSGNodeStore } from "../../store/sgnode-store";
import { useNavStore } from "../../store/nav-store";
import { NavTab } from "../../types/store";
import {
  getWebSocket,
  isWebSocketConnected,
  sendMessageToServer,
} from "../../utils/socketUtils";
import { WebSocketMessageEnum } from "../../types";
import Tooltip from "./Tooltip";
import { cn } from "../../utils";

const toolbarButtonBase = "flex items-center justify-center w-8 h-8 p-0.5 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100";
const toolbarButtonActive = "bg-cyan-500/20 border-cyan-400/60 text-cyan-100";

const MouseInspectionToggle: FC<{ variant?: "toolbar" }> = ({ variant = undefined }) => {
  const {
    isMouseHighlightingEnabled,
    enableMouseInspection,
    disableAllInspection,
    currentMode,
  } = useInspectionManager();
  const { setIsHighlightingEnabled, highlightSelectedElement } =
    useSettingsStore();
  const selectedId = useHosannaStore((state) => state.selectedId);
  const selectedHid = useHosannaStore((state) => state.selectedHid);
  const sgSelectedId = useSGNodeStore((state) => state.selectedId);
  const sgSelectedHid = useSGNodeStore((state) => state.selectedHid);
  const activeTab = useNavStore((state) => state.activeTab);

  // Align inspection UI with persisted settings when the socket connects (and on reconnect).
  // Skip while simulator inspection is active so we do not clobber it.
  useEffect(() => {
    const ws = getWebSocket();

    const handleOpen = () => {
      if (!isWebSocketConnected()) return;
      if (useInspectionManager.getState().currentMode === "simulator") return;

      const { isHighlightingEnabled } = useSettingsStore.getState();
      if (isHighlightingEnabled) {
        useInspectionManager.setState({
          currentMode: "mouse",
          isMouseHighlightingEnabled: true,
          isSimulatorHighlightingEnabled: false,
        });
      } else {
        useInspectionManager.setState({
          currentMode: "none",
          isMouseHighlightingEnabled: false,
          isSimulatorHighlightingEnabled: false,
        });
      }
    };

    if (ws) {
      if (ws.readyState === WebSocket.OPEN) {
        handleOpen();
      } else {
        ws.addEventListener("open", handleOpen);
      }

      return () => {
        ws.removeEventListener("open", handleOpen);
      };
    }
  }, []);

  const handleToggle = () => {
    if (isMouseHighlightingEnabled) {
      disableAllInspection();
      setIsHighlightingEnabled(false);
    } else {
      // Check if simulator is active and warn user
      if (currentMode === "simulator") {
        console.warn(
          "Cannot enable mouse inspection while simulator inspection is active"
        );
        return;
      }
      enableMouseInspection();
      setIsHighlightingEnabled(true);

      // Auto-highlight selected element when enabling mouse highlighting
      if (highlightSelectedElement && isWebSocketConnected()) {
        if (activeTab === NavTab.Hosanna && selectedHid) {
          sendMessageToServer(WebSocketMessageEnum.SelectItem, {
            _hid: selectedHid,
            id: selectedHid ?? selectedId ?? '',
            type: 'HS',
          });
        } else if (
          activeTab === NavTab.SGNode &&
          (sgSelectedId || sgSelectedHid)
        ) {
          sendMessageToServer(WebSocketMessageEnum.SelectItem, {
            _hid: sgSelectedHid ?? sgSelectedId ?? '',
            id: sgSelectedId ?? sgSelectedHid ?? '',
            type: 'SG',
          });
        }
      }
    }
  };

  const isToolbar = variant === "toolbar";

  return (
    <div className={cn("relative flex items-center", !isToolbar && "mr-3")}>
      <Tooltip
        content={
          isMouseHighlightingEnabled
            ? "Disable mouse highlighting"
            : "Enable mouse highlighting"
        }
        className="w-fit"
        delay={400}
      >
        <button
          className={cn(
            isToolbar ? toolbarButtonBase : "relative flex items-center cursor-pointer justify-center w-8 h-8 rounded-lg transition-all duration-200",
            isToolbar && isMouseHighlightingEnabled && toolbarButtonActive,
            !isToolbar && (isMouseHighlightingEnabled
              ? "bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/30 hover:border-blue-400/50 text-blue-300 hover:text-blue-200"
              : "bg-gray-500/20 hover:bg-gray-500/30 border border-gray-400/30 hover:border-gray-400/50 text-gray-300 hover:text-gray-200")
          )}
          onClick={handleToggle}
          disabled={currentMode === "simulator"}
        >
          {/* Dashed circle with small mouse pointer inside */}
          <svg
            className="w-full h-full min-w-5 min-h-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="8" strokeDasharray="2 2" />
            <path d="M11 8l1.5 4 1-1 2.5 1-3 5-1-3.5-1 1z" fill="currentColor" stroke="none" />
          </svg>
        </button>
      </Tooltip>
    </div>
  );
};

export default MouseInspectionToggle;
