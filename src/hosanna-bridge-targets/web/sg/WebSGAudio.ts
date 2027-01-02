// hs:exclude-from-platform roku
/*!
 * Adapted field defaults and control dispatch from Audio.ts in
 * https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes
 *
 * MIT License
 *
 * Copyright (c) 2019-2026, Marcelo Lv Cabral
 * Copyright (c) 2018-2021, Sean Barag for original BRS parser/interpreter code
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { AudioControl, AudioState, ISGNAudio, ISGNContentNode, ISGNNode } from '../../common/sg-api';
import { audioSession } from './audioResources';
import { WebSGNode } from './WebSGNode';

export class WebSGAudio extends WebSGNode implements ISGNAudio {
  override focusable = false;
  @sgField content: ISGNNode | undefined = undefined;
  @sgField contentIndex = -1;
  @sgField contentIsPlaylist = false;
  @sgField nextContentIndex = -1;
  @sgField audioFormat = '';
  @sgField autoplayAfterSeek = false;
  @sgField bufferingStatus: Record<string, unknown> | undefined = undefined;
  @sgField duration = 0;
  @sgField errorCode = 0;
  @sgField errorMsg = '';
  @sgField loop = false;
  @sgField manifestData: Record<string, unknown> | undefined = undefined;
  @sgField mute = false;
  @sgField notificationInterval = 0;
  @sgField position = 0;
  @sgField state: AudioState = AudioState.None;
  @sgField streamInfo: Record<string, unknown> | undefined = undefined;
  @sgField streamingSegment: Record<string, unknown> | undefined = undefined;
  @sgField timedMetaData: Record<string, unknown> | undefined = undefined;
  @sgField timedMetaDataSelectionKeys: string[] = [];
  @sgField timeToStartStreaming = 0;

  // A ZIP host supplies its own closed set of resources and script metadata.
  readPackage?: (uri: string) => Blob | undefined;
  readContent?: (item: ISGNNode) => ISGNContentNode;
  private readonly session = audioSession(this.getScene() ?? GetGlobalAA());
  private audioElement?: HTMLAudioElement;
  private currentUri = '';
  private objectUrl?: string;
  private revision = 0;
  private readonly disposers: Array<() => void> = [];

  constructor() {
    super();
    this.customFields.control = AudioControl.None;
    this.customFields.seek = 0;
  }

  override get _subType(): string {
    return 'Audio';
  }

  override prepareRenderAfterFieldChange(key: string): void {
    if (key === 'content' && this.session) this.release();
    if (this.audioElement) {
      if (key === 'mute') this.audioElement.muted = this.mute;
      if (key === 'loop' || key === 'contentIsPlaylist') this.audioElement.loop = this.loop && !this.contentIsPlaylist;
    }
  }

  get control(): AudioControl {
    return this.customFields.control;
  }

  set control(value: AudioControl | undefined) {
    if (this.session.closed) return;
    const command = (value ?? AudioControl.None).toLowerCase();
    this.customFields.control = command;
    switch (command) {
      case AudioControl.Play:
      case AudioControl.Replay:
      case AudioControl.Resume:
        this.start(command === AudioControl.Resume);
        break;
      case AudioControl.Pause:
        this.revision++;
        if (this.audioElement) this.audioElement.pause();
        else this.session.active.delete(this);
        break;
      case AudioControl.Stop:
        this.release();
        if (this.state !== AudioState.Stopped && this.state !== AudioState.None) this.state = AudioState.Stopped;
        break;
      case AudioControl.Prebuffer:
        this.render();
        break;
      case AudioControl.SkipContent:
        this.skipContent();
        break;
      default:
        if (command !== AudioControl.None) this.customFields.control = '';
    }
    this.nodeFieldObserverManager.notifyChange('control', this.control);
  }

  get seek(): number {
    return this.customFields.seek;
  }

  set seek(value: number | undefined) {
    if (this.session.closed || value === undefined || !Number.isFinite(value)) return;
    this.customFields.seek = Math.max(0, value);
    this.nodeFieldObserverManager.notifyChange('seek', this.seek);
    const audio = this.audioElement;
    if (audio) {
      const seek = this.seek;
      audio.currentTime = seek;
      if (this.state === AudioState.Playing) {
        queueMicrotask(() => {
          if (audio === this.audioElement && this.seek === seek) this.position = seek;
        });
      } else this.position = seek;
    }
  }

  override render(): void {
    if (this.session.closed) return;
    const uri = this.resolveCurrentUri();
    if (uri && uri !== this.currentUri) {
      this.release();
      this.load(uri);
    }
  }

  override unmount(): void {
    this.release();
    super.unmount();
  }

  private release(): void {
    this.revision++;
    this.session.active.delete(this);
    for (const dispose of this.disposers) dispose();
    this.disposers.length = 0;
    const audio = this.audioElement;
    this.audioElement = undefined;
    this.currentUri = '';
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.remove();
    }
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = undefined;
  }

  private start(resume: boolean): void {
    const uri = this.resolveCurrentUri();
    if (!uri) return;
    const continuing = resume && this.audioElement && uri === this.currentUri;
    if (this.audioElement && !continuing && (uri !== this.currentUri || this.state !== AudioState.None)) this.release();
    const revision = ++this.revision;
    this.session.active.add(this);
    if (this.contentIndex < 0) this.contentIndex = 0;
    // On the Ultra, stop is synchronous. Start and resume reach the player
    // after control observers and the other writes in this script turn.
    queueMicrotask(() => {
      if (revision !== this.revision) return;
      if (!continuing) {
        if (this.position !== 0) this.position = 0;
        if (revision !== this.revision) return;
        this.bufferingStatus = { percentage: 0 };
        if (revision !== this.revision) return;
        this.state = AudioState.Buffering;
        if (revision !== this.revision) return;
      }
      const audio = this.audioElement ?? this.load(uri);
      if (revision !== this.revision) return;
      if (!audio) {
        this.fail(-3);
        return;
      }
      void audio.play().catch(() => {
        if (revision === this.revision) this.fail(-3);
      });
    });
  }

  private load(uri: string): HTMLAudioElement | undefined {
    const blob = this.readPackage?.(uri);
    if (this.readPackage && !blob) return;
    const audio = document.createElement('audio');
    this.audioElement = audio;
    this.currentUri = uri;
    this.session.active.add(this);
    audio.preload = 'metadata';
    audio.loop = this.loop && !this.contentIsPlaylist;
    audio.muted = this.mute;
    const on = (name: string, handler: () => void) => {
      audio.addEventListener(name, handler);
      this.disposers.push(() => audio.removeEventListener(name, handler));
    };
    const metadata = () => {
      if (!Number.isFinite(audio.duration)) return;
      const format = /\.mp3(?:[?#]|$)/i.test(uri) ? 'mpg123' : '';
      if (this.audioFormat !== format) this.audioFormat = format;
      const duration = Math.round(audio.duration);
      if (audio === this.audioElement && duration !== this.duration) this.duration = duration;
    };
    on('loadedmetadata', metadata);
    on('durationchange', metadata);
    on('timeupdate', () => {
      const time = audio.currentTime;
      const interval = this.notificationInterval;
      const position = interval > 0 ? Math.floor(time / interval) * interval : time;
      if (audio.ended || (this.duration > 0 && position >= this.duration) || position === this.position) return;
      if (interval > 0 || !this.position || Math.abs(position - this.position) >= 0.5) this.position = position;
    });
    on('playing', () => {
      if (audio.paused) return;
      if (this.errorCode) {
        this.errorMsg = '';
        this.errorCode = 0;
      }
      if (audio !== this.audioElement) return;
      this.bufferingStatus = { percentage: 100 };
      if (audio === this.audioElement && !audio.paused && this.state !== AudioState.Playing) this.state = AudioState.Playing;
    });
    on('pause', () => {
      if (audio.paused && !audio.ended && this.state !== AudioState.Paused) this.state = AudioState.Paused;
    });
    on('waiting', () => {
      if (this.state !== AudioState.Buffering) this.state = AudioState.Buffering;
    });
    on('ended', () => {
      if (this.contentIsPlaylist) this.skipContent();
      else {
        this.release();
        this.state = AudioState.Finished;
      }
    });
    on('error', () => this.fail(-5));
    if (blob) this.objectUrl = URL.createObjectURL(blob);
    audio.src = this.objectUrl ?? normalizePkgUri(uri);
    audio.load();
    return audio;
  }

  private fail(code: number): void {
    this.release();
    const revision = this.revision;
    this.errorMsg = code === -3 ? 'Audio source unavailable' : 'Audio source failed';
    if (revision !== this.revision) return;
    if (this.errorCode !== code) this.errorCode = code;
    if (revision !== this.revision) return;
    this.state = AudioState.Error;
    if (revision === this.revision) this.state = AudioState.Finished;
  }

  private skipContent(): void {
    const items = this.getPlaylistItems();
    if (!items.length) return;
    const next = this.nextContentIndex >= 0 ? this.nextContentIndex : this.contentIndex + 1;
    this.release();
    if (next >= items.length && !this.loop) {
      this.state = AudioState.Finished;
      return;
    }
    this.contentIndex = next >= items.length ? 0 : next;
    this.start(false);
  }

  private resolveCurrentUri(): string {
    const content = this.contentIsPlaylist
      ? this.getPlaylistItems()[Math.max(0, this.contentIndex)]
      : this.content;
    if (!content) return '';
    const node = (this.readContent?.(content) ?? content) as ISGNContentNode & { uri?: string };
    return node.url || node.uri || '';
  }

  private getPlaylistItems(): ISGNNode[] {
    const node = this.content as (ISGNNode & { children?: ISGNNode[] }) | undefined;
    if (!this.contentIsPlaylist || !node) return [];
    return node.getChildren?.(-1, 0) ?? node.children ?? [];
  }
}
