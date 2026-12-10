import type { CollisionData, GameCollisionSpriteOptions, GameCollisionManager } from '../collision';
import type { CollisionPretranslation, CollisionShape } from '../collision';
import type { GameRegionSource, GameSpriteHandle } from '../core/types';

export interface Hs2dCollisionRegistration {
  id: string;
  sprite: GameSpriteHandle;
  member: number;
  collidesWith: number;
  data: CollisionData;
  debugShape?: CollisionShape;
  debugPretranslation?: CollisionPretranslation;
}

export class Hs2dCollisionBridge {
  constructor(private readonly manager: GameCollisionManager) {}

  defineRegion(region: GameRegionSource, shape: CollisionShape, pretranslation?: CollisionPretranslation): void {
    this.manager.defineRegion(region, shape, pretranslation);
  }

  register(options: Hs2dCollisionRegistration): void {
    this.manager.registerSprite(options as GameCollisionSpriteOptions);
  }

  update(id: string, data?: CollisionData): void {
    this.manager.updateSprite(id, data);
  }

  disable(id: string): void {
    this.manager.disableSprite(id);
  }

  getStats(): { checks: number; hits: number } {
    return this.manager.getStats();
  }

  resetFrameStats(): void {
    this.manager.resetFrameStats();
  }
}
