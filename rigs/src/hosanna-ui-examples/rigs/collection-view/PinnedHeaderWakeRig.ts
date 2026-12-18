// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PinnedHeaderWakeRig, PinnedHeaderWakeRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/PinnedHeaderWakeRig-generated-struct';
export { PinnedHeaderWakeRig, PinnedHeaderWakeRigViewStruct };

import { CollectionView, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const COLLECTION_ID = 'pinnedHeaderWakeCollection';

@view('PinnedHeaderWakeRig')
export class PinnedHeaderWakeRigView extends BaseExampleScreenView<ViewState> {
  @state private wakeCount = 0;
  private dataSource = new CollectionViewDataSource([]);

  constructor() {
    super();
    const heading = { id: 'heading', title: 'Station guide', color: '#237c71' };
    const stations = [];
    for (let i = 1; i <= 24; i++) {
      stations.push({ id: `station-${i}`, title: `Station ${i}`, color: '#263549' });
    }
    this.dataSource.appendRows([
      {
        id: 'station-guide', settingsKey: 'rows.pinnedWakeHeader', data: {},
        items: [heading],
      },
      { id: 'stations', settingsKey: 'rows.pinnedWakeGrid', data: {}, items: stations },
    ]);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'Press Down into the grid, then OK to hibernate and wake it.', height: 64 }),
        Label({ id: 'pinnedHeaderWakeCount', text: `Wake cycles: ${this.wakeCount}`, height: 56 }),
        Group([
          CollectionView({ id: COLLECTION_ID, dataSource: this.dataSource })
            .onItemSelected(() => this.cycleCollection())
            .size(1700, 800),
        ]).size(1700, 800),
      ]).translation([96, 96]),
    ];
  }

  private cycleCollection(): void {
    const collection = this.getSubView<CollectionViewView>(COLLECTION_ID);
    if (!collection) return;
    collection.hibernateView();
    collection.wakeView();
    this.wakeCount++;
  }
}
