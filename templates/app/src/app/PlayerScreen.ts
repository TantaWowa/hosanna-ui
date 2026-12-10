// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PlayerScreen, PlayerScreenViewStruct } from '@hs-generated/app/PlayerScreen-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { PlayerScreenState } from '@hs-generated/app/PlayerScreen-generated-struct';
export { PlayerScreen, PlayerScreenViewStruct };

import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { type ISGNContentNode, MediaType, VideoState } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { observable, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VideoPlayer } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { catalog, findCatalogItem } from '@hs-src/app/catalog';
import { formatPlaybackTime, getPlaybackAction, getPlaybackLabel, getSeekPosition } from '@hs-src/app/playback';

@view('PlayerScreen')
export class PlayerScreenView extends BaseView<PlayerScreenState> {
  @state mediaId = 'aurora';
  @state contentNode: ISGNContentNode | undefined = undefined;
  @observable(['position', 'duration', 'state']) videoPlayerState = new SharedVideoPlayerState();

  protected override getViews(): ViewStruct<ViewState>[] {
    let item = findCatalogItem(this.mediaId);
    if (!item) item = catalog[0];
    const player = this.videoPlayerState;
    const action = getPlaybackAction(player.state);
    let buttonText = 'Replay';
    if (action === 'pause') buttonText = 'Pause';
    if (action === 'resume') buttonText = 'Resume';
    const duration = player.duration;
    let progress = 0;
    if (duration > 0) progress = Math.max(0, Math.min(1, player.position / duration));
    return [
      Rectangle({ styleKey: 'starter.background' }),
      VideoPlayer({ id: 'mediaPlayer', content: this.contentNode, videoPlayerState: player, width: 1920, height: 1080, mute: false }).canReceiveFocus(false),
      Rectangle({ styleKey: 'starter.playerShade' }),
      Label({ text: item.videoTitle, styleKey: 'starter.playerTitle' }),
      Label({ id: 'playerStatus', text: getPlaybackLabel(player.state), styleKey: 'starter.playerStatus' }),
      Label({ id: 'playbackTime', text: `${formatPlaybackTime(player.position)} / ${formatPlaybackTime(duration)}`, styleKey: 'starter.playbackTime' }),
      Label({ text: 'Sintel © Blender Foundation · CC BY 3.0 · sintel.org', styleKey: 'starter.playerCredit' }),
      Rectangle({ styleKey: 'starter.progressTrack' }),
      Rectangle({ styleKey: 'starter.progressFill', width: Math.round(1728 * progress) }),
      HGroup([
        Button({ id: 'playPause', text: buttonText, styleKey: 'starter.primaryButton' }).onClick(() => this.togglePlayback()).isInitialFocus(),
        Button({ id: 'seekBack', text: '−10 seconds', styleKey: 'starter.secondaryButton' }).onClick(() => this.seekBy(-10)),
        Button({ id: 'seekForward', text: '+10 seconds', styleKey: 'starter.secondaryButton' }).onClick(() => this.seekBy(10)),
        Button({ id: 'playerBack', text: 'Back to details', styleKey: 'starter.secondaryButton' }).onClick(() => this.dismiss({ animated: false })),
      ]).id('playerActions').styleKey('starter.playerActions').isInitialFocus(),
    ];
  }

  override onAppear(): void {
    super.onAppear();
    this.startPreview();
  }

  override onDisappear(): void {
    this.videoPlayerState.stop();
    this.contentNode = undefined;
    super.onDisappear();
  }

  override onWillReuse(): void {
    this.videoPlayerState.reset();
    this.contentNode = undefined;
    super.onWillReuse();
  }

  override onUnmount(): void {
    this.videoPlayerState.reset();
    this.contentNode = undefined;
    super.onUnmount();
  }

  private startPreview(): void {
    let item = findCatalogItem(this.mediaId);
    if (!item) item = catalog[0];
    const content = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    content.url = item.videoUrl;
    content.streamFormat = item.streamFormat === 'hls' ? MediaType.HLS : MediaType.MP4;
    content.title = item.videoTitle;
    content.playStart = 0;
    this.contentNode = content;
    this.videoPlayerState.play();
  }

  private togglePlayback(): void {
    const action = getPlaybackAction(this.videoPlayerState.state);
    if (action === 'pause') this.videoPlayerState.pause();
    else if (action === 'resume') this.videoPlayerState.resume();
    else if (this.videoPlayerState.state === VideoState.Error) this.videoPlayerState.play();
    else {
      this.videoPlayerState.startSeek();
      this.videoPlayerState.seekTo(0);
      this.videoPlayerState.endSeek();
    }
  }

  private seekBy(offset: number): void {
    if (this.videoPlayerState.duration <= 0) return;
    const position = getSeekPosition(this.videoPlayerState.position, this.videoPlayerState.duration, offset);
    this.videoPlayerState.startSeek();
    this.videoPlayerState.seekTo(position);
    this.videoPlayerState.endSeek();
  }

  override onInputEvent(event: HsInputEvent): void {
    super.onInputEvent(event);
    if (!event.isKeyPress || event.preventDefault) return;
    if (event.key === Key.Back) {
      event.preventDefault = true;
      this.dismiss({ animated: false });
    } else if (event.key === Key.Play) {
      event.preventDefault = true;
      this.togglePlayback();
    } else if (event.key === Key.FastForward || event.key === Key.Rewind) {
      event.preventDefault = true;
      this.seekBy(event.key === Key.FastForward ? 10 : -10);
    }
  }
}
