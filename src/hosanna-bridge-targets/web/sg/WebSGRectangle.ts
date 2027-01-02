import type { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNEffect, ISGNNode, ISGNRectangle } from '../../common/sg-api';
import { hdPaintBox, isHdSurface, updateOpacity, WebSGGroup, xywh } from './WebSGGroup';
import { WebSGEffect } from './WebSGEffect';
import { effectColor, effectGradient, effectRadii } from './posterEffectStyles';
import { toAncestor } from './WebSGBounds';
import { paintNeighbors } from './VirtualSGNode';

let fillStyles: HTMLStyleElement | undefined;
const LEFT = 1, RIGHT = 2, TOP = 4, BOTTOM = 8;

// Application fields can be named "before" or "after".
const grid = Symbol('rectangleGrid');
const paintEdges = Symbol('paintEdges');

interface Fill {
  before?: WebSGRectangle;
  after?: WebSGRectangle;
  box?: ReturnType<typeof hdPaintBox>;
  opaqueColor?: string;
  sharedSides: number;
}

function snapOffset(pixel: number): number {
  // Subtract in display pixels to avoid a tiny positive offset at a
  // whole-pixel boundary triggering an extra pixel of trailing padding.
  return (Math.round(pixel / 1.5) * 1.5 - pixel) / 1.5;
}

// CSS antialiases the two clip paths independently. Even complementary
// coverage leaks the background. Only a full, equal-color edge on the
// display grid is safe to share. A one-display-pixel gap must survive.
function sharedSide(fill: Fill, other?: Fill): number {
  if (!other || !fill.opaqueColor || fill.opaqueColor !== other.opaqueColor) return 0;
  const a = fill.box;
  const b = other.box;
  if (!a?.unscaled || !b?.unscaled) return 0;
  if (a.displayY === b.displayY && a.displayBottom === b.displayBottom) {
    if (a.displayRight === b.displayX) return RIGHT;
    if (b.displayRight === a.displayX) return LEFT;
  }
  if (a.displayX === b.displayX && a.displayRight === b.displayRight) {
    if (a.displayBottom === b.displayY) return BOTTOM;
    if (b.displayBottom === a.displayY) return TOP;
  }
  return 0;
}

export class WebSGRectangle extends WebSGGroup implements ISGNRectangle {
  @sgField effect: ISGNEffect | undefined = undefined;
  private observedEffect: WebSGEffect | undefined;
  private removeEffectObserver: (() => void) | undefined;
  private effectContent: HTMLDivElement | undefined;
  private effectBorder: HTMLDivElement | undefined;
  private aligned = false;
  private readonly [grid]: Fill = { sharedSides: 0 };
  private childrenDiv: HTMLDivElement | undefined;

  override unmount(): void {
    this.removeEffectObserver?.();
    this.removeEffectObserver = undefined;
    this.observedEffect = undefined;
    this.effectContent?.remove();
    this.effectBorder?.remove();
    this.effectContent = undefined;
    this.effectBorder = undefined;
    this.clearFill();
    super.unmount();
    this.childrenDiv = undefined;
  }

  /** Keep SceneGraph indexes independent of the Rectangle's decoration. */
  private updateChildrenContainer(): void {
    if (!this.div) return;
    if (this.effectContent) {
      if (!this.childrenDiv) {
        this.childrenDiv = document.createElement('div');
        this.childrenDiv.id = `childrenDiv-${this._hid}`;
        this.div.appendChild(this.childrenDiv);
      }
      for (const child of Array.from(this.div.children)) {
        if (child !== this.childrenDiv && child !== this.effectContent && child !== this.effectBorder) {
          this.childrenDiv.appendChild(child);
        }
      }
    } else if (this.childrenDiv) {
      while (this.childrenDiv.firstChild) this.div.appendChild(this.childrenDiv.firstChild);
      this.childrenDiv.remove();
      this.childrenDiv = undefined;
    }
  }

  private renderEffect(): void {
    const effect = this.effect instanceof WebSGEffect && this.effect.supported ? this.effect : undefined;
    if (effect !== this.observedEffect) {
      this.removeEffectObserver?.();
      this.observedEffect = effect;
      this.removeEffectObserver = effect?.addOnChangeCallback(() => this.render());
    }
    if (!effect || !this.div) {
      this.effectContent?.remove();
      this.effectBorder?.remove();
      this.effectContent = undefined;
      this.effectBorder = undefined;
      this.paintGrid();
      this.updateChildrenContainer();
      return;
    }
    this.clearFill();
    if (!this.effectContent) {
      this.effectContent = document.createElement('div');
      this.effectBorder = document.createElement('div');
      this.effectContent.dataset.rectangleEffect = 'content';
      this.effectBorder.dataset.rectangleEffect = 'border';
      for (const layer of [this.effectContent, this.effectBorder]) {
        layer.setAttribute('aria-hidden', 'true');
        Object.assign(layer.style, { position: 'absolute', pointerEvents: 'none' });
      }
      Object.assign(this.effectBorder.style, {
        boxSizing: 'border-box', maskImage: 'linear-gradient(#fff 0 0), linear-gradient(#fff 0 0)',
        maskClip: 'content-box, border-box', maskComposite: 'exclude',
      });
      this.div.insertBefore(this.effectBorder, this.div.firstChild);
      this.div.insertBefore(this.effectContent, this.effectBorder);
    }
    this.updateChildrenContainer();
    const dpi = this.getDpiScale();
    this._style.backgroundColor = 'transparent';
    const gradient = effectGradient(effect, this.width, this.height, dpi);
    Object.assign(this.effectContent.style, {
      inset: '0', backgroundColor: effectColor(this.color),
      borderRadius: effectRadii(effect, dpi),
      backgroundImage: effect.gradientFillContent ? gradient : 'none',
    });
    const width = Math.max(0, effect.borderWidth);
    const outset = effect.borderPadding + width;
    Object.assign(this.effectBorder!.style, {
      display: width > 0 ? 'block' : 'none', inset: `${-outset * dpi}px`,
      padding: `${width * dpi}px`, borderRadius: effectRadii(effect, dpi, outset),
      backgroundColor: effect.gradientFillBorder && gradient !== 'none' ? 'transparent' : effectColor(effect.borderColor),
      backgroundImage: effect.gradientFillBorder ? gradient : 'none',
    });
  }

  // Fields keep their design values even when a hidden ancestor has no
  // client box, or visibility is waiting for a coalesced Group commit.
  override localBoundingRect(): I2DRectangle {
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  override sceneBoundingRect(): I2DRectangle {
    return toAncestor(this.localBoundingRect(), this);
  }

  protected override refreshOrigin(): void {
    if (this.aligned) this.alignFill();
    super.refreshOrigin();
  }

  private clearFill(): void {
    if (!this.aligned) return;
    this.aligned = false;
    this[grid].box = undefined;
    this[grid].sharedSides = 0;
    this[grid].before?.[paintEdges]();
    this[grid].after?.[paintEdges]();
    this.div?.removeAttribute('data-sg-solid');
    this._style.removeProperty('--sg-fill');
    this._style.removeProperty('--sg-rect');
    this._style.removeProperty('--sg-tail');
  }

  private paintGrid(): void {
    if (!this.div || !isHdSurface()) {
      this.clearFill();
      return;
    }
    if (!this.aligned) {
      // Paint behind children without adding a node to every solid draw.
      if (!fillStyles?.isConnected) {
        fillStyles = document.createElement('style');
        fillStyles.textContent = `[data-sg-solid]::before {
          content: ""; position: absolute; pointer-events: none; inset: -1px var(--sg-tail) -1px;
          background: var(--sg-fill); clip-path: var(--sg-rect);
        }`;
        document.head.appendChild(fillStyles);
      }
      this.watchOrigin();
      this.div.dataset.sgSolid = '';
      this._style.backgroundColor = 'transparent';
      this.aligned = true;
    }
  }

  override [paintNeighbors](before?: ISGNNode, after?: ISGNNode): void {
    this[grid].before = before instanceof WebSGRectangle ? before : undefined;
    this[grid].after = after instanceof WebSGRectangle ? after : undefined;
    this[paintEdges]();
  }

  private alignFill(): void {
    this[grid].box = hdPaintBox(this, 0, 0, Math.max(0, this.width), Math.max(0, this.height));
    this[paintEdges](true);
    this[grid].before?.[paintEdges]();
    this[grid].after?.[paintEdges]();
  }

  private [paintEdges](force = false): void {
    const fill = this[grid];
    const raw = fill.box;
    if (!raw) return;
    const sides = sharedSide(fill, fill.before?.[grid]) | sharedSide(fill, fill.after?.[grid]);
    if (!force && sides === fill.sharedSides) return;
    fill.sharedSides = sides;
    let box: I2DRectangle = raw;
    if (sides) {
      const l = sides & LEFT ? snapOffset(raw.displayX) : 0;
      const t = sides & TOP ? snapOffset(raw.displayY) : 0;
      const r = sides & RIGHT ? snapOffset(raw.displayRight) : 0;
      const b = sides & BOTTOM ? snapOffset(raw.displayBottom) : 0;
      box = { x: raw.x + l, y: raw.y + t, width: raw.width + r - l, height: raw.height + b - t };
    }
    // Truncation toward zero can extend a negative origin's trailing edge.
    // Padding every side unconditionally makes a full-screen fill scrollable.
    const right = box.x > 0 && box.x + box.width > this.width ? '-1px' : '0';
    const bottom = box.y > 0 && box.y + box.height > this.height ? '-1px' : '0';
    this._style.setProperty('--sg-tail', right + ' ' + bottom);
    this._style.setProperty('--sg-rect', xywh(box, 1));
  }

  @sgField blendingEnabled = false;
  @sgField color = '#ffffff';
  @sgField height = 0;
  @sgField width = 0;

  override get _subType(): string {
    return 'Rectangle';
  }

  protected override paintOpacity(value: number): number {
    const separate = this.children.length > 0;
    this.setStyleValue('opacity', separate ? '1' : String(value));
    if (this.effectContent) {
      const opacity = separate ? String(value) : '1';
      this.effectContent.style.opacity = opacity;
      this.effectBorder!.style.opacity = opacity;
    } else {
      const color = effectColor(this.color);
      // Only the fill owns the alpha byte. A translucent parent must not
      // blend its descendants into the fill before applying node opacity.
      const fill = separate && value !== 1
        ? `color-mix(in srgb, ${color} ${value * 100}%, transparent)` : color;
      if (this.aligned) {
        this._style.setProperty('--sg-fill', fill);
        this[grid].opaqueColor = !separate && value === 1 && this.visible && this.width >= 1 && this.height >= 1 &&
          this.clippingRect.every(v => v === 0) && /^#[0-9a-f]{6}(ff)?$/i.test(color)
          ? color.slice(0, 7).toLowerCase() : undefined;
        this.alignFill();
      } else this._style.backgroundColor = fill;
    }
    return separate ? value : 1;
  }

  override render(): void {
    if (!this.div) {
      this.mount();
    }
    if (this.div) {
      const style = this._style;
      const d = this.getDpiScale();
      style.left = this.translation[0] * d + 'px';
      style.top = this.translation[1] * d + 'px';
      style.position = 'absolute';
      style.width = `${this.width * d}px`;
      style.height = `${this.height * d}px`;
      this.applyClippingRect();
      this.setScaleRotateCenter();
      this.setRotationAndScale();
      style.visibility = this.visible ? 'visible' : 'hidden';

      style.display = this.visible ? 'block' : 'none';

      this.renderEffect();
      this[updateOpacity]();

      if (this.blendingEnabled) {
        style.mixBlendMode = 'normal';
      }
    }
  }
}
