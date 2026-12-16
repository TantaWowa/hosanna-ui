import type { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionViewMixedCellStyleKeysRig } from '@hs-src/hosanna-ui-examples/rigs/collection-view/CollectionViewMixedCellStyleKeysRig';
import { CollectionViewVerticalStickyFocusRectRig } from '@hs-src/hosanna-ui-examples/rigs/collection-view/CollectionViewVerticalStickyFocusRectRig';
import { CollectionViewRepeatFocusHandoverRig } from '@hs-src/hosanna-ui-examples/rigs/collection-view/CollectionViewRepeatFocusHandoverRig';

// The existing FileManager Task selects a sample. The samples own their data,
// focus policies, layouts and input. Observe the collection without moving it.
@view('LiveScreen')
export class LiveScreenView extends BaseView<ViewState> {
  @state heading = '';

  collection(): CollectionViewView | undefined {
    let id = 'collectionViewMixedCellStyles';
    if (this.heading === 'sticky') id = 'verticalStickyFocusRectCollection';
    if (this.heading === 'handover') id = 'repeatFocusHandoverCollection';
    return this.getSubView<CollectionViewView>(id, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    switch (this.heading) {
      case 'mixed': return [CollectionViewMixedCellStyleKeysRig({ id: 'sample' }).isInitialFocus()];
      case 'sticky': return [CollectionViewVerticalStickyFocusRectRig({ id: 'sample' }).isInitialFocus()];
      case 'handover': return [CollectionViewRepeatFocusHandoverRig({ id: 'sample' }).isInitialFocus()];
      default: return [];
    }
  }
}
