import type { GameInput } from './GameInput';
import type { ISGROBitmap, ISGRORegion } from '@hs-src/hosanna-bridge-core/brs-api';

export type GameDrawableSource = ISGROBitmap | ISGRORegion;
export type GameBitmapSource = ISGROBitmap;
export type GameRegionSource = ISGRORegion;

export interface GameSpriteHandle {
  MoveTo(x: number, y: number): void;
  MoveOffset(xOffset: number, yOffset: number): void;
  GetX(): number;
  GetY(): number;
  SetZ(z: number): void;
  GetZ(): number;
  SetDrawableFlag(enable: boolean): void;
  GetDrawableFlag(): boolean;
  SetMemberFlags(flags: number): void;
  GetMemberFlags(): number;
  SetCollidableFlags(flags: number): void;
  GetCollidableFlags(): number;
  SetRegion(region: GameRegionSource): void;
  GetRegion(): GameRegionSource;
  OffsetRegion(x: number, y: number, width: number, height: number): void;
  SetData(data: unknown): void;
  GetData(): unknown;
  CheckCollision(): GameSpriteHandle | undefined;
  CheckMultipleCollisions(): GameSpriteHandle[] | undefined;
  Remove(): void;
}

export interface GameCompositor {
  SetDrawTo(destBitmap: unknown, rgbaBackground: number): void;
  Draw(): void;
  DrawAll(): void;
  NewSprite(x: number, y: number, region: GameRegionSource, z?: number): GameSpriteHandle;
  NewAnimatedSprite(x: number, y: number, regionArray: GameRegionSource[], z?: number): GameSpriteHandle;
  AnimationTick(duration: number): void;
  ChangeMatchingRegions(oldRegion: GameRegionSource, newRegion: GameRegionSource): void;
}

export interface GameScreen {
  Clear(color?: number): void;
  DrawObject(x: number, y: number, source: GameDrawableSource): boolean;
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: GameDrawableSource): boolean;
  DrawRotatedObject(x: number, y: number, angle: number, source: GameDrawableSource): boolean;
  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
  GetCompositor?(): GameCompositor | undefined;
  Present?(): void;
  GetWidth?(): number;
  GetHeight?(): number;
  // Optional draw2d alpha-blend toggle (roScreen API). Disabling blending while
  // drawing known-opaque full-screen layers is markedly cheaper on device.
  SetAlphaEnable?(enable: boolean): void;
}

export interface GameController {
  update(deltaMs: number, inputs: GameInput[]): void;
  render(screen: GameScreen): void;
  shouldPlayDefaultMusic?(): boolean;
  isCollisionDebugRenderingHandled?(): boolean;
  getHs2dDebugSnapshot?(): unknown;
  /** In-place restart that reuses world/compositor/caches (preferred over recreate). */
  reset?(): void;
  dispose?(): void;
}

/**
 * Call-site shape for controller teardown. Optional-member probes
 * (`controller.dispose`, `?.()`) do not see transpiled class methods on device, so
 * dispose must be invoked as a DIRECT call inside try/catch (controllers without a
 * dispose method throw and are tolerated). See GameRuntime.setController.
 */
export interface DisposableGameController {
  dispose(): void;
}
