import type { GameCompositor, GameRegionSource, GameSpriteHandle } from '../core/types';

const OFFSCREEN = -1000;

/**
 * Pooled compositor sprite batch with a NATIVE flush.
 *
 * Immediate-mode games pay an interpreted call per entity per frame even when the
 * compositor draws everything in one DrawAll: positioning each pooled sprite costs
 * MoveTo + SetRegion + SetDrawableFlag plus the transpiled statement overhead around
 * them. This batch collects positions/regions into parallel arrays (three array
 * writes per entity in interpreted code) and performs the whole position-and-show /
 * hide-tail sweep in a single `hs_native_roku` block — the same proven pattern as
 * CompositorParticleSystem.update.
 *
 * Usage per frame: `queue(x, y, region)` for every visible entity (integer
 * coordinates — round before queuing), then one `flush()` at the layer's z-point in
 * the render order. flush() draws via compositor.DrawAll(); the compositor's
 * SetDrawTo background MUST be transparent (0x00000000) when the batch coexists with
 * immediate-mode draws, because DrawAll paints the background first.
 */
export class Hs2dNativeSpriteBatch {
  private readonly sprites: GameSpriteHandle[] = [];
  private readonly xs: number[] = [];
  private readonly ys: number[] = [];
  private readonly regions: GameRegionSource[] = [];
  private used = 0;
  private failed = false;

  constructor(private readonly compositor: GameCompositor) {}

  isUsable(): boolean {
    return !this.failed;
  }

  /**
   * Remove every pooled sprite from the compositor and disable the batch. Required
   * on controller dispose: the screen compositor outlives the game, so undisposed
   * sprites accumulate across game<->menu cycles (same leak class as the Hs2d
   * pink-screen fix).
   */
  dispose(): void {
    for (let i = 0; i < this.sprites.length; i++) {
      try {
        this.sprites[i].Remove();
      } catch (_error) {
        // Removing a sprite the compositor already dropped must not break teardown.
      }
    }
    this.sprites.length = 0;
    this.xs.length = 0;
    this.ys.length = 0;
    this.regions.length = 0;
    this.used = 0;
    this.failed = true;
  }

  getQueuedCount(): number {
    return this.used;
  }

  getPoolSize(): number {
    return this.sprites.length;
  }

  /** Queue one sprite for this frame. Returns false when batching is unavailable. */
  queue(x: number, y: number, region: GameRegionSource): boolean {
    if (this.failed) {
      return false;
    }
    const index = this.used;
    if (this.sprites[index] === undefined) {
      let sprite: GameSpriteHandle | undefined;
      try {
        sprite = this.compositor.NewSprite(OFFSCREEN, OFFSCREEN, region, index);
      } catch (_error) {
        sprite = undefined;
      }
      if (!sprite) {
        // Compositor refused (pool/memory) — disable batching; callers fall back to
        // immediate draws.
        this.failed = true;
        return false;
      }
      this.sprites.push(sprite);
    }
    this.xs[index] = x;
    this.ys[index] = y;
    this.regions[index] = region;
    this.used++;
    return true;
  }

  /**
   * Position every queued sprite, park the unused pool tail, and draw the batch.
   * Returns false (and disables the batch) if the compositor draw fails.
   */
  flush(): boolean {
    if (this.failed) {
      return false;
    }
    const used = this.used;
    this.used = 0;
    const poolSize = this.sprites.length;
    if (poolSize === 0) {
      return true;
    }
    hs2dFlushSpriteBatchNative(this.sprites, this.xs, this.ys, this.regions, used, poolSize);
    if (used > 0) {
      try {
        this.compositor.DrawAll();
      } catch (_error) {
        this.failed = true;
        return false;
      }
    }
    return true;
  }
}

// Module-level so the native block sees plain locals (the hs_native_roku body reads
// the function's parameters by name; the TypeScript loop below is the web/test path).
function hs2dFlushSpriteBatchNative(
  sprites: GameSpriteHandle[],
  xs: number[],
  ys: number[],
  regions: GameRegionSource[],
  used: number,
  poolSize: number
): void {
  hs_native_roku(`
    i = 0
    while i < used
      sprite = sprites[i]
      sprite.MoveTo(xs[i], ys[i])
      sprite.SetRegion(regions[i])
      sprite.SetDrawableFlag(true)
      i++
    end while
    while i < poolSize
      sprite = sprites[i]
      sprite.SetDrawableFlag(false)
      sprite.MoveTo(-1000, -1000)
      i++
    end while
    return invalid
  `);
  for (let i = 0; i < used; i++) {
    const sprite = sprites[i];
    sprite.MoveTo(xs[i], ys[i]);
    sprite.SetRegion(regions[i]);
    sprite.SetDrawableFlag(true);
  }
  for (let i = used; i < poolSize; i++) {
    sprites[i].SetDrawableFlag(false);
    sprites[i].MoveTo(OFFSCREEN, OFFSCREEN);
  }
}
