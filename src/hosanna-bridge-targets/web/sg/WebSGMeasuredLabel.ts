import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGFont } from './WebSGFont';
import { WebSGLabel } from './WebSGLabel';
import { updateOpacity } from './WebSGGroup';
import { hdScene, labelFace, metrics } from './fontMetrics';
import { labelLayout, monoLayout } from './textLayout';
import { paintBox, paintRows, replaceLabelText } from './labelPaint';

export { paintBox, paintLine } from './labelPaint';

export class WebSGMeasuredLabel extends WebSGLabel {
  listItem = false;
  private wrapped = 0;
  private box = { x: 0, y: 0, width: 0, height: 0 };

  override get numWrappedLines() {
    return this.wrapped;
  }

  override localBoundingRect() {
    return { ...this.box };
  }

  protected override renderAfterFieldChange(key?: string) {
    // Animation and focus change the same object many times per second.
    // Moving or tinting a label must not remeasure or rebuild its lines.
    switch (key) {
      case 'translation':
        return this.setPosition();
      case 'rotation':
      case 'scale':
        return this.setRotationAndScale();
      case 'scaleRotateCenter':
        return this.setScaleRotateCenter();
      case 'opacity':
      case 'inheritParentOpacity':
        return this[updateOpacity]();
      case 'visible':
        return this.setStyleValue('visibility', this.visible ? 'visible' : 'hidden');
      case 'color':
        return this.setStyleValue('color', this.color);
      default:
        this.render();
    }
  }

  override render() {
    if (!this.div) this.mount();
    this.setPosition();
    this.setScaleRotateCenter();
    this.setRotationAndScale();
    const face = this.font instanceof WebSGFont && labelFace(this.font);
    this.wrapped = 0;
    if (!face) {
      // A fixed width retains the previous line box after an invalid
      // assignment. An explicit but unavailable face has no ink or height.
      this.box.width =
        this.width || (this instanceof WebSGMeasuredMonoLabel && this.font ? this.cellLayout().width : 0);
      this.box.height = this.height || (this.width && !this.font ? this.box.height : 0);
      if (this.font && this.wrap && this.text) this.wrapped = 1;
      this.isTextEllipsized = false;
      paintBox(this, this.box.width, this.box.height);
      replaceLabelText(this);
      return;
    }
    const font = metrics(face, false, this.listItem);
    if (this instanceof WebSGMeasuredMonoLabel) {
      const { cells, width, ellipsized } = this.cellLayout();
      this.box.width = width;
      this.box.height = this.height || font.height;
      paintBox(this, width, this.box.height, font);
      const line = document.createElement('span');
      line.style.cssText = 'position:relative;white-space:pre;text-align:center';
      line.style.top = font.offset + 'px';
      line.style.lineHeight = font.height + 'px';
      for (const char of cells) {
        const cell = document.createElement('span');
        cell.style.display = 'inline-block';
        cell.style.width = this.characterWidth + 'px';
        cell.textContent = char;
        line.appendChild(cell);
      }
      this.div!.replaceChildren(line);
      this.isTextEllipsized = ellipsized;
      return;
    }
    const result = labelLayout(this, font);
    this.wrapped = result.wrapped;
    this.box.width = result.width;
    this.box.height = result.height;
    paintRows(this, result, font);
    this.isTextEllipsized = result.ellipsized;
  }
}

export class WebSGMeasuredMonoLabel extends WebSGMeasuredLabel {
  @sgField characterWidth = hdScene() ? 20 : 31;

  cellLayout() {
    return monoLayout(
      this.text,
      this.width,
      Math.max(1, this.characterWidth),
      this.ellipsizeOnBoundary,
      this.wordBreakChars
    );
  }
}
