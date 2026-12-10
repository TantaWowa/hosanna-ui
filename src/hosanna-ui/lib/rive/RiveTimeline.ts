import {
  RiveAnimationTrack,
  RiveArtboard,
  RiveLinearAnimation,
} from './RiveFileParser';
import { RiveLoopMode } from './RiveTypes';

export interface RiveTimelineAdvance {
  progress: number;
  didChange: boolean;
  didComplete: boolean;
}

export class RiveTimeline {
  progress = 0;
  isPlaying = false;
  loopMode: RiveLoopMode = 'loop';
  speed = 1;

  private direction = 1;
  private rangeStart = 0;
  private rangeEnd = 1;
  private moveStart = 0;
  private moveTarget: number | undefined;
  private moveDurationMs = 0;
  private moveElapsedMs = 0;

  constructor(public animation: RiveLinearAnimation) {}

  configure(animation: RiveLinearAnimation, loopMode: RiveLoopMode): void {
    this.animation = animation;
    this.loopMode = loopMode;
    this.rangeStart = 0;
    this.rangeEnd = 1;
    this.direction = 1;
    this.progress = 0;
  }

  play(): void {
    this.moveTarget = undefined;
    this.isPlaying = true;
  }

  pause(): void {
    this.isPlaying = false;
  }

  stop(): void {
    this.moveTarget = undefined;
    this.isPlaying = false;
    this.direction = 1;
    this.progress = this.rangeStart;
  }

  restart(): void {
    this.moveTarget = undefined;
    this.direction = 1;
    this.progress = this.rangeStart;
    this.isPlaying = true;
  }

  setProgress(progress: number): void {
    this.moveTarget = undefined;
    this.progress = clamp(progress, this.rangeStart, this.rangeEnd);
  }

  moveToProgress(progress: number, durationMs: number): void {
    this.moveStart = this.progress;
    this.moveTarget = clamp(progress, 0, 1);
    this.moveDurationMs = Math.max(1, durationMs);
    this.moveElapsedMs = 0;
    this.isPlaying = true;
  }

  setRange(startProgress: number, endProgress: number): void {
    this.rangeStart = clamp(Math.min(startProgress, endProgress), 0, 1);
    this.rangeEnd = clamp(Math.max(startProgress, endProgress), this.rangeStart, 1);
    this.direction = 1;
    this.progress = this.rangeStart;
  }

  resetRange(): void {
    this.setRange(0, 1);
  }

  advance(deltaMs: number): RiveTimelineAdvance {
    if (!this.isPlaying || this.animation.durationMs <= 0 || deltaMs <= 0) {
      return { progress: this.progress, didChange: false, didComplete: false };
    }
    if (this.moveTarget !== undefined) {
      this.moveElapsedMs += deltaMs;
      const fraction = clamp(this.moveElapsedMs / this.moveDurationMs, 0, 1);
      const eased = fraction < 0.5
        ? 2 * fraction * fraction
        : 1 - Math.pow(-2 * fraction + 2, 2) / 2;
      const nextProgress = this.moveStart + (this.moveTarget - this.moveStart) * eased;
      const didChange = nextProgress !== this.progress;
      this.progress = nextProgress;
      if (fraction >= 1) {
        this.moveTarget = undefined;
        this.pause();
        return { progress: this.progress, didChange, didComplete: true };
      }
      return { progress: this.progress, didChange, didComplete: false };
    }

    const rangeLength = this.rangeEnd - this.rangeStart;
    if (rangeLength <= 0) {
      this.pause();
      return { progress: this.progress, didChange: false, didComplete: true };
    }

    const animationSpeed = Math.abs(this.animation.speed) || 1;
    const deltaProgress =
      (deltaMs / this.animation.durationMs) *
      this.speed *
      animationSpeed *
      this.direction;
    let nextProgress = this.progress + deltaProgress;
    let didComplete = false;

    if (this.loopMode === 'ping-pong') {
      while (nextProgress > this.rangeEnd || nextProgress < this.rangeStart) {
        if (nextProgress > this.rangeEnd) {
          nextProgress = this.rangeEnd - (nextProgress - this.rangeEnd);
          this.direction = -1;
        } else {
          nextProgress = this.rangeStart + (this.rangeStart - nextProgress);
          this.direction = 1;
        }
      }
    } else if (nextProgress >= this.rangeEnd) {
      didComplete = true;
      if (this.loopMode === 'loop') {
        nextProgress = this.rangeStart + ((nextProgress - this.rangeStart) % rangeLength);
      } else {
        nextProgress = this.rangeEnd;
        this.pause();
      }
    } else if (nextProgress < this.rangeStart) {
      nextProgress = this.rangeStart;
    }

    const didChange = nextProgress !== this.progress;
    this.progress = nextProgress;
    return { progress: this.progress, didChange, didComplete };
  }
}

export function interpolateRiveTrack(
  track: RiveAnimationTrack,
  animation: RiveLinearAnimation,
  artboard: RiveArtboard,
  progress: number
): number | undefined {
  const keyframes = track.keyframes;
  if (keyframes.length === 0) return undefined;
  const frame =
    animation.startFrame +
    clamp(progress, 0, 1) * (animation.endFrame - animation.startFrame);
  if (frame <= keyframes[0].frame) return keyframes[0].value;
  const last = keyframes[keyframes.length - 1];
  if (frame >= last.frame) return last.value;

  for (let index = 1; index < keyframes.length; index++) {
    const endKeyframe = keyframes[index];
    if (frame <= endKeyframe.frame) {
      const start = keyframes[index - 1];
      if (frame === endKeyframe.frame) return endKeyframe.value;
      if (start.interpolationType === 0) return start.value;
      const span = endKeyframe.frame - start.frame;
      let fraction = span <= 0 ? 1 : (frame - start.frame) / span;
      if (start.interpolatorId >= 0) {
        fraction = applyCubicInterpolator(artboard, start.interpolatorId, fraction);
      }
      return isColorTrack(track.propertyKey)
        ? interpolateColor(start.value, endKeyframe.value, fraction)
        : start.value + (endKeyframe.value - start.value) * fraction;
    }
  }
  return last.value;
}

function applyCubicInterpolator(
  artboard: RiveArtboard,
  interpolatorId: number,
  fraction: number
): number {
  const object = artboard.objects[interpolatorId];
  if (!object || object.typeName !== 'CubicEaseInterpolator') return fraction;
  const x1 = propertyNumber(object, 'x1', 0.42);
  const y1 = propertyNumber(object, 'y1', 0);
  const x2 = propertyNumber(object, 'x2', 0.58);
  const y2 = propertyNumber(object, 'y2', 1);
  let low = 0;
  let high = 1;
  let t = fraction;
  for (let index = 0; index < 12; index++) {
    const x = cubicBezier(t, x1, x2);
    if (Math.abs(x - fraction) < 0.0001) break;
    if (x < fraction) low = t;
    else high = t;
    t = (low + high) / 2;
  }
  return cubicBezier(t, y1, y2);
}

function cubicBezier(t: number, control1: number, control2: number): number {
  const inverse = 1 - t;
  return 3 * inverse * inverse * t * control1 +
    3 * inverse * t * t * control2 +
    t * t * t;
}

function interpolateColor(from: number, target: number, fraction: number): number {
  const fromA = Math.floor(from / 16777216) & 0xff;
  const fromR = Math.floor(from / 65536) & 0xff;
  const fromG = Math.floor(from / 256) & 0xff;
  const fromB = from & 0xff;
  const toA = Math.floor(target / 16777216) & 0xff;
  const toR = Math.floor(target / 65536) & 0xff;
  const toG = Math.floor(target / 256) & 0xff;
  const toB = target & 0xff;
  return (
    Math.round(fromA + (toA - fromA) * fraction) * 16777216 +
    Math.round(fromR + (toR - fromR) * fraction) * 65536 +
    Math.round(fromG + (toG - fromG) * fraction) * 256 +
    Math.round(fromB + (toB - fromB) * fraction)
  );
}

function isColorTrack(propertyKey: number): boolean {
  return propertyKey === 37 || propertyKey === 38 || propertyKey === 88;
}

function propertyNumber(
  object: RiveArtboard['objects'][number],
  name: string,
  fallback: number
): number {
  const value = object.properties[name];
  return typeof value === 'number' ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}
