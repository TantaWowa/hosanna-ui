import { getScrollDirection } from './scroll-utils';
import type { PointerDragDelta, PointerPoint, ScrollController, ScrollEvent, ScrollExtentStrategy } from './scroll-utils';
import { getInputDebugViewId, logInputAdapterDebug } from './input-debug-log';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';

/**
 * Structural contract a view must satisfy for this controller to drive it.
 * ScrollViewView implements it natively; ScrollContainerView mirrors the same
 * `currentScrollPosition` / `setExternalScrollOffset` surface so pointer and
 * wheel input adapters can speak to both through one controller.
 */
export interface PointerScrollHost {
  currentScrollPosition: [number, number];
  horizontalAlignment?: ScrollHorizontalAlignment;
  verticalAlignment?: ScrollVerticalAlignment;
  setExternalScrollOffset(x: number, y: number, extentStrategy?: ScrollExtentStrategy): void;
  getPointInLocalCoordinates(point: { x: number; y: number }): { x: number; y: number };
}

const MOMENTUM_DECELERATION_PER_FRAME = 0.92;
const MIN_MOMENTUM_VELOCITY = 0.025;
const MOMENTUM_FLING_MULTIPLIER = 1.35;
const MAX_MOMENTUM_VELOCITY = 3.0;
const MAX_MOMENTUM_DELTA_PER_TICK = 120;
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

export class ScrollViewScrollController implements ScrollController {
  private readonly sv: PointerScrollHost;
  private velocityX = 0;
  private velocityY = 0;
  private isMomentumActive = false;
  private isDragging = false;
  private lastDragTimestamp = 0;
  private dragUpdateLogCount = 0;
  private momentumLogCount = 0;
  private velocitySamples: DragVelocitySample[] = [];

  constructor(sv: PointerScrollHost, private readonly extentStrategy: ScrollExtentStrategy = 'hard-stop') {
    this.sv = sv;
  }

  beginScroll(event: ScrollEvent): boolean | void {
    if (event.source === 'wheel') {
      const [localDeltaX, localDeltaY] = this.constrainDeltaToEnabledAxes(
        ...this.toLocalDelta(event.deltaX ?? 0, event.deltaY ?? 0)
      );
      const scrollPosition = this.applyDelta(-localDeltaX, -localDeltaY);
      this.log('wheel', {
        source: event.source,
        phase: event.phase,
        scrollType: event.scrollType,
        x: event.x,
        y: event.y,
        deltaX: event.deltaX ?? 0,
        deltaY: event.deltaY ?? 0,
        direction: event.direction,
        ...scrollPosition,
      });
      return true;
    }

    this.isDragging = true;
    this.isMomentumActive = false;
    this.velocityX = 0;
    this.velocityY = 0;
    this.lastDragTimestamp = event.timestamp ?? performance.now();
    this.dragUpdateLogCount = 0;
    this.momentumLogCount = 0;
    this.velocitySamples = [{
      timestamp: this.lastDragTimestamp,
      totalDeltaX: 0,
      totalDeltaY: 0,
    }];
    this.log('beginScroll', {
      source: event.source,
      phase: event.phase,
      scrollType: event.scrollType,
      x: event.x,
      y: event.y,
      direction: event.direction,
    });
  }

  updateScroll(event: ScrollEvent): boolean | void {
    if (event.source === 'wheel') {
      const [localDeltaX, localDeltaY] = this.toLocalDelta(event.deltaX ?? 0, event.deltaY ?? 0);
      const scrollPosition = this.applyDelta(-localDeltaX, -localDeltaY);
      this.log('wheel.updateScroll', {
        source: event.source,
        phase: event.phase,
        scrollType: event.scrollType,
        x: event.x,
        y: event.y,
        deltaX: event.deltaX ?? 0,
        deltaY: event.deltaY ?? 0,
        direction: event.direction,
        ...scrollPosition,
      });
      return true;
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
    const timestamp = event.timestamp ?? performance.now();
    // Convert scene-space pointer deltas into the ScrollView's local space so drag and the derived
    // momentum stay pixel-accurate when the ScrollView (or an ancestor) is rendered at a non-1 scale.
    const [deltaX, deltaY] = this.constrainDeltaToEnabledAxes(
      ...this.toLocalDelta(event.deltaX ?? 0, event.deltaY ?? 0)
    );
    const hasTotalDelta = event.totalDeltaX !== undefined || event.totalDeltaY !== undefined;
    const [totalDeltaX, totalDeltaY] = hasTotalDelta
      ? this.constrainDeltaToEnabledAxes(
        ...this.toLocalDelta(event.totalDeltaX ?? 0, event.totalDeltaY ?? 0)
      )
      : [undefined, undefined];
    const elapsed = Math.max(1, timestamp - this.lastDragTimestamp);
    this.lastDragTimestamp = timestamp;
    this.velocityX = deltaX / elapsed;
    this.velocityY = deltaY / elapsed;
    this.recordVelocitySample(timestamp, totalDeltaX, totalDeltaY, deltaX, deltaY);
    const scrollPosition = this.applyDelta(deltaX, deltaY);
    if (this.shouldLogDragUpdateSample()) {
      this.log('updateScroll', {
        source: event.source,
        phase: event.phase,
        scrollType: event.scrollType,
        deltaX,
        deltaY,
        totalDeltaX,
        totalDeltaY,
        velocityX: this.velocityX,
        velocityY: this.velocityY,
        direction: event.direction,
        ...scrollPosition,
        sample: this.dragUpdateLogCount,
      });
    }
  }

  endScroll(_event: ScrollEvent): void {
    if (!this.isDragging) {
      this.log('endScroll.ignored', {
        reason: 'notDragging',
        source: _event.source,
        phase: _event.phase,
        x: _event.x,
        y: _event.y,
      });
      return;
    }
    this.isDragging = false;
    const releaseVelocity = this.getReleaseVelocity(_event.timestamp ?? performance.now());
    // Gate momentum on the raw release velocity (matching CollectionViewScrollController) so the
    // fling multiplier cannot push a sub-threshold release over MIN_MOMENTUM_VELOCITY and cause drift.
    if (Math.abs(releaseVelocity.velocityX) > MIN_MOMENTUM_VELOCITY || Math.abs(releaseVelocity.velocityY) > MIN_MOMENTUM_VELOCITY) {
      this.velocityX = this.clampMomentumVelocity(releaseVelocity.velocityX * MOMENTUM_FLING_MULTIPLIER);
      this.velocityY = this.clampMomentumVelocity(releaseVelocity.velocityY * MOMENTUM_FLING_MULTIPLIER);
      this.isMomentumActive = true;
      this.momentumLogCount = 0;
      this.log('endScroll.startMomentum', {
        source: _event.source,
        phase: _event.phase,
        velocityX: this.velocityX,
        velocityY: this.velocityY,
        releaseVelocityX: releaseVelocity.velocityX,
        releaseVelocityY: releaseVelocity.velocityY,
        sampleDuration: releaseVelocity.duration,
      });
      return;
    }
    this.log('endScroll.finish', {
      source: _event.source,
      phase: _event.phase,
      velocityX: this.velocityX,
      velocityY: this.velocityY,
      releaseVelocityX: releaseVelocity.velocityX,
      releaseVelocityY: releaseVelocity.velocityY,
      sampleDuration: releaseVelocity.duration,
    });
    this.resetVelocityState();
  }

  cancelScroll(_event?: ScrollEvent): void {
    this.log('cancelScroll', {
      source: _event?.source,
      phase: _event?.phase,
      x: _event?.x,
      y: _event?.y,
      velocityX: this.velocityX,
      velocityY: this.velocityY,
    });
    this.isDragging = false;
    this.isMomentumActive = false;
    this.resetVelocityState();
  }

  beginPointerDrag(_point: PointerPoint): void {
    this.beginScroll({
      ..._point,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'unknown',
    });
  }

  updatePointerDrag(delta: PointerDragDelta): void {
    this.updateScroll({
      x: 0,
      y: 0,
      phase: 'update',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: getScrollDirection(delta.totalDeltaX, delta.totalDeltaY),
      ...delta,
    });
  }

  endPointerDrag(_point: PointerPoint): void {
    this.endScroll({
      ..._point,
      phase: 'end',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'unknown',
    });
  }

  cancelPointerDrag(): void {
    this.cancelScroll();
  }

  tick(delta: number): void {
    if (!this.isMomentumActive) return;

    const elapsed = Math.max(1, delta);
    const decay = Math.pow(MOMENTUM_DECELERATION_PER_FRAME, elapsed / 16.67);
    this.velocityX *= decay;
    this.velocityY *= decay;
    if (Math.abs(this.velocityX) < MIN_MOMENTUM_VELOCITY && Math.abs(this.velocityY) < MIN_MOMENTUM_VELOCITY) {
      this.isMomentumActive = false;
      this.resetVelocityState();
      this.log('momentum.finish', {});
      return;
    }

    const deltaX = this.clampMomentumDelta(this.velocityX * elapsed);
    const deltaY = this.clampMomentumDelta(this.velocityY * elapsed);
    const scrollPosition = this.applyDelta(deltaX, deltaY);
    if (this.shouldLogMomentumSample()) {
      this.log('momentum.tick', {
        deltaX,
        deltaY,
        velocityX: this.velocityX,
        velocityY: this.velocityY,
        ...scrollPosition,
        sample: this.momentumLogCount,
      });
    }
  }

  get isActive(): boolean {
    return this.isDragging || this.isMomentumActive;
  }

  private toLocalDelta(deltaX: number, deltaY: number): [number, number] {
    // Difference of two points converted to local space cancels translation, leaving only the
    // accumulated parent scale — so a scene-space delta becomes the equivalent local-space delta.
    const origin = this.sv.getPointInLocalCoordinates({ x: 0, y: 0 });
    const shifted = this.sv.getPointInLocalCoordinates({ x: deltaX, y: deltaY });
    return [shifted.x - origin.x, shifted.y - origin.y];
  }

  private constrainDeltaToEnabledAxes(deltaX: number, deltaY: number): [number, number] {
    return [
      this.sv.horizontalAlignment === ScrollHorizontalAlignment.None ? 0 : deltaX,
      this.sv.verticalAlignment === ScrollVerticalAlignment.None ? 0 : deltaY,
    ];
  }

  private applyDelta(deltaX: number, deltaY: number): Record<string, number> {
    const current = this.sv.currentScrollPosition;
    const nextX = current[0] + deltaX;
    const nextY = current[1] + deltaY;
    this.sv.setExternalScrollOffset(nextX, nextY, this.extentStrategy);
    return {
      currentScrollX: current[0],
      currentScrollY: current[1],
      nextScrollX: nextX,
      nextScrollY: nextY,
    };
  }

  private recordVelocitySample(
    timestamp: number,
    totalDeltaX: number | undefined,
    totalDeltaY: number | undefined,
    deltaX: number,
    deltaY: number
  ): void {
    const previousSample = this.velocitySamples[this.velocitySamples.length - 1];
    this.velocitySamples.push({
      timestamp,
      totalDeltaX: totalDeltaX ?? ((previousSample?.totalDeltaX ?? 0) + deltaX),
      totalDeltaY: totalDeltaY ?? ((previousSample?.totalDeltaY ?? 0) + deltaY),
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

  private clampMomentumDelta(delta: number): number {
    return Math.max(-MAX_MOMENTUM_DELTA_PER_TICK, Math.min(MAX_MOMENTUM_DELTA_PER_TICK, delta));
  }

  private clampMomentumVelocity(velocity: number): number {
    return Math.max(-MAX_MOMENTUM_VELOCITY, Math.min(MAX_MOMENTUM_VELOCITY, velocity));
  }

  private resetVelocityState(): void {
    this.velocityX = 0;
    this.velocityY = 0;
    this.lastDragTimestamp = 0;
    this.dragUpdateLogCount = 0;
    this.momentumLogCount = 0;
    this.velocitySamples = [];
  }

  private log(eventName: string, data: Record<string, unknown>): void {
    logInputAdapterDebug('ScrollViewScrollController', eventName, {
      scrollView: getInputDebugViewId(this.sv),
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
