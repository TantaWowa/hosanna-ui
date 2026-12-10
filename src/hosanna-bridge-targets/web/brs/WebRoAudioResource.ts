import { WebBrsComponent } from './WebBrsComponent';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';

export class WebRoAudioResource extends WebBrsComponent {
  private readonly streams: HTMLAudioElement[] = [];
  private readonly playingStreams = new Set<number>();
  private readonly audioUri: string;

  constructor(private readonly uri: string, private readonly maxStreams = 1) {
    super('roAudioResource');
    this.audioUri = normalizePkgUri(uri);
  }

  Trigger(volume = 1, streamIndex = 0): boolean {
    if (streamIndex >= this.maxStreams) {
      return false;
    }
    if (this.playingStreams.size >= this.maxStreams && !this.playingStreams.has(streamIndex)) {
      return false;
    }

    const audio = this.streams[streamIndex] ?? new Audio(this.audioUri);
    this.streams[streamIndex] = audio;
    audio.loop = false;
    audio.currentTime = 0;
    audio.volume = volume;
    this.playingStreams.add(streamIndex);
    audio.onended = () => this.playingStreams.delete(streamIndex);
    audio.onerror = () => this.playingStreams.delete(streamIndex);
    void audio.play().catch(() => this.playingStreams.delete(streamIndex));
    return true;
  }

  PlayLoop(volume = 0.35): boolean {
    const audio = this.streams[0] ?? new Audio(this.audioUri);
    this.streams[0] = audio;
    audio.loop = true;
    audio.volume = volume;
    this.playingStreams.add(0);
    audio.onended = () => this.playingStreams.delete(0);
    audio.onerror = () => this.playingStreams.delete(0);
    void audio.play().catch(() => this.playingStreams.delete(0));
    return true;
  }

  Pause(): boolean {
    if (this.playingStreams.size === 0) {
      return false;
    }
    for (const streamIndex of this.playingStreams) {
      this.streams[streamIndex]?.pause();
    }
    return true;
  }

  Resume(): boolean {
    if (this.playingStreams.size === 0) {
      return false;
    }
    for (const streamIndex of this.playingStreams) {
      const audio = this.streams[streamIndex];
      if (audio) {
        void audio.play().catch(() => this.playingStreams.delete(streamIndex));
      }
    }
    return true;
  }

  Stop(): void {
    for (const stream of this.streams) {
      stream.pause();
      stream.loop = false;
      stream.currentTime = 0;
    }
    this.playingStreams.clear();
    this.streams.length = 0;
  }

  IsPlaying(): boolean {
    return this.playingStreams.size > 0;
  }

  MaxSimulStreams(): number {
    return this.maxStreams;
  }

  GetMaxStreams(): number {
    return this.maxStreams;
  }
}
