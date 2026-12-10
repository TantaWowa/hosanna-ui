import { useRef, useState, useEffect, type FC } from "react";
import { createPortal } from "react-dom";
import { sendMessageToServer } from "../../utils/socketUtils";
import { WebSocketMessageEnum } from "../../types";
import Tooltip from "../shared/Tooltip";
import { useDeviceSimulatorDrag } from "./hooks/useDeviceSimulatorDrag";
import { getSimulatorCoordinates } from "./utils/getSimulatorCoordinates";
import { MODAL_SCALE, SERVER_DELAY, SIMULATOR_DIMENSIONS } from "./constants";
import { SimulatorControls } from "./SimulatorControls";
import { CursorTooltip } from "./CursorTooltip";
import { useSettingsStore } from "../../store/settings-store";
import { useInspectionManager } from "../../store/inspection-manager";
import type { AppInfo } from "../../utils/socketUtils";
import { cn } from "../../utils";

const toolbarButtonBase = "flex items-center justify-center w-8 h-8 p-0.5 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100";

const DeviceSimulator: FC<{ variant?: "toolbar" }> = ({ variant = undefined }) => {
  const isModalOpen = useSettingsStore((state) => state.deviceSimulatorOpen);
  const setDeviceSimulatorOpen = useSettingsStore((state) => state.setDeviceSimulatorOpen);
  const [serverDelay, setServerDelay] = useState<SERVER_DELAY>(SERVER_DELAY.ZERO);
  const [scale, setScale] = useState<MODAL_SCALE>(MODAL_SCALE.XS);

  // Cursor tooltip state 
  const [cursorPosition, setCursorPosition] = useState<{
    relativeX: number;
    relativeY: number;
    deviceX: number;
    deviceY: number;
  } | null>(null);
  const [showCursorTooltip, setShowCursorTooltip] = useState(false);

  const timeoutId = useRef<NodeJS.Timeout | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);

  const deviceSimulatorPosition = useSettingsStore((state) => state.deviceSimulatorPosition);
  const selectedAppId = useSettingsStore((state) => state.selectedAppId);
  const availableApps = useSettingsStore((state) => state.availableApps);
  
  // Get selected app info to determine if it's a device app
  const selectedApp = availableApps.find((app: AppInfo) => app.appId === selectedAppId);
  const isDeviceApp = selectedApp?.appType === 'device';

  const { savePosition } = useDeviceSimulatorDrag(
    panelRef as React.RefObject<HTMLDivElement>,
    handleRef as React.RefObject<HTMLDivElement>,
    isModalOpen
  );

  useEffect(() => {
    if (!isModalOpen) {
      savePosition();
    }
  }, [isModalOpen, savePosition]);

  // Set default delay to 300ms for device apps once when simulator opens (do not re-run when user changes delay)
  useEffect(() => {
    if (isModalOpen && isDeviceApp) {
      setServerDelay((prev) => (prev === SERVER_DELAY.ZERO ? SERVER_DELAY.THREE_HUNDRED : prev));
    }
  }, [isModalOpen, isDeviceApp]);

  useEffect(() => {
    if (isModalOpen) {
      sendMessageToServer(WebSocketMessageEnum.StartHighlighting);
      useInspectionManager.getState().enableSimulatorInspection();
    } else {
      sendMessageToServer(WebSocketMessageEnum.StopHighlighting);
      useInspectionManager.getState().disableAllInspection();
    }
  }, [isModalOpen]);

  const handleInspectClick = () => {
    setDeviceSimulatorOpen(!isModalOpen);
    setShowCursorTooltip(false);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isModalOpen) {
      const { x, y } = getSimulatorCoordinates(e, scale);

      // relative coordinates
      const simulatorRect = e.currentTarget.getBoundingClientRect();
      const relativeX = e.clientX - simulatorRect.left;
      const relativeY = e.clientY - simulatorRect.top;

      // Update cursor position for tooltip relative coordinates
      setCursorPosition({
        relativeX,
        relativeY,
        deviceX: x,
        deviceY: y
      });
      setShowCursorTooltip(true);

      if (!timeoutId.current) {
        timeoutId.current = setTimeout(() => {
sendMessageToServer(
            WebSocketMessageEnum.HighlightItem,
            { x, y }
          );
          timeoutId.current = null;
        }, serverDelay);
      }
    } else {
      setShowCursorTooltip(false);
    }
  };

  const handleSelectCoordinates = (e: React.MouseEvent) => {
    const { x, y } = getSimulatorCoordinates(e, scale);
    if (e.shiftKey) {
sendMessageToServer(
        WebSocketMessageEnum.HighlightItemSelect,
        { x, y, isParent: true }
      );
      return;
    }
sendMessageToServer(
      WebSocketMessageEnum.HighlightItemSelect,
      { x, y, isParent: false }
    );
  };

    const isToolbar = variant === "toolbar";

    return (
      <div className={cn("relative flex items-center", !isToolbar && "mr-3")}>
        <Tooltip content={isModalOpen ? "Close Screen Simulator (s)" : "Screen Simulator (s)"} className="w-fit" delay={400}>
          <button
            className={cn(
              isToolbar ? toolbarButtonBase : "relative flex items-center cursor-pointer justify-center w-8 h-8 rounded-lg transition-all duration-200 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100",
              isModalOpen && isToolbar && "bg-cyan-500/20 border-cyan-400/60"
            )}
            onClick={handleInspectClick}
          >
            <svg className="w-full h-full min-w-5 min-h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="0.75" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="16" height="12" rx="1" />
                <path d="M11 6l1.5 4 1-1 2.5 1-2.5 4-1-2.5-1 1z" fill="currentColor" stroke="none" />
              </svg>
          </button>
        </Tooltip>

      {isModalOpen && createPortal(
        <div
          ref={panelRef}
          className="fixed bg-gray-800/95 border border-gray-600 rounded-lg shadow-[0_6px_18px_rgba(0,0,0,0.4)] overflow-hidden"
          style={{
            width: `${SIMULATOR_DIMENSIONS.width * scale}px`,
            height: `calc(${SIMULATOR_DIMENSIONS.height * scale}px + 2.5rem)`,
            zIndex: 100000,
            left: `${deviceSimulatorPosition.left || window.innerWidth / 2 - (SIMULATOR_DIMENSIONS.width * scale) / 2}px`,
            top: `${deviceSimulatorPosition.top || 50}px`,
          }}
        >
          {/* Movable header */}
          <div
            ref={handleRef}
            className="relative cursor-grab flex items-center justify-between py-1.5 px-2 border-b border-gray-600"
            style={{
              width: `${SIMULATOR_DIMENSIONS.width * scale}px`,
            }}
          >
            <SimulatorControls
              serverDelay={serverDelay}
              scale={scale}
              onServerDelayChange={setServerDelay}
              onScaleChange={setScale}
            />
            <Tooltip content="Minimize" className="w-fit shrink-0" delay={400}>
              <button
                onClick={handleInspectClick}
                className="p-1 rounded hover:bg-gray-700/80 text-cyan-200/80 hover:text-cyan-200"
              >
                —
              </button>
            </Tooltip>
          </div>

          {/* Simulator area */}
          <div
            className="relative bg-gray-800/95"
            style={{
              width: `${SIMULATOR_DIMENSIONS.width}px`,
              height: `${SIMULATOR_DIMENSIONS.height}px`,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
            onMouseMove={handleMouseMove}
            onClick={handleSelectCoordinates}
          />
        </div>,
        document.body
      )}
      <CursorTooltip
        cursorPosition={cursorPosition}
        showCursorTooltip={showCursorTooltip}
        panelRef={panelRef}
      />
    </div>
  );
};

export default DeviceSimulator;
