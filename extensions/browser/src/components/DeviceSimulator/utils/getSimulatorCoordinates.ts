import { MODAL_SCALE } from "../constants";

/**
 * Calculates the coordinates based on the mouse position in the simulator
 */

export function getSimulatorCoordinates(
  mouseEvent: React.MouseEvent,
  scale: MODAL_SCALE
): { x: number; y: number } {
  const rect = mouseEvent.currentTarget.getBoundingClientRect();
  const x = Math.max(0, Math.round((mouseEvent.clientX - rect.left) / scale));
  const y = Math.max(0, Math.round((mouseEvent.clientY - rect.top) / scale));
  return { x, y };
}
