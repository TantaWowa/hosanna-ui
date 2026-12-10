// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { BrowseScreen, BrowseScreenViewStruct } from '@hs-generated/app/BrowseScreen-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { BrowseScreenState } from '@hs-generated/app/BrowseScreen-generated-struct';
export { BrowseScreen, BrowseScreenViewStruct };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { BaseActionType } from '@hs-src/hosanna-ui/action/action-api';
import { CollectionView, type CollectionViewEvent } from '@hs-src/hosanna-list/CollectionView';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { CatalogItem } from '@hs-src/app/catalog';
import { BrowseViewModel } from '@hs-src/app/models/BrowseViewModel';

@view('BrowseScreen')
export class BrowseScreenView extends BaseView<BrowseScreenState> {
  override viewModel = this.createViewModel();

  protected override createViewModel(): BrowseViewModel {
    return new BrowseViewModel((mediaId) => {
      this.dispatchAction({ actionType: BaseActionType.Display, payload: { mediaId } });
    });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CollectionView({
      id: 'browseCollection', dataSource: this.viewModel.dataSource, styleKey: 'starter.collection',
    }).onItemSelected((event) => this.openItem(event)).isInitialFocus()];
  }

  private openItem(event: CollectionViewEvent): void {
    const item = event.view.getFocusedDataSourceItem() as CatalogItem | undefined;
    if (item) this.viewModel.selectMedia(item.id);
  }
}
