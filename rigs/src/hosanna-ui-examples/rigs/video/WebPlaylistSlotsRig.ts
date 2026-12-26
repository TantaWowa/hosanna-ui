// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { WebPlaylistSlotsRigViewStruct, WebPlaylistSlotsRig } from '@hs-generated/hosanna-ui-examples/rigs/video/WebPlaylistSlotsRig-generated-struct';

export { WebPlaylistSlotsRigViewStruct, WebPlaylistSlotsRig };

import { IROSGNodeEvent, ISGNContentNode, ISGNGroup, ISGNLabel, ISGNNode, ISGNVideo, MediaType, VideoControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseVideoRigView } from './BaseVideoRig';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { CLOUDFLARE_PLAYLIST_STREAM_FOLDERS, createCloudflarePlaylistStreamUrls } from './cloudflarePlaylistAssets';

const PLAYLIST_ITEM_COUNT = 20;

export function createWebPlaylistSlotsUrls(): string[] {
  return createCloudflarePlaylistStreamUrls();
}

@view('WebPlaylistSlotsRig')
export class WebPlaylistSlotsRigView extends BaseVideoRigView {
  private statusLabel?: ISGNLabel;
  private bufferLabel?: ISGNLabel;
  private streamLabel?: ISGNLabel;
  private errorLabel?: ISGNLabel;
  private hintLabel?: ISGNLabel;
  private lastActionLabel?: ISGNLabel;
  private statusTimer: ReturnType<typeof setInterval> | undefined;
  private observedDuration = 0;
  private observedBufferingStatus: Record<string, unknown> = {};
  private observedStreamingSegment: Record<string, unknown> = {};
  private observedDownloadedSegment: Record<string, unknown> = {};
  private observedErrorInfo: Record<string, unknown> = {};

  protected createRenderer(): ISGNGroup {
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    this.videoComponent = this.createVideoComponent();
    group.appendChild(this.videoComponent);

    this.statusLabel = this.createLabel('webPlaylistStatus', 64);
    this.bufferLabel = this.createLabel('webPlaylistBuffer', 104);
    this.streamLabel = this.createLabel('webPlaylistStream', 144);
    this.errorLabel = this.createLabel('webPlaylistError', 184);
    this.hintLabel = this.createLabel('webPlaylistHint', 224);
    this.hintLabel.text = 'Left/Rewind: previous  Right/FastForward: next  Play: play/pause';
    this.lastActionLabel = this.createLabel('webPlaylistLastAction', 264);
    this.lastActionLabel.text = 'Last action: none';
    group.appendChild(this.statusLabel);
    group.appendChild(this.bufferLabel);
    group.appendChild(this.streamLabel);
    group.appendChild(this.errorLabel);
    group.appendChild(this.hintLabel);
    group.appendChild(this.lastActionLabel);
    return group;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      HGroup([
        Button({
          id: 'webPlaylistPreviousButton',
          text: 'Previous',
          width: 220,
          height: 44,
          expandOnFocus: false,
          styleKey: 'controls.Button.primary',
        }).onClick(() => this.skipBy(-1, 'Button Previous')),
        Button({
          id: 'webPlaylistPlayPauseButton',
          text: 'Play/Pause',
          width: 220,
          height: 44,
          expandOnFocus: false,
          styleKey: 'controls.Button.primary',
        }).onClick(() => this.togglePlayPause('Button Play/Pause')),
        Button({
          id: 'webPlaylistNextButton',
          text: 'Next',
          width: 220,
          height: 44,
          expandOnFocus: false,
          styleKey: 'controls.Button.primary',
        }).onClick(() => this.skipBy(1, 'Button Next')),
      ]).itemSpacing(16).translation([80, 316]),
    ];
  }

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    this.startStatusTimer();
  }

  override onDisappear(): void {
    this.stopStatusTimer();
    this.clearVideoObservers();
    if (this.videoComponent) {
      this.videoComponent.control = VideoControl.Stop;
    }
    super.onDisappear();
  }

  override onUnmount(): void {
    this.stopStatusTimer();
    this.clearVideoObservers();
    super.onUnmount();
  }

  override onWillReuse(): void {
    this.stopStatusTimer();
    this.clearVideoObservers();
    this.statusLabel = undefined;
    this.bufferLabel = undefined;
    this.streamLabel = undefined;
    this.errorLabel = undefined;
    this.hintLabel = undefined;
    this.lastActionLabel = undefined;
    super.onWillReuse();
  }

  override onInputEvent(keyEvent: HsInputEvent): void {
    if (!this.videoComponent || !keyEvent.isKeyPress) {
      super.onInputEvent(keyEvent);
      return;
    }

    if (keyEvent.key === Key.Play) {
      keyEvent.preventDefault = true;
      this.togglePlayPause('Key Play');
      return;
    }

    if (keyEvent.key === Key.Right || keyEvent.key === Key.Down || keyEvent.key === Key.FastForward) {
      keyEvent.preventDefault = true;
      this.skipBy(1, `Key ${this.keyLabel(keyEvent.key)}`);
      return;
    }

    if (keyEvent.key === Key.Left || keyEvent.key === Key.Up || keyEvent.key === Key.Rewind) {
      keyEvent.preventDefault = true;
      this.skipBy(-1, `Key ${this.keyLabel(keyEvent.key)}`);
      return;
    }

    super.onInputEvent(keyEvent);
  }

  private createVideoComponent(): ISGNVideo {
    const video = CreateObject<ISGNVideo>('roSGNode', 'Video');
    this.videoContent = this.createPlaylistContentNode();
    video.contentIsPlaylist = true;
    video.content = this.videoContent;
    video.loop = true;
    video.notificationInterval = 0.1;
    video.nextContentIndex = 0;
    video.mediaType = MediaType.HLS;
    video.width = 1920;
    video.height = 1080;
    video.translation = [0, 0];
    video.visible = true;

    // hs:exclude-from-platform roku
    video.render();
    video.mute = true;
    this.observeVideoDiagnostics(video);
    video.control = VideoControl.Prebuffer;
    video.control = VideoControl.Play;
    return video;
  }

  private createPlaylistContentNode(): ISGNContentNode {
    const playlist = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    for (const [index, url] of createWebPlaylistSlotsUrls().entries()) {
      const item = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
      item.url = url;
      item.title = `Cloudflare ${CLOUDFLARE_PLAYLIST_STREAM_FOLDERS[index]}`;
      item.streamFormat = MediaType.HLS;
      item.live = false;
      playlist.appendChild(item);
    }
    return playlist;
  }

  private createLabel(id: string, y: number): ISGNLabel {
    const label = CreateObject<ISGNLabel>('roSGNode', 'Label');
    label.id = id;
    label.text = '';
    label.color = '#ffffff';
    label.width = 1760;
    label.height = 32;
    label.translation = [80, y];
    return label;
  }

  private skipBy(delta: number, source: string): void {
    if (!this.videoComponent) return;
    const current = this.videoComponent.contentIndex ?? 0;
    const nextIndex = (current + delta + PLAYLIST_ITEM_COUNT) % PLAYLIST_ITEM_COUNT;
    this.videoComponent.nextContentIndex = nextIndex;
    this.videoComponent.control = VideoControl.SkipContent;
    this.setLastAction(`${source}: ${delta > 0 ? 'next' : 'previous'} ${current} -> ${nextIndex}`);
    this.updateStatus();
  }

  private togglePlayPause(source: string): void {
    if (!this.videoComponent) return;
    const isPlaying = this.videoComponent.state === 'playing';
    this.videoComponent.control = isPlaying ? VideoControl.Pause : VideoControl.Resume;
    this.setLastAction(`${source}: ${isPlaying ? 'pause' : 'resume'}`);
    this.updateStatus();
  }

  private setLastAction(action: string): void {
    if (!this.lastActionLabel) return;
    this.lastActionLabel.text = `Last action: ${action}`;
  }

  private keyLabel(key: Key): string {
    if (key === Key.Right) return 'Right';
    if (key === Key.Left) return 'Left';
    if (key === Key.Down) return 'Down';
    if (key === Key.Up) return 'Up';
    if (key === Key.FastForward) return 'FastForward';
    if (key === Key.Rewind) return 'Rewind';
    return String(key);
  }

  private observeVideoDiagnostics(video: ISGNVideo): void {
    video.observeFieldScoped('duration', (event: IROSGNodeEvent<number>) => {
      this.observedDuration = event.getData() ?? 0;
      this.updateStatus();
    });
    video.observeFieldScoped('bufferingStatus', (event: IROSGNodeEvent<Record<string, unknown>>) => {
      this.observedBufferingStatus = event.getData() ?? {};
      this.updateStatus();
    });
    video.observeFieldScoped('streamingSegment', (event: IROSGNodeEvent<Record<string, unknown>>) => {
      this.observedStreamingSegment = event.getData() ?? {};
      this.updateStatus();
    });
    video.observeFieldScoped('downloadedSegment', (event: IROSGNodeEvent<Record<string, unknown>>) => {
      this.observedDownloadedSegment = event.getData() ?? {};
      this.updateStatus();
    });
    video.observeFieldScoped('errorInfo', (event: IROSGNodeEvent<Record<string, unknown>>) => {
      this.observedErrorInfo = event.getData() ?? {};
      this.updateStatus();
    });
  }

  private clearVideoObservers(): void {
    this.videoComponent?.unobserveFieldScoped('duration');
    this.videoComponent?.unobserveFieldScoped('bufferingStatus');
    this.videoComponent?.unobserveFieldScoped('streamingSegment');
    this.videoComponent?.unobserveFieldScoped('downloadedSegment');
    this.videoComponent?.unobserveFieldScoped('errorInfo');
  }

  private startStatusTimer(): void {
    this.stopStatusTimer();
    this.statusTimer = setInterval(() => this.updateStatus(), 500);
    this.updateStatus();
  }

  private stopStatusTimer(): void {
    if (this.statusTimer) {
      clearInterval(this.statusTimer);
      this.statusTimer = undefined;
    }
  }

  private updateStatus(): void {
    if (!this.videoComponent || !this.statusLabel || !this.bufferLabel || !this.streamLabel || !this.errorLabel) return;
    const index = this.videoComponent.contentIndex ?? 0;
    const rawPosition = this.videoComponent.position ?? 0;
    const positionValue = isNaN(rawPosition) ? 0 : rawPosition;
    const position = positionValue.toFixed(1) || '0.0';
    const duration = this.formatNumber(this.observedDuration || this.videoComponent.duration || 0);
    const state = this.videoComponent.state ?? 'unknown';
    const item = this.getPlaylistItem(index);
    const title = item?.title ?? `Item ${index + 1}`;
    const url = item?.url ?? '';
    this.statusLabel.text = `Playlist  index=${index}  state=${state}  position=${position}s  duration=${duration}s  title=${title}`;
    const buffering: { bufferedAhead?: unknown; prebufferDone?: unknown } = Object.keys(this.observedBufferingStatus).length > 0 ? this.observedBufferingStatus : this.videoComponent.bufferingStatus ?? {};
    this.bufferLabel.text = `url=${url}  bufferedAhead=${String(buffering.bufferedAhead ?? 'n/a')}  prebufferDone=${String(buffering.prebufferDone ?? 'n/a')}`;
    this.streamLabel.text = `bufferedSegment=${this.formatDiagnostic(this.observedDownloadedSegment)}  playedSegment=${this.formatDiagnostic(this.observedStreamingSegment)}`;
    this.errorLabel.text = `errorInfo=${this.formatDiagnostic(this.observedErrorInfo)}`;
  }

  private getPlaylistItem(index: number): ISGNContentNode | undefined {
    const content = this.videoContent;
    if (!content) return undefined;
    const child = content.getChild?.(index) as ISGNContentNode | undefined;
    if (child) return child;
    return (content as ISGNNode & { children?: ISGNContentNode[] }).children?.[index];
  }

  private formatNumber(value: number): string {
    if (!Number.isFinite(value) || isNaN(value)) {
      return '0.0';
    }
    return value.toFixed(1) || '0.0';
  }

  private formatDiagnostic(value: Record<string, unknown>): string {
    if (!value || Object.keys(value).length === 0) return '{}';
    const text = JSON.stringify(value);
    return text.length > 180 ? `${text.slice(0, 177)}...` : text;
  }
}
