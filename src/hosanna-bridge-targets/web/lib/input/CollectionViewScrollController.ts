import type { CollectionViewPointerAxis, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { getScrollDirection } from './scroll-utils';
import type { PointerDragDelta, PointerPoint, ScrollController, ScrollEvent, ScrollExtentStrategy } from './scroll-utils';
import { getInputDebugViewId, logInputAdapterDebug } from './input-debug-log';

const MOMENTUM_DECELERATION_PER_FRAME = 0.92;
const MIN_MOMENTUM_VELOCITY = 0.025;
const MOMENTUM_FLING_MULTIPLIER = 1.35;
const MAX_MOMENTUM_VELOCITY = 3.0;
const MAX_MOMENTUM_DELTA_PER_TICK = 120;
const DRAG_AXIS_LOCK_THRESHOLD = 10;
const VELOCITY_SAMPLE_WINDOW_MS = 100;
const MIN_VELOCITY_SAMPLE_DURATION_MS = 16;
const VELOCITY_SAMPLE_STALE_MS = 80;

interface DragVelocitySample {
  timestamp: number;
  totalDeltaX: number;
  totalDeltaY: number;
}

function shouldLogFrameDebugSample(count: number): boolean {
  return count <= 2 || count % 20 === 0;
}

function shouldLogMomentumDebugSample(count: number): boolean {
  return count === 1 || count === 10 || count === 30 || count === 60;
}

export class CollectionViewScrollController implements ScrollController {
  private readonly cv: CollectionViewView;
  private velocityX = 0;
  private velocityY = 0;
  private isMomentumActive = false;
  private isDragging = false;
  private dragAxis: CollectionViewPointerAxis | undefined;
  private dragStartPoint: PointerPoint | undefined;
  private lastPointerPoint: PointerPoint | undefined;
  private lastDragTimestamp = 0;
  private dragUpdateLogCount = 0;
  private momentumLogCount = 0;
  private velocitySamples: DragVelocitySample[] = [];

  constructor(cv: CollectionViewView, private readonly extentStrategy: ScrollExtentStrategy = 'hard-stop') {
    this.cv = cv;
  }

  beginScroll(event: ScrollEvent): boolean | void {
    if (event.source === 'wheel') {
      return this.applyWheelScroll(event);
    }

    this.isDragging = true;
    this.isMomentumActive = false;
    this.velocityX = 0;
    this.velocityY = 0;
    this.dragAxis = undefined;
    this.dragStartPoint = { x: event.x, y: event.y };
    this.lastPointerPoint = { x: event.x, y: event.y };
    this.lastDragTimestamp = event.timestamp ?? performance.now();
    this.dragUpdateLogCount = 0;
    this.momentumLogCount = 0;
    this.velocitySamples = [{
      timestamp: this.lastDragTimestamp,
      totalDeltaX: 0,
      totalDeltaY: 0,
    }];
    this.cv.suppressPointerFocusIndicator();
    const pointerSession = this.cv.beginPointerScrollSession({ x: event.x, y: event.y });
    this.log('beginScroll', {
      source: event.source,
      phase: event.phase,
      scrollType: event.scrollType,
      direction: event.direction,
      x: event.x,
      y: event.y,
      pointerSession,
    });
  }

  updateScroll(event: ScrollEvent): boolean | void {
    if (event.source === 'wheel') {
      return this.applyWheelScroll(event);
    }
    if (!this.isDragging) {
      this.log('updateScroll.ignored', {
        reason: 'notDragging',
        source: event.source,
        phase: event.phase,
        x: event.x,
        y: event.y,
        direction: event.direction,
      });
      return;
    }

    const delta: PointerDragDelta = {
      deltaX: event.deltaX ?? 0,
      deltaY: event.deltaY ?? 0,
      totalDeltaX: event.totalDeltaX ?? 0,
      totalDeltaY: event.totalDeltaY ?? 0,
      timestamp: event.timestamp,
    };

    if (!this.dragAxis) {
      const absX = Math.abs(delta.totalDeltaX);
      const absY = Math.abs(delta.totalDeltaY);
      if (Math.max(absX, absY) < DRAG_AXIS_LOCK_THRESHOLD) {
        this.log('axisPending', {
          threshold: DRAG_AXIS_LOCK_THRESHOLD,
          totalDeltaX: delta.totalDeltaX,
          totalDeltaY: delta.totalDeltaY,
        });
        return;
      }
      const resolvedDirection = event.direction === 'unknown'
        ? getScrollDirection(delta.totalDeltaX, delta.totalDeltaY)
        : event.direction;
      if (resolvedDirection === 'unknown') {
        this.log('axisUnknown', {
          totalDeltaX: delta.totalDeltaX,
          totalDeltaY: delta.totalDeltaY,
        });
        return;
      }
      this.dragAxis = resolvedDirection;
      this.log('axisLocked', {
        axis: this.dragAxis,
        totalDeltaX: delta.totalDeltaX,
        totalDeltaY: delta.totalDeltaY,
      });
      if (this.dragAxis === 'horizontal') {
        const canScrollHorizontally = this.cv.updatePointerScrollSession({
          deltaX: 0,
          deltaY: 0,
          totalDeltaX: 0,
          totalDeltaY: 0,
          axis: 'horizontal',
          extentStrategy: this.extentStrategy,
        });
        if (!canScrollHorizontally) {
          this.log('horizontalRejected', {
            totalDeltaX: delta.totalDeltaX,
            totalDeltaY: delta.totalDeltaY,
          });
          this.cancelScroll(event);
          return;
        }
      }
    }

    const now = event.timestamp ?? performance.now();
    const elapsed = Math.max(1, now - this.lastDragTimestamp);
    this.lastDragTimestamp = now;
    const instantVelocityX = delta.deltaX / elapsed;
    const instantVelocityY = delta.deltaY / elapsed;

    this.velocityX = this.dragAxis === 'horizontal' ? this.blendVelocity(this.velocityX, instantVelocityX) : 0;
    this.velocityY = this.dragAxis === 'vertical' ? this.blendVelocity(this.velocityY, instantVelocityY) : 0;
    this.recordVelocitySample(now, delta);
    this.lastPointerPoint = { x: event.x, y: event.y };
    const handled = this.cv.updatePointerScrollSession({ ...delta, axis: this.dragAxis, extentStrategy: this.extentStrategy });
    const shouldLogDragUpdate = this.shouldLogDragUpdateSample();
    if (!handled) {
      this.velocityX = 0;
      this.velocityY = 0;
      if (shouldLogDragUpdate) {
        this.log('updateScroll.boundary', {
          axis: this.dragAxis,
          deltaX: delta.deltaX,
          deltaY: delta.deltaY,
          totalDeltaX: delta.totalDeltaX,
          totalDeltaY: delta.totalDeltaY,
          sample: this.dragUpdateLogCount,
        });
      }
    }
    if (shouldLogDragUpdate) {
      this.log('updateScroll', {
        axis: this.dragAxis,
        deltaX: delta.deltaX,
        deltaY: delta.deltaY,
        totalDeltaX: delta.totalDeltaX,
        totalDeltaY: delta.totalDeltaY,
        velocityX: this.velocityX,
        velocityY: this.velocityY,
        sample: this.dragUpdateLogCount,
      });
    }
  }

  endScroll(event: ScrollEvent): void {
    if (!this.isDragging) {
      this.log('endScroll.ignored', {
        reason: 'notDragging',
        source: event.source,
        phase: event.phase,
        x: event.x,
        y: event.y,
      });
      return;
    }
    this.isDragging = false;
    this.lastPointerPoint = { x: event.x, y: event.y };

    const releaseVelocity = this.getReleaseVelocity(event.timestamp ?? performance.now());
    this.velocityX = this.dragAxis === 'horizontal' ? releaseVelocity.velocityX : 0;
    this.velocityY = this.dragAxis === 'vertical' ? releaseVelocity.velocityY : 0;

    const activeVelocity = this.dragAxis === 'horizontal' ? this.velocityX : this.velocityY;
    if (Math.abs(activeVelocity) > MIN_MOMENTUM_VELOCITY) {
      this.velocityX = this.clampMomentumVelocity(this.velocityX * MOMENTUM_FLING_MULTIPLIER);
      this.velocityY = this.clampMomentumVelocity(this.velocityY * MOMENTUM_FLING_MULTIPLIER);
      this.isMomentumActive = true;
      this.momentumLogCount = 0;
      this.log('endScroll.startMomentum', {
        axis: this.dragAxis,
        velocityX: this.velocityX,
        velocityY: this.velocityY,
        releaseVelocityX: releaseVelocity.velocityX,
        releaseVelocityY: releaseVelocity.velocityY,
        sampleDuration: releaseVelocity.duration,
      });
      return;
    }

    this.log('endScroll.finish', {
      axis: this.dragAxis,
      x: event.x,
      y: event.y,
    });
    this.finishPointerSession({ x: event.x, y: event.y });
  }

  cancelScroll(_event?: ScrollEvent): void {
    this.log('cancelScroll', {
      axis: this.dragAxis,
      source: _event?.source,
      phase: _event?.phase,
      x: _event?.x,
      y: _event?.y,
    });
    this.isDragging = false;
    this.isMomentumActive = false;
    this.velocityX = 0;
    this.velocityY = 0;
    this.dragAxis = undefined;
    this.dragStartPoint = undefined;
    this.lastPointerPoint = undefined;
    this.lastDragTimestamp = 0;
    this.dragUpdateLogCount = 0;
    this.momentumLogCount = 0;
    this.velocitySamples = [];
    this.cv.cancelPointerScrollSession();
  }

  beginPointerDrag(point: PointerPoint): void {
    this.beginScroll({
      ...point,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'unknown',
    });
  }

  updatePointerDrag(delta: PointerDragDelta): void {
    const point = this.dragStartPoint ?? this.lastPointerPoint ?? { x: 0, y: 0 };
    this.updateScroll({
      x: point.x + delta.totalDeltaX,
      y: point.y + delta.totalDeltaY,
      phase: 'update',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: getScrollDirection(delta.totalDeltaX, delta.totalDeltaY),
      ...delta,
    });
  }

  endPointerDrag(point: PointerPoint): void {
    this.endScroll({
      ...point,
      phase: 'end',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: this.dragAxis ?? 'unknown',
    });
  }

  cancelPointerDrag(): void {
    this.cancelScroll();
  }

  tick(delta: number): void {
    if (!this.isMomentumActive || !this.dragAxis) return;

    const elapsed = Math.max(1, delta);
    const decay = Math.pow(MOMENTUM_DECELERATION_PER_FRAME, elapsed / 16.67);
    this.velocityX *= decay;
    this.velocityY *= decay;
    const activeVelocity = this.dragAxis === 'horizontal' ? this.velocityX : this.velocityY;
    if (Math.abs(activeVelocity) < MIN_MOMENTUM_VELOCITY) {
      this.log('momentum.finish', {
        axis: this.dragAxis,
        velocityX: this.velocityX,
        velocityY: this.velocityY,
      });
      this.finishPointerSession(this.lastPointerPoint);
      return;
    }

    const momentumDelta = this.clampMomentumDelta(activeVelocity * elapsed);
    const deltaX = this.dragAxis === 'horizontal' ? momentumDelta : 0;
    const deltaY = this.dragAxis === 'vertical' ? momentumDelta : 0;
    const handled = this.cv.updatePointerScrollSession({
      deltaX,
      deltaY,
      totalDeltaX: deltaX,
      totalDeltaY: deltaY,
      axis: this.dragAxis,
      extentStrategy: this.extentStrategy,
    });
    if (!handled) {
      this.log('momentum.boundary', {
        axis: this.dragAxis,
        deltaX,
        deltaY,
        velocityX: this.velocityX,
        velocityY: this.velocityY,
      });
      this.finishPointerSession(this.lastPointerPoint);
      return;
    }
    if (this.shouldLogMomentumSample()) {
      this.log('momentum.tick', {
        axis: this.dragAxis,
        deltaX,
        deltaY,
        velocityX: this.velocityX,
        velocityY: this.velocityY,
        sample: this.momentumLogCount,
      });
    }
  }

  get isActive(): boolean {
    return this.isDragging || this.isMomentumActive;
  }

  private finishPointerSession(point: PointerPoint | undefined): void {
    this.log('finishPointerSession', {
      axis: this.dragAxis,
      x: point?.x,
      y: point?.y,
    });
    this.isMomentumActive = false;
    this.velocityX = 0;
    this.velocityY = 0;
    this.cv.endPointerScrollSession(point);
    this.dragAxis = undefined;
    this.dragStartPoint = undefined;
    this.lastPointerPoint = undefined;
    this.lastDragTimestamp = 0;
    this.dragUpdateLogCount = 0;
    this.momentumLogCount = 0;
    this.velocitySamples = [];
  }

  private blendVelocity(previous: number, next: number): number {
    if (previous === 0) return next;
    return previous * 0.35 + next * 0.65;
  }

  private clampMomentumDelta(delta: number): number {
    return Math.max(-MAX_MOMENTUM_DELTA_PER_TICK, Math.min(MAX_MOMENTUM_DELTA_PER_TICK, delta));
  }

  private clampMomentumVelocity(velocity: number): number {
    return Math.max(-MAX_MOMENTUM_VELOCITY, Math.min(MAX_MOMENTUM_VELOCITY, velocity));
  }

  private recordVelocitySample(timestamp: number, delta: PointerDragDelta): void {
    this.velocitySamples.push({
      timestamp,
      totalDeltaX: delta.totalDeltaX,
      totalDeltaY: delta.totalDeltaY,
    });

    const earliestTimestamp = timestamp - VELOCITY_SAMPLE_WINDOW_MS;
    while (this.velocitySamples.length > 2 && this.velocitySamples[0].timestamp < earliestTimestamp) {
      this.velocitySamples.shift();
    }
  }

  private getReleaseVelocity(releaseTimestamp: number): { velocityX: number; velocityY: number; duration: number } {
    const latest = this.velocitySamples[this.velocitySamples.length - 1];
    if (!latest) {
      return { velocityX: this.velocityX, velocityY: this.velocityY, duration: 0 };
    }

    if (releaseTimestamp - latest.timestamp > VELOCITY_SAMPLE_STALE_MS) {
      return { velocityX: 0, velocityY: 0, duration: releaseTimestamp - latest.timestamp };
    }

    const earliest = this.velocitySamples[0];
    const duration = latest.timestamp - earliest.timestamp;
    if (duration < MIN_VELOCITY_SAMPLE_DURATION_MS) {
      return { velocityX: this.velocityX, velocityY: this.velocityY, duration };
    }

    return {
      velocityX: (latest.totalDeltaX - earliest.totalDeltaX) / duration,
      velocityY: (latest.totalDeltaY - earliest.totalDeltaY) / duration,
      duration,
    };
  }

  private applyWheelScroll(event: ScrollEvent): boolean {
    const deltaX = event.deltaX ?? 0;
    const deltaY = event.deltaY ?? 0;
    const isHorizontal = event.direction === 'horizontal';
    this.cv.suppressPointerFocusIndicator();
    const pointerSession = this.cv.beginPointerScrollSession({ x: event.x, y: event.y });
    const handled = this.cv.updatePointerScrollSession({
      deltaX: isHorizontal ? -deltaX : 0,
      deltaY: isHorizontal ? 0 : -deltaY,
      totalDeltaX: isHorizontal ? -deltaX : 0,
      totalDeltaY: isHorizontal ? 0 : -deltaY,
      axis: isHorizontal ? 'horizontal' : 'vertical',
      extentStrategy: this.extentStrategy,
    });
    this.log('wheel', {
      source: event.source,
      phase: event.phase,
      scrollType: event.scrollType,
      x: event.x,
      y: event.y,
      pointerSession,
      direction: event.direction,
      axis: isHorizontal ? 'horizontal' : 'vertical',
      deltaX,
      deltaY,
      handled,
    });
    if (!handled) {
      this.cv.cancelPointerScrollSession();
      return false;
    }
    this.cv.endPointerScrollSession({ x: event.x, y: event.y });
    return true;
  }

  private log(eventName: string, data: Record<string, unknown>): void {
    logInputAdapterDebug('CollectionViewScrollController', eventName, {
      collectionView: getInputDebugViewId(this.cv),
      ...data,
    });
  }

  private shouldLogDragUpdateSample(): boolean {
    this.dragUpdateLogCount += 1;
    return shouldLogFrameDebugSample(this.dragUpdateLogCount);
  }

  private shouldLogMomentumSample(): boolean {
    this.momentumLogCount += 1;
    return shouldLogMomentumDebugSample(this.momentumLogCount);
  }
}
