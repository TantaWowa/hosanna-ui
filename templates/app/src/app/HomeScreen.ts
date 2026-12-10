// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HomeScreen, HomeScreenViewStruct } from '@hs-generated/app/HomeScreen-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HomeScreenState } from '@hs-generated/app/HomeScreen-generated-struct';
export { HomeScreen, HomeScreenViewStruct };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { BaseActionType } from '@hs-src/hosanna-ui/action/action-api';
import { CollectionView, type CollectionViewEvent } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { createHomeRows, type CatalogItem } from '@hs-src/app/catalog';

@view('HomeScreen')
export class HomeScreenView extends BaseView<HomeScreenState> {
  @state private dataSource = new CollectionViewDataSource(createHomeRows());

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CollectionView({
      id: 'homeCollection', dataSource: this.dataSource, styleKey: 'starter.collection',
    }).onItemSelected((event) => this.openItem(event)).isInitialFocus()];
  }

  private openItem(event: CollectionViewEvent): void {
    const item = event.view.getFocusedDataSourceItem() as CatalogItem | undefined;
    if (item) this.dispatchAction({ actionType: BaseActionType.Display, payload: { mediaId: item.id } });
  }
}
