import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGFont } from './WebSGFont';
import { WebSGLabel } from './WebSGLabel';
import { updateOpacity } from './WebSGGroup';
import { hdScene, labelFace, metrics, type FontMetrics } from './fontMetrics';
import { labelLayout, monoLayout } from './textLayout';

function align(value: string) {
  return value === 'center' ? 'center' : value === 'bottom' || value === 'right' ? 'flex-end' : 'flex-start';
}

export function paintLine(text: string, font: FontMetrics, y = 0) {
  const line = document.createElement('span');
  line.style.cssText = 'position:relative;display:block;white-space:pre;flex:none';
  line.style.top = y + font.offset + 'px';
  line.style.lineHeight = font.height + 'px';
  if (text) {
    const run = font.listRun(text);
    if (run) {
      // Anchor one text run to the same inline baseline as ordinary text.
      // The 1px viewport keeps the line box intact, including descenders.
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.style.cssText = 'vertical-align:baseline;overflow:visible;pointer-events:none';
      svg.setAttribute('role', 'presentation');
      svg.setAttribute('width', String(run.width));
      svg.setAttribute('height', '1');
      const label = document.createElementNS(ns, 'text');
      label.setAttribute('fill', 'currentColor');
      label.setAttribute('x', run.origins.join(' '));
      label.setAttribute('y', '1');
      label.textContent = text;
      svg.appendChild(label);
      line.appendChild(svg);
      return line;
    }
    const spacing = (font.width(text) - font.measure(text)) / Array.from(text).length;
    line.style.letterSpacing = spacing + 'px';
    line.textContent = text;
  }
  return line;
}

export function paintBox(node: WebSGLabel, width: number, height: number, font?: FontMetrics) {
  const style = node.div!.style;
  style.display = 'flex';
  style.flexDirection = 'column';
  style.alignItems = align(node.horizAlign);
  style.justifyContent = align(node.vertAlign);
  style.width = width + 'px';
  style.height = height + 'px';
  style.color = node.color;
  if (font) style.font = font.css;
  style.overflow = node.displayPartialLines ? 'hidden' : 'visible';
  node[updateOpacity]();
  style.visibility = node.visible ? 'visible' : 'hidden';
}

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
      this.isTextEllipsized = false;
      paintBox(this, this.box.width, this.box.height);
      this.div!.replaceChildren();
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
    paintBox(this, result.width, result.height, font);
    this.div!.style.rowGap = Math.max(0, this.lineSpacing) + 'px';
    this.div!.replaceChildren(
      ...result.lines.map((line, index) => {
        const span = paintLine(line, font);
        // CSS gaps cannot overlap adjacent rows, whereas SceneGraph allows negative spacing.
        if (index && this.lineSpacing < 0) span.style.marginTop = result.pitch - font.height + 'px';
        return span;
      })
    );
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
