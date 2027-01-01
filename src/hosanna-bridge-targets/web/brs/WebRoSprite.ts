import { WebBrsComponent } from './WebBrsComponent';
import { WebRoRegion } from './WebRoRegion';

export interface WebCollisionBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type WebRoSpriteCompositorHost = {
  getSprites(): WebRoSprite[];
  markDirty(sprite: WebRoSprite): void;
  removeSprite(sprite: WebRoSprite): void;
};

export class WebRoSprite extends WebBrsComponent {
  private x: number;
  private y: number;
  private z: number;
  private drawable = true;
  private memberFlags = 1;
  private collidableFlags = 1;
  private data: unknown;
  private removed = false;
  private animationElapsedMs = 0;
  private animationFrameIndex = 0;

  constructor(
    private readonly host: WebRoSpriteCompositorHost,
    x: number,
    y: number,
    private region: WebRoRegion,
    z = 0,
    private readonly animationRegions: WebRoRegion[] = []
  ) {
    super('roSprite');
    this.x = x;
    this.y = y;
    this.z = z;
  }

  MoveTo(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.host.markDirty(this);
  }

  MoveOffset(xOffset: number, yOffset: number): void {
    this.MoveTo(this.x + xOffset, this.y + yOffset);
  }

  GetX(): number {
    return this.x;
  }

  GetY(): number {
    return this.y;
  }

  SetZ(z: number): void {
    this.z = z;
    this.host.markDirty(this);
  }

  GetZ(): number {
    return this.z;
  }

  SetDrawableFlag(enable: boolean): void {
    this.drawable = enable;
    this.host.markDirty(this);
  }

  GetDrawableFlag(): boolean {
    return this.drawable;
  }

  SetMemberFlags(flags: number): void {
    this.memberFlags = flags;
  }

  GetMemberFlags(): number {
    return this.memberFlags;
  }

  SetCollidableFlags(flags: number): void {
    this.collidableFlags = flags;
  }

  GetCollidableFlags(): number {
    return this.collidableFlags;
  }

  SetRegion(region: WebRoRegion): void {
    this.region = region;
    this.host.markDirty(this);
  }

  GetRegion(): WebRoRegion {
    return this.region;
  }

  OffsetRegion(x: number, y: number, width: number, height: number): void {
    const source = this.region.getBitmap();
    this.region = new WebRoRegion(source, x, y, width, height);
    this.host.markDirty(this);
  }

  SetData(data: unknown): void {
    this.data = data;
  }

  GetData(): unknown {
    return this.data;
  }

  CheckCollision(): WebRoSprite | undefined {
    const collisions = this.CheckMultipleCollisions();
    return collisions?.[0];
  }

  CheckMultipleCollisions(): WebRoSprite[] | undefined {
    if (this.removed || this.memberFlags === 0 || this.collidableFlags === 0) {
      return undefined;
    }
    const collisions = this.host.getSprites().filter((candidate) => {
      if (candidate === this || candidate.removed || candidate.memberFlags === 0) {
        return false;
      }
      if ((this.collidableFlags & candidate.memberFlags) === 0) {
        return false;
      }
      return boundsOverlap(this.getCollisionBounds(), candidate.getCollisionBounds());
    });
    return collisions.length > 0 ? collisions : undefined;
  }

  Remove(): void {
    this.removed = true;
    this.host.removeSprite(this);
  }

  isRemoved(): boolean {
    return this.removed;
  }

  canDraw(): boolean {
    return !this.removed && this.drawable && this.z >= 0;
  }

  advanceAnimation(durationMs: number): void {
    if (this.animationRegions.length <= 1) {
      return;
    }
    // A zero hold time means one frame per AnimationTick, independent of the
    // tick's duration. Bitmap sets without an explicit time use this mode.
    let hold = this.region.GetTime();
    this.animationElapsedMs += durationMs;
    if (this.animationElapsedMs < hold) return;
    const first = this.animationFrameIndex;
    let cycleMs = 0;
    do {
      this.animationFrameIndex = (this.animationFrameIndex + 1) % this.animationRegions.length;
      this.region = this.animationRegions[this.animationFrameIndex];
      if (hold <= 0) {
        this.animationElapsedMs = 0;
        break;
      }
      this.animationElapsedMs -= hold;
      // A delayed tick (for example after a suspended tab) can span many
      // cycles. Measure one pass with the current, mutable region timings.
      cycleMs += hold;
      if (this.animationFrameIndex === first) this.animationElapsedMs %= cycleMs;
      hold = this.region.GetTime();
    } while (hold > 0 && this.animationElapsedMs >= hold);
    this.host.markDirty(this);
  }

  replaceRegion(oldRegion: WebRoRegion, newRegion: WebRoRegion): void {
    if (this.region === oldRegion) {
      this.region = newRegion;
      this.host.markDirty(this);
    }
    for (let i = 0; i < this.animationRegions.length; i++) {
      if (this.animationRegions[i] === oldRegion) {
        this.animationRegions[i] = newRegion;
      }
    }
  }

  getCollisionBounds(): WebCollisionBounds {
    const regionBounds = this.region.getCollisionBounds();
    return {
      x: this.x + regionBounds.x,
      y: this.y + regionBounds.y,
      width: regionBounds.width,
      height: regionBounds.height,
    };
  }
}

function boundsOverlap(left: WebCollisionBounds, right: WebCollisionBounds): boolean {
  return left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y;
}
