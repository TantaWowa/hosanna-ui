import {
  CollectionViewFocusIndicatorTransitionType,
  IFocusInfo,
} from '../CollectionViewAPI';

const START_END_TRAVERSAL_OPACITY = 0.35;

/** Rendering operations exposed by the focus manager to internal transition strategies. */
export interface ICollectionViewFocusTransitionHost {
  getCurrentTransitionFocusInfo(): IFocusInfo;
  getNextTransitionFocusInfo(): IFocusInfo;
  renderTransitionVisibility(): void;
  renderTransitionEndpoint(info: IFocusInfo, opacity?: number): void;
  renderTransitionAppearance(percent: number, useLiveEndpoint?: boolean): void;
  renderTransitionTranslation(info: IFocusInfo, useLiveTranslation?: boolean): void;
  isTransitionTargetStillSettling(info: IFocusInfo): boolean;
}

/** Internal lifecycle shared by every focus-indicator transition mode. */
export interface ICollectionViewFocusTransitionStrategy {
  readonly type: CollectionViewFocusIndicatorTransitionType;
  shouldHideInFlightIndicator(): boolean;
  mapEndpointOpacity(opacity: number): number;
  onTargetAccepted(): void;
  onFocusRendered(): void;
  onProgress(percent: number): void;
  onFocusComplete(): void;
  onLayoutSettled(): boolean;
  renderNext(): void;
  beginLongPress(): void;
  endLongPress(): void;
  completeLongPress(force?: boolean): boolean;
  beginRapidPress(): boolean;
  completeRapidPress(): boolean;
  reset(): void;
  detachHost?(): void;
  attachHost?(host: ICollectionViewFocusTransitionHost): void;
}

abstract class BaseCollectionViewFocusTransitionStrategy implements ICollectionViewFocusTransitionStrategy {
  abstract readonly type: CollectionViewFocusIndicatorTransitionType;

  constructor(protected host: ICollectionViewFocusTransitionHost) {}

  mapEndpointOpacity(opacity: number): number {
    return opacity;
  }

  shouldHideInFlightIndicator(): boolean {
    return false;
  }

  abstract onTargetAccepted(): void;
  abstract onProgress(percent: number): void;

  onFocusRendered(): void {
    this.reset();
  }

  onFocusComplete(): void {}
  onLayoutSettled(): boolean { return false; }
  beginLongPress(): void {}
  endLongPress(): void {}
  completeLongPress(_force = false): boolean { return false; }
  beginRapidPress(): boolean { return false; }
  completeRapidPress(): boolean { return false; }
  reset(): void {}

  detachHost(): void {
    this.host = undefined as unknown as ICollectionViewFocusTransitionHost;
  }

  attachHost(host: ICollectionViewFocusTransitionHost): void {
    this.host = host;
  }

  renderNext(): void {
    this.host.renderTransitionAppearance(1);
  }
}

/** Preserves the legacy behavior by interpolating the shared poster on every animation tick. */
export class ContinuousFocusTransitionStrategy extends BaseCollectionViewFocusTransitionStrategy {
  readonly type = CollectionViewFocusIndicatorTransitionType.Continuous;

  onTargetAccepted(): void {
    this.host.renderTransitionVisibility();
  }

  onProgress(percent: number): void {
    this.host.renderTransitionAppearance(percent);
  }

  shouldHideInFlightIndicator(): boolean {
    return this.host.getCurrentTransitionFocusInfo().hideFocusIndicator
      || this.host.getNextTransitionFocusInfo().hideFocusIndicator;
  }
}

/** Snaps once, remaining hidden while a destination still has layout movement to finish. */
export class InstantFocusTransitionStrategy extends BaseCollectionViewFocusTransitionStrategy {
  readonly type = CollectionViewFocusIndicatorTransitionType.Instant;
  private hasAppliedTarget = false;
  private shouldReanchorAtCompletion = false;
  private shouldRevealAfterVerticalLayout = false;

  mapEndpointOpacity(opacity: number): number {
    return this.shouldRevealAfterVerticalLayout ? 0 : opacity;
  }

  onTargetAccepted(): void {
    this.reset();
    const nextFocusInfo = this.host.getNextTransitionFocusInfo();
    this.host.renderTransitionAppearance(1);
    this.hasAppliedTarget = true;
    if (this.host.isTransitionTargetStillSettling(nextFocusInfo)) {
      this.shouldReanchorAtCompletion = true;
      this.shouldRevealAfterVerticalLayout =
        this.host.getCurrentTransitionFocusInfo().rowIndex !== nextFocusInfo.rowIndex;
      this.host.renderTransitionEndpoint(nextFocusInfo, 0);
    }
  }

  onProgress(_percent: number): void {
    if (!this.hasAppliedTarget) {
      this.host.renderTransitionAppearance(1);
      this.hasAppliedTarget = true;
    }
  }

  onFocusComplete(): void {
    if (this.shouldReanchorAtCompletion && !this.shouldRevealAfterVerticalLayout) {
      this.host.renderTransitionAppearance(1, true);
    }
    this.hasAppliedTarget = false;
    if (!this.shouldRevealAfterVerticalLayout) {
      this.shouldReanchorAtCompletion = false;
    }
  }

  onLayoutSettled(): boolean {
    if (!this.shouldRevealAfterVerticalLayout || !this.shouldReanchorAtCompletion) {
      return false;
    }
    this.shouldRevealAfterVerticalLayout = false;
    this.shouldReanchorAtCompletion = false;
    this.host.renderTransitionAppearance(1, true);
    return true;
  }

  reset(): void {
    this.hasAppliedTarget = false;
    this.shouldReanchorAtCompletion = false;
    this.shouldRevealAfterVerticalLayout = false;
  }
}

/** Fades between live endpoints and treats rapid presses or a hold as one traversal. */
export class StartEndFocusTransitionStrategy extends BaseCollectionViewFocusTransitionStrategy {
  readonly type = CollectionViewFocusIndicatorTransitionType.StartEnd;
  private hasAppliedTarget = false;
  private isTraversalActive = false;
  private isRapidPressActive = false;
  private isLongPressEnding = false;

  mapEndpointOpacity(opacity: number): number {
    return this.isTraversalActive ? START_END_TRAVERSAL_OPACITY : opacity;
  }

  onTargetAccepted(): void {
    this.hasAppliedTarget = false;
    if (this.isTraversalActive) {
      this.host.renderTransitionEndpoint(this.host.getCurrentTransitionFocusInfo(), 0);
    } else {
      this.host.renderTransitionEndpoint(this.host.getCurrentTransitionFocusInfo());
    }
  }

  onProgress(percent: number): void {
    if (this.isTraversalActive || percent < 0) {
      return;
    }
    if (percent < 0.5) {
      this.host.renderTransitionTranslation(this.host.getCurrentTransitionFocusInfo(), true);
      this.host.renderTransitionEndpoint(
        this.host.getCurrentTransitionFocusInfo(),
        1 - percent * 2,
      );
      return;
    }
    if (!this.hasAppliedTarget) {
      this.host.renderTransitionAppearance(1, true);
      this.hasAppliedTarget = true;
    } else {
      this.host.renderTransitionTranslation(this.host.getNextTransitionFocusInfo(), true);
    }
    const targetOpacity = percent >= 1 ? 1 : (percent - 0.5) * 2;
    this.host.renderTransitionEndpoint(this.host.getNextTransitionFocusInfo(), targetOpacity);
  }

  onFocusComplete(): void {
    if (this.isTraversalActive) {
      this.host.renderTransitionAppearance(1, true);
    }
    this.hasAppliedTarget = false;
  }

  renderNext(): void {
    if (this.isTraversalActive) {
      this.host.renderTransitionEndpoint(this.host.getCurrentTransitionFocusInfo());
      return;
    }
    super.renderNext();
  }

  beginLongPress(): void {
    this.isTraversalActive = true;
    this.isRapidPressActive = false;
    this.isLongPressEnding = false;
    this.host.renderTransitionEndpoint(this.host.getCurrentTransitionFocusInfo());
  }

  beginRapidPress(): boolean {
    if (this.isTraversalActive && !this.isRapidPressActive) {
      return false;
    }
    this.isTraversalActive = true;
    this.isRapidPressActive = true;
    this.isLongPressEnding = false;
    this.host.renderTransitionEndpoint(this.host.getCurrentTransitionFocusInfo());
    return true;
  }

  endLongPress(): void {
    if (this.isTraversalActive && !this.isRapidPressActive) {
      this.isLongPressEnding = true;
    }
  }

  completeLongPress(force = false): boolean {
    if (!this.isTraversalActive
      || this.isRapidPressActive
      || (!force && !this.isLongPressEnding)) {
      return false;
    }
    this.isTraversalActive = false;
    this.isLongPressEnding = false;
    this.host.renderTransitionAppearance(1, true);
    return true;
  }

  completeRapidPress(): boolean {
    if (!this.isTraversalActive || !this.isRapidPressActive) {
      return false;
    }
    this.isTraversalActive = false;
    this.isRapidPressActive = false;
    this.isLongPressEnding = false;
    this.host.renderTransitionAppearance(1, true);
    return true;
  }

  reset(): void {
    this.hasAppliedTarget = false;
    this.isTraversalActive = false;
    this.isRapidPressActive = false;
    this.isLongPressEnding = false;
  }
}
