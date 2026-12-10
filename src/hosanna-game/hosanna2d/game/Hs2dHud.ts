import type { Hs2dTextRenderer, Hs2dTextTarget } from '../../core/Hs2dTextRenderer';

/**
 * Screen-space HUD text helper. Draws cached bitmap text through the world's
 * text renderer when one is attached, falling back to raw DrawText before the
 * world is ready (e.g. loading screens). Returns whether the cached surface
 * was redrawn so callers can track redraw budgets.
 */
export class Hs2dHud {
  private textRenderer: Hs2dTextRenderer | undefined;

  setTextRenderer(textRenderer: Hs2dTextRenderer | undefined): void {
    this.textRenderer = textRenderer;
  }

  getTextRenderer(): Hs2dTextRenderer | undefined {
    return this.textRenderer;
  }

  drawCachedText(target: Hs2dTextTarget, key: string, text: string, x: number, y: number, color: number, font: unknown): boolean {
    const textRenderer = this.textRenderer;
    if (!textRenderer) {
      target.DrawText(text, Math.round(x), Math.round(y), color, font);
      return false;
    }
    // Scalar arguments keep the per-frame HUD path allocation-free. The
    // object-shaped drawBitmapText API remains convenient for cold call sites.
    const result = textRenderer.drawCachedBitmapText(target, key, text, x, y, color, font, key);
    return result.didRedraw;
  }

  drawText(target: Hs2dTextTarget, text: string, x: number, y: number, color: number, font: unknown): void {
    target.DrawText(text, Math.round(x), Math.round(y), color, font);
  }

  /** Draws text horizontally centered on cx (loading/overlay screens). */
  drawTextCentered(target: Hs2dTextTarget, text: string, cx: number, y: number, color: number, font: unknown): void {
    const fontLike = font as { GetOneLineWidth(text: string, maxWidth: number): number };
    const width = fontLike.GetOneLineWidth(text, 1000000);
    target.DrawText(text, Math.round(cx - width / 2), Math.round(y), color, font);
  }
}
