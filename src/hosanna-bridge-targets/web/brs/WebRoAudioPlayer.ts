import { WebBrsComponent } from './WebBrsComponent';
import { WebRoMessagePort } from './WebRoMessagePort';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';

interface AudioContent {
  url?: string;
  Url?: string;
}

export class WebRoAudioPlayer extends WebBrsComponent {
  private readonly audio: HTMLAudioElement;
  private contentList: AudioContent[] = [];
  private index = 0;
  private playing = false;
  private paused = false;
  private messagePort?: WebRoMessagePort;

  constructor() {
    super('roAudioPlayer');
    this.audio = new Audio();
  }

  SetMessagePort(port: WebRoMessagePort): void {
    this.messagePort = port;
  }

  GetMessagePort(): WebRoMessagePort | undefined {
    return this.messagePort;
  }

  SetContentList(contentList: AudioContent[]): void {
    this.contentList = contentList;
    this.index = 0;
  }

  SetLoop(loop: boolean): void {
    this.audio.loop = loop;
  }

  Play(): boolean {
    const content = this.contentList[this.index];
    const url = content?.url ?? content?.Url;
    if (!url) {
      return false;
    }

    this.audio.src = normalizePkgUri(url);
    this.playing = true;
    this.paused = false;
    void this.audio.play();
    return true;
  }

  Pause(): void {
    this.audio.pause();
    this.playing = false;
    this.paused = true;
  }

  Resume(): void {
    this.playing = true;
    this.paused = false;
    void this.audio.play();
  }

  Stop(): void {
    this.audio.pause();
    this.playing = false;
    this.paused = false;
  }

  IsPlaying(): boolean {
    return this.playing;
  }

  IsPaused(): boolean {
    return this.paused;
  }
}
