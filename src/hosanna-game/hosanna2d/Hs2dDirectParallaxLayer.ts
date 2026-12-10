import type { GameCamera } from '../camera/GameCamera';
import type { GameBitmapSource, GameScreen } from '../core/types';
import { BaseSceneLayer } from '../scene';

export interface Hs2dDirectParallaxLayerOptions {
  id: string;
  source: GameBitmapSource;
  parallaxX?: number;
  parallaxY?: number;
  cameraOriginX?: number;
  cameraOriginY?: number;
  drawX?: number;
  drawY?: number;
  /**
   * Horizontal wrap period for seamless strips. The source art is a SINGLE
   * period (scrollSlack wide); the layer composes it twice per frame so every
   * wrapped offset covers the screen. Keeps strip bitmaps under the Roku
   * 2048px texture cap (wide doubled strips render corrupted on device).
   */
  scrollSlack?: number;
  driftXPxPerSec?: number;
  /**
   * Anchor the strip's BOTTOM edge to the screen bottom while the camera's
   * bottom edge sits at (or below) this world-space Y line. As the camera
   * bottom rises above the line, the strip recedes below the screen at
   * parallaxY times the world's on-screen rate (a vertical parallax feel);
   * the departure distance is clamped at zero so zooming out or over-scrolled
   * cameras can never lift the strip above its resting position. drawY still
   * applies as a screen-space nudge on top (e.g. to sink the band a tile).
   * Correct at every zoom and screen resolution.
   */
  anchorBottomWorldY?: number;
  /**
   * WORLD-space height of the anchored band, in world px above
   * anchorBottomWorldY. When set, the strip is drawn Y-scaled to
   * anchorWorldHeight * camera.scale so its top edge (the waterline) holds a
   * fixed world position at every zoom; without it the raw bitmap height is
   * constant screen px, so zooming out makes the band swallow ever more of
   * the world. Requires anchorBottomWorldY.
   */
  anchorWorldHeight?: number;
}

/**
 * Surface-less parallax strip: composes the source bitmap straight onto the
 * screen each frame (one clipped blit), instead of the CompositorSurfaceLayer
 * route (sprite move -> surface re-render -> surface compose = up to three
 * full blits per scrolling frame). Use for backgrounds whose art is already
 * final — skies, hill strips, drifting cloud bands.
 *
 * @hotPath update/compose run per frame; no allocations (C2).
 */
export class Hs2dDirectParallaxLayer extends BaseSceneLayer {
  private readonly source: GameBitmapSource;
  private readonly parallaxX: number;
  private readonly parallaxY: number;
  private readonly cameraOriginX: number;
  private readonly cameraOriginY: number;
  private readonly drawX: number;
  private readonly drawY: number;
  private readonly scrollSlack: number;
  private readonly driftXPxPerSec: number;
  private readonly anchorBottomWorldY: number;
  private readonly hasBottomAnchor: boolean;
  private readonly anchorWorldHeight: number;
  private driftOffsetX = 0;
  private offsetX = 0;
  private offsetY = 0;
  private drawScaleY = 1;

  constructor(options: Hs2dDirectParallaxLayerOptions) {
    super(options.id);
    this.source = options.source;
    this.parallaxX = options.parallaxX ?? 0;
    this.parallaxY = options.parallaxY ?? 0;
    this.cameraOriginX = options.cameraOriginX ?? 0;
    this.cameraOriginY = options.cameraOriginY ?? 0;
    this.drawX = options.drawX ?? 0;
    this.drawY = options.drawY ?? 0;
    this.scrollSlack = options.scrollSlack ?? 0;
    this.driftXPxPerSec = options.driftXPxPerSec ?? 0;
    this.anchorBottomWorldY = options.anchorBottomWorldY ?? 0;
    this.hasBottomAnchor = options.anchorBottomWorldY !== undefined;
    this.anchorWorldHeight = options.anchorWorldHeight ?? 0;
  }

  /** Same per-frame drift contract as Hs2dParallaxLayer.advanceDrift. */
  advanceDrift(deltaMs: number): void {
    if (this.driftXPxPerSec === 0) {
      return;
    }
    this.driftOffsetX += this.driftXPxPerSec * deltaMs / 1000;
    if (this.scrollSlack > 0) {
      this.driftOffsetX = this.driftOffsetX % this.scrollSlack;
    }
  }

  override update(camera: GameCamera): void {
    const scrollX = Math.floor((camera.x - this.cameraOriginX) * this.parallaxX + this.driftOffsetX);
    if (this.scrollSlack > 0) {
      this.offsetX = -this.scrollSlack + hs2dPositiveMod(scrollX, this.scrollSlack);
    } else {
      this.offsetX = -scrollX;
    }
    if (this.hasBottomAnchor) {
      const scale = camera.scale ?? 1;
      // World distance the camera's bottom edge has risen above the anchor
      // line; clamped at zero so zoom-out (which pushes the visible bottom
      // edge far below the world) can never lift the strip above its rest.
      let riseWorld = this.anchorBottomWorldY - (camera.y + camera.viewportHeight / scale);
      if (riseWorld < 0) riseWorld = 0;
      let height = this.source.GetHeight();
      if (this.anchorWorldHeight > 0) {
        // World-space band depth: on-screen height tracks the zoom so the
        // band's top edge holds its world position instead of climbing over
        // the terrain as the camera pulls back.
        height = Math.round(this.anchorWorldHeight * scale);
        if (height < 1) height = 1;
        this.drawScaleY = height / this.source.GetHeight();
      }
      this.offsetY = camera.viewportHeight + Math.floor(riseWorld * scale * this.parallaxY) - height;
    } else {
      this.offsetY = -Math.floor((camera.y - this.cameraOriginY) * this.parallaxY);
    }
  }

  override compose(screen: GameScreen): void {
    if (this.drawScaleY !== 1) {
      screen.DrawScaledObject(this.drawX + this.offsetX, this.drawY + this.offsetY, 1, this.drawScaleY, this.source);
      if (this.scrollSlack > 0) {
        screen.DrawScaledObject(this.drawX + this.offsetX + this.scrollSlack, this.drawY + this.offsetY, 1, this.drawScaleY, this.source);
      }
      return;
    }
    screen.DrawObject(this.drawX + this.offsetX, this.drawY + this.offsetY, this.source);
    if (this.scrollSlack > 0) {
      // Second copy one period to the right; the two clipped blits fill at
      // most one screen width between them.
      screen.DrawObject(this.drawX + this.offsetX + this.scrollSlack, this.drawY + this.offsetY, this.source);
    }
  }
}

function hs2dPositiveMod(value: number, modulus: number): number {
  const result = value % modulus;
  return result < 0 ? result + modulus : result;
}
