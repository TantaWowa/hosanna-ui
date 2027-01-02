// hs:exclude-from-platform roku
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';

type PlayFinish = (failed?: boolean) => void;

export interface WebSoundHandle {
  stop(): void;
  isPlaying(): boolean;
}

// Ultra 4850X, OS 16.0.4 accepted five simultaneous effects.
const MAX_SIMULTANEOUS_SOUNDS = 5;
const SYSTEM_SOUND_ALIASES: Record<string, string> = {
  back: 'back',
  complete: 'complete',
  deadend: 'deadend',
  down: 'down',
  invalid: 'deadend',
  move: 'navsingle',
  navigate: 'navsingle',
  navmulti: 'navmulti',
  navsingle: 'navsingle',
  rotate: 'select',
  select: 'select',
};

interface ToneSpec {
  frequency: number;
  durationMs: number;
  type: OscillatorType;
  sweepTo?: number;
}

const SYSTEM_TONES: Record<string, ToneSpec> = {
  back: { frequency: 260, durationMs: 70, type: 'triangle', sweepTo: 190 },
  complete: { frequency: 660, durationMs: 180, type: 'triangle', sweepTo: 1320 },
  deadend: { frequency: 120, durationMs: 120, type: 'square', sweepTo: 90 },
  down: { frequency: 300, durationMs: 34, type: 'triangle', sweepTo: 230 },
  navmulti: { frequency: 520, durationMs: 36, type: 'sine' },
  navsingle: { frequency: 420, durationMs: 42, type: 'sine' },
  select: { frequency: 720, durationMs: 64, type: 'triangle', sweepTo: 960 },
};

export class WebSoundEffectPlayer {
  private static activeHandles = new Set<WebSoundHandle>();
  private static audioContext: AudioContext | undefined;

  static maxSimulStreams(): number {
    return MAX_SIMULTANEOUS_SOUNDS;
  }

  static isSystemSound(uri: string): boolean {
    return this.normalizeSystemSound(uri) !== '';
  }

  static normalizeSystemSound(uri: string): string {
    const key = uri.replace(/^system:\/\//, '').replace(/^pkg:\/sounds\//, '').replace(/\.wav$/i, '').toLowerCase();
    return SYSTEM_SOUND_ALIASES[key] ?? '';
  }

  static play(uri: string, volume = 50, onFinish?: PlayFinish): WebSoundHandle | undefined {
    this.pruneFinishedHandles();
    if (this.activeHandles.size >= MAX_SIMULTANEOUS_SOUNDS) {
      return undefined;
    }

    const systemSound = this.normalizeSystemSound(uri);
    const handle = systemSound !== ''
      ? this.playSystemSound(systemSound, volume, onFinish)
      : this.playAudioUri(uri, volume, onFinish);

    if (handle) {
      this.activeHandles.add(handle);
    }
    return handle;
  }

  private static playSystemSound(systemSound: string, volume: number, onFinish?: PlayFinish): WebSoundHandle | undefined {
    if (volume === 0 || typeof window === 'undefined') {
      return this.createTimerHandle(SYSTEM_TONES[systemSound].durationMs, onFinish);
    }

    const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) {
      return this.createTimerHandle(SYSTEM_TONES[systemSound].durationMs, onFinish);
    }

    const context = this.getAudioContext(AudioContextCtor);
    if (systemSound === 'complete') {
      return this.playCompleteSound(context, volume, onFinish);
    }
    const spec = SYSTEM_TONES[systemSound];
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    const duration = spec.durationMs / 1000;
    let playing = true;

    oscillator.type = spec.type;
    oscillator.frequency.setValueAtTime(spec.frequency, now);
    if (spec.sweepTo !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(spec.sweepTo, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, Math.min(1, volume / 100) * 0.14), now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.onended = () => {
      playing = false;
      onFinish?.();
      this.pruneFinishedHandles();
    };
    oscillator.start(now);
    oscillator.stop(now + duration);

    return {
      stop: () => {
        if (!playing) return;
        playing = false;
        oscillator.stop();
      },
      isPlaying: () => playing,
    };
  }

  private static playCompleteSound(context: AudioContext, volume: number, onFinish?: PlayFinish): WebSoundHandle {
    const now = context.currentTime;
    const duration = SYSTEM_TONES.complete.durationMs / 1000;
    const gain = context.createGain();
    let playing = true;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, Math.min(1, volume / 100) * 0.18), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    gain.connect(context.destination);

    const frequencies = [523.25, 659.25, 783.99, 1046.5];
    const oscillators = frequencies.map((frequency, index) => {
      const oscillator = context.createOscillator();
      oscillator.type = index === 3 ? 'sine' : 'triangle';
      oscillator.frequency.setValueAtTime(frequency, now + index * 0.018);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.12, now + duration);
      oscillator.connect(gain);
      oscillator.start(now + index * 0.018);
      oscillator.stop(now + duration);
      return oscillator;
    });

    oscillators[oscillators.length - 1].onended = () => {
      playing = false;
      onFinish?.();
      this.pruneFinishedHandles();
    };

    return {
      stop: () => {
        if (!playing) return;
        playing = false;
        for (const oscillator of oscillators) {
          oscillator.stop();
        }
      },
      isPlaying: () => playing,
    };
  }

  private static playAudioUri(uri: string, volume: number, onFinish?: PlayFinish): WebSoundHandle | undefined {
    if (typeof Audio === 'undefined') {
      return this.createTimerHandle(1, onFinish);
    }
    const audio = new Audio(this.toBrowserUri(uri));
    audio.muted = volume === 0;
    audio.volume = Math.max(0, Math.min(1, volume / 100));
    let playing = true;
    const stop = () => {
      if (!playing) return;
      playing = false;
      audio.onended = audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      this.pruneFinishedHandles();
    };
    const finish = (failed: boolean) => {
      if (!playing) return;
      stop();
      onFinish?.(failed);
    };
    audio.onended = () => finish(false);
    audio.onerror = () => finish(true);
    void audio.play().catch(() => finish(true));
    return { stop, isPlaying: () => playing };
  }

  private static getAudioContext(AudioContextCtor: typeof AudioContext): AudioContext {
    if (!this.audioContext) {
      this.audioContext = new AudioContextCtor();
    }
    if (this.audioContext.state === 'suspended') {
      void this.audioContext.resume();
    }
    return this.audioContext;
  }

  private static createTimerHandle(durationMs: number, onFinish?: PlayFinish): WebSoundHandle {
    let playing = true;
    const timer = setTimeout(() => {
      playing = false;
      onFinish?.();
      this.pruneFinishedHandles();
    }, durationMs);
    return {
      stop: () => {
        playing = false;
        clearTimeout(timer);
        this.pruneFinishedHandles();
      },
      isPlaying: () => playing,
    };
  }

  private static pruneFinishedHandles(): void {
    for (const handle of this.activeHandles) {
      if (!handle.isPlaying()) {
        this.activeHandles.delete(handle);
      }
    }
  }

  private static toBrowserUri(uri: string): string {
    return normalizePkgUri(uri);
  }
}
