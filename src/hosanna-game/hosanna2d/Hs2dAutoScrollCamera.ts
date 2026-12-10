import { GameMath } from '../core/GameMath';

export interface Hs2dAutoScrollZoomOptions {
  /** Zoom at and below baseSpeed. */
  max: number;
  /** Zoom at midSpeed. */
  mid: number;
  /** Zoom approached at maxSpeed. */
  min: number;
  changePerSecond: number;
  baseSpeed: number;
  midSpeed: number;
  maxSpeed: number;
}

export interface Hs2dAutoScrollCameraOptions {
  baseSpeed: number;
  /** Speed added at full forward throttle. */
  boostSpeed: number;
  /** Speed removed at full backward throttle. */
  brakeSpeed: number;
  minSpeed: number;
  /** Throttle ramp rates per second for push, brake, and release. */
  boostPushPerSecond: number;
  brakePushPerSecond: number;
  coolPerSecond: number;
  speedChangePerSecond: number;
  /** Acceleration rate when speeding up (snappy boosts). */
  turboSpeedChangePerSecond: number;
  /** Mega-boost speed = baseSpeed * multiplier while startMegaBoost is active. */
  megaBoostMultiplier?: number;
  zoom?: Hs2dAutoScrollZoomOptions;
}

export interface Hs2dAutoScrollCameraInput {
  /** -1 pushes the scroll faster, +1 brakes, 0 releases (vertical shooter: inputY). */
  direction: number;
  /** 0..1 depth into the push/brake zone; ignored when direction is 0. */
  pushDepth: number;
}

/**
 * Auto-scroll camera rig: a throttle the player leans on (push to boost,
 * pull to brake), speed ramping with snappy acceleration and gentle decay,
 * an optional speed-coupled zoom curve, and a timed mega-boost. The game
 * computes pushDepth from its own deadzone geometry, calls update once per
 * frame (C9), and applies `speed` to the camera's automatic velocity.
 * Extracted from the vertical shooter's scroll/zoom behavior.
 */
export class Hs2dAutoScrollCamera {
  private throttleValue = 0;
  private speedValue: number;
  private zoomValue: number;
  private megaBoostRemainingMs = 0;

  constructor(private readonly options: Hs2dAutoScrollCameraOptions) {
    this.speedValue = options.baseSpeed;
    this.zoomValue = options.zoom?.max ?? 1;
  }

  get speed(): number {
    return this.speedValue;
  }

  get zoom(): number {
    return this.zoomValue;
  }

  get throttle(): number {
    return this.throttleValue;
  }

  get megaBoostMs(): number {
    return this.megaBoostRemainingMs;
  }

  startMegaBoost(durationMs: number): void {
    this.megaBoostRemainingMs = durationMs;
  }

  stopMegaBoost(): void {
    this.megaBoostRemainingMs = 0;
  }

  reset(): void {
    this.throttleValue = 0;
    this.speedValue = this.options.baseSpeed;
    this.zoomValue = this.options.zoom?.max ?? 1;
    this.megaBoostRemainingMs = 0;
  }

/** @hotPath — per-frame scroll rig; must not allocate (C2). */
  update(deltaMs: number, input: Hs2dAutoScrollCameraInput): void {
    const options = this.options;
    let targetThrottle = 0;
    let throttleRate = options.coolPerSecond;
    if (input.direction < 0) {
      targetThrottle = GameMath.clamp(input.pushDepth, 0, 1);
      throttleRate = options.boostPushPerSecond;
    } else if (input.direction > 0) {
      targetThrottle = -GameMath.clamp(input.pushDepth, 0, 1);
      throttleRate = options.brakePushPerSecond;
    }
    this.throttleValue = GameMath.approach(this.throttleValue, targetThrottle, throttleRate * deltaMs / 1000);
    let targetSpeed = options.baseSpeed;
    if (this.throttleValue > 0) {
      targetSpeed += options.boostSpeed * this.throttleValue;
    } else if (this.throttleValue < 0) {
      targetSpeed += options.brakeSpeed * this.throttleValue;
    }
    if (targetSpeed < options.minSpeed) targetSpeed = options.minSpeed;
    const megaBoostMultiplier = options.megaBoostMultiplier ?? 1;
    if (this.megaBoostRemainingMs > 0) {
      targetSpeed = options.baseSpeed * megaBoostMultiplier;
      this.megaBoostRemainingMs -= deltaMs;
      if (this.megaBoostRemainingMs < 0) this.megaBoostRemainingMs = 0;
    }
    // Decay back from a mega boost over ~2 seconds, never slower than the configured rate.
    const megaBoostDecay = (options.baseSpeed * megaBoostMultiplier - options.baseSpeed) / 2;
    const decaySpeedChangePerSecond = options.speedChangePerSecond > megaBoostDecay
      ? options.speedChangePerSecond
      : megaBoostDecay;
    const speedChangePerSecond = targetSpeed > this.speedValue ? options.turboSpeedChangePerSecond : decaySpeedChangePerSecond;
    this.speedValue = GameMath.approach(this.speedValue, targetSpeed, speedChangePerSecond * deltaMs / 1000);
    if (this.megaBoostRemainingMs > 0) this.speedValue = targetSpeed;
    this.updateZoom(deltaMs);
  }

  private updateZoom(deltaMs: number): void {
    const zoom = this.options.zoom;
    if (!zoom) return;
    let targetZoom = zoom.max;
    if (this.speedValue <= zoom.midSpeed) {
      const ratio = GameMath.clamp((this.speedValue - zoom.baseSpeed) / (zoom.midSpeed - zoom.baseSpeed), 0, 1);
      targetZoom = zoom.max - (zoom.max - zoom.mid) * ratio;
    } else {
      const ratio = GameMath.clamp((this.speedValue - zoom.midSpeed) / (zoom.maxSpeed - zoom.midSpeed), 0, 1);
      targetZoom = zoom.mid - (zoom.mid - zoom.min) * ratio;
    }
    this.zoomValue = GameMath.approach(this.zoomValue, targetZoom, zoom.changePerSecond * deltaMs / 1000);
  }
}
