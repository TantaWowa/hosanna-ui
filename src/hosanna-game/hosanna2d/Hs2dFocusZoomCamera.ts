import { GameMath } from '../core/GameMath';

export interface Hs2dFocusZoomCameraOptions {
  screenWidth: number;
  screenHeight: number;
  worldWidth: number;
  worldHeight: number;
  minZoom: number;
  maxZoom: number;
  /** Initial zoom; clamped to [minZoom, maxZoom]. Defaults to minZoom. */
  zoom?: number;
  /** Zoom change per second while adjustZoom is held. */
  zoomPerSecond?: number;
}

export interface Hs2dFocusZoomCameraUpdate {
  /** +1 zooms in, -1 zooms out, 0 holds (e.g. fastForward/rewind held flags). */
  zoomDirection: number;
  focusX: number;
  focusY: number;
}

/**
 * Focus-zoom camera rig: keeps a focus point (cue ball, golf ball, player)
 * centered in a zoom-scaled viewport, clamped to world bounds. The pattern
 * shared by pool, mini-golf, and gauntlet-dungeon. Tick once per frame (C9)
 * and read x/y/zoom/viewport when updating the world camera.
 */
export class Hs2dFocusZoomCamera {
  private readonly zoomPerSecond: number;
  private zoomValue: number;
  private xValue = 0;
  private yValue = 0;

  constructor(private readonly options: Hs2dFocusZoomCameraOptions) {
    this.zoomPerSecond = options.zoomPerSecond ?? 1.6;
    this.zoomValue = GameMath.clamp(options.zoom ?? options.minZoom, options.minZoom, options.maxZoom);
  }

  get zoom(): number {
    return this.zoomValue;
  }

  get x(): number {
    return this.xValue;
  }

  get y(): number {
    return this.yValue;
  }

  /**
   * WORLD units (screen / zoom) — used for focus/clamp math. Do NOT pass this
   * as an Hs2dCameraLike viewportWidth (that contract wants screen pixels);
   * pass the screen size with `scale: zoom` instead.
   */
  get viewportWidth(): number {
    return this.options.screenWidth / this.zoomValue;
  }

  /** WORLD units — see viewportWidth. */
  get viewportHeight(): number {
    return this.options.screenHeight / this.zoomValue;
  }

  setZoom(zoom: number): void {
    this.zoomValue = GameMath.clamp(zoom, this.options.minZoom, this.options.maxZoom);
  }

  adjustZoom(direction: number, deltaMs: number): void {
    if (direction === 0) return;
    const zoomStep = this.zoomPerSecond * deltaMs / 1000;
    this.setZoom(this.zoomValue + (direction > 0 ? zoomStep : -zoomStep));
  }

  /** Center the viewport on a world point, clamped to world bounds. */
  focus(focusX: number, focusY: number): void {
    const viewportWidth = this.viewportWidth;
    const viewportHeight = this.viewportHeight;
    let maxX = this.options.worldWidth - viewportWidth;
    let maxY = this.options.worldHeight - viewportHeight;
    if (maxX < 0) maxX = 0;
    if (maxY < 0) maxY = 0;
    this.xValue = GameMath.clamp(focusX - viewportWidth / 2, 0, maxX);
    this.yValue = GameMath.clamp(focusY - viewportHeight / 2, 0, maxY);
  }

/** @hotPath — per-frame focus/zoom rig; must not allocate (C2). */
  update(deltaMs: number, input: Hs2dFocusZoomCameraUpdate): void {
    this.adjustZoom(input.zoomDirection, deltaMs);
    this.focus(input.focusX, input.focusY);
  }
}
