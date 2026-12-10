// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DetailsScreen, DetailsScreenViewStruct } from '@hs-generated/app/DetailsScreen-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DetailsScreenState } from '@hs-generated/app/DetailsScreen-generated-struct';
export { DetailsScreen, DetailsScreenViewStruct };

import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { BaseActionType } from '@hs-src/hosanna-ui/action/action-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { catalog, findCatalogItem } from '@hs-src/app/catalog';

@view('DetailsScreen')
export class DetailsScreenView extends BaseView<DetailsScreenState> {
  @state mediaId = 'aurora';

  protected override getViews(): ViewStruct<ViewState>[] {
    let item = findCatalogItem(this.mediaId);
    if (!item) item = catalog[0];
    return [
      Rectangle({ styleKey: 'starter.background' }),
      Image({ id: 'detailsHero', imageUri: item.heroUrl, styleKey: 'starter.detailsImage' }),
      Rectangle({ styleKey: 'starter.detailsShade' }),
      Label({ text: item.eyebrow, styleKey: 'starter.detailsEyebrow' }),
      Label({ id: 'detailsTitle', text: item.title, styleKey: 'starter.detailsTitle' }),
      Label({ text: item.metadata, styleKey: 'starter.detailsMetadata' }),
      Label({ text: item.description, styleKey: 'starter.detailsDescription' }),
      Label({ text: 'Demo playback: Sintel trailer · 52 seconds\nThe catalog is fictional; every journey opens the same credited demo film.', styleKey: 'starter.demoNote' }),
      HGroup([
        Button({ id: 'playPreview', text: 'Play preview', styleKey: 'starter.primaryButton' })
          .onClick(() => this.dispatchAction({ actionType: BaseActionType.Play, payload: { mediaId: this.mediaId } })).isInitialFocus(),
        Button({ id: 'detailsBack', text: 'Back', styleKey: 'starter.secondaryButton' }).onClick(() => this.dismiss({ animated: false })),
      ]).id('detailsActions').styleKey('starter.detailsActions').isInitialFocus(),
      Label({ text: 'Sintel © Blender Foundation · CC BY 3.0 · sintel.org', styleKey: 'starter.footer' }),
    ];
  }

  override onInputEvent(event: HsInputEvent): void {
    super.onInputEvent(event);
    if (event.isKeyPress && event.key === Key.Back && !event.preventDefault) {
      event.preventDefault = true;
      this.dismiss({ animated: false });
    }
  }
}
