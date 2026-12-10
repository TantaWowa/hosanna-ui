import { Key } from '@hs-src/hosanna-bridge-core/api';
import { type ISGNContentNode, MediaType, VideoState } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HsViewModel } from '@hs-src/hosanna-ui/hosanna-api';
import { observable, observableField } from '@hs-src/hosanna-ui/lib/decorators';
import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { catalog, findCatalogItem } from '@hs-src/app/catalog';
import { formatPlaybackTime, getPlaybackAction, getPlaybackLabel, getSeekPosition } from '@hs-src/app/playback';

/** Owns playback and its presentation state without owning a view or renderer. */
export class PlayerViewModel extends HsViewModel {
  @observable(['position', 'duration', 'state']) playerState = new SharedVideoPlayerState();
  @observableField contentNode: ISGNContentNode | undefined = undefined;
  @observableField videoTitle = '';
  @observableField statusText = 'Loading preview';
  @observableField timeText = '0:00 / 0:00';
  @observableField buttonText = 'Replay';
  @observableField progress = 0;
  private closePlayer?: () => void;

  constructor(closePlayer: () => void) {
    super();
    this.closePlayer = closePlayer;
  }

  override start(context?: unknown): void {
    this.startPreview(context);
  }

  override resume(context?: unknown): void {
    this.startPreview(context);
  }

  override suspend(): void {
    this.playerState.stop();
    this.contentNode = undefined;
  }

  override dispose(): void {
    this.playerState.reset();
    this.playerState.dispose();
    this.contentNode = undefined;
    this.closePlayer = undefined;
    super.dispose();
  }

  togglePlayback(): void {
    const action = getPlaybackAction(this.playerState.state);
    if (action === 'pause') this.playerState.pause();
    else if (action === 'resume') this.playerState.resume();
    else if (this.playerState.state === VideoState.Error) this.playerState.play();
    else {
      this.playerState.startSeek();
      this.playerState.seekTo(0);
      this.playerState.endSeek();
    }
  }

  seekBy(offset: number): void {
    if (this.playerState.duration <= 0) return;
    const position = getSeekPosition(this.playerState.position, this.playerState.duration, offset);
    this.playerState.startSeek();
    this.playerState.seekTo(position);
    this.playerState.endSeek();
  }

  goBack(): void {
    const closePlayer = this.closePlayer;
    if (closePlayer) closePlayer();
  }

  override onKey(key: string, isPress: boolean): boolean {
    if (!isPress) return false;
    if (key === Key.Back) {
      this.goBack();
      return true;
    }
    if (key === Key.Play) {
      this.togglePlayback();
      return true;
    }
    if (key === Key.FastForward) {
      this.seekBy(10);
      return true;
    }
    if (key === Key.Rewind) {
      this.seekBy(-10);
      return true;
    }
    return false;
  }

  // Roku overrides retain the full callback signature, including unused parameters.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected override onObservableFieldUpdated(observableFieldName: string, field: string): void {
    if (observableFieldName === 'playerState') this.updatePresentation();
  }

  private startPreview(context?: unknown): void {
    const selection = context as { mediaId: string } | undefined;
    let item = catalog[0];
    if (selection) {
      const selected = findCatalogItem(selection.mediaId);
      if (selected) item = selected;
    }
    this.videoTitle = item.videoTitle;
    const content = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    content.url = item.videoUrl;
    content.streamFormat = item.streamFormat === 'hls' ? MediaType.HLS : MediaType.MP4;
    content.title = item.videoTitle;
    content.playStart = 0;
    this.contentNode = content;
    this.playerState.play();
    this.updatePresentation();
  }

  private updatePresentation(): void {
    const player = this.playerState;
    this.statusText = getPlaybackLabel(player.state);
    this.timeText = `${formatPlaybackTime(player.position)} / ${formatPlaybackTime(player.duration)}`;
    const action = getPlaybackAction(player.state);
    let buttonText = 'Replay';
    if (action === 'pause') buttonText = 'Pause';
    if (action === 'resume') buttonText = 'Resume';
    this.buttonText = buttonText;
    let progress = 0;
    if (player.duration > 0) progress = Math.max(0, Math.min(1, player.position / player.duration));
    this.progress = progress;
  }
}
