/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameRegionSource, GameScreen, GameSpriteHandle } from '../core/types';
import { CollisionLayer, type CollisionPretranslation, type CollisionShape, GameCollisionSystem } from './GameCollisionSystem';

export type CollisionData =
  | { kind: 'player'; entityId: string }
  | { kind: 'enemy'; entityId: string; poolIndex?: number; enemyIndex?: number }
  | { kind: 'projectile'; entityId: string; ownerId?: string; damage: number }
  | { kind: 'wallTile'; layerId: string; tileX: number; tileY: number; gid: number }
  | { kind: 'pickup'; entityId: string }
  | { kind: 'hazard'; entityId: string }
  | { kind: string; [key: string]: unknown };

export interface CollisionHit {
  self: CollisionData;
  other: CollisionData;
  otherSprite: GameSpriteHandle;
}

export interface GameCollisionSpriteOptions {
  id: string;
  sprite: GameSpriteHandle;
  member: number;
  collidesWith: number;
  data: CollisionData;
  debugShape?: CollisionShape;
  debugPretranslation?: CollisionPretranslation;
}

export interface GameCollisionStats {
  checks: number;
  hits: number;
}

export interface GameCollisionDebugCollider {
  id: string;
  data: CollisionData;
  active: boolean;
  screenRect?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  screenCircle?: {
    x: number;
    y: number;
    radius: number;
  };
}

interface SpriteRegistration {
  id: string;
  sprite: GameSpriteHandle;
  member: number;
  collidesWith: number;
  data: CollisionData;
  debugShape?: CollisionShape;
  active: boolean;
}

export class GameCollisionManager {
  private static managers: GameCollisionManager[] = [];
  private static debugRenderingEnabled = false;
  private readonly system: GameCollisionSystem;
  private readonly sprites: SpriteRegistration[] = [];
  private isDisposed = false;

  constructor(system = new GameCollisionSystem()) {
    this.system = system;
    GameCollisionManager.managers.push(this);
  }

  static setDebugRenderingEnabled(enabled: boolean): void {
    GameCollisionManager.debugRenderingEnabled = enabled;
  }

  static isDebugRenderingEnabled(): boolean {
    return GameCollisionManager.debugRenderingEnabled;
  }

  static toggleDebugRendering(): boolean {
    GameCollisionManager.debugRenderingEnabled = !GameCollisionManager.debugRenderingEnabled;
    return GameCollisionManager.debugRenderingEnabled;
  }

  static renderDebugColliders(screen: GameScreen): void {
    GameCollisionManager.pruneDisposedManagers();
    if (!GameCollisionManager.debugRenderingEnabled) {
      return;
    }
    for (const manager of GameCollisionManager.managers) {
      manager.renderDebugColliders(screen);
    }
  }

  static resetDebugRegistryForTests(): void {
    GameCollisionManager.managers = [];
    GameCollisionManager.debugRenderingEnabled = false;
  }

  private static pruneDisposedManagers(): void {
    const activeManagers: GameCollisionManager[] = [];
    for (const manager of GameCollisionManager.managers) {
      if (!manager.isDisposed) {
        activeManagers.push(manager);
      }
    }
    GameCollisionManager.managers = activeManagers;
  }

  defineRegion(region: GameRegionSource, shape: CollisionShape, pretranslation?: CollisionPretranslation): void {
    if (pretranslation === undefined) {
      this.system.configureRegion(region, shape);
    } else {
      this.system.configureRegionWithPretranslation(region, shape, pretranslation);
    }
  }

  registerSprite(options: GameCollisionSpriteOptions): void {
    const debugShape = this.getDebugShape(options);
    const existing = this.findRegistration(options.id);
    if (existing) {
      existing.sprite = options.sprite;
      existing.member = options.member;
      existing.collidesWith = options.collidesWith;
      existing.data = options.data;
      existing.debugShape = debugShape;
      existing.active = true;
      this.system.configureSprite(options.sprite, options.member, options.collidesWith, options.data);
      return;
    }
    this.sprites.push({
      id: options.id,
      sprite: options.sprite,
      member: options.member,
      collidesWith: options.collidesWith,
      data: options.data,
      debugShape,
      active: true,
    });
    this.system.configureSprite(options.sprite, options.member, options.collidesWith, options.data);
  }

  updateSprite(id: string, data?: CollisionData): void {
    const registration = this.findRegistration(id);
    if (!registration) {
      return;
    }
    registration.active = true;
    if (data !== undefined) {
      registration.data = data;
    }
    this.system.configureSprite(registration.sprite, registration.member, registration.collidesWith, registration.data);
  }

  disableSprite(id: string): void {
    const registration = this.findRegistration(id);
    if (!registration) {
      return;
    }
    registration.active = false;
    registration.sprite.SetMemberFlags(0);
    registration.sprite.SetCollidableFlags(0);
  }

  removeSprite(id: string): void {
    const registration = this.findRegistration(id);
    if (!registration) {
      return;
    }
    registration.active = false;
    registration.sprite.SetMemberFlags(0);
    registration.sprite.SetCollidableFlags(0);
    for (let i = 0; i < this.sprites.length; i++) {
      if (this.sprites[i].id === id) {
        this.sprites.splice(i, 1);
        return;
      }
    }
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.isDisposed = true;
    for (let i = 0; i < this.sprites.length; i++) {
      this.sprites[i].sprite.SetMemberFlags(0);
      this.sprites[i].sprite.SetCollidableFlags(0);
    }
    this.sprites.splice(0, this.sprites.length);
    GameCollisionManager.pruneDisposedManagers();
  }

  check(id: string): CollisionHit[] {
    const registration = this.findRegistration(id);
    if (!registration || !registration.active) {
      return [];
    }
    return this.createHits(registration, this.system.checkMultiple(registration.sprite));
  }

  checkFirst(id: string): CollisionHit | undefined {
    const registration = this.findRegistration(id);
    if (!registration || !registration.active) {
      return undefined;
    }
    const hitSprite = this.system.check(registration.sprite);
    if (!hitSprite) {
      return undefined;
    }
    return this.createHit(registration, hitSprite);
  }

  checkSprite(sprite: GameSpriteHandle): CollisionHit[] {
    const registration = this.findRegistrationForSprite(sprite);
    const self = registration ? registration : this.createAdHocRegistration(sprite);
    return this.createHits(self, this.system.checkMultiple(sprite));
  }

  resetFrameStats(): void {
    this.system.resetCounters();
  }

  getStats(): GameCollisionStats {
    return {
      checks: this.system.getCheckCount(),
      hits: this.system.getHitCount(),
    };
  }

  getDebugColliders(): GameCollisionDebugCollider[] {
    const colliders: GameCollisionDebugCollider[] = [];
    for (let i = 0; i < this.sprites.length; i++) {
      const registration = this.sprites[i];
      const shape = registration.debugShape;
      const collider: GameCollisionDebugCollider = {
        id: registration.id,
        data: registration.data,
        active: registration.active && registration.sprite.GetDrawableFlag(),
      };
      if (shape) {
        if (shape.kind === 'rect') {
          collider.screenRect = {
            x: registration.sprite.GetX() + shape.x,
            y: registration.sprite.GetY() + shape.y,
            width: shape.width,
            height: shape.height,
          };
        } else {
          collider.screenCircle = {
            x: registration.sprite.GetX() + shape.x,
            y: registration.sprite.GetY() + shape.y,
            radius: shape.radius,
          };
        }
      }
      colliders.push(collider);
    }
    return colliders;
  }

  private renderDebugColliders(screen: GameScreen): void {
    if (this.isDisposed) {
      return;
    }
    const colliders = this.getDebugColliders();
    for (let i = 0; i < colliders.length; i++) {
      const collider = colliders[i];
      if (!collider.active) {
        continue;
      }
      const color = this.debugColorForData(collider.data);
      if (collider.screenRect) {
        this.drawDebugRect(screen, collider.screenRect.x, collider.screenRect.y, collider.screenRect.width, collider.screenRect.height, color);
        this.drawDebugPoint(screen, collider.screenRect.x + collider.screenRect.width / 2, collider.screenRect.y + collider.screenRect.height / 2, color);
      } else if (collider.screenCircle) {
        this.drawDebugRect(
          screen,
          collider.screenCircle.x - collider.screenCircle.radius,
          collider.screenCircle.y - collider.screenCircle.radius,
          collider.screenCircle.radius * 2,
          collider.screenCircle.radius * 2,
          color
        );
        this.drawDebugPoint(screen, collider.screenCircle.x, collider.screenCircle.y, color);
      }
    }
  }

  private drawDebugRect(screen: GameScreen, x: number, y: number, width: number, height: number, color: number): void {
    const left = Math.floor(x);
    const top = Math.floor(y);
    const rectWidth = Math.floor(width);
    const rectHeight = Math.floor(height);
    const thickness = 3;
    screen.DrawRect(left, top, rectWidth, thickness, color);
    screen.DrawRect(left, top + rectHeight - thickness, rectWidth, thickness, color);
    screen.DrawRect(left, top, thickness, rectHeight, color);
    screen.DrawRect(left + rectWidth - thickness, top, thickness, rectHeight, color);
  }

  private drawDebugPoint(screen: GameScreen, x: number, y: number, color: number): void {
    const centerX = Math.floor(x);
    const centerY = Math.floor(y);
    screen.DrawRect(centerX - 5, centerY - 1, 10, 2, color);
    screen.DrawRect(centerX - 1, centerY - 5, 2, 10, color);
  }

  private debugColorForData(data: CollisionData): number {
    if (data.kind === 'player') return 0xff00ff00;
    if (data.kind === 'enemy') return 0xfb7185ff;
    if (data.kind === 'projectile') return 0xff38bdf8;
    if (data.kind === 'wallTile') return 0xef444499;
    if (data.kind === 'pickup') return 0xfacc15ff;
    if (data.kind === 'hazard') return 0xf97316ff;
    return 0xe5e7ebff;
  }

  private findRegistration(id: string): SpriteRegistration | undefined {
    for (let i = 0; i < this.sprites.length; i++) {
      if (this.sprites[i].id === id) {
        return this.sprites[i];
      }
    }
    return undefined;
  }

  private findRegistrationForSprite(sprite: GameSpriteHandle): SpriteRegistration | undefined {
    for (let i = 0; i < this.sprites.length; i++) {
      if (this.sprites[i].sprite === sprite) {
        return this.sprites[i];
      }
    }
    return undefined;
  }

  private createAdHocRegistration(sprite: GameSpriteHandle): SpriteRegistration {
    return {
      id: 'sprite',
      sprite,
      member: sprite.GetMemberFlags(),
      collidesWith: sprite.GetCollidableFlags(),
      data: this.readData(sprite),
      active: true,
    };
  }

  private createHits(self: SpriteRegistration, hitSprites: GameSpriteHandle[]): CollisionHit[] {
    const hits: CollisionHit[] = [];
    for (let i = 0; i < hitSprites.length; i++) {
      hits.push(this.createHit(self, hitSprites[i]));
    }
    return hits;
  }

  private createHit(self: SpriteRegistration, otherSprite: GameSpriteHandle): CollisionHit {
    return {
      self: self.data,
      other: this.readData(otherSprite),
      otherSprite,
    };
  }

  private readData(sprite: GameSpriteHandle): CollisionData {
    const data = sprite.GetData();
    if (data && typeof data === 'object') {
      return data as CollisionData;
    }
    return { kind: 'unknown', entityId: String(data) };
  }

  private getDebugShape(options: GameCollisionSpriteOptions): CollisionShape | undefined {
    if (!options.debugShape) {
      return undefined;
    }
    return options.debugPretranslation === undefined
      ? options.debugShape
      : this.pretranslateShape(options.debugShape, options.debugPretranslation);
  }

  private pretranslateShape(shape: CollisionShape, pretranslation: CollisionPretranslation): CollisionShape {
    if (shape.kind === 'rect') {
      return {
        kind: 'rect',
        x: shape.x - pretranslation.x,
        y: shape.y - pretranslation.y,
        width: shape.width,
        height: shape.height,
      };
    }
    return {
      kind: 'circle',
      x: shape.x - pretranslation.x,
      y: shape.y - pretranslation.y,
      radius: shape.radius,
    };
  }
}

export { CollisionLayer };
