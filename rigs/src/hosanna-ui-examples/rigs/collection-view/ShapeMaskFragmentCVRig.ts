// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ShapeMaskFragmentCVRigViewStruct, ShapeMaskFragmentCVRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/ShapeMaskFragmentCVRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ShapeMaskFragmentCVRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/ShapeMaskFragmentCVRig-generated-struct';
export { ShapeMaskFragmentCVRigViewStruct, ShapeMaskFragmentCVRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * ShapeMaskFragmentCVRig - shape masks declared in app.config.json cell
 * fragments, rendered inside a CollectionView.
 *
 * The cell fragment (app.config.json -> cells.shapeMaskCard) declares a
 * MaskGroup node with BOTH shapeStyle ('maskRounded', a theme.shapes style)
 * and a bitmap maskUri fallback, wrapping a data-bound Poster + Label.
 *
 * Expected behavior on every platform: cells clip to the style's rounded
 * rect (shapeStyle wins over the bitmap fallback). On Roku the fragment
 * hydration pass swizzles shapeStyle to the compiled shape image; on
 * web the bridge MaskGroup resolves the style and draws the
 * geometry natively.
 */
@view('ShapeMaskFragmentCVRig')
export class ShapeMaskFragmentCVRigView extends BaseExampleScreenView<ShapeMaskFragmentCVRigState> {

  @state private dataSource = new CollectionViewDataSource([]);

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    for (let i = 0; i < 4; i++) {
      rows.push(this.makeShapeMaskRow(`shape-mask-row-${i}`));
    }
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'Fragment cells with shapeStyle (config-styled)' }),
        CollectionView({ id: 'collectionView' })
          .translation([0, 120])
          .dataSource(this.dataSource)
      ])
    ];
  }

  private makeShapeMaskRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    return {
      id,
      // Style preset from app.config.json -> rows.shapeMask
      // (cellSettingsKey cells.shapeMaskCard: MaskGroup fragment with
      // shapeStyle 'maskRounded' + bitmap maskUri fallback)
      settingsKey: 'rows.shapeMask',
      items: this.makeItems(10),
      data: { label: id },
    };
  }

  private makeItems(count: number): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({ id: `item-${i}`, title: `Item ${i}`, imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=384&h=216` });
    }
    return items;
  }
}
