/* eslint-disable @typescript-eslint/no-explicit-any */
// hs:exclude-from-platform roku

import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { AudioControl, AudioState, ISGNAudio, ISGNContentNode, ISGNNode } from '../../common/sg-api';
import { WebSGNode } from './WebSGNode';

export class WebSGAudio extends WebSGNode implements ISGNAudio {
  @sgField content?: ISGNNode;
  @sgField contentIndex?: number;
  @sgField contentIsPlaylist = false;
  @sgField nextContentIndex?: number;
  @sgField audioFormat?: string;
  @sgField autoplayAfterSeek = true;
  @sgField bufferingStatus?: { [key: string]: any };
  @sgField duration?: number;
  @sgField errorCode?: number;
  @sgField errorMsg?: string;
  @sgField loop = false;
  @sgField mute = false;
  @sgField notificationInterval = 0;
  @sgField position?: number;
  @sgField state: AudioState = AudioState.Stopped;
  @sgField streamInfo?: { [key: string]: any };
  @sgField streamingSegment?: { [key: string]: any };
  @sgField timedMetaData?: { [key: string]: any };
  @sgField timedMetaDataSelectionKeys?: string[];
  @sgField timeToStartStreaming?: number;

  private audioElement?: HTMLAudioElement;
  private currentUri = '';
  private _control: AudioControl = AudioControl.None;
  private disposers: Array<() => void> = [];

  override get _subType(): string {
    return 'Audio';
  }

  @sgField
  set control(value: AudioControl | undefined) {
    const next = value ?? AudioControl.None;
    this._control = next;
    this.handleControl(next);
  }

  get control(): AudioControl {
    return this._control;
  }

  @sgField
  set seek(value: number | undefined) {
    if (value === undefined) {
      return;
    }
    this.ensureElement();
    this.audioElement!.currentTime = value;
    this.position = value;
  }

  override render(): void {
    this.ensureElement();
    this.applyElementFlags();
    const uri = this.resolveCurrentUri();
    if (uri && uri !== this.currentUri) {
      this.currentUri = uri;
      this.audioElement!.src = normalizePkgUri(uri);
      this.audioElement!.load();
      this.state = AudioState.Stopped;
    }
  }

  override unmount(): void {
    this.stop();
    this.removeListeners();
    this.audioElement?.remove();
    this.audioElement = undefined;
    super.unmount();
  }

  private ensureElement(): void {
    if (this.audioElement) {
      return;
    }
    this.audioElement = document.createElement('audio');
    this.audioElement.preload = 'metadata';
    this.attachListeners(this.audioElement);
  }

  private attachListeners(audio: HTMLAudioElement): void {
    const on = (name: string, handler: () => void) => {
      audio.addEventListener(name, handler);
      this.disposers.push(() => audio.removeEventListener(name, handler));
    };
    on('loadedmetadata', () => { this.duration = finiteNumber(audio.duration) ? audio.duration : undefined; });
    on('durationchange', () => { this.duration = finiteNumber(audio.duration) ? audio.duration : undefined; });
    on('timeupdate', () => { this.position = audio.currentTime; });
    on('playing', () => { this.state = AudioState.Playing; this.bufferingStatus = { percentage: 100 }; });
    on('pause', () => {
      if (this.state !== AudioState.Stopped && this.state !== AudioState.Finished) {
        this.state = AudioState.Paused;
      }
    });
    on('waiting', () => { this.state = AudioState.Buffering; this.bufferingStatus = { percentage: 0 }; });
    on('ended', () => this.handleEnded());
    on('error', () => { this.errorCode = -5; this.errorMsg = 'Audio source failed'; this.state = AudioState.Error; });
  }

  private removeListeners(): void {
    for (const dispose of this.disposers) {
      dispose();
    }
    this.disposers = [];
  }

  private applyElementFlags(): void {
    const audio = this.audioElement!;
    audio.loop = !!this.loop && !this.contentIsPlaylist;
    audio.muted = !!this.mute;
  }

  private handleControl(control: AudioControl): void {
    if (control === AudioControl.None) {
      return;
    }
    this.render();
    switch (control) {
      case AudioControl.Play:
      case AudioControl.Resume:
        void this.play();
        break;
      case AudioControl.Pause:
        this.pause();
        break;
      case AudioControl.Stop:
        this.stop();
        break;
      case AudioControl.Replay:
        this.replay();
        break;
      case AudioControl.Prebuffer:
        this.audioElement?.load();
        this.state = AudioState.Stopped;
        break;
      case AudioControl.SkipContent:
        this.skipContent();
        break;
    }
  }

  private async play(): Promise<void> {
    try {
      await this.audioElement!.play();
      this.state = AudioState.Playing;
    } catch (error) {
      this.errorCode = -3;
      this.errorMsg = error instanceof Error ? error.message : 'Audio play failed';
      this.state = AudioState.Error;
    }
  }

  private pause(): void {
    this.audioElement?.pause();
    this.state = AudioState.Paused;
  }

  private stop(): void {
    if (!this.audioElement) {
      return;
    }
    this.audioElement.pause();
    this.audioElement.currentTime = 0;
    this.position = 0;
    this.state = AudioState.Stopped;
  }

  private replay(): void {
    if (!this.audioElement) {
      return;
    }
    this.audioElement.currentTime = 0;
    this.position = 0;
    void this.play();
  }

  private skipContent(): void {
    const items = this.getPlaylistItems();
    if (items.length === 0) {
      return;
    }
    const current = this.contentIndex ?? 0;
    const explicitNext = this.nextContentIndex;
    const next = explicitNext !== undefined ? explicitNext : current + 1;
    if (next >= items.length) {
      if (this.loop) {
        this.contentIndex = 0;
      } else {
        this.state = AudioState.Finished;
        return;
      }
    } else {
      this.contentIndex = next;
    }
    this.currentUri = '';
    this.render();
    if (this.control === AudioControl.Play || this.control === AudioControl.SkipContent) {
      void this.play();
    }
  }

  private handleEnded(): void {
    if (this.contentIsPlaylist) {
      this.skipContent();
      return;
    }
    this.state = AudioState.Finished;
  }

  private resolveCurrentUri(): string {
    const items = this.getPlaylistItems();
    if (this.contentIsPlaylist && items.length > 0) {
      const index = clampIndex(this.contentIndex ?? 0, items.length);
      this.contentIndex = index;
      return getContentUrl(items[index]);
    }
    return getContentUrl(this.getRawContent());
  }

  private getPlaylistItems(): ISGNNode[] {
    const node: any = this.getRawContent();
    if (!this.contentIsPlaylist || !node) {
      return [];
    }
    if (typeof node.getChildren === 'function') {
      return node.getChildren();
    }
    if (Array.isArray(node.children)) {
      return node.children;
    }
    return [];
  }

  private getRawContent(): ISGNNode | undefined {
    return (this as { __sgf_content?: ISGNNode }).__sgf_content ?? this.content;
  }
}

function getContentUrl(content: ISGNNode | undefined): string {
  const node = content as (ISGNContentNode & { uri?: string }) | undefined;
  return String(node?.url || node?.uri || '');
}

function finiteNumber(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value);
}

function clampIndex(index: number, length: number): number {
  if (length <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(length - 1, index));
}
