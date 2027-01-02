import type { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { SGHorizontalAlignment, SGVerticalAlignment } from '../../common/sg-api';
import { getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';
import { WebSGCollection, type CollectionCell, type CollectionRow } from './WebSGCollection';
import type { WebSGContentNode } from './WebSGContentNode';
import { getResolvableFont, WebSGFont } from './WebSGFont';
import { WebSGMeasuredLabel } from './WebSGMeasuredLabel';
import { hdScene } from './fontMetrics';
import './WebSGLabelList.css';

// System presets are expressed in FHD units. An explicit Font node already
// uses scene units and must remain live when its owner edits size or URI.
function listFont(value: string | WebSGFont) {
  if (value instanceof WebSGFont) return value;
  const font = getResolvableFont(value);
  font.size = Math.round((font.size * getWebDesignHeightFromGlobalAa()) / 1080);
  return font;
}

export class WebSGLabelList extends WebSGCollection {
  @sgField color = '#ffffffff';
  @sgField focusedColor = '#000000ff';
  @sgField textHorizAlign = SGHorizontalAlignment.Left;
  private regular = listFont('font:MediumSystemFont');
  private focused = listFont('font:MediumBoldSystemFont');
  private data?: WebSGContentNode;
  private titles: WebSGMeasuredLabel[] = [];
  private clearedBounds?: I2DRectangle;

  constructor() {
    super('labellist');
  }

  protected override get standaloneLabelList() {
    return !this.implicitPanel;
  }

  get font(): WebSGFont {
    return this.regular;
  }
  set font(value: WebSGFont | string) {
    this.regular = listFont(value);
    this.paint();
  }

  get focusedFont(): WebSGFont {
    return this.focused;
  }
  set focusedFont(value: WebSGFont | string) {
    this.focused = listFont(value);
    this.paint();
  }

  protected override renderAfterFieldChange(key?: string) {
    if (key === 'color' || key === 'focusedColor' || key === 'textHorizAlign' || key === 'drawFocusFeedback')
      this.paint();
    else super.renderAfterFieldChange();
  }

  // Ultra 4850X, OS 16.0.4: an unpopulated list has a Float sentinel
  // origin. Clearing an existing list retains its last local extent only.
  override setRows(rows: CollectionRow[], options?: Parameters<WebSGCollection['setRows']>[1]) {
    if (!rows.length && this.hasRows) this.clearedBounds = super.localBoundingRect();
    super.setRows(rows, options);
  }

  override localBoundingRect(): I2DRectangle {
    if (this.hasRows) return super.localBoundingRect();
    return this.clearedBounds ? { ...this.clearedBounds } : { x: 2 ** 31, y: 2 ** 31, width: 0, height: 0 };
  }

  get content() {
    return this.data;
  }
  set content(data: WebSGContentNode | undefined) {
    this.data = data;
    const stale = this.titles;
    this.titles = [];
    const rows = (data?.children ?? []).map((child, index) => ({
      cells: [
        (width: number, height: number) => {
          const item = new WebSGMeasuredLabel();
          this.titles.push(item);
          this.appendChild(item);
          return this.labelCell(item, (child as WebSGContentNode).title, width, height, index);
        },
      ],
    }));
    this.setRows(rows);
    for (const child of stale) {
      this.removeChild(child);
      child.unmount();
    }
  }

  // The BrightScript binding supplies its own script-visible label handle.
  // Both hosts use this same row layout and update only changed properties.
  labelCell(
    item: WebSGMeasuredLabel,
    title: string | undefined,
    width: number,
    height: number,
    index: number
  ): CollectionCell {
    item.listItem = this.standaloneLabelList;
    item.update({ ellipsisText: '', width, height, vertAlign: SGVerticalAlignment.Center, text: title ?? '' });
    const row = item.div!;
    if (this.implicitPanel) row.classList.add('hs-panel-label');
    if (item.listItem && hdScene()) row.classList.add('hs-hd-list-title');
    return {
      view: item,
      focus: active => {
        const font = active ? this.focused : this.regular;
        const color = active ? this.focusedColor : this.color;
        if (item.font !== font) item.font = font;
        if (item.color !== color) item.color = color;
        if (item.horizAlign !== this.textHorizAlign) item.horizAlign = this.textHorizAlign;
        this.decorateRow(row, index, font);
        if (row.dataset.focused !== String(active)) row.dataset.focused = String(active);
      },
    };
  }

  protected decorateRow(_row: HTMLElement, _index: number, _font: WebSGFont) {}
}
