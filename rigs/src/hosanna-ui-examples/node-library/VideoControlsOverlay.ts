import { node } from '@hs-src/hosanna-bridge-lib/decorators';
import { HsSGNode } from '@hs-src/hosanna-bridge-lib/node-library';
import {
  ISGNLabel,
  ISGNNode,
  ISGNRectangle,
  ISGNVideo,
  VideoControl,
  VideoState,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';

/**
 * Public SceneGraph surface of the VideoControlsOverlay node.
 *
 * A consumer hands the overlay an existing Video node (field or setVideo);
 * the overlay observes position/duration/state and renders a control bar
 * from raw SceneGraph primitives — no Hosanna views. lastAction fires
 * "play"/"pause" on every user toggle so consumers (or an analytics task)
 * can observe it.
 */
export interface IVideoControlsOverlay extends ISGNNode {
  video?: ISGNNode;
  controlsVisible: boolean;
  positionText: string;
  progressRatio: number;
  lastAction: string;
  setVideo(video: ISGNNode): void;
  togglePlayPause(): void;
  showControls(visible: boolean): void;
}

const BAR_WIDTH = 1280;
const BAR_HEIGHT = 96;
const PROGRESS_WIDTH = BAR_WIDTH - 260;

/**
 * Sample VISUAL node-library entry point: a video transport overlay built
 * entirely from SceneGraph primitives (Rectangle/Label), so it works in any
 * consuming channel without the Hosanna view framework.
 *
 * Roku consumers:
 *   overlay = CreateObject("roSGNode", "VideoControlsOverlay")
 *   parent.appendChild(overlay)
 *   overlay.callFunc("setVideo", myVideoNode)
 *   overlay.observeField("lastAction", "onTransportAction") ' analytics hook
 */
@node('VideoControlsOverlay', 'Group')
export class VideoControlsOverlay extends HsSGNode<IVideoControlsOverlay> {
  private video?: ISGNVideo;
  private bar!: ISGNRectangle;
  private playPauseLabel!: ISGNLabel;
  private positionLabel!: ISGNLabel;
  private progressFill!: ISGNRectangle;

  start() {
    this.buildControlBar();
    this.top.controlsVisible = true;
    this.top.positionText = '0:00 / 0:00';
    this.top.progressRatio = 0;
    // consumers may assign the video field instead of calling setVideo
    this.top.observeFieldScoped('video', () => {
      const video = this.top.video;
      if (video) {
        this.wireVideo(video as ISGNVideo);
      }
    });
    if (this.top.video) {
      this.wireVideo(this.top.video as ISGNVideo);
    }
  }

  setVideo(video: ISGNNode) {
    this.top.video = video;
  }

  togglePlayPause() {
    if (!this.video) {
      return;
    }
    if (this.video.state === VideoState.Playing) {
      this.video.control = VideoControl.Pause;
      this.top.lastAction = 'pause';
    } else {
      // Roku control semantics: "play" restarts from the beginning (or
      // playStart); "resume" continues from the pause position.
      this.video.control = this.video.state === VideoState.Paused ? VideoControl.Resume : VideoControl.Play;
      this.top.lastAction = 'play';
    }
    this.updatePlayPauseGlyph();
  }

  showControls(visible: boolean) {
    this.top.controlsVisible = visible;
    this.bar.visible = visible;
  }

  private buildControlBar() {
    this.bar = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    this.bar.width = BAR_WIDTH;
    this.bar.height = BAR_HEIGHT;
    this.bar.color = '#000000A0';
    this.bar.translation = [0, 0];
    this.top.appendChild(this.bar);

    this.playPauseLabel = CreateObject<ISGNLabel>('roSGNode', 'Label');
    this.playPauseLabel.text = '▶';
    this.playPauseLabel.translation = [32, 28];
    this.bar.appendChild(this.playPauseLabel);

    const progressBg = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    progressBg.width = PROGRESS_WIDTH;
    progressBg.height = 8;
    progressBg.color = '#FFFFFF40';
    progressBg.translation = [96, 44];
    this.bar.appendChild(progressBg);

    this.progressFill = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    this.progressFill.width = 0;
    this.progressFill.height = 8;
    this.progressFill.color = '#FFFFFFFF';
    this.progressFill.translation = [96, 44];
    this.bar.appendChild(this.progressFill);

    this.positionLabel = CreateObject<ISGNLabel>('roSGNode', 'Label');
    this.positionLabel.text = '0:00 / 0:00';
    this.positionLabel.translation = [BAR_WIDTH - 150, 28];
    this.bar.appendChild(this.positionLabel);
  }

  private wireVideo(video: ISGNVideo) {
    this.video = video;
    video.observeFieldScoped('position', () => this.onPlayheadChanged());
    video.observeFieldScoped('duration', () => this.onPlayheadChanged());
    video.observeFieldScoped('state', () => this.updatePlayPauseGlyph());
    this.onPlayheadChanged();
    this.updatePlayPauseGlyph();
  }

  private onPlayheadChanged() {
    if (!this.video) {
      return;
    }
    const position = this.video.position ?? 0;
    const duration = this.video.duration ?? 0;
    const ratio = duration > 0 ? position / duration : 0;
    this.top.progressRatio = ratio;
    this.top.positionText = formatTime(position) + ' / ' + formatTime(duration);
    this.positionLabel.text = this.top.positionText;
    this.progressFill.width = Math.round(PROGRESS_WIDTH * ratio);
  }

  private updatePlayPauseGlyph() {
    if (!this.video) {
      return;
    }
    this.playPauseLabel.text = this.video.state === VideoState.Playing ? '⏸' : '▶';
  }
}

function formatTime(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds - minutes * 60;
  return remainder < 10 ? minutes + ':0' + remainder : minutes + ':' + remainder;
}
