export type Point = [number, number];

export type RuntimeFocusSlot =
  | { kind: 'cell'; rowIndex: number; itemIndex: number }
  | { kind: 'header' | 'footer'; rowIndex: number };

export interface RuntimeGeometryRow {
  rowIndex: number;
  rowLabel: string;
  isHidden?: boolean;
  isSticky: boolean;
  translation: Point;
  virtualX?: number;
  targetVirtualX?: number;
  cells: Array<{ cellIndex: number; translation: Point; size?: Point }>;
}

export interface RuntimeGeometryCapture {
  fixture?: string;
  variant?: string;
  strategy: 'floating' | 'fixed' | 'hybrid' | 'mixed-horizontal';
  scenario:
    | 'initial'
    | 'single-down'
    | 'long-press-down'
    | 'long-press-up'
    | 'long-press-down-interior-stop'
    | 'long-press-up-interior-stop'
    | 'long-press-down-from-header'
    | 'rapid-down'
    | 'rapid-up'
    | 'rapid-down-up'
    | `composed-${string}`
    | `tab-${string}`
    | `horizontal-${string}`
    | `single-down-${string}`
    | `single-up-${string}`
    | `programmatic-${string}`;
  focusedIndices: Point;
  targetIndices?: Point;
  virtualY: number;
  targetVirtualY: number;
  isAnimating: boolean;
  visibleRange: Point;
  stickyRowIndices: number[];
  stickyLifecycle?: number[][];
  selectedTab?: string;
  virtualX?: number;
  horizontalTraversal?: { rowId: string; direction: 'right' | 'left'; step: number };
  programmaticStep?: number;
  trajectory?: ScrollTrajectoryFrame[];
  focusIndicator?: { translation: Point; size: Point; visible: boolean };
  focusSlot?: RuntimeFocusSlot;
  supplementaryFocusTrajectory?: RuntimeFocusSlot[];
  rows: RuntimeGeometryRow[];
}

export interface ScrollTrajectoryFrame {
  elapsed: number;
  focusedIndices: Point;
  targetIndices: Point;
  virtualY: number;
  targetVirtualY: number;
  isAnimating: boolean;
  stickyRowIndices: number[];
  focusIndicator?: { translation: Point; size: Point; visible: boolean };
  focusSlot?: RuntimeFocusSlot;
  rows: RuntimeGeometryRow[];
}

export interface GeometryContract extends Omit<RuntimeGeometryCapture, 'rows'> {
  rows: RuntimeGeometryRow[];
}

const roundPoint = ([x, y]: Point): Point => [Math.round(x), Math.round(y)];

/**
 * Removes animation sampling noise while retaining observable pixel geometry.
 * Callers must supply only active rows/cells; stale pooled nodes are not part
 * of the behavioral contract.
 */
export function normalizeGeometryCapture(capture: RuntimeGeometryCapture): GeometryContract {
  return {
    ...capture,
    virtualY: Math.round(capture.virtualY),
    targetVirtualY: Math.round(capture.targetVirtualY),
    ...(capture.focusIndicator ? {
      focusIndicator: {
        ...capture.focusIndicator,
        translation: roundPoint(capture.focusIndicator.translation),
        size: roundPoint(capture.focusIndicator.size),
      },
    } : {}),
    ...(capture.trajectory ? {
      trajectory: capture.trajectory.map((frame) => ({
        ...frame,
        virtualY: Math.round(frame.virtualY),
        targetVirtualY: Math.round(frame.targetVirtualY),
        ...(frame.focusIndicator ? {
          focusIndicator: {
            ...frame.focusIndicator,
            translation: roundPoint(frame.focusIndicator.translation),
            size: roundPoint(frame.focusIndicator.size),
          },
        } : {}),
        rows: frame.rows.map(normalizeRow),
      })),
    } : {}),
    rows: capture.rows.map(normalizeRow),
  };
}

function normalizeRow(row: RuntimeGeometryRow): RuntimeGeometryRow {
  return {
    ...row,
    translation: roundPoint(row.translation),
    ...(typeof row.virtualX === 'number' ? { virtualX: Math.round(row.virtualX) } : {}),
    ...(typeof row.targetVirtualX === 'number' ? { targetVirtualX: Math.round(row.targetVirtualX) } : {}),
    cells: row.cells.map((cell) => ({
      ...cell,
      translation: roundPoint(cell.translation),
      ...(cell.size ? { size: roundPoint(cell.size) } : {}),
    })),
  };
}
