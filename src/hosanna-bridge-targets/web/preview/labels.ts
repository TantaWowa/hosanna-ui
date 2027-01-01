import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGGroup } from '../sg/WebSGGroup';
import { WebSGFont } from '../sg/WebSGFont';
import { paintBox, paintLine } from '../sg/WebSGMeasuredLabel';
import { WebSGScrollingLabel } from '../sg/WebSGScrollingLabel';
import { defaultSize, faceForUri, hdScene, labelFace, metrics, type PackageFont } from '../sg/fontMetrics';
import { labelLayout, wrapParagraph } from '../sg/textLayout';

export class PreviewScrollingLabel extends WebSGScrollingLabel {
  override render() {
    if (!this.div) this.mount();
    this.setPosition();
    this.setRotationAndScale();
    this.setScaleRotateCenter();
    const face = this.font instanceof WebSGFont && labelFace(this.font);
    if (!face) {
      const height = this.font ? 0 : parseFloat(this.div!.style.height) || 0;
      paintBox(this, this.maxWidth, height);
      this.div!.replaceChildren();
      return;
    }
    const font = metrics(face);
    if (this.repeatCount !== 0 && this.maxWidth > 0 && font.width(this.text) > this.maxWidth) {
      this.div!.style.flexDirection = 'row';
      super.render();
      return;
    }
    const result = labelLayout(
      {
        width: this.maxWidth,
        height: this.height,
        text: this.text,
        wrap: false,
        lineSpacing: 0,
        numLines: 1,
        maxLines: 0,
        displayPartialLines: false,
        leadingEllipsis: false,
        ellipsisText: '',
        ellipsizeOnBoundary: false,
        truncateOnDelimiter: '',
        wordBreakChars: '',
      },
      font
    );
    paintBox(this, result.width, result.height, font);
    this.div!.replaceChildren(paintLine(result.lines[0], font));
    this.isTextEllipsized = result.ellipsized;
  }
}

export class PreviewSimpleLabel extends WebSGGroup {
  @sgField text = '';
  @sgField color = '#ffffffff';
  @sgField fontUri = '';
  @sgField fontSize = 24;
  @sgField horizOrigin = 'left';
  @sgField vertOrigin = 'top';
  lookup: PackageFont = () => undefined;
  private box = { x: 0, y: 0, width: 0, height: 0 };

  override localBoundingRect() {
    return { ...this.box };
  }

  override render() {
    super.render();
    const face = faceForUri(this.fontUri, this.fontUri ? this.fontSize : defaultSize(), this.lookup, true);
    if (!face) {
      this.box = { x: 0, y: 0, width: 0, height: 0 };
      this.div!.replaceChildren();
      return;
    }
    const font = metrics(face, true);
    const text = this.text.split('\n', 1)[0];
    const width = font.width(text);
    const height = font.height;
    const x = this.horizOrigin === 'center' ? -width / 2 : this.horizOrigin === 'right' ? -width : 0;
    const y =
      this.vertOrigin === 'center'
        ? -height / 2
        : this.vertOrigin === 'bottom'
          ? -height
          : this.vertOrigin === 'baseline'
            ? -Math.round(font.size * 0.8)
            : 0;
    this.box = { x, y, width, height };
    const line = paintLine(text, font, y);
    line.style.width = 'max-content';
    line.style.left = x + 'px';
    this.div!.style.color = this.color;
    this.div!.style.font = font.css;
    this.div!.replaceChildren(line);
  }
}

export class PreviewInfoPane extends WebSGGroup {
  override width = hdScene() ? 520 : 780;
  override height = hdScene() ? 200 : 300;
  private contentHeight = 0;

  override localBoundingRect() {
    return { x: 0, y: 0, width: this.width, height: Math.max(this.height, this.contentHeight) };
  }

  @sgField infoText = '';
  @sgField infoText2 = '';
  @sgField infoText2BottomAlign = false;
  @sgField textColor = '#ffffffff';
  @sgField infoText2Color = '#ffffffff';
  @sgField bulletText: string[] = [];

  override render() {
    super.render();
    const scale = hdScene() ? 1 : 1.5;
    const width = this.width;
    const font = metrics({ size: defaultSize() });
    const pitch = font.height + 8 * scale;
    const inset = 30;
    const available = Math.max(1, width - 2 * inset);
    const parts = (text: string) => (text ? text.split('\n').flatMap(p => wrapParagraph(p, available, font)) : []);
    const rows = parts(this.infoText);
    for (const bullet of this.bulletText ?? []) rows.push(...parts('•  ' + bullet));
    const tail = this.infoText2BottomAlign ? parts(this.infoText2) : [];
    const count = rows.length + tail.length;
    this.contentHeight = count * pitch + 53 - 8 * scale;
    const height = Math.max(this.height, this.contentHeight);
    const y = tail.length ? 24 : (height - count * pitch) / 2 + (hdScene() ? 0 : 3);
    const style = this.div!.style;
    style.width = width + 'px';
    style.height = height + 'px';
    style.font = font.css;
    style.color = this.textColor;
    this.div!.classList.add('hs-info-pane');
    const place = (text: string, top: number, color: string) => {
      const line = paintLine(text, font, top);
      line.style.position = 'absolute';
      line.style.left = inset + 'px';
      line.style.color = color;
      return line;
    };
    this.div!.replaceChildren(
      ...rows.map((text, i) => place(text, y + i * pitch, this.textColor)),
      ...tail.map((text, i) =>
        place(text, height - (hdScene() ? 22 : 18) - (tail.length - i) * pitch, this.infoText2Color)
      )
    );
  }
}
