export interface GameAudioGuideItem {
  title?: string;
  text?: string;
  description?: string;
  [key: string]: unknown;
}

export class GameTextToSpeechManager {
  private isEnabled = false;

  getEnabled(): boolean {
    return this.isEnabled;
  }

  setEnabled(value: boolean): void {
    this.isEnabled = value;
  }

  sayAudioItem(_item: GameAudioGuideItem): void {
    return undefined;
  }

  pause(): void {
    return undefined;
  }

  resume(): void {
    return undefined;
  }

  clearQueue(): void {
    return undefined;
  }

  flush(_priority?: number): void {
    return undefined;
  }
}
