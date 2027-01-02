import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ISGNContentNode, VideoControl, VideoState } from '../../common/sg-api';
import { addWebGlobals } from './sg-global-functions-web';
import { WebSGProgressBar, WebSGTrickPlayBar } from './WebSGTransportBars';
import { WebSGGroup } from './WebSGGroup';
import { WebSGVideo } from './WebSGVideo';
import { WebSGVideoSurface } from './WebSGVideoSurface';
import { WebSGPoster } from './WebSGPoster';
import { WebSGMeasuredLabel } from './WebSGMeasuredLabel';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';

function content(url = 'pkg:/videos/clock.mp4') {
  return { url, title: 'Clock' } as ISGNContentNode;
}

function filePlayer() {
  const player = new WebSGVideoSurface();
  player.readPackage = () => new Blob([new Uint8Array([1])]);
  player.mute = true;
  player.content = content();
  player.render();
  player.control = VideoControl.Play;
  const media = player.div!.querySelector('video')!;
  Object.defineProperties(media, { duration: { value: 24 }, paused: { value: false } });
  media.dispatchEvent(new Event('loadedmetadata'));
  media.dispatchEvent(new Event('playing'));
  return { player, media };
}

describe('local video transport', () => {
  beforeEach(() => {
    addWebGlobals();
    SetGlobalAA({ __hs_design_width: 1920, __hs_design_height: 1080 });
    _resetCachedDpiScale();
    vi.spyOn(document.defaultView!.HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(document.defaultView!.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(document.defaultView!.HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:clock'), revokeObjectURL: vi.fn() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('exposes the Ultra control owners and keeps their instances separate from standalone bars', () => {
    const player = new WebSGVideo();
    expect(player.children).toHaveLength(0);
    expect(player.getChildren(-1, 0).map(child => child.subtype())).toEqual(['VideoBackground', 'Group']);
    const overlay = player.getChild(1);
    expect(overlay.getChildCount()).toBe(14);
    expect(overlay.getChild(3).getChild(0)).toBe(player.retrievingBar);
    expect(overlay.getChild(6)).toBe(player.trickPlayBar);
    expect(overlay.getChild(9)).toBe(player.bufferingBar);
    expect(player.trickPlayBar.visible).toBe(false);
    const progress = new WebSGProgressBar();
    expect(progress.focusable).toBe(false);
    expect(progress.getChildCount()).toBe(4);
    progress.width = 360;
    progress.height = 12;
    progress.percentage = 25;
    const fill = progress.getChild(2) as WebSGPoster;
    expect(fill.localBoundingRect()).toMatchObject({ width: 90, height: 12 });
    progress.percentage = 150;
    expect(fill.width).toBe(360);
    progress.percentage = 0;
    expect(fill.visible).toBe(false);
    expect(player.bufferingBar.percentage).toBe(0);
  });

  it('retains the ticker, labels and hash mark identities in the OS 16 child probe', async () => {
    const bar = new WebSGTrickPlayBar();
    expect(bar.getChildCount()).toBe(12);
    const ticker = bar.getChild(3) as WebSGPoster;
    const elapsed = bar.getChild(8) as WebSGMeasuredLabel;
    const remaining = bar.getChild(9) as WebSGMeasuredLabel;
    const mark = bar.getChild(4) as WebSGPoster;
    expect([elapsed.text, remaining.text, mark.visible]).toEqual(['0:00', '0:00', false]);
    bar.hashMarkPositions = [0.25];
    expect(bar.getChildCount()).toBe(10);
    expect(bar.getChild(6)).toBe(elapsed);
    expect(mark.visible).toBe(true);
    await Promise.resolve();
    expect(mark.translation).toEqual([427, 4]);
    bar.hashMarkPositions = [0.1, 0.2, 0.3, 0.4, 0.5];
    expect(bar.getChildCount()).toBe(14);
    bar.hashMarkPositions = [];
    expect(bar.getChildCount()).toBe(12);
    expect(bar.getChild(4)).toBe(mark);
    expect(bar.getChild(6)).toBe(elapsed);
    expect(mark.visible).toBe(false);
    bar.setPositionTime(902.936, 1800);
    expect(ticker.translation[0]).toBeCloseTo(851.77, 2);
    expect([elapsed.text, remaining.text]).toEqual(['15:02', '14:57']);
    expect((bar.getChild(1) as WebSGPoster).clippingRect[2]).toBe(860);
  });

  it('pauses on Play, previews on Right and seeks on Select only with focus', () => {
    const { player, media } = filePlayer();
    media.currentTime = 5.5;
    media.dispatchEvent(new Event('timeupdate'));
    expect(player.duration).toBe(24);
    expect(player.position).toBe(5.5);
    expect(player.handleKey('play')).toBe(false);
    player.setFocus(true);
    const events: string[] = [];
    player.observeField('state', () => events.push(player.state));
    player.trickPlayBar.observeField('visible', () => events.push(String(player.trickPlayBar.visible)));
    expect(player.handleKey('play')).toBe(true);
    expect(player.handleKey('right')).toBe(true);
    expect(media.currentTime).toBe(5.5);
    expect(player.handleKey('OK')).toBe(true);
    expect(media.currentTime).toBe(7.5);
    media.dispatchEvent(new Event('seeked'));
    player.setFocus(false);
    expect(events).toEqual(['true', 'paused', 'buffering', 'playing', 'false']);
    expect(player.control).toBe('play');
    player.unmount();
  });

  it('preserves JS playlist seeking when a parent URL and playable children coexist', () => {
    const player = new WebSGVideo();
    player.content = Object.assign(content(), { children: [content('pkg:/videos/next.mp4')] });
    player.seek = 5;
    expect(player.position).toBe(5);
  });

  it('retains only the latest playback when hiding the transport triggers a replay', () => {
    const { player } = filePlayer();
    player.setFocus(true);
    player.handleKey('play');
    player.trickPlayBar.observeField('visible', () => {
      if (!player.trickPlayBar.visible) player.control = VideoControl.Replay;
    });
    player.control = VideoControl.Replay;
    expect(player.div!.querySelectorAll('video')).toHaveLength(1);
    player.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it('honors paused seeks and discards callbacks after replacement and scene close', () => {
    const scene = new WebSGGroup();
    SetGlobalAA({ scene });
    const { player, media } = filePlayer();
    player.autoplayAfterSeek = false;
    player.control = VideoControl.Pause;
    player.seek = 12;
    media.dispatchEvent(new Event('seeked'));
    expect(player.state).toBe(VideoState.Paused);
    const late = media.onended!;
    player.content = content('pkg:/videos/next.mp4');
    expect(player.state).toBe(VideoState.Stopped);
    expect(media.getAttribute('src')).toBeNull();
    expect(media.parentNode).toBeNull();
    player.control = VideoControl.Play;
    late.call(media, new Event('ended'));
    expect(player.state).toBe(VideoState.Buffering);
    WebSGVideoSurface.close(scene);
    expect(player.div).toBeUndefined();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it('allows an error observer to replace and retry without a stale finished notification', () => {
    const { player, media } = filePlayer();
    const events: string[] = [];
    player.observeField('state', () => {
      events.push(player.state);
      if (player.state === VideoState.Error) {
        player.content = content('pkg:/videos/valid.mp4');
        player.control = VideoControl.Play;
      }
    });
    media.dispatchEvent(new Event('error'));
    expect(events).toEqual(['error', 'buffering']);
    expect(player.errorCode).toBe(-3);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    const retry = player.div!.querySelector('video')!;
    Object.defineProperty(retry, 'paused', { value: false });
    retry.dispatchEvent(new Event('playing'));
    expect(player.errorCode).toBe(0);
    expect(player.state).toBe(VideoState.Playing);
    player.unmount();
  });

  it('never resolves a remote or escaping URI and emits error before finished', async () => {
    const player = new WebSGVideoSurface();
    player.readPackage = vi.fn();
    const events: string[] = [];
    player.observeField('state', () => events.push(player.state));
    player.observeField('errorCode', () => events.push(String(player.errorCode)));
    for (const url of ['https://invalid.example/live.m3u8', 'pkg://host/video.mp4', 'pkg:/../video.mp4']) {
      player.content = content(url);
      player.control = VideoControl.Play;
      await Promise.resolve();
      expect(events.splice(0)).toEqual(['buffering', '-3', 'error', 'finished']);
      expect(player.div?.querySelector('video')).toBeFalsy();
    }
    expect(player.readPackage).not.toHaveBeenCalled();
  });
});
