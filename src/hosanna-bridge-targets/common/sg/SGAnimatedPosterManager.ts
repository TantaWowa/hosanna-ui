import { ISGNGroup, ISGNPoster, SGImageLoadDisplayMode } from '../sg-api';

export type AnimatedPosterLoopMode = 'once' | 'loop' | 'ping-pong';
export type AnimatedPosterFrameOffset = [number, number];

export interface SGAnimatedPosterConfig {
  spriteSheetUri: string;
  frameOffsets: AnimatedPosterFrameOffset[];
  width: number;
  height: number;
  frameDurationMs: number;
  loopMode: AnimatedPosterLoopMode;
  isPlaying: boolean;
}

type SizedClipGroup = ISGNGroup & {
  width?: number;
  height?: number;
  render?: () => void;
  div?: {
    style?: {
      overflow?: string;
    };
  };
};

export class SGAnimatedPosterManager {
  currentFrameIndex = 0;
  isPlaying = false;

  private spriteSheetUri = '';
  private frameOffsets: AnimatedPosterFrameOffset[] = [];
  private frameDurationMs = 100;
  private loopMode: AnimatedPosterLoopMode = 'loop';
  private elapsedMs = 0;
  private direction = 1;
  private readonly ownsPoster: boolean;

  constructor(
    readonly root: ISGNGroup,
    readonly poster: ISGNPoster = root.createChild<ISGNPoster>('Poster')
  ) {
    this.ownsPoster = arguments.length < 2;
  }

  configure(config: SGAnimatedPosterConfig): void {
    this.spriteSheetUri = config.spriteSheetUri;
    this.frameOffsets = config.frameOffsets;
    this.frameDurationMs = Math.max(1, config.frameDurationMs);
    this.loopMode = config.loopMode;
    this.isPlaying = config.isPlaying;
    this.configureRootClip(config.width, config.height);
    this.poster.uri = this.spriteSheetUri;
    this.poster.loadDisplayMode = SGImageLoadDisplayMode.NoScale;
    this.poster.width = this.getSheetWidth(config.width);
    this.poster.height = this.getSheetHeight(config.height);
    this.poster.loadWidth = this.poster.width;
    this.poster.loadHeight = this.poster.height;
    this.poster.visible = this.spriteSheetUri !== '' && this.frameOffsets.length > 0;
    this.setFrame(Math.min(this.currentFrameIndex, Math.max(0, this.frameOffsets.length - 1)));
  }

  play(): void {
    this.isPlaying = true;
  }

  stop(): void {
    this.isPlaying = false;
  }

  reset(): void {
    this.elapsedMs = 0;
    this.direction = 1;
    this.setFrame(0);
  }

  setFrame(index: number): void {
    if (this.frameOffsets.length === 0) {
      this.currentFrameIndex = 0;
      this.poster.translation = [0, 0];
      return;
    }
    this.currentFrameIndex = Math.max(0, Math.min(index, this.frameOffsets.length - 1));
    const frame = this.frameOffsets[this.currentFrameIndex];
    this.poster.translation = [this.toNegativeOffset(frame[0]), this.toNegativeOffset(frame[1])];
  }

  tick(deltaMs: number): void {
    if (!this.isPlaying || this.frameOffsets.length <= 1) {
      return;
    }
    this.elapsedMs += deltaMs;
    while (this.elapsedMs >= this.frameDurationMs) {
      this.elapsedMs -= this.frameDurationMs;
      this.advanceFrame();
      if (!this.isPlaying) {
        return;
      }
    }
  }

  dispose(): void {
    this.stop();
    this.frameOffsets = [];
    this.poster.uri = '';
    this.poster.visible = false;
    this.poster.translation = [0, 0];
    if (this.ownsPoster) {
      this.root.removeChild(this.poster);
    }
  }

  private configureRootClip(width: number, height: number): void {
    const root = this.root as SizedClipGroup;
    root.width = width;
    root.height = height;
    root.clippingRect = [0, 0, width, height];
    if (root.div?.style) {
      root.div.style.overflow = 'hidden';
    }
    root.render?.();
  }

  private advanceFrame(): void {
    const nextIndex = this.currentFrameIndex + this.direction;
    if (nextIndex >= 0 && nextIndex < this.frameOffsets.length) {
      this.setFrame(nextIndex);
      return;
    }
    if (this.loopMode === 'once') {
      this.setFrame(this.frameOffsets.length - 1);
      this.stop();
      return;
    }
    if (this.loopMode === 'ping-pong') {
      this.direction = -this.direction;
      this.setFrame(this.currentFrameIndex + this.direction);
      return;
    }
    this.setFrame(0);
  }

  private getSheetWidth(frameWidth: number): number {
    let width = frameWidth;
    for (const frame of this.frameOffsets) {
      width = Math.max(width, frame[0] + frameWidth);
    }
    return width;
  }

  private getSheetHeight(frameHeight: number): number {
    let height = frameHeight;
    for (const frame of this.frameOffsets) {
      height = Math.max(height, frame[1] + frameHeight);
    }
    return height;
  }

  private toNegativeOffset(value: number): number {
    return value === 0 ? 0 : -value;
  }
}
