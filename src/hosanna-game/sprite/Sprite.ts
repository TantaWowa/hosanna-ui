import type { GameScreen, GameSpriteHandle } from '../core/types';
import type { GameBitmapSource, GameRegionSource } from '../core/types';

export interface SpriteCamera {
  x: number;
  y: number;
  scale?: number;
}

export type SpriteLoopMode = 'once' | 'loop' | 'ping-pong';

export interface SpriteFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpriteAnimation {
  frames: string[];
  frameDurationMs: number;
  loopMode: SpriteLoopMode;
}

export type SpriteRegionSource = GameRegionSource;

export interface SpriteOptions<TBitmap extends GameBitmapSource = GameBitmapSource, TRegion extends SpriteRegionSource = SpriteRegionSource> {
  sheet: TBitmap;
  frames: Record<string, SpriteFrame>;
  animations: Record<string, SpriteAnimation>;
  createRegion?: (sheet: TBitmap, frame: SpriteFrame) => TRegion;
  x?: number;
  y?: number;
  scaleX?: number;
  scaleY?: number;
  visible?: boolean;
}

export class Sprite<TBitmap extends GameBitmapSource = GameBitmapSource, TRegion extends SpriteRegionSource = SpriteRegionSource> {
  currentFrameId = '';
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  visible: boolean;

  private readonly sheet: TBitmap;
  private readonly frames: Record<string, SpriteFrame>;
  private readonly animations: Record<string, SpriteAnimation>;
  private readonly regionsByFrameId: Record<string, TRegion> = {};
  private readonly createRegion: (sheet: TBitmap, frame: SpriteFrame) => TRegion;
  private activeAnimation: SpriteAnimation | undefined;
  private activeAnimationFrameIndex = 0;
  private elapsedMs = 0;
  private direction = 1;
  private isPlaying = false;
  private compositorSprite?: GameSpriteHandle;
  private compositorFrameId = '';

  constructor(options: SpriteOptions<TBitmap, TRegion>) {
    this.sheet = options.sheet;
    this.frames = options.frames;
    this.animations = options.animations;
    this.createRegion = options.createRegion ?? this.defaultCreateRegion;
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.scaleX = options.scaleX ?? 1;
    this.scaleY = options.scaleY ?? 1;
    this.visible = options.visible ?? true;
  }

  setFrame(frameId: string): void {
    if (!this.frames[frameId]) {
      return;
    }
    this.currentFrameId = frameId;
  }

  play(animationId: string): void {
    const animation = this.animations[animationId];
    if (!animation || animation.frames.length === 0) {
      return;
    }
    this.activeAnimation = animation;
    this.activeAnimationFrameIndex = 0;
    this.elapsedMs = 0;
    this.direction = 1;
    this.isPlaying = true;
    this.setFrame(animation.frames[0]);
  }

  stop(): void {
    this.isPlaying = false;
  }

  tick(deltaMs: number): void {
    const animation = this.activeAnimation;
    if (!this.isPlaying || !animation || animation.frames.length <= 1) {
      return;
    }
    this.elapsedMs += deltaMs;
    while (this.elapsedMs >= animation.frameDurationMs) {
      this.elapsedMs -= animation.frameDurationMs;
      this.advanceAnimation(animation);
      if (!this.isPlaying) {
        return;
      }
    }
  }

  draw(screen: GameScreen, x = this.x, y = this.y): void {
    if (this.tryDrawWithCompositor(screen, x, y, this.scaleX, this.scaleY)) {
      return;
    }
    this.hideCompositorSprite();
    if (!this.visible) {
      return;
    }
    const region = this.getCurrentRegion();
    if (!region) {
      return;
    }
    if (this.scaleX !== 1 || this.scaleY !== 1) {
      screen.DrawScaledObject(x, y, this.scaleX, this.scaleY, region);
      return;
    }
    screen.DrawObject(x, y, region);
  }

  drawWithCamera(screen: GameScreen, camera?: SpriteCamera): void {
    const cameraX = camera?.x ?? 0;
    const cameraY = camera?.y ?? 0;
    const scale = camera?.scale ?? 1;
    if (scale <= 0) {
      return;
    }
    const x = (this.x - cameraX) * scale;
    const y = (this.y - cameraY) * scale;
    if (scale === 1) {
      this.draw(screen, x, y);
      return;
    }
    this.drawScaled(screen, x, y, this.scaleX * scale, this.scaleY * scale);
  }

  setPosition(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  setScale(x: number, y: number): void {
    this.scaleX = x;
    this.scaleY = y;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
  }

  dispose(): void {
    this.stop();
    this.visible = false;
    if (this.compositorSprite) {
      this.compositorSprite.Remove();
      this.compositorSprite = undefined;
      this.compositorFrameId = '';
    }
  }

  private getCurrentRegion(): TRegion | undefined {
    const frame = this.frames[this.currentFrameId];
    if (!frame) {
      return undefined;
    }
    if (!this.regionsByFrameId[this.currentFrameId]) {
      this.regionsByFrameId[this.currentFrameId] = this.createRegion(this.sheet, frame);
    }
    return this.regionsByFrameId[this.currentFrameId];
  }

  private drawScaled(screen: GameScreen, x: number, y: number, scaleX: number, scaleY: number): void {
    if (this.tryDrawWithCompositor(screen, x, y, scaleX, scaleY)) {
      return;
    }
    this.hideCompositorSprite();
    if (!this.visible) {
      return;
    }
    const region = this.getCurrentRegion();
    if (!region) {
      return;
    }
    screen.DrawScaledObject(x, y, scaleX, scaleY, region);
  }

  private defaultCreateRegion(sheet: TBitmap, frame: SpriteFrame): TRegion {
    return createRoRegion<TRegion>(sheet, frame);
  }

  private tryDrawWithCompositor(screen: GameScreen, x: number, y: number, scaleX: number, scaleY: number): boolean {
    const compositor = screen.GetCompositor?.();
    if (!compositor || scaleX !== 1 || scaleY !== 1) {
      return false;
    }
    const region = this.getCurrentRegion();
    if (!region) {
      this.hideCompositorSprite();
      return true;
    }
    if (!this.compositorSprite) {
      this.compositorSprite = compositor.NewSprite(x, y, region, 0);
      this.compositorFrameId = this.currentFrameId;
    } else {
      this.compositorSprite.MoveTo(x, y);
      if (this.compositorFrameId !== this.currentFrameId) {
        this.compositorSprite.SetRegion(region);
        this.compositorFrameId = this.currentFrameId;
      }
    }
    this.compositorSprite.SetDrawableFlag(this.visible);
    return true;
  }

  private hideCompositorSprite(): void {
    if (this.compositorSprite) {
      this.compositorSprite.SetDrawableFlag(false);
    }
  }

  private advanceAnimation(animation: SpriteAnimation): void {
    const nextIndex = this.activeAnimationFrameIndex + this.direction;
    if (nextIndex >= 0 && nextIndex < animation.frames.length) {
      this.activeAnimationFrameIndex = nextIndex;
      this.setFrame(animation.frames[this.activeAnimationFrameIndex]);
      return;
    }
    if (animation.loopMode === 'once') {
      this.activeAnimationFrameIndex = animation.frames.length - 1;
      this.setFrame(animation.frames[this.activeAnimationFrameIndex]);
      this.stop();
      return;
    }
    if (animation.loopMode === 'ping-pong') {
      this.direction = -this.direction;
      this.activeAnimationFrameIndex += this.direction;
      this.setFrame(animation.frames[this.activeAnimationFrameIndex]);
      return;
    }
    this.activeAnimationFrameIndex = 0;
    this.setFrame(animation.frames[0]);
  }
}

function createRoRegion<TRegion extends SpriteRegionSource>(sheet: GameBitmapSource, frame: SpriteFrame): TRegion {
  // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
  return CreateObject<TRegion>('roRegion', sheet, frame.x, frame.y, frame.width, frame.height);
}
