import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { SGImageLoadDisplayMode } from '../../common/sg-api';
import { WebSGCollection, type CollectionCell, type CollectionRow } from './WebSGCollection';
import type { WebSGContentNode } from './WebSGContentNode';
import { WebSGGroup } from './WebSGGroup';
import { WebSGPoster } from './WebSGPoster';

const rowFields = new Set([
  'itemSize',
  'itemSpacing',
  'rowItemSize',
  'rowItemSpacing',
  'numRows',
  'rowHeights',
  'rowSpacings',
  'focusXOffset',
  'itemComponentName',
]);

export class WebSGRowList extends WebSGCollection {
  @sgField content?: WebSGContentNode;
  private items: { item: WebSGGroup; poster: WebSGPoster }[] = [];

  constructor() {
    super('rowlist');
  }

  // The JS host supplies native ContentNodes. BrightScript creates the
  // corresponding script handles and resolves package URIs in its binding.
  protected override prepareRenderAfterFieldChange(field?: string) {
    super.prepareRenderAfterFieldChange(field);
    if (!this.items || !field) return;
    const resize = field !== 'content';
    if (resize && (!rowFields.has(field) || !this.content)) return;
    if (this.customCells && !this.items.length) return;
    const stale = this.items;
    this.items = [];
    const rows: CollectionRow[] = this.customCells
      ? []
      : (this.content?.children ?? []).map(row => ({
          cells: (row as WebSGContentNode).children.map(data => (width: number, height: number) => {
            const item = new WebSGGroup();
            const poster = new WebSGPoster();
            this.items.push({ item, poster });
            this.appendChild(item);
            item.appendChild(poster);
            const cell = this.posterCell(item, poster, width, height);
            const entry = data as WebSGContentNode;
            poster.uri = entry.hdGridPosterUrl || entry.hdPosterUrl || '';
            return cell;
          }),
        }));
    this.setRows(rows, { edit: resize, resize });
    for (const { item, poster } of stale) {
      // Ignore late image completions from the previous content.
      poster.uri = '';
      poster.unmount();
      this.removeChild(item);
      item.unmount();
    }
  }

  // Ultra 4850X, OS 16.0.4: the four image edges line up with the
  // slot even when their aspect ratios differ. Custom cells own their fit.
  posterCell(item: WebSGGroup, poster: WebSGPoster, width: number, height: number): CollectionCell {
    item.update({ width, height });
    poster.update({ width, height, loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill });
    return { view: item, focus() {} };
  }
}
