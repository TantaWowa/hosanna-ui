import type { GameRegionSource, GameSpriteHandle } from '../core/types';

type CollisionRegion = GameRegionSource & {
  SetCollisionRectangle(x: number, y: number, width: number, height: number): void;
  SetCollisionCircle(x: number, y: number, radius: number): void;
};

export interface RectCollisionShape {
  kind: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CircleCollisionShape {
  kind: 'circle';
  x: number;
  y: number;
  radius: number;
}

export type CollisionShape = RectCollisionShape | CircleCollisionShape;

export interface CollisionPretranslation {
  x: number;
  y: number;
}

export class GameCollisionSystem {
  private checkCount = 0;
  private hitCount = 0;

  configureRegion(region: GameRegionSource, shape: CollisionShape): void {
    const collisionRegion = region as CollisionRegion;
    if (shape.kind === 'rect') {
      collisionRegion.SetCollisionRectangle(shape.x, shape.y, shape.width, shape.height);
    } else {
      collisionRegion.SetCollisionCircle(shape.x, shape.y, shape.radius);
    }
  }

  configureRegionWithPretranslation(region: GameRegionSource, shape: CollisionShape, pretranslation: CollisionPretranslation): void {
    if (shape.kind === 'rect') {
      this.configureRegion(region, {
        kind: 'rect',
        x: shape.x - pretranslation.x,
        y: shape.y - pretranslation.y,
        width: shape.width,
        height: shape.height,
      });
    } else {
      this.configureRegion(region, {
        kind: 'circle',
        x: shape.x - pretranslation.x,
        y: shape.y - pretranslation.y,
        radius: shape.radius,
      });
    }
  }

  configureSprite(sprite: GameSpriteHandle, memberFlags: number, collidableFlags: number, data?: unknown): void {
    sprite.SetMemberFlags(memberFlags);
    sprite.SetCollidableFlags(collidableFlags);
    if (data !== undefined) {
      sprite.SetData(data);
    }
  }

  check(sprite: GameSpriteHandle): GameSpriteHandle | undefined {
    this.checkCount++;
    const hit = sprite.CheckCollision();
    if (hit) {
      this.hitCount++;
    }
    return hit;
  }

  checkMultiple(sprite: GameSpriteHandle): GameSpriteHandle[] {
    this.checkCount++;
    const hits = sprite.CheckMultipleCollisions() ?? [];
    this.hitCount += hits.length;
    return hits;
  }

  getCheckCount(): number {
    return this.checkCount;
  }

  getHitCount(): number {
    return this.hitCount;
  }

  resetCounters(): void {
    this.checkCount = 0;
    this.hitCount = 0;
  }
}

export const CollisionLayer = {
  player: 0x01,
  enemy: 0x02,
  projectile: 0x04,
  wall: 0x08,
  pickup: 0x10,
  hazard: 0x20,
} as const;
