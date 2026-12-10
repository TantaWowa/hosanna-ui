import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNEffect, ISGNRectangle } from '../../common/sg-api';
import { WebSGGroup } from './WebSGGroup';
import { WebSGEffect } from './WebSGEffect';
import { effectColor, effectGradient, effectRadii } from './posterEffectStyles';

export class WebSGRectangle extends WebSGGroup implements ISGNRectangle {
  @sgField effect: ISGNEffect | undefined = undefined;
  private observedEffect: WebSGEffect | undefined;
  private removeEffectObserver: (() => void) | undefined;
  private effectContent: HTMLDivElement | undefined;
  private effectBorder: HTMLDivElement | undefined;
  private childrenDiv: HTMLDivElement | undefined;

  override unmount(): void {
    this.removeEffectObserver?.();
    this.removeEffectObserver = undefined;
    this.observedEffect = undefined;
    this.effectContent?.remove();
    this.effectBorder?.remove();
    this.effectContent = undefined;
    this.effectBorder = undefined;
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
      this.updateChildrenContainer();
      return;
    }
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

  @sgField blendingEnabled = false;
  @sgField color = '#ffffff';
  @sgField height = 0;
  @sgField width = 0;

  override get _subType(): string {
    return 'Rectangle';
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
      style.backgroundColor = effectColor(this.color);
      style.opacity = this.opacity.toString();
      this.setScaleRotateCenter();
      this.setRotationAndScale();
      style.visibility = this.visible ? 'visible' : 'hidden';

      style.display = this.visible ? 'block' : 'none';

      this.renderEffect();

      if (this.blendingEnabled) {
        style.mixBlendMode = 'normal';
      }
    }
  }
}
