import { Hs2dEntityPool, type Hs2dEntity } from './Hs2dEntityPool';
import { Hs2dTextSpritePool, type Hs2dTextSpritePrewarmEntry } from './Hs2dTextSpritePool';
import type { Hs2dTextRenderer, Hs2dTextTarget } from './Hs2dTextRenderer';
import type { Hs2dTextSprite, Hs2dTextSpriteCamera } from './Hs2dTextSprite';

export interface Hs2dFloatingTextCullBounds {
  width: number;
  height: number;
  paddingX?: number;
  paddingY?: number;
}

export interface Hs2dFloatingTextSystemOptions {
  id: string;
  capacity: number;
  font: unknown;
  cacheKeyPrefix?: string;
  coordinateSpace?: 'screen' | 'world';
  prewarm?: Hs2dTextSpritePrewarmEntry[];
  /** Screen-space viewport for skipping world-space entries that project off-screen. */
  cullBounds?: Hs2dFloatingTextCullBounds;
}

export interface Hs2dFloatingTextEmitOptions {
  text: string;
  x: number;
  y: number;
  color: number;
  coordinateSpace?: 'screen' | 'world';
  velocityX?: number;
  velocityY?: number;
  lifetimeMs?: number;
  fadeAfterMs?: number;
  fadeColor?: number;
}

interface Hs2dFloatingTextEntry extends Hs2dEntity {
  sprite: Hs2dTextSprite;
  text: string;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  ageMs: number;
  lifetimeMs: number;
  fadeAfterMs: number;
  color: number;
  currentColor: number;
  fadeColor: number;
  isFaded: boolean;
  coordinateSpace: 'screen' | 'world';
}

/**
 * Floating text behavior (score popups, combo labels): velocity, lifetime, and
 * a fade-color threshold over pooled text sprites. Allocation lives in
 * Hs2dTextSpritePool + Hs2dEntityPool; this system only ticks and draws
 * (C3 corollary: pools allocate, systems tick — same shape as
 * Hs2dParticleLayer over the particle pool).
 */
export class Hs2dFloatingTextSystem {
  private readonly sprites: Hs2dTextSpritePool;
  private readonly pool: Hs2dEntityPool<Hs2dFloatingTextEntry>;
  private readonly defaultCoordinateSpace: 'screen' | 'world';
  private readonly cullBounds: Hs2dFloatingTextCullBounds | undefined;
  private isVisible = true;

  constructor(renderer: Hs2dTextRenderer, options: Hs2dFloatingTextSystemOptions) {
    this.defaultCoordinateSpace = options.coordinateSpace ?? 'screen';
    this.cullBounds = options.cullBounds;
    this.sprites = new Hs2dTextSpritePool(renderer, {
      id: options.id,
      capacity: options.capacity,
      font: options.font,
      cacheKeyPrefix: options.cacheKeyPrefix,
      prewarm: options.prewarm,
    });
    this.pool = new Hs2dEntityPool<Hs2dFloatingTextEntry>({
      id: options.id,
      capacity: this.sprites.capacity,
      reuseOldestWhenFull: true,
      create: (index) => ({
        index,
        active: false,
        sprite: this.sprites.getSprite(index),
        text: '',
        x: 0,
        y: 0,
        velocityX: 0,
        velocityY: 0,
        ageMs: 0,
        lifetimeMs: 0,
        fadeAfterMs: 0,
        color: 0xffffffff,
        currentColor: 0xffffffff,
        fadeColor: 0xffffffff,
        isFaded: false,
        coordinateSpace: this.defaultCoordinateSpace,
      }),
      onDeactivate: (entry) => entry.sprite.setVisible(false),
    });
  }

  emitText(options: Hs2dFloatingTextEmitOptions): void {
    const entry = this.pool.activate();
    if (!entry) return;
    const coordinateSpace = options.coordinateSpace ?? this.defaultCoordinateSpace;
    const lifetimeMs = options.lifetimeMs ?? 900;
    const color = options.color;
    entry.text = options.text;
    entry.x = options.x;
    entry.y = options.y;
    entry.velocityX = options.velocityX ?? 0;
    entry.velocityY = options.velocityY ?? 0;
    entry.ageMs = 0;
    entry.lifetimeMs = lifetimeMs;
    entry.fadeAfterMs = options.fadeAfterMs ?? lifetimeMs + 1;
    entry.color = color;
    entry.currentColor = color;
    entry.fadeColor = options.fadeColor ?? color;
    entry.isFaded = false;
    entry.coordinateSpace = coordinateSpace;
    entry.sprite.setText(options.text);
    entry.sprite.setColor(color);
    entry.sprite.setCacheKey(this.sprites.getCacheKey(options.text, color));
    if (coordinateSpace === 'world') {
      entry.sprite.setWorldPosition(options.x, options.y);
    } else {
      entry.sprite.setPosition(options.x, options.y);
    }
    entry.sprite.setVisible(this.isVisible);
  }

/** @hotPath — per-frame label motion; must not allocate (C2). */
  update(deltaMs: number): void {
    const entries = this.pool.items;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry.active) continue;
      entry.ageMs += deltaMs;
      if (entry.ageMs >= entry.lifetimeMs) {
        this.pool.deactivate(entry);
        continue;
      }
      entry.x += entry.velocityX * deltaMs / 1000;
      entry.y += entry.velocityY * deltaMs / 1000;
      if (entry.coordinateSpace === 'world') {
        entry.sprite.setWorldPosition(entry.x, entry.y);
      } else {
        entry.sprite.setPosition(entry.x, entry.y);
      }
      const isFaded = entry.ageMs >= entry.fadeAfterMs;
      if (entry.isFaded !== isFaded) {
        entry.isFaded = isFaded;
        entry.currentColor = isFaded ? entry.fadeColor : entry.color;
        entry.sprite.setColor(entry.currentColor);
        entry.sprite.setCacheKey(this.sprites.getCacheKey(entry.text, entry.currentColor));
      }
    }
  }

/** @hotPath — per-frame label draw; must not allocate (C2). */
  draw(target: Hs2dTextTarget, camera?: Hs2dTextSpriteCamera): void {
    if (!this.isVisible) return;
    const cullBounds = this.cullBounds;
    const cullPaddingX = cullBounds?.paddingX ?? 0;
    const cullPaddingY = cullBounds?.paddingY ?? 0;
    const entries = this.pool.items;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry.active) continue;
      if (entry.coordinateSpace !== 'world') {
        entry.sprite.draw(target);
        continue;
      }
      let screenX = entry.x;
      let screenY = entry.y;
      if (camera) {
        screenX = camera.toScreenX ? camera.toScreenX(entry.x) : entry.x - camera.x;
        screenY = camera.toScreenY ? camera.toScreenY(entry.y) : entry.y - camera.y;
      }
      screenX = Math.floor(screenX);
      screenY = Math.floor(screenY);
      if (cullBounds && (screenX < -cullPaddingX || screenX > cullBounds.width + cullPaddingX || screenY < -cullPaddingY || screenY > cullBounds.height + cullPaddingY)) {
        continue;
      }
      entry.sprite.drawAt(target, screenX, screenY);
    }
  }

  clearAllText(): void {
    this.pool.deactivateAll();
  }

  setVisible(isVisible: boolean): void {
    this.isVisible = isVisible;
    const entries = this.pool.items;
    for (let i = 0; i < entries.length; i++) {
      entries[i].sprite.setVisible(isVisible && entries[i].active);
    }
  }

  getActiveCount(): number {
    return this.pool.countActive();
  }

  dispose(): void {
    this.clearAllText();
  }
}
