/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameBitmapSource, GameCompositor, GameRegionSource, GameSpriteHandle } from '../core/types';

export type NativeRigParticleEmitterKind =
  'cameraSparkle'
  | 'sparkle'
  | 'fire'
  | 'firework'
  | 'explosion'
  | 'rocketFire'
  | 'laser'
  | 'missile'
  | 'dust';

export interface NativeRigParticleEmitter {
  kind: NativeRigParticleEmitterKind;
  x: number;
  y: number;
  rateMs: number;
  burstSize: number;
  accumulatorMs: number;
}

export interface CompositorParticleCamera {
  x: number;
  y: number;
  viewportWidth: number;
  viewportHeight: number;
  scale?: number;
}

export interface CompositorParticleSystemOptions {
  compositor: GameCompositor;
  regions: readonly GameRegionSource[];
  poolSize?: number;
}

type DrawableBitmap = GameBitmapSource & {
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

type NativeRegion = GameRegionSource & {
  SetPretranslation(x: number, y: number): void;
};

interface CompositorParticle {
  active: boolean;
  sprite: GameSpriteHandle;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageMs: number;
  lifetimeMs: number;
  frameBase: number;
  frame: number;
}

export function createDefaultCompositorParticleRegions(_compositor?: GameCompositor): GameRegionSource[] {
  const atlas = createParticleBitmap(512, 32);
  for (let i = 0; i < 4; i++) {
    const x = i * 32;
    atlas.DrawRect(x + 14, 3, 4, 26, 0xe0f2feff);
    atlas.DrawRect(x + 3, 14, 26, 4, 0xe0f2feff);
    atlas.DrawRect(x + 10, 10, 12, 12, 0x67e8f9ff);
  }
  for (let i = 4; i < 8; i++) {
    const x = i * 32;
    atlas.DrawRect(x + 8, 8, 16, 16, 0xf97316ff);
    atlas.DrawRect(x + 12, 12, 8, 8, 0xfef08aff);
  }
  for (let i = 8; i < 12; i++) {
    const x = i * 32;
    atlas.DrawRect(x + 13, 3, 6, 26, 0x38bdf8ff);
    atlas.DrawRect(x + 10, 8, 12, 18, 0xbae6fdff);
  }
  for (let i = 12; i < 16; i++) {
    // Ground dust: each frame is a wider, fainter puff so the 0->3 frame
    // advance over a particle's lifetime reads as the puff dissipating.
    const x = i * 32;
    const stage = i - 12;
    const alpha = 0xe6 - stage * 0x38;
    const body = 0xd8ccb000 + alpha;
    const core = 0xefe6d200 + alpha;
    atlas.DrawRect(x + 9 - stage * 3, 14 - stage, 14 + stage * 6, 6 + stage, body);
    atlas.DrawRect(x + 12 - stage, 11 - stage, 8 + stage * 2, 12 + stage * 2, body);
    atlas.DrawRect(x + 13, 13, 6, 6, core);
  }
  const regions: GameRegionSource[] = [];
  for (let i = 0; i < 16; i++) {
    const region = createParticleRegion(atlas, i * 32, 0, 32, 32) as NativeRegion;
    region.SetPretranslation(-16, -16);
    regions.push(region);
  }
  return regions;
}

function createParticleBitmap(width: number, height: number): DrawableBitmap {
  // @ts-expect-error - Roku roBitmap accepts a size/options associative array, and web mirrors that BRS API.
  return CreateObject<DrawableBitmap>('roBitmap', { width, height, AlphaEnable: true });
}

function createParticleRegion(bitmap: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku roRegion accepts bitmap, x, y, width, height; web mirrors that BRS API.
  return CreateObject<GameRegionSource>('roRegion', bitmap, x, y, width, height);
}

const DEFAULT_POOL_SIZE = 192;

export class CompositorParticleSystem {
  private readonly particles: CompositorParticle[] = [];
  private readonly regions: readonly GameRegionSource[];
  private particleSequence = 0;
  private activeCount = 0;
  private emitCount = 0;
  private moveCount = 0;

  constructor(options: CompositorParticleSystemOptions) {
    this.regions = options.regions;
    const poolSize = Math.max(0, Math.floor(options.poolSize ?? DEFAULT_POOL_SIZE));
    const initialRegion = this.regions[0];
    for (let i = 0; i < poolSize; i++) {
      const sprite = options.compositor.NewSprite(-1000, -1000, initialRegion, 96);
      sprite.SetDrawableFlag(false);
      this.particles.push({
        active: false,
        sprite,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        ageMs: 0,
        lifetimeMs: 1,
        frameBase: 0,
        frame: 0,
      });
    }
  }

  static createNativeRigEmitters(startCameraX: number, startCameraY: number, _screenWidth: number, _screenHeight: number): NativeRigParticleEmitter[] {
    return [
      { kind: 'cameraSparkle', x: 0, y: 0, rateMs: 16, burstSize: 1, accumulatorMs: 0 },
      { kind: 'sparkle', x: startCameraX + 520, y: startCameraY + 180, rateMs: 38, burstSize: 1, accumulatorMs: 0 },
      { kind: 'sparkle', x: startCameraX + 1260, y: startCameraY + 230, rateMs: 44, burstSize: 1, accumulatorMs: 0 },
      { kind: 'fire', x: startCameraX + 620, y: startCameraY + 900, rateMs: 42, burstSize: 1, accumulatorMs: 0 },
      { kind: 'fire', x: startCameraX + 1180, y: startCameraY + 910, rateMs: 47, burstSize: 1, accumulatorMs: 18 },
      { kind: 'firework', x: startCameraX + 380, y: startCameraY + 430, rateMs: 820, burstSize: 14, accumulatorMs: 0 },
      { kind: 'firework', x: startCameraX + 1560, y: startCameraY + 520, rateMs: 1040, burstSize: 16, accumulatorMs: 360 },
      { kind: 'explosion', x: startCameraX + 780, y: startCameraY + 760, rateMs: 1180, burstSize: 18, accumulatorMs: 0 },
      { kind: 'explosion', x: startCameraX + 1390, y: startCameraY + 850, rateMs: 1450, burstSize: 20, accumulatorMs: 680 },
      { kind: 'rocketFire', x: startCameraX + 1620, y: startCameraY + 780, rateMs: 24, burstSize: 1, accumulatorMs: 0 },
      { kind: 'laser', x: startCameraX + 1670, y: startCameraY + 700, rateMs: 220, burstSize: 2, accumulatorMs: 0 },
      { kind: 'missile', x: startCameraX + 1672, y: startCameraY + 735, rateMs: 680, burstSize: 4, accumulatorMs: 210 },
    ];
  }

  static updateRocketEmitters(emitters: NativeRigParticleEmitter[], rocket: { x: number; y: number }): void {
    const count = emitters.length;
    for (let i = 0; i < count; i++) {
      const emitter = emitters[i];
      if (emitter.kind === 'rocketFire') {
        emitter.x = rocket.x;
        emitter.y = rocket.y + 58;
      } else if (emitter.kind === 'laser') {
        emitter.x = rocket.x;
        emitter.y = rocket.y - 58;
      } else if (emitter.kind === 'missile') {
        emitter.x = rocket.x;
        emitter.y = rocket.y - 52;
      }
    }
  }

  updateEmitters(deltaMs: number, emitters: NativeRigParticleEmitter[], camera: CompositorParticleCamera): void {
    hs_native_roku(`
      cameraScale = camera.scale
      if cameraScale = invalid then cameraScale = 1
      cameraWorldViewportWidth = camera.viewportWidth / cameraScale
      cameraWorldViewportHeight = camera.viewportHeight / cameraScale
      for each emitter in emitters
        emitter.accumulatorMs += deltaMs
        while emitter.accumulatorMs >= emitter.rateMs
          emitter.accumulatorMs -= emitter.rateMs
          for burstIndex = 0 to emitter.burstSize - 1
            entry = invalid
            for each p in m.particles
              if not p.active
                entry = p
                exit for
              end if
            end for
            if entry <> invalid
              sequence = m.particleSequence
              m.particleSequence++
              angle = ((sequence + burstIndex) mod 32) * 0.1963495
              entry.frameBase = 0
              if emitter.kind = "cameraSparkle"
                entry.x = camera.x + (cameraWorldViewportWidth * 0.5) + ((sequence mod 19) - 9) * 8
                entry.y = camera.y + (cameraWorldViewportHeight * 0.5) + ((sequence mod 11) - 5) * 6
                entry.vx = ((sequence mod 13) - 6) * 12
                entry.vy = -18 - ((sequence * 7) mod 54)
                entry.lifetimeMs = 360 + ((sequence * 31) mod 420)
              else if emitter.kind = "sparkle"
                entry.x = emitter.x + ((sequence mod 17) - 8) * 16
                entry.y = emitter.y + ((sequence mod 7) - 3) * 10
                entry.vx = ((sequence mod 9) - 4) * 10
                entry.vy = -24 - ((sequence * 5) mod 46)
                entry.lifetimeMs = 520 + ((sequence * 31) mod 520)
              else if emitter.kind = "fire"
                entry.frameBase = 4
                entry.x = emitter.x + ((sequence mod 9) - 4) * 5
                entry.y = emitter.y + ((sequence mod 5) - 2) * 4
                entry.vx = ((sequence mod 7) - 3) * 14
                entry.vy = -82 - ((sequence * 11) mod 74)
                entry.lifetimeMs = 360 + ((sequence * 17) mod 360)
              else if emitter.kind = "firework"
                speed = 130 + ((sequence * 19) mod 170)
                entry.x = emitter.x
                entry.y = emitter.y
                entry.vx = Cos(angle) * speed
                entry.vy = Sin(angle) * speed
                entry.lifetimeMs = 540 + ((sequence * 23) mod 360)
              else if emitter.kind = "rocketFire"
                speed = 80 + ((sequence * 13) mod 90)
                entry.frameBase = 4
                entry.x = emitter.x + ((sequence mod 7) - 3) * 5
                entry.y = emitter.y + ((sequence mod 3) * 4)
                entry.vx = ((sequence mod 5) - 2) * 18
                entry.vy = speed
                entry.lifetimeMs = 300 + ((sequence * 17) mod 260)
              else if emitter.kind = "laser"
                entry.frameBase = 8
                entry.x = emitter.x + ((sequence mod 5) - 2) * 4
                entry.y = emitter.y
                entry.vx = ((sequence mod 3) - 1) * 8
                entry.vy = -760 - ((sequence mod 5) * 44)
                entry.lifetimeMs = 440 + ((sequence * 19) mod 160)
              else if emitter.kind = "missile"
                entry.frameBase = 8
                entry.x = emitter.x + ((sequence mod 3) - 1) * 12
                entry.y = emitter.y + ((sequence mod 2) * 8)
                entry.vx = ((sequence mod 5) - 2) * 18
                entry.vy = -430 - ((sequence mod 7) * 34)
                entry.lifetimeMs = 720 + ((sequence * 23) mod 300)
              else if emitter.kind = "dust"
                side = (sequence mod 2) * 2 - 1
                entry.frameBase = 12
                entry.x = emitter.x + ((sequence mod 5) - 2) * 4
                entry.y = emitter.y + (sequence mod 3) - 1
                entry.vx = side * (50 + ((sequence * 13) mod 70))
                entry.vy = -20 - ((sequence * 7) mod 36)
                entry.lifetimeMs = 260 + ((sequence * 19) mod 190)
              else
                speed = 80 + ((sequence * 29) mod 150)
                entry.frameBase = 4
                entry.x = emitter.x + ((sequence mod 5) - 2) * 10
                entry.y = emitter.y + ((sequence mod 3) - 1) * 8
                entry.vx = Cos(angle) * speed
                entry.vy = (Sin(angle) * speed) - 35
                entry.lifetimeMs = 440 + ((sequence * 37) mod 380)
              end if
              entry.ageMs = 0
              entry.frame = entry.frameBase
              entry.active = true
              entry.sprite.SetRegion(m.regions[entry.frameBase])
              entry.sprite.MoveTo(Int((entry.x - camera.x) * cameraScale), Int((entry.y - camera.y) * cameraScale))
              entry.sprite.SetDrawableFlag(true)
              m.activeCount++
              m.emitCount++
            end if
          end for
        end while
      end for
      return invalid
    `);
    const count = emitters.length;
    for (let i = 0; i < count; i++) {
      const emitter = emitters[i];
      emitter.accumulatorMs += deltaMs;
      while (emitter.accumulatorMs >= emitter.rateMs) {
        emitter.accumulatorMs -= emitter.rateMs;
        this.emitForEmitter(emitter, camera);
      }
    }
  }

  emitForEmitter(emitter: NativeRigParticleEmitter, camera?: CompositorParticleCamera): void {
    for (let i = 0; i < emitter.burstSize; i++) {
      this.emitParticle(emitter, i, camera);
    }
  }

  private emitParticle(emitter: NativeRigParticleEmitter, burstIndex: number, camera?: CompositorParticleCamera): void {
    const particles = this.particles;
    const particleCount = particles.length;
    let particle: CompositorParticle | undefined;
    for (let i = 0; i < particleCount; i++) {
      if (!particles[i].active) {
        particle = particles[i];
        break;
      }
    }
    if (!particle) {
      return;
    }
    const sequence = this.particleSequence;
    this.particleSequence++;
    const angle = ((sequence + burstIndex) % 32) * 0.1963495;
    const cameraX = camera ? camera.x : 0;
    const cameraY = camera ? camera.y : 0;
    const cameraScale = camera?.scale ?? 1;
    const cameraWorldViewportWidth = camera ? camera.viewportWidth / cameraScale : 0;
    const cameraWorldViewportHeight = camera ? camera.viewportHeight / cameraScale : 0;
    particle.frameBase = 0;
    if (emitter.kind === 'cameraSparkle') {
      particle.x = cameraX + cameraWorldViewportWidth * 0.5 + ((sequence % 19) - 9) * 8;
      particle.y = cameraY + cameraWorldViewportHeight * 0.5 + ((sequence % 11) - 5) * 6;
      particle.vx = ((sequence % 13) - 6) * 12;
      particle.vy = -18 - ((sequence * 7) % 54);
      particle.lifetimeMs = 360 + ((sequence * 31) % 420);
    } else if (emitter.kind === 'sparkle') {
      particle.x = emitter.x + ((sequence % 17) - 8) * 16;
      particle.y = emitter.y + ((sequence % 7) - 3) * 10;
      particle.vx = ((sequence % 9) - 4) * 10;
      particle.vy = -24 - ((sequence * 5) % 46);
      particle.lifetimeMs = 520 + ((sequence * 31) % 520);
    } else if (emitter.kind === 'fire') {
      particle.frameBase = 4;
      particle.x = emitter.x + ((sequence % 9) - 4) * 5;
      particle.y = emitter.y + ((sequence % 5) - 2) * 4;
      particle.vx = ((sequence % 7) - 3) * 14;
      particle.vy = -82 - ((sequence * 11) % 74);
      particle.lifetimeMs = 360 + ((sequence * 17) % 360);
    } else if (emitter.kind === 'firework') {
      const speed = 130 + ((sequence * 19) % 170);
      particle.x = emitter.x;
      particle.y = emitter.y;
      particle.vx = Math.cos(angle) * speed;
      particle.vy = Math.sin(angle) * speed;
      particle.lifetimeMs = 540 + ((sequence * 23) % 360);
    } else if (emitter.kind === 'rocketFire') {
      const speed = 130 + ((sequence * 13) % 80);
      particle.frameBase = 4;
      particle.x = emitter.x + ((sequence % 5) - 2) * 3;
      particle.y = emitter.y + (sequence % 3) * 3;
      particle.vx = ((sequence % 5) - 2) * 8;
      particle.vy = speed;
      particle.lifetimeMs = 130 + ((sequence * 17) % 120);
    } else if (emitter.kind === 'laser') {
      particle.frameBase = 8;
      particle.x = emitter.x;
      particle.y = emitter.y;
      particle.vx = 0;
      particle.vy = -1520 - (sequence % 5) * 88;
      particle.lifetimeMs = 1320 + ((sequence * 19) % 480);
    } else if (emitter.kind === 'missile') {
      particle.frameBase = 8;
      particle.x = emitter.x;
      particle.y = emitter.y + (sequence % 2) * 8;
      particle.vx = 0;
      particle.vy = -860 - (sequence % 7) * 68;
      particle.lifetimeMs = 2160 + ((sequence * 23) % 900);
    } else if (emitter.kind === 'dust') {
      const side = (sequence % 2) * 2 - 1;
      particle.frameBase = 12;
      particle.x = emitter.x + ((sequence % 5) - 2) * 4;
      particle.y = emitter.y + (sequence % 3) - 1;
      particle.vx = side * (50 + ((sequence * 13) % 70));
      particle.vy = -20 - ((sequence * 7) % 36);
      particle.lifetimeMs = 260 + ((sequence * 19) % 190);
    } else {
      const speed = 80 + ((sequence * 29) % 150);
      particle.frameBase = 4;
      particle.x = emitter.x + ((sequence % 5) - 2) * 10;
      particle.y = emitter.y + ((sequence % 3) - 1) * 8;
      particle.vx = Math.cos(angle) * speed;
      particle.vy = Math.sin(angle) * speed - 35;
      particle.lifetimeMs = 440 + ((sequence * 37) % 380);
    }
    particle.ageMs = 0;
    particle.frame = particle.frameBase;
    particle.active = true;
    particle.sprite.SetRegion(this.regions[particle.frameBase]);
    particle.sprite.MoveTo(Math.floor((particle.x - cameraX) * cameraScale), Math.floor((particle.y - cameraY) * cameraScale));
    particle.sprite.SetDrawableFlag(true);
    this.activeCount++;
    this.emitCount++;
  }

  update(deltaMs: number, camera: CompositorParticleCamera): void {
    hs_native_roku(`
      cameraX = camera.x
      cameraY = camera.y
      cameraScale = camera.scale
      if cameraScale = invalid then cameraScale = 1
      for each particle in m.particles
        if particle.active
          particle.ageMs += deltaMs
          if particle.ageMs >= particle.lifetimeMs
            particle.active = false
            particle.sprite.SetDrawableFlag(false)
            particle.sprite.MoveTo(-1000, -1000)
            if m.activeCount > 0 then m.activeCount--
          else
            particle.x += particle.vx * deltaMs / 1000
            particle.y += particle.vy * deltaMs / 1000
            frame = particle.frameBase + Int((particle.ageMs * 4) / particle.lifetimeMs)
            if frame > particle.frameBase + 3 then frame = particle.frameBase + 3
            if frame <> particle.frame
              particle.sprite.SetRegion(m.regions[frame])
              particle.frame = frame
            end if
            particle.sprite.MoveTo(Int((particle.x - cameraX) * cameraScale), Int((particle.y - cameraY) * cameraScale))
            m.moveCount++
          end if
        end if
      end for
      return invalid
    `);
    const particles = this.particles;
    const count = particles.length;
    const cameraX = camera.x;
    const cameraY = camera.y;
    const cameraScale = camera.scale ?? 1;
    for (let i = 0; i < count; i++) {
      const particle = particles[i];
      if (!particle.active) {
        continue;
      }
      particle.ageMs += deltaMs;
      if (particle.ageMs >= particle.lifetimeMs) {
        this.deactivate(particle);
        continue;
      }
      particle.x += particle.vx * deltaMs / 1000;
      particle.y += particle.vy * deltaMs / 1000;
      let frame = particle.frameBase + Math.floor((particle.ageMs * 4) / particle.lifetimeMs);
      if (frame > particle.frameBase + 3) {
        frame = particle.frameBase + 3;
      }
      if (frame !== particle.frame) {
        particle.sprite.SetRegion(this.regions[frame]);
        particle.frame = frame;
      }
      particle.sprite.MoveTo(Math.floor((particle.x - cameraX) * cameraScale), Math.floor((particle.y - cameraY) * cameraScale));
      this.moveCount++;
    }
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  getEmitCount(): number {
    return this.emitCount;
  }

  getMoveCount(): number {
    return this.moveCount;
  }

  resetCounters(): void {
    this.emitCount = 0;
    this.moveCount = 0;
  }

  clear(): void {
    const particles = this.particles;
    const count = particles.length;
    for (let i = 0; i < count; i++) {
      if (particles[i].active) {
        this.deactivate(particles[i]);
      }
    }
  }

  private takeParticle(): CompositorParticle | undefined {
    const particles = this.particles;
    const count = particles.length;
    for (let i = 0; i < count; i++) {
      if (!particles[i].active) {
        return particles[i];
      }
    }
    return undefined;
  }

  private deactivate(particle: CompositorParticle): void {
    particle.active = false;
    particle.sprite.SetDrawableFlag(false);
    particle.sprite.MoveTo(-1000, -1000);
    this.activeCount = Math.max(0, this.activeCount - 1);
  }
}
