import { type RefObject } from "react";

interface CursorTooltipProps {
  cursorPosition: {
    relativeX: number;
    relativeY: number;
    deviceX: number;
    deviceY: number;
  } | null;
  showCursorTooltip: boolean;
  panelRef: RefObject<HTMLDivElement | null>;
}

export const CursorTooltip = ({
  cursorPosition,
  showCursorTooltip,
  panelRef
}: CursorTooltipProps) => {
  const getTooltipPosition = () => {
    if (!cursorPosition || !panelRef.current) return null;

    const simulatorRect = panelRef.current.getBoundingClientRect();
    const headerHeight = 40; // header height
    const tooltipHeight = 80; // tooltip height

    const left = simulatorRect.left + cursorPosition.relativeX + 25;
    let top = simulatorRect.top + cursorPosition.relativeY + 25;

    // If cursor is in header (top 40px), show tooltip below header
    if (cursorPosition.relativeY < headerHeight) {
      top = simulatorRect.top + headerHeight + 15; // offset from header
    }

    // Check if tooltip is not out of the simulator bottom
    const simulatorBottom = simulatorRect.bottom;
    if (top + tooltipHeight > simulatorBottom) {
      top = simulatorRect.top + cursorPosition.relativeY - tooltipHeight - 15;
    }

    return { left, top };
  };

  const tooltipPosition = getTooltipPosition();

  if (!showCursorTooltip || !tooltipPosition || !cursorPosition) {
    return null;
  }

  return (
    <div
      className="fixed z-50 bg-gray-900/95 text-white px-3 py-2 rounded-lg shadow-xl pointer-events-none border border-gray-600 backdrop-blur-sm"
      style={{
        left: tooltipPosition.left,
        top: tooltipPosition.top,
        fontSize: '12px',
        maxWidth: '200px'
      }}
    >
      <div className="text-gray-300 text-sm leading-tight">
        <div><span className="text-blue-300">Click:</span> Select Element</div>
        <div><span className="text-blue-300">⇧ Shift+Click:</span> Select Parent</div>
      </div>
      <div className="text-gray-300 mt-2 pt-1 border-t border-gray-600 text-sm">
        <div>Screen: ({Math.round(tooltipPosition.left - 25)}, {Math.round(tooltipPosition.top - 25)})</div>
        <div>Device: ({Math.round(cursorPosition.deviceX)}, {Math.round(cursorPosition.deviceY)})</div>
      </div>
    </div>
  );
};
