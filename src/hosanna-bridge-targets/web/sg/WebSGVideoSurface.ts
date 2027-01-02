import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { VideoControl, VideoErrorCode, VideoState, type ISGNContentNode } from '../../common/sg-api';
import { getWebDesignHeightFromGlobalAa, getWebDesignWidthFromGlobalAa } from '../lib/web-design-resolution';
import { WebSGBusySpinner } from './WebSGBusySpinner';
import { WebSGMeasuredLabel } from './WebSGMeasuredLabel';
import { WebSGPoster } from './WebSGPoster';
import { WebSGGroup } from './WebSGGroup';
import { WebSGProgressBar, WebSGTrickPlayBar } from './WebSGTransportBars';
import './WebSGVideoSurface.css';

// Preserve private child identity without making these types public
// constructors or claiming caption, bottom-button or BIF support.
class VideoLayer extends WebSGGroup {
  constructor(private readonly name: string) {
    super();
    this.focusable = false;
  }

  override get _subType() { return this.name; }
}

class Transport {
  readonly plane = new VideoLayer('VideoBackground');
  readonly overlay = new WebSGGroup();
  readonly trickPlay = new WebSGTrickPlayBar();
  readonly buffering = new WebSGProgressBar();
  readonly retrieving = new WebSGProgressBar();
  private readonly backdrop = new WebSGPoster();
  private readonly header = new WebSGGroup();
  private readonly pauseIcon = new WebSGPoster();
  private readonly clock = new VideoLayer('Clock');
  private scale = 0;

  constructor(owner: WebSGGroup) {
    owner.appendChild(this.plane);
    owner.appendChild(this.overlay);
    this.plane.render();
    this.overlay.focusable = false;
    this.overlay.render();
    const holder = new VideoLayer('RetrievingBar');
    const loading = new WebSGMeasuredLabel();
    loading.text = 'Loading';
    // The Ultra exposes both progress bars. The retrieving one is a child
    // of a private holder, while the buffering one is a sibling of the bar.
    const captions = new VideoLayer('ClosedCaptionLabel');
    for (const child of [
      captions, this.backdrop, this.header, holder, new WebSGBusySpinner(),
      new VideoLayer('BifDisplay'), this.trickPlay, new VideoLayer('BottomHudButtonBar'),
      new WebSGPoster(), this.buffering, loading, this.pauseIcon, new WebSGMeasuredLabel(), this.clock,
    ]) {
      this.overlay.appendChild(child);
      child.focusable = false;
      child.visible = child === captions;
      child.render();
    }
    holder.appendChild(this.retrieving);
    this.retrieving.width = getWebDesignHeightFromGlobalAa() === 720 ? 500 : 750;
    this.retrieving.render();
    this.trickPlay.useVideoStyle();
    this.backdrop.div!.classList.add('hs-video-backdrop');
    this.header.div!.classList.add('hs-video-title');
    this.clock.div!.classList.add('hs-video-clock');
    this.pauseIcon.div!.classList.add('hs-video-paused');
  }

  attach(view: HTMLDivElement, width: number, height: number, scale: number) {
    if (this.plane.div?.parentElement !== view) view.prepend(this.plane.div!, this.overlay.div!);
    if (this.plane.width === width && this.plane.height === height && this.scale === scale) return;
    this.scale = scale;
    for (const child of [this.plane, this.overlay, this.backdrop]) {
      child.width = width;
      child.height = height;
    }
    this.header.translation = [width * 0.053125, height * 0.05];
    this.header.div!.style.fontSize = (height / 24) * scale + 'px';
    this.clock.translation = [0, height * 0.05];
    this.clock.width = width * 0.946875;
    this.clock.div!.style.fontSize = (height / 32) * scale + 'px';
    this.pauseIcon.width = width * 0.06;
    this.pauseIcon.height = height * 0.106;
    this.pauseIcon.translation = [width * 0.47, height * 0.447];
  }

  show(title: string, position: number, duration: number) {
    if (!this.trickPlay.visible) {
      this.trickPlay.visible = true;
      if (!this.trickPlay.visible) return;
      const scale = getWebDesignHeightFromGlobalAa() / 720;
      this.trickPlay.translation = [68 * scale, 632 * scale];
      this.header.div!.textContent = title;
      this.clock.div!.textContent = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
      for (const node of [this.backdrop, this.header, this.pauseIcon, this.clock]) node.visible = true;
    }
    this.trickPlay.setPositionTime(position, duration);
  }

  hide() {
    for (const node of [this.trickPlay, this.backdrop, this.header, this.pauseIcon, this.clock]) {
      if (node.visible) node.visible = false;
    }
  }
}

// Shared local file player. The JS app subclass retains its existing streaming,
// playlist and casting adapters. ZIPs can only supply resolved package bytes.
export class WebSGVideoSurface extends WebSGGroup {
  @sgField content?: ISGNContentNode;
  @sgField state = VideoState.None;
  @sgField duration?: number = 0;
  @sgField position?: number = 0;
  @sgField errorCode?: VideoErrorCode = VideoErrorCode.NoError;
  @sgField errorMsg?: string = '';
  @sgField errorStr?: string = '';
  @sgField enableUI = true;
  @sgField enableTrickPlay = true;
  @sgField playPauseWithSelect = false;
  @sgField autoplayAfterSeek = true;
  @sgField notificationInterval = 0.5;
  @sgField override width = getWebDesignWidthFromGlobalAa();
  @sgField override height = getWebDesignHeightFromGlobalAa();

  protected _control = VideoControl.None;
  protected _seek?: number;
  protected _loop = false;
  protected _mute = false;
  private static active = new WeakMap<object, Set<WebSGVideoSurface>>();
  private players?: Set<WebSGVideoSurface>;
  private transport?: Transport;
  private media?: HTMLVideoElement;
  private objectUrl?: string;
  private pendingSeek?: number;
  private hideTimer?: ReturnType<typeof setTimeout>;
  private session = 0;
  private paused = false;
  private closing = false;

  readContent = (content?: ISGNContentNode) => content;
  readPackage?: (uri: string) => Blob | string | undefined;

  override get _subType() { return 'Video'; }

  // Ordinary app players never pay to construct the transport tree unless
  // a caller uses its controls or inspects its children.
  private controls() {
    if (!this.transport) {
      this.transport = new Transport(this);
      if (this.div) this.transport.attach(this.div, this.width, this.height, this.getDpiScale());
    }
    return this.transport;
  }

  get trickPlayBar() { return this.controls().trickPlay; }
  get retrievingBar() { return this.controls().retrieving; }
  get bufferingBar() { return this.controls().buffering; }

  override getChildCount() {
    this.controls();
    return super.getChildCount();
  }

  override getChild(index: number) {
    this.controls();
    return super.getChild(index);
  }

  override getChildren(count: number, index: number) {
    this.controls();
    return super.getChildren(count, index);
  }

  get loop() { return this._loop; }
  set loop(value: boolean) {
    this._loop = !!value;
    if (this.media) this.media.loop = this._loop;
  }

  get mute() { return this._mute; }
  set mute(value: boolean) {
    this._mute = !!value;
    if (this.media) this.media.muted = this._mute;
  }

  get control() { return this._control; }
  set control(value: VideoControl) {
    this._control = value;
    switch (value) {
      case VideoControl.Play:
        if (!this.media) this.startFile();
        else if (this.state === VideoState.Paused) this.resumeFile();
        else if (this.state !== VideoState.Playing && this.state !== VideoState.Buffering) this.startFile();
        break;
      case VideoControl.Replay:
        this.startFile();
        break;
      case VideoControl.Stop:
        if (this.releaseFile()) this.changeState(VideoState.Stopped);
        break;
      case VideoControl.Pause:
        this.pauseFile();
        break;
      case VideoControl.Resume:
        this.resumeFile();
        break;
    }
  }

  get seek() { return this._seek; }
  set seek(value: number | undefined) {
    this._seek = value;
    if (value !== undefined && Number.isFinite(value)) this.seekFile(value);
  }

  protected override prepareRenderAfterFieldChange(key?: string) {
    super.prepareRenderAfterFieldChange(key);
    if (key === 'content' && this.media && this.releaseFile()) {
      if (this.state !== VideoState.Finished && this.state !== VideoState.Error) this.changeState(VideoState.Stopped);
    }
    if ((key === 'enableUI' && !this.enableUI) || (key === 'enableTrickPlay' && !this.enableTrickPlay))
      this.hideControls();
  }

  override render() {
    super.render();
    if (this.div && this.transport) this.transport.attach(this.div, this.width, this.height, this.getDpiScale());
  }

  static close(owner: object) {
    const players = this.active.get(owner);
    this.active.delete(owner);
    players?.forEach(player => player.unmount());
  }

  override unmount() {
    this.closing = true;
    try {
      this.releaseFile();
      super.unmount();
    } finally {
      this.closing = false;
    }
  }

  override setFocus(on: boolean) {
    if (!on) this.hideControls();
    return super.setFocus(on);
  }

  private changeState(next: VideoState) {
    if (this.state !== next) this.state = next;
  }

  private releaseFile() {
    const session = ++this.session;
    this.players?.delete(this);
    this.players = undefined;
    const video = this.media;
    this.media = undefined;
    if (video) {
      video.onloadedmetadata = video.onplaying = video.onended = video.ontimeupdate =
        video.onseeked = video.onerror = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
    }
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = undefined;
    this.paused = false;
    this.hideControls();
    // Hiding a bar can synchronously notify an app that starts another file.
    return session === this.session;
  }

  private startFile() {
    if (this.closing || !this.releaseFile()) return;
    const scene = this.getScene();
    if (scene) {
      this.players = WebSGVideoSurface.active.get(scene) ?? new Set<WebSGVideoSurface>();
      this.players.add(this);
      WebSGVideoSurface.active.set(scene, this.players);
    }
    const session = this.session;
    const video = (this.media = document.createElement('video'));
    video.playsInline = true;
    video.muted = this.mute;
    video.loop = this.loop;
    video.className = 'hs-video-plane';
    this.controls().plane.div!.appendChild(video);
    if (this.position !== 0) this.position = 0;
    if (session !== this.session) return;
    this.changeState(VideoState.Buffering);
    if (session !== this.session) return;
    const content = this.readContent(this.content);
    const uri = content?.url;
    const file = uri && /^pkg:\/[^/\\][^\\?#]*\.mp4$/i.test(uri) &&
      !uri.split('/').some(segment => segment === '..' || segment.includes('%')) && this.readPackage?.(uri);
    if (!file) {
      queueMicrotask(() => this.failFile(session));
      return;
    }
    video.onloadedmetadata = () => {
      if (session !== this.session || !Number.isFinite(video.duration)) return;
      if (this.duration !== video.duration) this.duration = video.duration;
      if (session === this.session && content?.playStart) video.currentTime = content.playStart;
    };
    const playing = () => {
      if (session !== this.session || this.paused || video.seeking || video.paused) return;
      if (this.errorCode !== VideoErrorCode.NoError) {
        this.errorMsg = this.errorStr = '';
        this.errorCode = VideoErrorCode.NoError;
      }
      if (session !== this.session) return;
      this.changeState(VideoState.Playing);
      if (session === this.session && this.transport?.trickPlay.visible) {
        clearTimeout(this.hideTimer);
        this.hideTimer = setTimeout(() => this.hideControls(), 500);
      }
    };
    video.onplaying = playing;
    video.onseeked = () => {
      if (session !== this.session) return;
      if (this.paused) this.changeState(VideoState.Paused);
      else playing();
    };
    video.onended = () => {
      if (session === this.session) {
        this.hideControls();
        this.changeState(VideoState.Finished);
      }
    };
    video.ontimeupdate = () => {
      if (session !== this.session || this.paused || video.seeking || video.ended) return;
      const interval = this.notificationInterval;
      const seconds = interval > 0 ? Math.floor(video.currentTime / interval) * interval : video.currentTime;
      if (seconds !== this.position && seconds < video.duration) this.position = seconds;
    };
    video.onerror = () => this.failFile(session);
    video.src = typeof file === 'string' ? file : (this.objectUrl = URL.createObjectURL(file));
    this.playFile(video, session);
  }

  private playFile(video: HTMLVideoElement, session: number) {
    this.paused = false;
    void video.play().catch(error => {
      if (error.name !== 'AbortError') this.failFile(session);
    });
  }

  private failFile(session: number) {
    if (session !== this.session || this.state === VideoState.Error || this.state === VideoState.Finished) return;
    this.errorMsg = this.errorStr = 'Unable to play local media';
    this.errorCode = VideoErrorCode.UnknownError;
    if (session !== this.session) return;
    this.changeState(VideoState.Error);
    // An error observer can immediately replace the content or retry.
    if (session === this.session && this.releaseFile()) this.changeState(VideoState.Finished);
  }

  private pauseFile() {
    if (!this.media || this.state !== VideoState.Playing) return;
    this.paused = true;
    this.media.pause();
    this.changeState(VideoState.Paused);
  }

  private resumeFile() {
    if (this.media && this.paused) this.playFile(this.media, this.session);
  }

  private seekFile(seconds: number) {
    const video = this.media;
    if (!video || !video.duration || !Number.isFinite(video.duration)) return;
    const session = this.session;
    const next = Math.min(video.duration, Math.max(0, seconds));
    if (this.position !== next) this.position = next;
    if (session !== this.session) return;
    this.changeState(VideoState.Buffering);
    if (session !== this.session) return;
    video.currentTime = next;
    if (this.paused && this.autoplayAfterSeek) this.playFile(video, session);
  }

  private hideControls() {
    clearTimeout(this.hideTimer);
    this.hideTimer = undefined;
    this.pendingSeek = undefined;
    this.transport?.hide();
  }

  handleKey(key: string) {
    const media = this.media;
    if (!media || !this.hasFocus() || !this.enableTrickPlay) return false;
    if (this.state !== VideoState.Playing && this.state !== VideoState.Paused) return false;
    const duration = this.duration ?? 0;
    const title = this.readContent(this.content)?.title ?? '';
    if ((key === 'OK' || key === 'play') && this.pendingSeek !== undefined) {
      const next = this.pendingSeek;
      this.pendingSeek = undefined;
      this.seekFile(next);
      return true;
    }
    if (key === 'play' || (key === 'OK' && this.playPauseWithSelect)) {
      if (this.paused) this.resumeFile();
      else {
        clearTimeout(this.hideTimer);
        if (this.enableUI) this.controls().show(title, media.currentTime, duration);
        this.pauseFile();
      }
      return true;
    }
    if (this.enableUI && duration && (key === 'left' || key === 'right')) {
      this.pauseFile();
      clearTimeout(this.hideTimer);
      const step = Math.min(10, Math.max(1, Math.floor(duration / 10)));
      const start = this.pendingSeek ?? (this.position ?? 0);
      this.pendingSeek = Math.max(0, Math.min(duration, start + (key === 'right' ? step : -step)));
      this.controls().show(title, this.pendingSeek, duration);
      return true;
    }
    return false;
  }
}
