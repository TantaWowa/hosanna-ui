// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HomeScreen, HomeScreenViewStruct } from '@hs-generated/app/HomeScreen-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HomeScreenState } from '@hs-generated/app/HomeScreen-generated-struct';
export { HomeScreen, HomeScreenViewStruct };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { BaseActionType } from '@hs-src/hosanna-ui/action/action-api';
import { CollectionView, type CollectionViewEvent } from '@hs-src/hosanna-list/CollectionView';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { CatalogItem } from '@hs-src/app/catalog';
import { HomeViewModel } from '@hs-src/app/models/HomeViewModel';

@view('HomeScreen')
export class HomeScreenView extends BaseView<HomeScreenState> {
  override viewModel = this.createViewModel();

  protected override createViewModel(): HomeViewModel {
    return new HomeViewModel((mediaId) => {
      this.dispatchAction({ actionType: BaseActionType.Display, payload: { mediaId } });
    });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CollectionView({
      id: 'homeCollection', dataSource: this.viewModel.dataSource, styleKey: 'starter.collection',
    }).onItemSelected((event) => this.openItem(event)).isInitialFocus()];
  }

  private openItem(event: CollectionViewEvent): void {
    const item = event.view.getFocusedDataSourceItem() as CatalogItem | undefined;
    if (item) this.viewModel.selectMedia(item.id);
  }
}
