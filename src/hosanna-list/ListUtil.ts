/**
 * Utility function to clamp a number within a specified range.
 * Ensures that the value does not exceed the given minimum or maximum bounds.
 *
 * @param value - The number to clamp.
 * @param min - The minimum allowable value.
 * @param max - The maximum allowable value.
 * @returns The clamped value, constrained between `min` and `max`.
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
