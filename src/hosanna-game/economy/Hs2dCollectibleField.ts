/**
 * Pooled, zero-allocation collectible simulation: coins and floating pickups
 * moving against N collectors (ships/heroes). The collector count is the
 * multi-ship / multi-player seam — a coin homes on whichever collector is
 * nearest and inside its magnet radius.
 *
 * Two motion modes, dispatched on a numeric field (no closure tables):
 *   - attracted (coins): spawned as a scatter burst, damped by drag, then
 *     pulled toward the nearest in-range collector; collected inside collect
 *     radius.
 *   - floating (ammo/power-up crates): near-static (optional slow drift),
 *     collected on proximity only.
 *
 * Collect events land in a capped buffer, refilled each update; read them at
 * `0..eventCount`. Slots are reused in place, so entity identity is stable
 * across updates.
 */
import type { Hs2dLcg } from '../core/Hs2dLcg';

export const HS2D_COLLECTIBLE_MODE_ATTRACTED = 0;
export const HS2D_COLLECTIBLE_MODE_FLOATING = 1;

export interface Hs2dCollectorState {
  x: number;
  y: number;
  magnetRadius: number;
  magnetPullSpeed: number;
  collectRadius: number;
}

export interface Hs2dCollectibleState {
  index: number;
  active: boolean;
  /** Game-defined meaning (coin value tier, pickup kind index, …). */
  kindIndex: number;
  /** HS2D_COLLECTIBLE_MODE_ATTRACTED | HS2D_COLLECTIBLE_MODE_FLOATING. */
  mode: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Coin value or ammo count carried to the collect event. */
  value: number;
  ageMs: number;
}

export interface Hs2dCollectEvent {
  kindIndex: number;
  collectorIndex: number;
  value: number;
  x: number;
  y: number;
}

export interface Hs2dCollectibleFieldOptions {
  capacity: number;
  eventCapacity: number;
  /** TTL cull; 0 disables age-based despawn. */
  maxLifetimeMs: number;
  /** Floating-mode vertical drift (world px/s). */
  driftVy: number;
  /** Attracted-mode velocity damping (fraction of speed shed per second). */
  dragPerSecond: number;
  seed: number;
}

export class Hs2dCollectibleField {
  private readonly collectibles: Hs2dCollectibleState[] = [];
  private readonly events: Hs2dCollectEvent[] = [];
  private readonly options: Hs2dCollectibleFieldOptions;
  private readonly lcg: Hs2dLcg;
  eventCount = 0;
  activeCount = 0;

  constructor(options: Hs2dCollectibleFieldOptions, lcg: Hs2dLcg) {
    this.options = options;
    this.lcg = lcg;
    for (let i = 0; i < options.capacity; i++) {
      this.collectibles.push({ index: i, active: false, kindIndex: 0, mode: HS2D_COLLECTIBLE_MODE_ATTRACTED, x: 0, y: 0, vx: 0, vy: 0, value: 0, ageMs: 0 });
    }
    for (let i = 0; i < options.eventCapacity; i++) {
      this.events.push({ kindIndex: 0, collectorIndex: -1, value: 0, x: 0, y: 0 });
    }
  }

  /** Reused snapshot slots — read `active` before use, do not retain. */
  getCollectibles(): readonly Hs2dCollectibleState[] {
    return this.collectibles;
  }

  getEvents(): readonly Hs2dCollectEvent[] {
    return this.events;
  }

  /** Spawn `count` attracted collectibles bursting outward from a point. */
  spawnBurst(kindIndex: number, count: number, valueEach: number, x: number, y: number, scatterSpeedMin: number, scatterSpeedMax: number): void {
    for (let i = 0; i < count; i++) {
      const slot = this.allocate();
      if (!slot) {
        return;
      }
      const angle = this.lcg.nextRange(0, Math.PI * 2);
      const speed = this.lcg.nextRange(scatterSpeedMin, scatterSpeedMax);
      slot.kindIndex = kindIndex;
      slot.mode = HS2D_COLLECTIBLE_MODE_ATTRACTED;
      slot.x = x;
      slot.y = y;
      slot.vx = Math.cos(angle) * speed;
      slot.vy = Math.sin(angle) * speed;
      slot.value = valueEach;
      slot.ageMs = 0;
    }
  }

  /** Spawn one floating collectible at a fixed position. */
  spawnAt(kindIndex: number, value: number, x: number, y: number): void {
    const slot = this.allocate();
    if (!slot) {
      return;
    }
    slot.kindIndex = kindIndex;
    slot.mode = HS2D_COLLECTIBLE_MODE_FLOATING;
    slot.x = x;
    slot.y = y;
    slot.vx = 0;
    slot.vy = this.options.driftVy;
    slot.value = value;
    slot.ageMs = 0;
  }

  /**
   * Advance every active collectible against the collectors. `cullMinY`/
   * `cullMaxY` bound the world-Y band collectibles may occupy (for scrollers);
   * pass a very wide band to disable.
   */
  update(deltaMs: number, collectors: readonly Hs2dCollectorState[], collectorCount: number, cullMinY: number, cullMaxY: number): void {
    this.eventCount = 0;
    const dt = deltaMs / 1000;
    const drag = Math.max(0, 1 - this.options.dragPerSecond * dt);
    const maxLifetimeMs = this.options.maxLifetimeMs;
    let active = 0;
    for (let i = 0; i < this.collectibles.length; i++) {
      const collectible = this.collectibles[i];
      if (!collectible.active) {
        continue;
      }
      collectible.ageMs += deltaMs;
      if (maxLifetimeMs > 0 && collectible.ageMs >= maxLifetimeMs) {
        collectible.active = false;
        continue;
      }
      const nearest = this.findNearestCollector(collectible, collectors, collectorCount);
      if (collectible.mode === HS2D_COLLECTIBLE_MODE_ATTRACTED) {
        collectible.vx *= drag;
        collectible.vy *= drag;
        if (nearest >= 0) {
          const collector = collectors[nearest];
          const dx = collector.x - collectible.x;
          const dy = collector.y - collectible.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          if (distance <= collector.magnetRadius && distance > 0.0001) {
            const pull = collector.magnetPullSpeed;
            collectible.vx += (dx / distance) * pull * dt;
            collectible.vy += (dy / distance) * pull * dt;
          }
        }
      }
      collectible.x += collectible.vx * dt;
      collectible.y += collectible.vy * dt;
      if (collectible.y < cullMinY || collectible.y > cullMaxY) {
        collectible.active = false;
        continue;
      }
      if (nearest >= 0 && this.tryCollect(collectible, collectors[nearest], nearest)) {
        collectible.active = false;
        continue;
      }
      active++;
    }
    this.activeCount = active;
  }

  clear(): void {
    for (let i = 0; i < this.collectibles.length; i++) {
      this.collectibles[i].active = false;
    }
    this.activeCount = 0;
    this.eventCount = 0;
  }

  private allocate(): Hs2dCollectibleState | undefined {
    for (let i = 0; i < this.collectibles.length; i++) {
      if (!this.collectibles[i].active) {
        this.collectibles[i].active = true;
        return this.collectibles[i];
      }
    }
    return undefined;
  }

  private findNearestCollector(collectible: Hs2dCollectibleState, collectors: readonly Hs2dCollectorState[], collectorCount: number): number {
    let best = -1;
    let bestDistanceSq = Number.MAX_VALUE;
    for (let i = 0; i < collectorCount; i++) {
      const collector = collectors[i];
      const dx = collector.x - collectible.x;
      const dy = collector.y - collectible.y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq < bestDistanceSq) {
        bestDistanceSq = distanceSq;
        best = i;
      }
    }
    return best;
  }

  private tryCollect(collectible: Hs2dCollectibleState, collector: Hs2dCollectorState, collectorIndex: number): boolean {
    const dx = collector.x - collectible.x;
    const dy = collector.y - collectible.y;
    if (dx * dx + dy * dy > collector.collectRadius * collector.collectRadius) {
      return false;
    }
    if (this.eventCount < this.events.length) {
      const event = this.events[this.eventCount];
      event.kindIndex = collectible.kindIndex;
      event.collectorIndex = collectorIndex;
      event.value = collectible.value;
      event.x = collectible.x;
      event.y = collectible.y;
      this.eventCount++;
    }
    return true;
  }
}
