import type { GameBitmapSource, GameScreen } from '../core/types';

export interface ParticleEmitterOptions {
  maxParticles: number;
  random?: () => number;
}

export interface ParticleCamera {
  x: number;
  y: number;
}

export interface ParticleEmitOptions {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  angle?: number;
  spread?: number;
  speed?: number;
  speedMin?: number;
  speedMax?: number;
  lifetimeMs?: number;
  size?: number;
  sizeGrowthPerSecond?: number;
  gravityX?: number;
  gravityY?: number;
  drag?: number;
  color?: number;
  alpha?: number;
  endAlpha?: number;
  image?: GameBitmapSource;
}

export interface ParticleBurstOptions extends ParticleEmitOptions {
  count: number;
}

export class ParticleEmitter {
  constructor(_options: ParticleEmitterOptions) {
    removedParticleEmitter();
  }

  emit(_options: ParticleEmitOptions): void {
    removedParticleEmitter();
  }

  burst(_options: ParticleBurstOptions): void {
    removedParticleEmitter();
  }

  update(_deltaMs: number): void {
    removedParticleEmitter();
  }

  draw(_screen: GameScreen, _camera?: ParticleCamera, _scale = 1): void {
    removedParticleEmitter();
  }

  clear(): void {
    removedParticleEmitter();
  }

  getActiveCount(): number {
    removedParticleEmitter();
  }
}

function removedParticleEmitter(): never {
  throw new Error('ParticleEmitter draw2d path has been removed. Use CompositorParticleSystem with roSprite particles.');
}
