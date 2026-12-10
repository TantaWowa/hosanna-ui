export interface GameCameraShakeOptions {
  /** Max pixel offset at intensity 1. */
  amplitude?: number;
  /** Noise frequencies in radians/ms; defaults are non-harmonic so X/Y never sync. */
  frequencyX?: number;
  frequencyY?: number;
  /** Default kick duration when kick() omits one. */
  durationMs?: number;
}

const DEFAULT_AMPLITUDE = 7;
const DEFAULT_FREQUENCY_X = 0.131;
const DEFAULT_FREQUENCY_Y = 0.097;
const DEFAULT_DURATION_MS = 360;

/**
 * Deterministic, allocation-free screen/camera shake.
 *
 * One implementation serves both rendering styles:
 * - Hs2d/world games wrap their render pass with beginCamera()/endCamera(),
 *   which nudges camera.x/y by the current offset and restores it after.
 * - Immediate-mode games read getOffsetX()/getOffsetY() into their draw offset.
 *
 * Drive it either way. The two sources combine by EFFECTIVE PIXEL SWING and
 * the bigger swing wins each frame, so a small shake never flattens a big one:
 * - kick(strength, durationMs, amplitude?): fire-and-forget decaying impulse
 *   (kills, impacts, bombs). Pass a larger amplitude for a "massive" shake;
 *   omit it to use the constructor amplitude.
 * - setIntensity(value): direct per-frame drive for sims that own their own
 *   shake clock (e.g. a snapshot's shakeMs decayed sim-side), at base amplitude.
 *
 * Noise is sin/cos over an internal clock — no Math.random, so frames are
 * reproducible in replays and tests. update() caches the offsets; the getters
 * are plain field reads (hot-path safe). setEnabled(false) is the
 * reduced-motion switch: offsets read 0 while kicks still decay normally.
 */
export class GameCameraShake {
  private readonly amplitude: number;
  private readonly frequencyX: number;
  private readonly frequencyY: number;
  private readonly defaultDurationMs: number;
  private enabled = true;
  private noiseClockMs = 0;
  private drivenIntensity = 0;
  private kickStrength = 0;
  private kickAmplitude = 0;
  private kickDurationMs = 0;
  private kickRemainingMs = 0;
  private offsetX = 0;
  private offsetY = 0;
  private appliedCameraX = 0;
  private appliedCameraY = 0;
  private cameraApplied = false;

  constructor(options?: GameCameraShakeOptions) {
    this.amplitude = options?.amplitude ?? DEFAULT_AMPLITUDE;
    this.frequencyX = options?.frequencyX ?? DEFAULT_FREQUENCY_X;
    this.frequencyY = options?.frequencyY ?? DEFAULT_FREQUENCY_Y;
    this.defaultDurationMs = options?.durationMs ?? DEFAULT_DURATION_MS;
  }

  /**
   * Fire a decaying impulse. `amplitude` (pixels at full strength) defaults to
   * the constructor amplitude — pass a bigger one for a massive bomb shake. A
   * new kick only replaces the one in flight if its PEAK swing
   * (strength*amplitude) is at least the current swing of the active kick, so a
   * small impulse can never cut a big one short.
   */
  kick(strength = 1, durationMs?: number, amplitude?: number): void {
    const clamped = Math.max(0, Math.min(1, strength));
    if (clamped <= 0) {
      return;
    }
    const amp = amplitude !== undefined && amplitude > 0 ? amplitude : this.amplitude;
    const newPeakSwing = clamped * amp;
    if (newPeakSwing >= this.getKickSwing()) {
      this.kickStrength = clamped;
      this.kickAmplitude = amp;
      this.kickDurationMs = Math.max(1, durationMs ?? this.defaultDurationMs);
      this.kickRemainingMs = this.kickDurationMs;
    }
  }

  /** Direct drive for sims that decay their own shake state; set every frame. */
  setIntensity(value: number): void {
    this.drivenIntensity = Math.max(0, Math.min(1, value));
  }

  /** Reduced-motion switch: offsets read 0, kicks still decay. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.offsetX = 0;
      this.offsetY = 0;
    }
  }

  isActive(): boolean {
    return this.enabled && (this.drivenIntensity > 0 || this.kickRemainingMs > 0);
  }

  reset(): void {
    this.drivenIntensity = 0;
    this.kickStrength = 0;
    this.kickAmplitude = 0;
    this.kickDurationMs = 0;
    this.kickRemainingMs = 0;
    this.offsetX = 0;
    this.offsetY = 0;
  }

  /** @hotPath — advance the noise clock and decay kicks; caches the offsets. */
  update(deltaMs: number): void {
    if (this.kickRemainingMs > 0) {
      this.kickRemainingMs = Math.max(0, this.kickRemainingMs - deltaMs);
    }
    const swing = this.getSwing();
    if (!this.enabled || swing <= 0) {
      this.offsetX = 0;
      this.offsetY = 0;
      return;
    }
    this.noiseClockMs += deltaMs;
    this.offsetX = Math.sin(this.noiseClockMs * this.frequencyX) * swing;
    this.offsetY = Math.cos(this.noiseClockMs * this.frequencyY) * swing;
  }

  getOffsetX(): number {
    return this.offsetX;
  }

  getOffsetY(): number {
    return this.offsetY;
  }

  /** Current effective pixel swing (bigger of the direct drive and the decaying kick). */
  getSwing(): number {
    const driven = this.drivenIntensity * this.amplitude;
    const kick = this.getKickSwing();
    return driven > kick ? driven : kick;
  }

  /** Current 0..1 intensity relative to the base amplitude (a kick can exceed 1). */
  getIntensity(): number {
    return this.amplitude > 0 ? this.getSwing() / this.amplitude : 0;
  }

  /** Nudge a camera by the current offset for one render pass. */
  beginCamera(camera: { x: number; y: number }): void {
    if (this.cameraApplied) {
      return;
    }
    this.appliedCameraX = this.offsetX;
    this.appliedCameraY = this.offsetY;
    camera.x += this.appliedCameraX;
    camera.y += this.appliedCameraY;
    this.cameraApplied = true;
  }

  /** Restore the camera nudged by beginCamera. Always pair with beginCamera. */
  endCamera(camera: { x: number; y: number }): void {
    if (!this.cameraApplied) {
      return;
    }
    camera.x -= this.appliedCameraX;
    camera.y -= this.appliedCameraY;
    this.cameraApplied = false;
  }

  private getKickSwing(): number {
    if (this.kickRemainingMs <= 0 || this.kickDurationMs <= 0) {
      return 0;
    }
    return this.kickStrength * this.kickAmplitude * (this.kickRemainingMs / this.kickDurationMs);
  }
}
