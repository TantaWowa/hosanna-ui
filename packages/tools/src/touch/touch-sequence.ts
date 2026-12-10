export interface TouchPoint {
  x: number;
  y: number;
}

export type TouchSequencePhase = 'start' | 'move' | 'end' | 'cancel';

export interface TouchSequenceEvent {
  phase: TouchSequencePhase;
  x: number;
  y: number;
  atMs: number;
}

export interface TouchSequencePayload {
  coordinateSpace: 'scene';
  pointerId: number;
  pointerType: string;
  events: TouchSequenceEvent[];
}

export interface TouchSequenceOptions {
  pointerId?: number;
  pointerType?: string;
}

export interface MovingTouchSequenceOptions extends TouchSequenceOptions {
  durationMs?: number;
  speedPxPerSecond?: number;
}

const DEFAULT_TAP_HOLD_MS = 50;
const DEFAULT_LONG_PRESS_HOLD_MS = 650;
const DEFAULT_SWIPE_DURATION_MS = 250;
const MAX_SEQUENCE_DURATION_MS = 30_000;
const MAX_SEQUENCE_EVENTS = 512;
const FRAME_INTERVAL_MS = 16;

function finiteNumber(value: number, name: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`${name} must be a finite number`);
  }
  return value;
}

function validPoint(point: TouchPoint, name: string): TouchPoint {
  return {
    x: finiteNumber(point.x, `${name}.x`),
    y: finiteNumber(point.y, `${name}.y`),
  };
}
function validDuration(value: number, name: string): number {
  finiteNumber(value, name);
  if (value < 1 || value > MAX_SEQUENCE_DURATION_MS) {
    throw new Error(`${name} must be between 1 and ${MAX_SEQUENCE_DURATION_MS}ms`);
  }
  return Math.round(value);
}

function pointerOptions(options: TouchSequenceOptions): Pick<TouchSequencePayload, 'coordinateSpace' | 'pointerId' | 'pointerType'> {
  const pointerId = options.pointerId ?? 0;
  if (!Number.isInteger(pointerId) || pointerId < 0) {
    throw new Error('pointerId must be a non-negative integer');
  }
  const pointerType = options.pointerType ?? 'touch';
  if (!pointerType.trim()) {
    throw new Error('pointerType must be a non-empty string');
  }
  return { coordinateSpace: 'scene', pointerId, pointerType };
}

export function resolveTouchDuration(
  from: TouchPoint,
  to: TouchPoint,
  options: Pick<MovingTouchSequenceOptions, 'durationMs' | 'speedPxPerSecond'> = {},
): number {
  const start = validPoint(from, 'from');
  const end = validPoint(to, 'to');
  if (options.durationMs !== undefined && options.speedPxPerSecond !== undefined) {
    throw new Error('Specify durationMs or speedPxPerSecond, not both');
  }
  if (options.speedPxPerSecond !== undefined) {
    const speed = finiteNumber(options.speedPxPerSecond, 'speedPxPerSecond');
    if (speed <= 0) throw new Error('speedPxPerSecond must be greater than zero');
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    return validDuration(Math.max(1, (distance / speed) * 1000), 'calculated duration');
  }
  return validDuration(options.durationMs ?? DEFAULT_SWIPE_DURATION_MS, 'durationMs');
}

export function buildTapTouchSequence(
  point: TouchPoint,
  options: TouchSequenceOptions & { holdMs?: number } = {},
): TouchSequencePayload {
  const position = validPoint(point, 'point');
  const holdMs = validDuration(options.holdMs ?? DEFAULT_TAP_HOLD_MS, 'holdMs');
  return {
    ...pointerOptions(options),
    events: [
      { phase: 'start', ...position, atMs: 0 },
      { phase: 'end', ...position, atMs: holdMs },
    ],
  };
}

export function buildLongPressTouchSequence(
  point: TouchPoint,
  options: TouchSequenceOptions & { holdMs?: number } = {},
): TouchSequencePayload {
  return buildTapTouchSequence(point, {
    ...options,
    holdMs: options.holdMs ?? DEFAULT_LONG_PRESS_HOLD_MS,
  });
}

export function buildMovingTouchSequence(
  from: TouchPoint,
  to: TouchPoint,
  options: MovingTouchSequenceOptions = {},
): TouchSequencePayload {
  const start = validPoint(from, 'from');
  const end = validPoint(to, 'to');
  const durationMs = resolveTouchDuration(start, end, options);
  const segmentCount = Math.min(
    MAX_SEQUENCE_EVENTS - 1,
    Math.max(2, Math.ceil(durationMs / FRAME_INTERVAL_MS)),
  );
  const events: TouchSequenceEvent[] = [];
  for (let index = 0; index <= segmentCount; index++) {
    const progress = index / segmentCount;
    events.push({
      phase: index === 0 ? 'start' : index === segmentCount ? 'end' : 'move',
      x: start.x + ((end.x - start.x) * progress),
      y: start.y + ((end.y - start.y) * progress),
      atMs: Math.round(durationMs * progress),
    });
  }
  return {
    ...pointerOptions(options),
    events,
  };
}
