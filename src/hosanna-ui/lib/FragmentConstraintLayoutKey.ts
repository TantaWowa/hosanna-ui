import type { ViewStatus } from '../hosanna-api';
import type { IViewFragmentStyle } from '../views/lib/AppConfig';
import { stableComputedSignature } from './FragmentComputed';
import type { ComputedValueMap } from './FragmentComputed';

export type FragmentLayoutCacheKeyMode = 'full' | 'geometry';

export interface IFragmentLayoutCacheKeyInput {
  styleLayoutRevision: number;
  styleKey: string;
  cellWidth: number;
  cellHeight: number;
  viewStatus?: ViewStatus;
  computed?: ComputedValueMap;
  includeFocusStatus?: boolean;
  /** Resolved content height after probe pass (content-height styles). */
  contentHeight?: number;
}

export function buildGeometryLayoutCacheKey(input: IFragmentLayoutCacheKeyInput): string {
  const parts: unknown[] = [
    'geo',
    input.styleLayoutRevision,
    input.styleKey,
    input.cellWidth,
    input.cellHeight,
  ];
  if (input.contentHeight !== undefined) {
    parts.push(input.contentHeight);
  }
  if (input.includeFocusStatus) {
    parts.push(input.viewStatus);
  }
  return JSON.stringify(parts);
}

export function buildFullLayoutCacheKey(input: IFragmentLayoutCacheKeyInput): string {
  const parts: unknown[] = [
    'full',
    input.styleLayoutRevision,
    input.styleKey,
    input.cellWidth,
    input.cellHeight,
  ];
  if (input.contentHeight !== undefined) {
    parts.push(input.contentHeight);
  }
  if (input.includeFocusStatus) {
    parts.push(input.viewStatus);
  }
  if (input.computed) {
    parts.push(stableComputedSignature(input.computed));
  }
  return JSON.stringify(parts);
}

export function resolveLayoutCacheKey(
  fragmentStyle: IViewFragmentStyle | undefined,
  input: IFragmentLayoutCacheKeyInput,
): string | undefined {
  if (!fragmentStyle?.cacheFragmentConstraintLayout) {
    return undefined;
  }
  const mode: FragmentLayoutCacheKeyMode = fragmentStyle.cacheFragmentConstraintLayoutKeyMode ?? 'full';
  if (mode === 'geometry') {
    return buildGeometryLayoutCacheKey(input);
  }
  return buildFullLayoutCacheKey(input);
}
