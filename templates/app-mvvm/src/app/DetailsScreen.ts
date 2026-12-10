// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DetailsScreen, DetailsScreenViewStruct } from '@hs-generated/app/DetailsScreen-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DetailsScreenState } from '@hs-generated/app/DetailsScreen-generated-struct';
export { DetailsScreen, DetailsScreenViewStruct };

import { BaseActionType } from '@hs-src/hosanna-ui/action/action-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { DetailsViewModel } from '@hs-src/app/models/DetailsViewModel';

@view('DetailsScreen')
export class DetailsScreenView extends BaseView<DetailsScreenState> {
  @state mediaId = 'aurora';
  override viewModel = this.createViewModel();

  protected override createViewModel(): DetailsViewModel {
    return new DetailsViewModel(
      (mediaId) => { this.dispatchAction({ actionType: BaseActionType.Play, payload: { mediaId } }); },
      () => { this.dismiss({ animated: false }); },
    );
  }

  protected override getViewModelContext(): { mediaId: string } {
    return { mediaId: this.mediaId };
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const vm = this.viewModel;
    const item = vm.item;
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
          .onClick(() => vm.play()).isInitialFocus(),
        Button({ id: 'detailsBack', text: 'Back', styleKey: 'starter.secondaryButton' }).onClick(() => vm.goBack()),
      ]).id('detailsActions').styleKey('starter.detailsActions').isInitialFocus(),
      Label({ text: 'Sintel © Blender Foundation · CC BY 3.0 · sintel.org', styleKey: 'starter.footer' }),
    ];
  }
}
