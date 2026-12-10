export interface NativeBackSwipeTouchEvent {
  phase: 'start' | 'move' | 'end' | 'cancel';
  sceneX: number;
  sceneY: number;
  pointerId?: number;
  pointerType?: string;
  timestamp?: number;
}

export interface NativeBackSwipeRecognizerOptions {
  getViewportWidth: () => number | undefined;
  dispatchBackTap: () => boolean;
  edgeWidthPx?: number;
  minDistancePx?: number;
  maxVerticalDriftPx?: number;
}

const DEFAULT_EDGE_WIDTH_PX = 48;
const DEFAULT_MIN_DISTANCE_PX = 96;
const DEFAULT_MAX_VERTICAL_DRIFT_PX = 120;

export class NativeBackSwipeRecognizer {
  private trackingPointerId: number | undefined;
  private startX = 0;
  private startY = 0;
  private isTracking = false;
  private hasDispatched = false;
  private readonly options: NativeBackSwipeRecognizerOptions;

  constructor(options: NativeBackSwipeRecognizerOptions) {
    this.options = options;
  }

  handleTouchEvent(event: NativeBackSwipeTouchEvent): boolean {
    if (event.phase === 'start') {
      return this.handleStart(event);
    }
    if (!this.isTracking) return false;
    if (this.trackingPointerId !== undefined && event.pointerId !== undefined && event.pointerId !== this.trackingPointerId) {
      return false;
    }
    if (event.phase === 'cancel') {
      this.reset();
      return false;
    }
    if (event.phase === 'move') {
      return this.isBackSwipeCandidate(event);
    }
    if (event.phase === 'end') {
      const shouldDispatchBack = this.isBackSwipeCandidate(event);
      if (!shouldDispatchBack || this.hasDispatched) {
        this.reset();
        return shouldDispatchBack;
      }
      this.hasDispatched = true;
      const didDispatch = this.options.dispatchBackTap();
      this.reset();
      return didDispatch;
    }
    return false;
  }

  private handleStart(event: NativeBackSwipeTouchEvent): boolean {
    this.reset();
    const edgeWidth = this.getEdgeWidth();
    if (event.sceneX > edgeWidth) return false;
    this.isTracking = true;
    this.trackingPointerId = event.pointerId;
    this.startX = event.sceneX;
    this.startY = event.sceneY;
    return false;
  }

  private isBackSwipeCandidate(event: NativeBackSwipeTouchEvent): boolean {
    const deltaX = event.sceneX - this.startX;
    const deltaY = Math.abs(event.sceneY - this.startY);
    return deltaX >= this.getMinDistance() && deltaY <= this.getMaxVerticalDrift() && deltaX > deltaY;
  }

  private getEdgeWidth(): number {
    const viewportWidth = this.options.getViewportWidth();
    const configured = this.options.edgeWidthPx;
    if (configured !== undefined) return configured;
    return Math.max(DEFAULT_EDGE_WIDTH_PX, (viewportWidth ?? 0) * 0.06);
  }

  private getMinDistance(): number {
    const viewportWidth = this.options.getViewportWidth();
    const configured = this.options.minDistancePx;
    if (configured !== undefined) return configured;
    return Math.max(DEFAULT_MIN_DISTANCE_PX, (viewportWidth ?? 0) * 0.12);
  }

  private getMaxVerticalDrift(): number {
    return this.options.maxVerticalDriftPx ?? DEFAULT_MAX_VERTICAL_DRIFT_PX;
  }

  private reset(): void {
    this.trackingPointerId = undefined;
    this.startX = 0;
    this.startY = 0;
    this.isTracking = false;
    this.hasDispatched = false;
  }
}
