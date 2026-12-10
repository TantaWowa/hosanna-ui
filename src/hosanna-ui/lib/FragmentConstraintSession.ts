/**
 * Reusable bounds memo for one cell bind (static + dynamic constraint passes).
 * Cleared at bind start / fragment release; not reset between passes in the same bind.
 */

export interface IFragmentConstraintBoundsEntry {
  x: number;
  y: number;
  width: number;
  height: number;
}

export class FragmentConstraintSession {
  boundsCacheByNodeId: Record<string, IFragmentConstraintBoundsEntry> = {};

  clear(): void {
    this.boundsCacheByNodeId = {};
  }
}
