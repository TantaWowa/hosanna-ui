import {
  INITIAL_OFFSETS,
  MODAL_SCALE,
  SIMULATOR_DIMENSIONS,
} from "../constants";

function getDefaultPosition(scale: MODAL_SCALE): { left: number; top: number } {
  const width = SIMULATOR_DIMENSIONS.width * scale;
  const left = Math.max(0, window.innerWidth - width - INITIAL_OFFSETS.right);
  const top = INITIAL_OFFSETS.top;
  return { left, top };
}

function isOutOfBounds(
  pos: { left: number; top: number },
  scale: MODAL_SCALE
): boolean {
  const width = SIMULATOR_DIMENSIONS.width * scale;
  const height = SIMULATOR_DIMENSIONS.height * scale + 40;
  return (
    pos.left < 0 ||
    pos.top < 0 ||
    pos.left + width > window.innerWidth ||
    pos.top + height > window.innerHeight
  );
}

/**
 * Calculates the initial position of the simulator.
 * Uses saved position if valid and in bounds; otherwise uses default.
 */
export function getInitialSimulatorPosition(
  savedPosition: { left: number; top: number },
  scale: MODAL_SCALE
): { left: number; top: number } {
  const isSavedPosition =
    savedPosition.left !== undefined &&
    savedPosition.top !== undefined &&
    (savedPosition.left !== 100 || savedPosition.top !== 100);

  if (isSavedPosition && !isOutOfBounds(savedPosition, scale)) {
    return savedPosition;
  }

  return getDefaultPosition(scale);
}
