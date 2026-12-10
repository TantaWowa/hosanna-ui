// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewRowIsFocusableRigViewStruct, CollectionViewRowIsFocusableRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewRowIsFocusableRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewRowIsFocusableRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewRowIsFocusableRig-generated-struct';
export { CollectionViewRowIsFocusableRigViewStruct, CollectionViewRowIsFocusableRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import type { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * Demonstrates per-row `isFocusable` (via `settingsOverrides`) on horizontal rows.
 * Rows 1 and 3 (1-based) use `isFocusable: false`; vertical navigation skips them.
 */
@view('CollectionViewRowIsFocusableRig')
export class CollectionViewRowIsFocusableRigView extends BaseExampleScreenView<CollectionViewRowIsFocusableRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }>[] = [];
    for (let i = 0; i < 10; i++) {
      const rowIndex1Based = i + 1;
      const notFocusable = i === 0 || i === 2;
      rows.push({
        id: `row-isFocusable-${i}`,
        settingsKey: 'rows.regular',
        settingsOverrides: notFocusable ? { isFocusable: false } : undefined,
        items: this.makeItems(8),
        data: {
          label: notFocusable
            ? `Row ${rowIndex1Based} (isFocusable: false)`
            : `Row ${rowIndex1Based}`,
        },
      });
    }
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'CollectionView: 10 horizontal rows; rows 1 and 3 are not focusable (use Up/Down).',
        }),

        CollectionView({
          id: 'collectionView',
          translation: [0, 100],
          dataSource: this.dataSource,
        })
      ]),
    ];
  }

  private makeItems(count: number): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({
        id: `item-${i}`,
        title: `Item ${i}`,
        imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360`,
      });
    }
    return items;
  }
}
