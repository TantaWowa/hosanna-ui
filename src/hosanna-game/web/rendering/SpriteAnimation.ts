export class SpriteAnimation<TFrame = unknown> {
  private currentFrameIndex = 0;
  private elapsedMs = 0;

  constructor(
    readonly name: string,
    private readonly frames: TFrame[],
    private readonly framesPerSecond: number
  ) {
  }

  update(deltaMs: number): void {
    if (this.frames.length === 0 || this.framesPerSecond <= 0) {
      return;
    }

    this.elapsedMs += deltaMs;
    const frameDurationMs = 1000 / this.framesPerSecond;
    while (this.elapsedMs >= frameDurationMs) {
      this.elapsedMs -= frameDurationMs;
      this.currentFrameIndex = (this.currentFrameIndex + 1) % this.frames.length;
    }
  }

  getCurrentFrame(): TFrame | undefined {
    return this.frames[this.currentFrameIndex];
  }
}
