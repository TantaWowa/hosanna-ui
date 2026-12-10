export interface GameAudioResource {
  Trigger(volume?: number, streamIndex?: number): boolean;
  GetMaxStreams?(): number;
  GetDurationMs?(): number;
  PlayLoop?(volume?: number): boolean;
  Pause?(): boolean;
  Resume?(): boolean;
  Stop?(): void;
  // Optional live-playback probe (the web resource implements it). Used to detect a
  // "stalled" music start: browsers reject the first play() before any user gesture
  // while the wrapper still reports success.
  IsPlaying?(): boolean;
}

export interface AudioManagerOptions {
  nowMs?: () => number;
  defaultSfxDurationMs?: number;
}

export interface AudioPlaybackSnapshot {
  activeSfx: number;
  maxSfx: number;
  lastPlayedSfx?: string;
}

interface LoopedSfxEntry {
  handle: number;
  name: string;
  sound: GameAudioResource;
  volume: number;
  streamIndex: number;
  durationMs: number;
  repeatMs: number;
  elapsedMs: number;
  repeatElapsedMs: number;
}

interface ActiveSfxEntry {
  name: string;
  activeUntilMs: number;
}

export class AudioManager {
  private static readonly MIN_LOOP_REPEAT_MS = 35;
  private readonly activeSfx: ActiveSfxEntry[] = [];
  private readonly loopedSfx: LoopedSfxEntry[] = [];
  private readonly nowMs: () => number;
  private readonly defaultSfxDurationMs: number;
  private cachedMaxSfxStreams: number | undefined;
  private lastPlayedSfx?: string;
  private currentMusic?: string;
  private pausedMusic?: string;
  private currentMusicVolume = 0;
  private musicVolumeMultiplier = 1;
  private sfxVolumeMultiplier = 1;
  private nextLoopedSfxHandle = 1;
  // Once-per-key warnings for plays against unregistered resources — a registration
  // gap is otherwise completely silent and very hard to notice.
  private readonly warnedMissing: Record<string, boolean> = {};
  private backgrounded = false;
  private backgroundedMusic?: string;

  constructor(private readonly resources: Record<string, GameAudioResource>, options: AudioManagerOptions = {}) {
    this.nowMs = options.nowMs ?? (() => 0);
    this.defaultSfxDurationMs = options.defaultSfxDurationMs ?? 700;
  }

  private warnMissingResource(name: string): void {
    if (this.warnedMissing[name]) {
      return;
    }
    this.warnedMissing[name] = true;
    console.warn('[AudioManager] no audio resource registered for "' + name + '"');
  }

  setResource(name: string, resource: GameAudioResource): void {
    this.resources[name] = resource;
    this.cachedMaxSfxStreams = undefined;
  }

  getResource(name: string): GameAudioResource | undefined {
    return this.resources[name];
  }

  setMusicVolumeMultiplier(volume: number): void {
    const nextVolume = this.normalizeVolumeMultiplier(volume);
    if (nextVolume === this.musicVolumeMultiplier) {
      return;
    }
    this.musicVolumeMultiplier = nextVolume;
    this.restartCurrentMusic();
  }

  setSfxVolumeMultiplier(volume: number): void {
    this.sfxVolumeMultiplier = this.normalizeVolumeMultiplier(volume);
  }

  playSfx(name: string, volume = 1, streamIndex = 0): boolean {
    const sound = this.resources[name];
    if (!sound) {
      this.warnMissingResource(name);
      return false;
    }
    return this.triggerSfx(name, sound, volume, streamIndex, true);
  }

  playLoopedSfx(name: string, volume = 1, streamIndex = 0, durationMs = -1, repeatMs = 0): number | undefined {
    const sound = this.resources[name];
    if (!sound) {
      this.warnMissingResource(name);
      return undefined;
    }
    if (!this.triggerSfx(name, sound, volume, streamIndex, false)) {
      return undefined;
    }
    const handle = this.nextLoopedSfxHandle;
    this.nextLoopedSfxHandle++;
    this.loopedSfx.push({
      handle,
      name,
      sound,
      volume,
      streamIndex,
      durationMs,
      repeatMs: this.normalizeLoopRepeatMs(sound, repeatMs),
      elapsedMs: 0,
      repeatElapsedMs: 0,
    });
    return handle;
  }

  stopLoopedSfx(handle: number): boolean {
    for (let i = this.loopedSfx.length - 1; i >= 0; i--) {
      if (this.loopedSfx[i].handle === handle) {
        this.loopedSfx.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  clearAllLoopedSfx(): void {
    this.loopedSfx.length = 0;
  }

  clear(): void {
    this.stopMusic();
    this.clearAllLoopedSfx();
    this.activeSfx.length = 0;
    this.lastPlayedSfx = undefined;
  }

  _tick(deltaMs: number): void {
    if (this.loopedSfx.length === 0) {
      return;
    }
    for (let i = this.loopedSfx.length - 1; i >= 0; i--) {
      const loop = this.loopedSfx[i];
      if (loop.durationMs >= 0 && loop.elapsedMs >= loop.durationMs) {
        this.loopedSfx.splice(i, 1);
        continue;
      }
      loop.elapsedMs += deltaMs;
      loop.repeatElapsedMs += deltaMs;
      while (loop.repeatElapsedMs >= loop.repeatMs) {
        const triggerElapsedMs = loop.elapsedMs - (loop.repeatElapsedMs - loop.repeatMs);
        if (loop.durationMs >= 0 && triggerElapsedMs >= loop.durationMs) {
          break;
        }
        loop.repeatElapsedMs -= loop.repeatMs;
        this.triggerSfx(loop.name, loop.sound, loop.volume, loop.streamIndex, false);
      }
      if (loop.durationMs >= 0 && loop.elapsedMs >= loop.durationMs) {
        this.loopedSfx.splice(i, 1);
      }
    }
  }

  private triggerSfx(name: string, sound: GameAudioResource, volume: number, streamIndex: number, trackActive: boolean): boolean {
    const didPlay = sound.Trigger(this.applySfxVolume(volume), streamIndex) === true;
    if (didPlay) {
      this.lastPlayedSfx = name;
      if (!trackActive) {
        return true;
      }
      this.trackActiveSfx(name, sound);
    }
    return didPlay;
  }

  stopSfx(name: string): void {
    const sound = this.resources[name];
    if (sound && sound.Stop) {
      try {
        sound.Stop();
      } catch {
        return;
      }
    }
  }

  getLastPlayedSfx(): string | undefined {
    return this.lastPlayedSfx;
  }

  getSfxMaxStreams(name: string): number {
    const sound = this.resources[name];
    if (!sound || !sound.GetMaxStreams) {
      return 0;
    }
    try {
      return sound.GetMaxStreams();
    } catch {
      return 0;
    }
  }

  getPlaybackSnapshot(): AudioPlaybackSnapshot {
    this.pruneActiveSfx();
    return {
      activeSfx: this.activeSfx.length + this.loopedSfx.length,
      maxSfx: this.getMaxSfxStreams(),
      lastPlayedSfx: this.lastPlayedSfx,
    };
  }

  getActiveSfxCount(): number {
    this.pruneActiveSfx();
    return this.activeSfx.length + this.loopedSfx.length;
  }

  getMaxSfxStreams(): number {
    if (this.cachedMaxSfxStreams !== undefined) {
      return this.cachedMaxSfxStreams;
    }
    let maxStreams = 0;
    const resourceNames = Object.keys(this.resources);
    for (let i = 0; i < resourceNames.length; i++) {
      const streams = this.getSfxMaxStreams(resourceNames[i]);
      if (streams > 0) {
        maxStreams += streams;
      }
    }
    this.cachedMaxSfxStreams = maxStreams;
    return maxStreams;
  }

  playMusic(name: string, volume = 0.35): boolean {
    if (this.currentMusic === name) {
      if (this.pausedMusic === name) {
        const sound = this.resources[name];
        let didResume = false;
        if (sound && sound.Resume) {
          try {
            didResume = sound.Resume() === true;
          } catch {
            didResume = false;
          }
        }
        if (didResume) {
          this.pausedMusic = undefined;
        }
        return didResume;
      }
      // Self-heal a stalled start: on web the first play() is rejected by the autoplay
      // policy (no user gesture yet) while PlayLoop still reports success. When the
      // resource can prove it is not actually playing, fall through and start it again
      // (succeeds once the user has interacted). The probe MUST be try/catch-wrapped:
      // Roku native components crash with "Member function not found" on unknown
      // member access (web's resource implements IsPlaying; Roku's does not).
      let stalled = false;
      try {
        const current = this.resources[name];
        if (current && current.IsPlaying !== undefined) {
          stalled = current.IsPlaying() !== true;
        }
      } catch {
        stalled = false;
      }
      if (!stalled) {
        return true;
      }
      this.currentMusic = undefined;
    }
    this.stopMusic();
    const sound = this.resources[name];
    if (!sound) {
      this.warnMissingResource(name);
      return false;
    }
    let didPlay = false;
    try {
      if (sound.PlayLoop) {
        didPlay = sound.PlayLoop(this.applyMusicVolume(volume)) === true;
      } else {
        didPlay = sound.Trigger(this.applyMusicVolume(volume), 0) === true;
      }
    } catch {
      didPlay = false;
    }
    if (didPlay) {
      this.currentMusic = name;
      this.currentMusicVolume = volume;
      this.pausedMusic = undefined;
    }
    return didPlay;
  }

  pauseMusic(): boolean {
    if (!this.currentMusic) {
      return false;
    }
    const sound = this.resources[this.currentMusic];
    let didPause = false;
    if (sound && sound.Pause) {
      try {
        didPause = sound.Pause() === true;
      } catch {
        didPause = false;
      }
    }
    if (didPause) {
      this.pausedMusic = this.currentMusic;
    }
    return didPause;
  }

  stopMusic(): void {
    if (this.currentMusic) {
      const sound = this.resources[this.currentMusic];
      if (sound && sound.Stop) {
        try {
          sound.Stop();
        } catch {
          // Ignore audio shutdown errors; controller disposal must not fail navigation.
        }
      }
    }
    this.currentMusic = undefined;
    this.pausedMusic = undefined;
    this.backgroundedMusic = undefined;
    this.currentMusicVolume = 0;
  }

  getCurrentMusic(): string | undefined {
    return this.currentMusic;
  }

  getPausedMusic(): string | undefined {
    return this.pausedMusic;
  }

  /**
   * Background mode temporarily pauses game music (pause menus, app
   * backgrounding) and resumes it when foregrounded again. Music the user
   * paused themselves stays paused; only music this call paused is resumed.
   */
  setBackgrounded(backgrounded: boolean): void {
    if (this.backgrounded === backgrounded) {
      return;
    }
    this.backgrounded = backgrounded;
    if (backgrounded) {
      if (this.currentMusic !== undefined && this.pausedMusic === undefined && this.pauseMusic()) {
        this.backgroundedMusic = this.currentMusic;
      }
      return;
    }
    const music = this.backgroundedMusic;
    this.backgroundedMusic = undefined;
    if (music !== undefined && this.currentMusic === music && this.pausedMusic === music) {
      this.playMusic(music, this.currentMusicVolume);
    }
  }

  isBackgrounded(): boolean {
    return this.backgrounded;
  }

  private trackActiveSfx(name: string, sound: GameAudioResource): void {
    const nowMs = this.nowMs();
    this.pruneActiveSfx(nowMs);
    this.activeSfx.push({
      name,
      activeUntilMs: nowMs + this.getSfxDurationMs(sound),
    });
  }

  private getSfxDurationMs(sound: GameAudioResource): number {
    if (sound.GetDurationMs) {
      try {
        const durationMs = sound.GetDurationMs();
        if (durationMs > 0) {
          return durationMs;
        }
      } catch {
        return this.defaultSfxDurationMs;
      }
    }
    return this.defaultSfxDurationMs;
  }

  private normalizeLoopRepeatMs(sound: GameAudioResource, repeatMs: number): number {
    const requestedRepeatMs = repeatMs > 0 ? repeatMs : this.getSfxDurationMs(sound);
    return Math.max(AudioManager.MIN_LOOP_REPEAT_MS, requestedRepeatMs);
  }

  private restartCurrentMusic(): void {
    if (!this.currentMusic || this.pausedMusic) {
      return;
    }
    const musicName = this.currentMusic;
    const musicVolume = this.currentMusicVolume;
    const sound = this.resources[musicName];
    if (sound && sound.Stop) {
      try {
        sound.Stop();
      } catch {
        return;
      }
    }
    this.currentMusic = undefined;
    this.pausedMusic = undefined;
    this.playMusic(musicName, musicVolume);
  }

  private applyMusicVolume(volume: number): number {
    return this.normalizeVolumeMultiplier(volume) * this.musicVolumeMultiplier;
  }

  private applySfxVolume(volume: number): number {
    return this.normalizeVolumeMultiplier(volume) * this.sfxVolumeMultiplier;
  }

  private normalizeVolumeMultiplier(volume: number): number {
    if (!Number.isFinite(volume)) {
      return 0;
    }
    return Math.max(0, Math.min(1, volume));
  }

  private pruneActiveSfx(nowMs = this.nowMs()): void {
    for (let i = this.activeSfx.length - 1; i >= 0; i--) {
      if (this.activeSfx[i].activeUntilMs <= nowMs) {
        this.activeSfx.splice(i, 1);
      }
    }
  }
}
