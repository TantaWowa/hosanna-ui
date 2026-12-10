// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PlayerScreen, PlayerScreenViewStruct } from '@hs-generated/app/PlayerScreen-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { PlayerScreenState } from '@hs-generated/app/PlayerScreen-generated-struct';
export { PlayerScreen, PlayerScreenViewStruct };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VideoPlayer } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { PlayerViewModel } from '@hs-src/app/models/PlayerViewModel';

@view('PlayerScreen')
export class PlayerScreenView extends BaseView<PlayerScreenState> {
  @state mediaId = 'aurora';
  override viewModel = this.createViewModel();

  protected override createViewModel(): PlayerViewModel {
    return new PlayerViewModel(() => { this.dismiss({ animated: false }); });
  }

  protected override getViewModelContext(): { mediaId: string } {
    return { mediaId: this.mediaId };
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const vm = this.viewModel;
    return [
      Rectangle({ styleKey: 'starter.background' }),
      VideoPlayer({ id: 'mediaPlayer', content: vm.contentNode, videoPlayerState: vm.playerState, width: 1920, height: 1080, mute: false }).canReceiveFocus(false),
      Rectangle({ styleKey: 'starter.playerShade' }),
      Label({ text: vm.videoTitle, styleKey: 'starter.playerTitle' }),
      Label({ id: 'playerStatus', text: vm.statusText, styleKey: 'starter.playerStatus' }),
      Label({ id: 'playbackTime', text: vm.timeText, styleKey: 'starter.playbackTime' }),
      Label({ text: 'Sintel © Blender Foundation · CC BY 3.0 · sintel.org', styleKey: 'starter.playerCredit' }),
      Rectangle({ styleKey: 'starter.progressTrack' }),
      Rectangle({ styleKey: 'starter.progressFill', width: Math.round(1728 * vm.progress) }),
      HGroup([
        Button({ id: 'playPause', text: vm.buttonText, styleKey: 'starter.primaryButton' }).onClick(() => vm.togglePlayback()).isInitialFocus(),
        Button({ id: 'seekBack', text: '−10 seconds', styleKey: 'starter.secondaryButton' }).onClick(() => vm.seekBy(-10)),
        Button({ id: 'seekForward', text: '+10 seconds', styleKey: 'starter.secondaryButton' }).onClick(() => vm.seekBy(10)),
        Button({ id: 'playerBack', text: 'Back to details', styleKey: 'starter.secondaryButton' }).onClick(() => vm.goBack()),
      ]).id('playerActions').styleKey('starter.playerActions').isInitialFocus(),
    ];
  }
}
