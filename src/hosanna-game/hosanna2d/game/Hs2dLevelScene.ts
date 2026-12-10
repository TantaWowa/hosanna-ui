import type { AudioManager } from '../../audio/AudioManager';
import type { Hs2dCamera } from '../../camera/Hs2dCamera';
import type { GameInput } from '../../core/GameInput';
import type { Hs2dTextRenderer } from '../../core/Hs2dTextRenderer';
import type { GameScreen } from '../../core/types';
import type { NativeRigParticleEmitter } from '../../particles';
import type { Hs2dCameraController, Hs2dCameraUpdateResult } from '../Hs2dCameraController';
import type { Hs2dParticleLayer } from '../Hs2dParticleLayer';
import type { Hs2dWorld } from '../Hs2dWorld';
import type { Hs2dLevel } from '../level/Hs2dLevel';
import { Hs2dAssetGate } from './Hs2dAssetGate';
import { Hs2dHud } from './Hs2dHud';
import { Hs2dScene } from './Hs2dScene';
import { Hs2dTelemetry } from './Hs2dTelemetry';

export interface Hs2dLevelSceneOptions {
  world?: Hs2dWorld;
  level?: Hs2dLevel;
  assets?: Hs2dAssetGate;
  telemetry?: Hs2dTelemetry;
  audioManager?: AudioManager;
  viewportWidth?: number;
  viewportHeight?: number;
  /** Asset bundle this scene's assets live in; used by resolveBundleUri. */
  bundleId?: string;
  /** Bundle URI resolution, same shape as Hs2dLevelManager's option. */
  resolveAssetUri?: (bundleId: string, assetKey: string, fallbackUri: string) => string;
}

/**
 * World-rendering scene with a built-in asset readiness gate and a fixed frame
 * template. While loading: poll the gate, `onLoadingUpdate`, `renderLoading`.
 * Once ready, every frame runs:
 *
 *   handleInputs -> onUpdate (game rules) -> updateSceneSprites (sync, C6)
 *   -> updateParticles -> updateStats (amortized fps window, C8)
 *
 * with the sync and particle phases wrapped in telemetry accumulators. Games
 * override the hooks they need; shared plumbing (active camera, HUD text,
 * loading status, music toggle, fps window) lives here.
 */
export abstract class Hs2dLevelScene extends Hs2dScene {
  readonly level?: Hs2dLevel;
  readonly assets?: Hs2dAssetGate;
  readonly telemetry?: Hs2dTelemetry;
  readonly audioManager?: AudioManager;
  readonly bundleId?: string;
  /** Assignable after super(): closures here must capture `this`, not ctor params (BRS capture). */
  protected resolveAssetUri?: (bundleId: string, assetKey: string, fallbackUri: string) => string;
  protected readonly screenWidth: number;
  protected readonly screenHeight: number;
  protected readonly hud = new Hs2dHud();
  /** Particle emitters fed to updateParticles; populate at build time. */
  protected readonly particleEmitters: NativeRigParticleEmitter[] = [];
  protected world?: Hs2dWorld;
  /** Camera used before the world exists (and as the activeCamera fallback). */
  protected bootstrapCamera?: Hs2dCamera;
  protected cameraController?: Hs2dCameraController;
  protected particles?: Hs2dParticleLayer;
  protected statusText = '';
  /** Log tag for loading-status warnings. */
  protected loadingLogTag = 'hs2d-level';
  protected frameCount = 0;
  protected fps = 0;
  private fpsElapsedMs = 0;
  private lastLoadingStatus = '';

  constructor(options: Hs2dLevelSceneOptions = {}) {
    super();
    this.world = options.world;
    this.level = options.level;
    this.assets = options.assets;
    this.telemetry = options.telemetry;
    this.audioManager = options.audioManager;
    this.bundleId = options.bundleId;
    this.resolveAssetUri = options.resolveAssetUri;
    this.screenWidth = options.viewportWidth ?? 1280;
    this.screenHeight = options.viewportHeight ?? 720;
  }

  get isReady(): boolean {
    return this.world !== undefined;
  }

  getWorld(): Hs2dWorld | undefined {
    return this.world;
  }

  protected get activeCamera(): Hs2dCamera | undefined {
    return this.world?.camera ?? this.bootstrapCamera;
  }

  protected get activeTextRenderer(): Hs2dTextRenderer | undefined {
    return this.world?.textRenderer;
  }

  protected get cameraX(): number {
    return this.activeCamera?.x ?? 0;
  }

  protected set cameraX(value: number) {
    const camera = this.activeCamera;
    if (camera) camera.x = value;
  }

  protected get cameraY(): number {
    return this.activeCamera?.y ?? 0;
  }

  protected set cameraY(value: number) {
    const camera = this.activeCamera;
    if (camera) camera.y = value;
  }

  protected screenPixelsToWorld(screenPixels: number): number {
    return this.activeCamera?.screenPixelsToWorld(screenPixels) ?? screenPixels;
  }

  protected screenToWorldControlY(screenFactor: number): number {
    return Math.floor(this.screenPixelsToWorld(this.screenHeight * screenFactor));
  }

  protected markPhaseTimer(): void {
    if (!__TELEMETRY__) return;
    this.telemetry?.markPhase();
  }

  protected readPhaseMs(): number {
    if (!__TELEMETRY__) return 0;
    return this.telemetry?.readPhaseMs() ?? 0;
  }

  protected formatPerfMs(value: number): number {
    return Hs2dTelemetry.formatPerfMs(value);
  }

  /** Updates the loading status line, warning once per distinct status. */
  protected setLoadingStatus(nextStatus: string): void {
    this.statusText = nextStatus;
    if (nextStatus !== this.lastLoadingStatus) {
      this.lastLoadingStatus = nextStatus;
      console.warn('[' + this.loadingLogTag + '] ' + nextStatus);
    }
  }

  /** Resolves a bundle asset key to a device URI, falling back when unresolved. */
  protected resolveBundleUri(bundleKey: string, fallbackUri: string): string {
    if (this.resolveAssetUri !== undefined && this.bundleId !== undefined) {
      return this.resolveAssetUri(this.bundleId, bundleKey, fallbackUri);
    }
    return fallbackUri;
  }

  /** Cached bitmap HUD text; returns whether the cached surface was redrawn. */
  protected drawCachedText(target: GameScreen, key: string, text: string, x: number, y: number, color: number, font: unknown): boolean {
    return this.hud.drawCachedText(target, key, text, x, y, color, font);
  }

  /** HUD layer callback (Hs2dWorld.addHud / the builder's hud option). */
  drawHud(_screen: GameScreen): void {
  }

  /** Pause playing music, resume music paused by this toggle, or start it. */
  protected toggleMusic(musicKey: string, volume: number): void {
    const audio = this.audioManager;
    if (!audio) return;
    if (audio.getCurrentMusic() === musicKey) {
      if (audio.getPausedMusic() === musicKey) {
        audio.playMusic(musicKey, volume);
      } else {
        audio.pauseMusic();
      }
      return;
    }
    audio.playMusic(musicKey, volume);
  }

  /** Restart hook for pause menus and debug tooling; override with game logic. */
  restartLevel(): void {
  }

  override getHs2dDebugSnapshot(): unknown {
    return this.world?.getSnapshot();
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    if (!this.world) {
      this.onLoadingUpdate(deltaMs, inputs);
      if (this.assets && !this.assets.poll()) {
        return;
      }
      const world = this.buildWorld();
      if (!world) {
        return;
      }
      this.world = world;
      this.hud.setTextRenderer(world.textRenderer);
      this.onWorldReady(world);
    }
    if (this.handleInputs(inputs)) {
      return;
    }
    this.onUpdate(deltaMs, inputs);
    if (__TELEMETRY__) this.markPhaseTimer();
    this.updateSceneSprites();
    if (__TELEMETRY__) this.telemetry?.accumulatePhase('sceneSprite');
    if (__TELEMETRY__) this.markPhaseTimer();
    this.updateParticles(deltaMs);
    if (__TELEMETRY__) this.telemetry?.accumulatePhase('particleUpdate');
    if (__TELEMETRY__) this.updateStats(deltaMs);
  }

  override render(screen: GameScreen): void {
    const world = this.world;
    if (!world) {
      this.renderLoading(screen);
      return;
    }
    this.onRender(screen, world);
  }

  /**
   * Build the world once all gated assets are ready. Return undefined to stay
   * in the loading state (e.g. waiting on non-bitmap readiness).
   */
  protected buildWorld(): Hs2dWorld | undefined {
    return this.world;
  }

  protected onWorldReady(_world: Hs2dWorld): void {
  }

  /** Scene-level input handling; return true to consume the frame's update. */
  protected handleInputs(_inputs: GameInput[]): boolean {
    return false;
  }

  /** Game rules; runs only when the world is ready. */
  protected onUpdate(_deltaMs: number, _inputs: GameInput[]): void {
  }

  /** Input handling while loading; defaults to the same handleInputs hook. */
  protected onLoadingUpdate(_deltaMs: number, inputs: GameInput[]): void {
    this.handleInputs(inputs);
  }

  /**
   * Tick the world camera (or the bootstrap camera controller before the
   * world exists) once per frame (C9). Returns the camera update result so
   * follow targets can apply automatic movement.
   */
  protected tickSceneCamera(deltaMs: number, scale?: number): Hs2dCameraUpdateResult | undefined {
    const world = this.world;
    if (world) {
      return world.tick({ deltaMs, scale, updateSpriteLayers: false });
    }
    const bootstrapCamera = this.bootstrapCamera;
    if (!bootstrapCamera) {
      return undefined;
    }
    if (scale !== undefined) {
      bootstrapCamera.setScale(scale);
    }
    return this.cameraController?.update(deltaMs, bootstrapCamera);
  }

  /** Sync logical entities to pooled sprites (C6); runs after onUpdate. */
  protected updateSceneSprites(): void {
  }

  /** Advances the particle layer with the registered emitters. */
  protected updateParticles(deltaMs: number): void {
    const particles = this.particles;
    const camera = this.activeCamera;
    if (!particles || !camera) {
      return;
    }
    particles.update(deltaMs, this.particleEmitters, camera);
  }

  /** Amortized stats window (C8): computes fps once per second. */
  protected updateStats(deltaMs: number): void {
    this.fpsElapsedMs += deltaMs;
    if (this.fpsElapsedMs < 1000) {
      return;
    }
    this.fps = Math.floor(this.frameCount * 1000 / this.fpsElapsedMs);
    this.onStatsWindow();
    this.frameCount = 0;
    this.fpsElapsedMs = 0;
    if (__TELEMETRY__) this.telemetry?.resetAccumulators();
  }

  /** Once-per-second hook: rebuild status lines and reset per-window counters. */
  protected onStatsWindow(): void {
  }

  protected onRender(screen: GameScreen, world: Hs2dWorld): void {
    world.render(screen);
  }

  protected renderLoading(screen: GameScreen): void {
    this.drawLoadingStatus(screen);
  }

  /** Loading screen contents; override for branded loading text. */
  protected drawLoadingStatus(_screen: GameScreen): void {
  }
}
