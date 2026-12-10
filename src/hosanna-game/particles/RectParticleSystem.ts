import { Hs2dEntityPool, type Hs2dEntity } from '../core/Hs2dEntityPool';
import type { GameScreen } from '../core/types';

export interface RectParticleSystemOptions {
  id: string;
  capacity: number;
}

export interface RectParticleBurstOptions {
  /** World-space burst origin. */
  x: number;
  y: number;
  count: number;
  /** RGBA, as taken by GameScreen.DrawRect (roScreen convention). */
  color: number;
  /** Optional second color alternated across the burst for cheap variety. */
  altColor?: number;
  /** Base speed in world px/s; individual particles vary deterministically around it. */
  speed: number;
  lifetimeMs: number;
  /** Particle edge in world px. */
  size: number;
  /** Downward acceleration in world px/s^2 (0 = drift). */
  gravityY?: number;
}

interface RectParticle extends Hs2dEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageMs: number;
  lifetimeMs: number;
  color: number;
  size: number;
  gravityY: number;
}

/**
 * Screen-drawn particles for Tier-3 controllers (games that own their render
 * loop and draw straight to GameScreen, with no compositor or sprite layers).
 * DrawRect quads only — the cheapest thing a Roku can fill — with the usual
 * shape: the pool allocates every slot up front, update ticks a flat loop,
 * draw projects through the caller's camera. Variation is deterministic
 * (sequence modulo, mirroring CompositorParticleSystem) so device runs and
 * tests replay identically.
 */
export class RectParticleSystem {
  private readonly pool: Hs2dEntityPool<RectParticle>;
  private sequence = 0;

  constructor(options: RectParticleSystemOptions) {
    this.pool = new Hs2dEntityPool<RectParticle>({
      id: options.id,
      capacity: options.capacity,
      reuseOldestWhenFull: true,
      create: (index) => ({
        index,
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        ageMs: 0,
        lifetimeMs: 1,
        color: 0xffffffff,
        size: 4,
        gravityY: 0,
      }),
    });
  }

  emitBurst(options: RectParticleBurstOptions): void {
    const gravityY = options.gravityY ?? 0;
    for (let i = 0; i < options.count; i++) {
      const particle = this.pool.activate();
      if (!particle) {
        return;
      }
      this.sequence++;
      const sequence = this.sequence;
      const angle = (sequence % 16) * 0.3926991 + (sequence % 5) * 0.13;
      const speed = options.speed * (0.55 + (sequence % 7) * 0.15);
      particle.x = options.x + ((sequence % 5) - 2) * 2;
      particle.y = options.y + (((sequence * 3) % 5) - 2) * 2;
      particle.vx = Math.cos(angle) * speed;
      particle.vy = Math.sin(angle) * speed;
      particle.ageMs = 0;
      particle.lifetimeMs = Math.max(1, options.lifetimeMs * (0.7 + (sequence % 4) * 0.1));
      particle.color = options.altColor !== undefined && sequence % 2 === 0 ? options.altColor : options.color;
      particle.size = options.size;
      particle.gravityY = gravityY;
    }
  }

  /** @hotPath — flat loop over the pool; must not allocate. */
  update(deltaMs: number): void {
    const dt = Math.min(Math.max(deltaMs, 0), 100) / 1000;
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      const particle = items[i];
      if (!particle.active) {
        continue;
      }
      particle.ageMs += deltaMs;
      if (particle.ageMs >= particle.lifetimeMs) {
        this.pool.deactivate(particle);
        continue;
      }
      particle.vy += particle.gravityY * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
  }

  /** @hotPath — world-to-screen DrawRect per live particle; must not allocate. */
  draw(screen: GameScreen, cameraX: number, cameraY: number, scale: number): void {
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      const particle = items[i];
      if (!particle.active) {
        continue;
      }
      // Shrink over the back half of the lifetime instead of alpha-fading:
      // opaque fills stay on the fast path everywhere.
      const life = particle.ageMs / particle.lifetimeMs;
      const shrink = life > 0.5 ? 1 - (life - 0.5) * 1.6 : 1;
      const size = particle.size * shrink * scale;
      if (size < 1) {
        continue;
      }
      screen.DrawRect(
        Math.round((particle.x - cameraX) * scale - size / 2),
        Math.round((particle.y - cameraY) * scale - size / 2),
        Math.round(size),
        Math.round(size),
        particle.color
      );
    }
  }

  getActiveCount(): number {
    let count = 0;
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].active) {
        count++;
      }
    }
    return count;
  }
}
