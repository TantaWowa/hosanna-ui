import type { GameCamera } from '../camera/GameCamera';

export interface Hs2dCameraSnapshot {
  x: number;
  y: number;
  viewportWidth: number;
  viewportHeight: number;
  scale: number;
}

export interface Hs2dTileLayerStats {
  id: string;
  poolSize: number;
  visibleTiles: number;
  recycledTiles: number;
  regionChanges: number;
  drawableChanges: number;
  movedTiles: number;
}

export interface Hs2dSpritePoolStats {
  id: string;
  poolSize: number;
  activeSprites: number;
}

export interface Hs2dParticleStats {
  id: string;
  activeParticles: number;
  emittedParticles: number;
  movedParticles: number;
}

export interface Hs2dLayerDebugSummary {
  id: string;
  type: string;
  order: number;
  isHudLayer: boolean;
  width?: number;
  height?: number;
  drawX?: number;
  drawY?: number;
  renderScale?: number;
}

export interface Hs2dSpriteDebugSummary extends Hs2dSpritePoolStats {
  layerId: string;
  type: 'spritePool' | 'hs2dSpriteLayerPool' | 'hs2dDirectSpriteGroup';
}

export interface Hs2dWorldSnapshot {
  camera: Hs2dCameraSnapshot;
  layerCount: number;
  tileLayers: Hs2dTileLayerStats[];
  spritePools: Hs2dSpritePoolStats[];
  sprites: Hs2dSpriteDebugSummary[];
  particleLayers: Hs2dParticleStats[];
  layers: Hs2dLayerDebugSummary[];
}

/**
 * Camera contract (all hs2d layers + GameCamera agree on this):
 * - `x`/`y` — world-space position of the viewport's top-left corner.
 * - `viewportWidth`/`viewportHeight` — SCREEN PIXELS (the render target size),
 *   NOT world units. The visible world extent is `viewportWidth / scale`.
 * - `scale` — world→screen scale (screenX = (worldX - x) * scale).
 *
 * Passing a world-unit viewport with scale != 1 silently shrinks culling
 * windows (sprites vanish while tiles render) — see the 2026-07-03 mini-golf
 * aim-dot bug. Cameras that track a world-unit view (e.g. Hs2dFocusZoomCamera)
 * must convert before handing values to a scene/world update.
 */
export type Hs2dCameraLike = Pick<GameCamera, 'x' | 'y' | 'viewportWidth' | 'viewportHeight' | 'scale'> & {
  toScreenX?: GameCamera['toScreenX'];
  toScreenY?: GameCamera['toScreenY'];
};

export interface Hs2dStatsSource {
  getHs2dStats(): Partial<Pick<Hs2dWorldSnapshot, 'tileLayers' | 'spritePools' | 'particleLayers'>>;
}
