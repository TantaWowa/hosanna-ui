import type { GameCompositor, GameRegionSource, GameSpriteHandle } from '../core/types';

export interface CompositorAnimatedSpriteCamera {
  x: number;
  y: number;
}

export interface CompositorAnimatedSpriteSpec {
  regions: readonly GameRegionSource[];
  x: number;
  y: number;
  z?: number;
  visible?: boolean;
  memberFlags?: number;
  collidableFlags?: number;
  data?: unknown;
}

export interface CompositorOscillatingSpriteSpec extends CompositorAnimatedSpriteSpec {
  anchorX: number;
  anchorY: number;
  amplitudeX: number;
  amplitudeY: number;
  speed: number;
  phase: number;
}

export interface CompositorAnimatedSpriteEntry {
  sprite: GameSpriteHandle;
  worldX: number;
  worldY: number;
  lastScreenX?: number;
  lastScreenY?: number;
}

interface OscillatingEntry extends CompositorAnimatedSpriteEntry {
  anchorX: number;
  anchorY: number;
  amplitudeX: number;
  amplitudeY: number;
  speed: number;
  phase: number;
}

const OFFSCREEN = -1000;

export class CompositorAnimatedSpriteSystem {
  private readonly sprites: CompositorAnimatedSpriteEntry[] = [];
  private readonly oscillatingSprites: OscillatingEntry[] = [];
  private elapsedMs = 0;
  private moveCount = 0;

  constructor(private readonly compositor: GameCompositor) {}

  createSprite(spec: CompositorAnimatedSpriteSpec): CompositorAnimatedSpriteEntry {
    const sprite = this.compositor.NewAnimatedSprite(spec.x, spec.y, spec.regions as GameRegionSource[], spec.z ?? 0);
    sprite.SetDrawableFlag(spec.visible ?? true);
    if (spec.memberFlags !== undefined) {
      sprite.SetMemberFlags(spec.memberFlags);
    }
    if (spec.collidableFlags !== undefined) {
      sprite.SetCollidableFlags(spec.collidableFlags);
    }
    if (spec.data !== undefined) {
      sprite.SetData(spec.data);
    }
    const entry = { sprite, worldX: spec.x, worldY: spec.y };
    this.sprites.push(entry);
    return entry;
  }

  createOscillatingSprite(spec: CompositorOscillatingSpriteSpec): CompositorAnimatedSpriteEntry {
    const entry = this.createSprite(spec) as OscillatingEntry;
    entry.anchorX = spec.anchorX;
    entry.anchorY = spec.anchorY;
    entry.amplitudeX = spec.amplitudeX;
    entry.amplitudeY = spec.amplitudeY;
    entry.speed = spec.speed;
    entry.phase = spec.phase;
    this.oscillatingSprites.push(entry);
    return entry;
  }

  tick(deltaMs: number, camera?: CompositorAnimatedSpriteCamera): void {
    this.elapsedMs += deltaMs;
    this.compositor.AnimationTick(deltaMs);
    for (let i = 0; i < this.oscillatingSprites.length; i++) {
      const entry = this.oscillatingSprites[i];
      const angle = this.elapsedMs * entry.speed + entry.phase;
      this.moveWorld(
        entry,
        floorToInt(entry.anchorX + Math.cos(angle) * entry.amplitudeX),
        floorToInt(entry.anchorY + Math.sin(angle * 1.37) * entry.amplitudeY),
        camera
      );
    }
  }

  moveWorld(entry: CompositorAnimatedSpriteEntry, worldX: number, worldY: number, camera?: CompositorAnimatedSpriteCamera): void {
    entry.worldX = worldX;
    entry.worldY = worldY;
    const screenX = floorToInt(worldX - (camera?.x ?? 0));
    const screenY = floorToInt(worldY - (camera?.y ?? 0));
    if (entry.lastScreenX === screenX && entry.lastScreenY === screenY) {
      return;
    }
    entry.sprite.MoveTo(screenX, screenY);
    entry.lastScreenX = screenX;
    entry.lastScreenY = screenY;
    this.moveCount++;
  }

  hide(entry: CompositorAnimatedSpriteEntry): void {
    entry.sprite.SetDrawableFlag(false);
    entry.sprite.MoveTo(OFFSCREEN, OFFSCREEN);
    entry.lastScreenX = undefined;
    entry.lastScreenY = undefined;
  }

  getMoveCount(): number {
    return this.moveCount;
  }

  getSpriteCount(): number {
    return this.sprites.length;
  }

  resetCounters(): void {
    this.moveCount = 0;
  }
}

function floorToInt(value: number): number {
  const result = Math.trunc(value);
  return value < 0 && value !== result ? result - 1 : result;
}
