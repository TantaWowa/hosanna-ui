import { describe, expect, it, vi } from 'vitest';
import { AudioManager } from './AudioManager';

describe('AudioManager', () => {
  it('delegates sound effects to roAudioResource', () => {
    const ok = { Trigger: vi.fn().mockReturnValue(true), Stop: vi.fn() };
    const bank = new AudioManager({ ok });

    expect(bank.playSfx('ok', 0.75)).toBe(true);
    bank.stopSfx('ok');

    expect(ok.Trigger).toHaveBeenCalledWith(0.75, 0);
    expect(ok.Stop).toHaveBeenCalledTimes(1);
    expect(bank.getLastPlayedSfx()).toBe('ok');
  });

  it('applies volume multipliers to sound effects, looped effects, and music', () => {
    const ok = { Trigger: vi.fn().mockReturnValue(true) };
    const fan = { Trigger: vi.fn().mockReturnValue(true), GetDurationMs: vi.fn(() => 100) };
    const music = { Trigger: vi.fn(), PlayLoop: vi.fn().mockReturnValue(true), Stop: vi.fn() };
    const bank = new AudioManager({ ok, fan, music });

    bank.setSfxVolumeMultiplier(0.5);
    bank.setMusicVolumeMultiplier(0.25);

    expect(bank.playSfx('ok', 0.8, 1)).toBe(true);
    expect(bank.playLoopedSfx('fan', 0.6, 0, -1, 100)).toBe(1);
    expect(bank.playMusic('music', 0.4)).toBe(true);

    expect(ok.Trigger).toHaveBeenCalledWith(0.4, 1);
    expect(fan.Trigger).toHaveBeenCalledWith(0.3, 0);
    expect(music.PlayLoop).toHaveBeenCalledWith(0.1);
  });

  it('restarts active music with the current requested volume when the music multiplier changes', () => {
    const music = { Trigger: vi.fn(), PlayLoop: vi.fn().mockReturnValue(true), Stop: vi.fn() };
    const bank = new AudioManager({ music });

    expect(bank.playMusic('music', 0.4)).toBe(true);
    bank.setMusicVolumeMultiplier(0.5);

    expect(music.Stop).toHaveBeenCalledTimes(1);
    expect(music.PlayLoop).toHaveBeenNthCalledWith(1, 0.4);
    expect(music.PlayLoop).toHaveBeenNthCalledWith(2, 0.2);
    expect(bank.getCurrentMusic()).toBe('music');
  });

  it('ignores missing sound effects without touching playback state', () => {
    const bank = new AudioManager({});

    expect(bank.playSfx('missing', 0.75)).toBe(false);
    bank.stopSfx('missing');

    expect(bank.getLastPlayedSfx()).toBeUndefined();
  });

  it('registers bundle audio resources after construction', () => {
    const jump = { Trigger: vi.fn().mockReturnValue(true), GetMaxStreams: vi.fn(() => 4) };
    const bank = new AudioManager({});

    bank.setResource('game.jump', jump);

    expect(bank.playSfx('game.jump', 0.5, 1)).toBe(true);
    expect(bank.getSfxMaxStreams('game.jump')).toBe(4);
    expect(bank.getSfxMaxStreams('missing')).toBe(0);
    expect(jump.Trigger).toHaveBeenCalledWith(0.5, 1);
  });

  it('tracks active sound effect count from successful triggers', () => {
    let nowMs = 100;
    const hit = {
      Trigger: vi.fn().mockReturnValue(true),
      GetMaxStreams: vi.fn(() => 2),
      GetDurationMs: vi.fn(() => 120),
    };
    const explode = {
      Trigger: vi.fn().mockReturnValue(true),
      GetMaxStreams: vi.fn(() => 4),
      GetDurationMs: vi.fn(() => 300),
    };
    const bank = new AudioManager({ hit, explode }, { nowMs: () => nowMs });

    bank.playSfx('hit');
    bank.playSfx('explode');

    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 2, maxSfx: 6, lastPlayedSfx: 'explode' });

    nowMs = 250;
    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 1, maxSfx: 6, lastPlayedSfx: 'explode' });

    nowMs = 450;
    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 0, maxSfx: 6, lastPlayedSfx: 'explode' });
  });

  it('caches max sound effect stream totals until resources change', () => {
    const hit = { Trigger: vi.fn().mockReturnValue(true), GetMaxStreams: vi.fn(() => 2) };
    const explode = { Trigger: vi.fn().mockReturnValue(true), GetMaxStreams: vi.fn(() => 4) };
    const bank = new AudioManager({ hit, explode });

    expect(bank.getPlaybackSnapshot().maxSfx).toBe(6);
    expect(bank.getPlaybackSnapshot().maxSfx).toBe(6);
    expect(hit.GetMaxStreams).toHaveBeenCalledTimes(1);
    expect(explode.GetMaxStreams).toHaveBeenCalledTimes(1);

    const laser = { Trigger: vi.fn().mockReturnValue(true), GetMaxStreams: vi.fn(() => 3) };
    bank.setResource('laser', laser);

    expect(bank.getPlaybackSnapshot().maxSfx).toBe(9);
    expect(hit.GetMaxStreams).toHaveBeenCalledTimes(2);
    expect(explode.GetMaxStreams).toHaveBeenCalledTimes(2);
    expect(laser.GetMaxStreams).toHaveBeenCalledTimes(1);
  });

  it('treats invalid Roku audio return values as playback failures without crashing', () => {
    const menuFocus = { Trigger: vi.fn().mockReturnValue(undefined as unknown as boolean) };
    const music = {
      PlayLoop: vi.fn().mockReturnValue(undefined as unknown as boolean),
      Pause: vi.fn().mockReturnValue(undefined as unknown as boolean),
      Resume: vi.fn().mockReturnValue(undefined as unknown as boolean),
      Stop: vi.fn(),
      Trigger: vi.fn(),
    };
    const bank = new AudioManager({ menuFocus, music });

    expect(bank.playSfx('menuFocus', 0.35, 1)).toBe(false);
    expect(bank.playMusic('music', 0.2)).toBe(false);
    expect(bank.pauseMusic()).toBe(false);

    expect(bank.getLastPlayedSfx()).toBeUndefined();
    expect(bank.getCurrentMusic()).toBeUndefined();
  });

  it('keeps defensive handling on non-hot music and stop operations', () => {
    const music = {
      PlayLoop: vi.fn(() => { throw new Error('play failed'); }),
      Pause: vi.fn(() => { throw new Error('pause failed'); }),
      Resume: vi.fn(() => { throw new Error('resume failed'); }),
      Stop: vi.fn(() => { throw new Error('stop failed'); }),
      Trigger: vi.fn(),
    };
    const bank = new AudioManager({ music });

    expect(bank.playMusic('music', 0.2)).toBe(false);
    expect(bank.pauseMusic()).toBe(false);
    bank.stopSfx('music');
    bank.stopMusic();

    expect(bank.getLastPlayedSfx()).toBeUndefined();
    expect(bank.getCurrentMusic()).toBeUndefined();
  });

  it('loops one music track at a time', () => {
    const first = { PlayLoop: vi.fn().mockReturnValue(true), Stop: vi.fn(), Trigger: vi.fn() };
    const second = { PlayLoop: vi.fn().mockReturnValue(true), Stop: vi.fn(), Trigger: vi.fn() };
    const bank = new AudioManager({ first, second });

    expect(bank.playMusic('first', 0.2)).toBe(true);
    expect(bank.playMusic('first', 0.8)).toBe(true);
    expect(bank.playMusic('second', 0.4)).toBe(true);
    bank.stopMusic();

    expect(first.PlayLoop).toHaveBeenCalledWith(0.2);
    expect(first.PlayLoop).toHaveBeenCalledTimes(1);
    expect(first.Stop).toHaveBeenCalledTimes(1);
    expect(second.PlayLoop).toHaveBeenCalledWith(0.4);
    expect(second.Stop).toHaveBeenCalledTimes(1);
    expect(bank.getCurrentMusic()).toBeUndefined();
  });

  it('pauses and resumes the current music track', () => {
    const music = {
      PlayLoop: vi.fn().mockReturnValue(true),
      Pause: vi.fn().mockReturnValue(true),
      Resume: vi.fn().mockReturnValue(true),
      Stop: vi.fn(),
      Trigger: vi.fn(),
    };
    const bank = new AudioManager({ music });

    expect(bank.playMusic('music', 0.2)).toBe(true);
    expect(bank.pauseMusic()).toBe(true);
    expect(bank.getPausedMusic()).toBe('music');
    expect(bank.playMusic('music', 0.2)).toBe(true);

    expect(music.PlayLoop).toHaveBeenCalledTimes(1);
    expect(music.Pause).toHaveBeenCalledTimes(1);
    expect(music.Resume).toHaveBeenCalledTimes(1);
    expect(bank.getPausedMusic()).toBeUndefined();
  });

  it('plays looped sound effects immediately and repeats them from _tick until duration expires', () => {
    const engine = {
      Trigger: vi.fn().mockReturnValue(true),
      GetMaxStreams: vi.fn(() => 2),
      GetDurationMs: vi.fn(() => 120),
    };
    const bank = new AudioManager({ engine });

    const handle = bank.playLoopedSfx('engine', 0.4, 1, 1000, 250);

    expect(handle).toBe(1);
    expect(engine.Trigger).toHaveBeenCalledTimes(1);
    expect(engine.Trigger).toHaveBeenLastCalledWith(0.4, 1);

    bank._tick(249);
    expect(engine.Trigger).toHaveBeenCalledTimes(1);

    bank._tick(1);
    expect(engine.Trigger).toHaveBeenCalledTimes(2);

    bank._tick(500);
    expect(engine.Trigger).toHaveBeenCalledTimes(4);

    bank._tick(250);
    expect(engine.Trigger).toHaveBeenCalledTimes(4);
    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 0, maxSfx: 2, lastPlayedSfx: 'engine' });
  });

  it('keeps infinite looped sound effects active until stopped by handle', () => {
    const hum = {
      Trigger: vi.fn().mockReturnValue(true),
      GetMaxStreams: vi.fn(() => 1),
      GetDurationMs: vi.fn(() => 100),
    };
    const bank = new AudioManager({ hum });

    const handle = bank.playLoopedSfx('hum', 0.25, 0, -1, 100);

    expect(handle).toBe(1);
    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 1, maxSfx: 1, lastPlayedSfx: 'hum' });
    bank._tick(300);
    expect(hum.Trigger).toHaveBeenCalledTimes(4);

    expect(bank.stopLoopedSfx(handle!)).toBe(true);
    expect(bank.stopLoopedSfx(handle!)).toBe(false);
    bank._tick(300);
    expect(hum.Trigger).toHaveBeenCalledTimes(4);
    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 0, maxSfx: 1, lastPlayedSfx: 'hum' });
  });

  it('counts looped sound effects as active alongside one-shot sound effects', () => {
    let nowMs = 0;
    const ping = {
      Trigger: vi.fn().mockReturnValue(true),
      GetMaxStreams: vi.fn(() => 2),
      GetDurationMs: vi.fn(() => 100),
    };
    const bank = new AudioManager({ ping }, { nowMs: () => nowMs });

    bank.playSfx('ping');
    bank.playLoopedSfx('ping', 0.5, 1, 500, 200);

    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 2, maxSfx: 2, lastPlayedSfx: 'ping' });
    nowMs = 150;
    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 1, maxSfx: 2, lastPlayedSfx: 'ping' });
    bank._tick(500);
    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 0, maxSfx: 2, lastPlayedSfx: 'ping' });
  });

  it('clears looped sound effects separately from music and clears all playback state on reset', () => {
    const fan = { Trigger: vi.fn().mockReturnValue(true), GetMaxStreams: vi.fn(() => 1), Stop: vi.fn() };
    const music = { Trigger: vi.fn(), PlayLoop: vi.fn().mockReturnValue(true), Stop: vi.fn() };
    const bank = new AudioManager({ fan, music });

    bank.playLoopedSfx('fan', 0.3, 0, -1, 100);
    bank.playMusic('music', 0.2);
    bank.clearAllLoopedSfx();
    bank._tick(500);

    expect(fan.Trigger).toHaveBeenCalledTimes(1);
    expect(music.Stop).not.toHaveBeenCalled();
    expect(bank.getCurrentMusic()).toBe('music');

    bank.playLoopedSfx('fan', 0.3, 0, -1, 100);
    bank.clear();

    expect(music.Stop).toHaveBeenCalledTimes(1);
    expect(bank.getCurrentMusic()).toBeUndefined();
    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 0, maxSfx: 1, lastPlayedSfx: undefined });
  });

  it('does not create a loop handle when the first looped sound effect trigger fails', () => {
    const broken = { Trigger: vi.fn().mockReturnValue(false), GetMaxStreams: vi.fn(() => 1) };
    const bank = new AudioManager({ broken });

    expect(bank.playLoopedSfx('broken', 0.5, 0, -1, 100)).toBeUndefined();
    expect(bank.playLoopedSfx('missing', 0.5, 0, -1, 100)).toBeUndefined();
    bank._tick(500);

    expect(broken.Trigger).toHaveBeenCalledTimes(1);
    expect(bank.getPlaybackSnapshot()).toEqual({ activeSfx: 0, maxSfx: 1, lastPlayedSfx: undefined });
  });

  it('background mode pauses playing music and resumes it on foreground', () => {
    const music = { Trigger: vi.fn(), PlayLoop: vi.fn().mockReturnValue(true), Pause: vi.fn().mockReturnValue(true), Resume: vi.fn().mockReturnValue(true), Stop: vi.fn() };
    const bank = new AudioManager({ music });
    bank.playMusic('music', 0.4);

    bank.setBackgrounded(true);

    expect(bank.isBackgrounded()).toBe(true);
    expect(music.Pause).toHaveBeenCalledTimes(1);
    expect(bank.getPausedMusic()).toBe('music');

    bank.setBackgrounded(false);

    expect(bank.isBackgrounded()).toBe(false);
    expect(music.Resume).toHaveBeenCalledTimes(1);
    expect(bank.getPausedMusic()).toBeUndefined();
    expect(bank.getCurrentMusic()).toBe('music');
  });

  it('background mode leaves user-paused music paused on foreground', () => {
    const music = { Trigger: vi.fn(), PlayLoop: vi.fn().mockReturnValue(true), Pause: vi.fn().mockReturnValue(true), Resume: vi.fn().mockReturnValue(true), Stop: vi.fn() };
    const bank = new AudioManager({ music });
    bank.playMusic('music', 0.4);
    bank.pauseMusic();

    bank.setBackgrounded(true);
    bank.setBackgrounded(false);

    expect(music.Resume).not.toHaveBeenCalled();
    expect(bank.getPausedMusic()).toBe('music');
  });

  it('background mode is idempotent and survives music stopped while backgrounded', () => {
    const music = { Trigger: vi.fn(), PlayLoop: vi.fn().mockReturnValue(true), Pause: vi.fn().mockReturnValue(true), Resume: vi.fn().mockReturnValue(true), Stop: vi.fn() };
    const bank = new AudioManager({ music });
    bank.playMusic('music', 0.4);

    bank.setBackgrounded(true);
    bank.setBackgrounded(true);
    expect(music.Pause).toHaveBeenCalledTimes(1);

    bank.stopMusic();
    bank.setBackgrounded(false);

    expect(music.Resume).not.toHaveBeenCalled();
    expect(bank.getCurrentMusic()).toBeUndefined();
  });
});
