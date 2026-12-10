/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Expression, Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { MediaType, VideoCaptionMode, VideoControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { CaptionRenderAreaRigView } from './CaptionRenderAreaRig';

function flatten(structs: any[]): any[] {
  return structs.flatMap((struct) => [struct, ...flatten(struct._children ?? [])]);
}

function findView(rig: CaptionRenderAreaRigView, id: string): any {
  const struct = flatten((rig as any).getViews()).find((view) => view.state?.id === id);
  expect(struct, `Missing rig view ${id}`).toBeDefined();
  return struct;
}

describe('CaptionRenderAreaRig', () => {
  let instancePool: InstancePool;

  beforeEach(() => {
    vi.stubGlobal('CreateObject', vi.fn(() => ({})));
    instancePool = new InstancePool();
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          expression: Expression.TV,
          resolutionInfo: { width: 1920, height: 1080 },
        },
        developerUtils: { getFlag: vi.fn() },
        instancePool,
        notificationCenter: {
          subscribe: vi.fn(),
          unsubscribe: vi.fn(),
          dispatch: vi.fn(),
        },
        focusManager: {
          setFocus: vi.fn(),
          focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function createRig(): CaptionRenderAreaRigView {
    return instancePool.get('CaptionRenderAreaRigView', CaptionRenderAreaRigView);
  }

  it('starts the captioned dialogue through the public VideoPlayer with one focused control', () => {
    const rig = createRig();
    rig.onAppear();
    const video = findView(rig, 'captionAreaVideo');

    expect(video.__viewClassName).toBe('VideoPlayerView');
    expect(video.state).toMatchObject({
      width: 1920,
      height: 1080,
      mute: true,
      globalCaptionMode: VideoCaptionMode.On,
      canReceiveFocus: false,
      captionRenderArea: {
        mode: 'override', x: 192, y: 640, width: 1536, height: 220,
        overridePlacement: true, scaleFonts: 'off', keepSafeMargins: false,
      },
      content: {
        url: 'https://storage.googleapis.com/shaka-demo-assets/sintel-mp4-only/dash.mpd',
        streamFormat: MediaType.DASH,
        playStart: 105,
      },
    });
    expect(video.state.videoPlayerState).toBe(rig.videoPlayerState);
    expect(rig.videoPlayerState.control).toBe(VideoControl.Play);
    expect(findView(rig, 'captionAreaStatus').state.text).toBe('Caption position: lower');
    const buttons = flatten((rig as any).getViews()).filter((view) => view.__viewClassName === 'ButtonView');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].state).toMatchObject({ id: 'captionAreaCycle', isInitialFocus: true });
  });

  it('cycles lower, upper, and explicit default placement without replacing the content', () => {
    const rig = createRig();
    rig.onAppear();
    const content = findView(rig, 'captionAreaVideo').state.content;

    for (const [position, expectedY] of [['upper', 240], ['default', undefined], ['lower', 640]] as const) {
      findView(rig, 'captionAreaCycle').state.onClick();
      const video = findView(rig, 'captionAreaVideo');

      expect(video.state.content).toBe(content);
      expect(findView(rig, 'captionAreaStatus').state.text).toBe(`Caption position: ${position}`);
      if (expectedY === undefined) {
        expect(video.state).toHaveProperty('captionRenderArea', undefined);
      } else {
        expect(video.state.captionRenderArea).toMatchObject({ mode: 'override', y: expectedY });
      }
    }
  });

  it.each(['en', 'eng'])('selects the returned English track name for language %s', (language) => {
    const rig = createRig();
    rig.onAppear();
    const video = findView(rig, 'captionAreaVideo');
    const track = {
      Description: 'Subtitles',
      HasAccessibilityDescription: false,
      HasAccessibilityCaption: false,
      HasAccessibilitySign: false,
    };

    video.state.onAvailableSubtitleTracksChange([
      { ...track, Language: 'spa', TrackName: 'dash/text/10' },
      { ...track, Language: language, TrackName: 'dash/text/23' },
    ]);

    expect(rig.videoPlayerState.subtitleTrack).toBe('dash/text/23');
  });

  it('commits Replay to the dialogue and resumes without changing caption placement', () => {
    const rig = createRig();
    rig.onAppear();
    rig.videoPlayerState.duration = 900;
    rig.videoPlayerState.position = 160;
    findView(rig, 'captionAreaCycle').state.onClick();
    const event = { key: Key.Replay, isKeyPress: true, preventDefault: false } as HsInputEvent;

    rig.onInputEvent(event);

    expect(event.preventDefault).toBe(true);
    expect(rig.videoPlayerState.seek).toBe(105);
    expect(rig.videoPlayerState.control).toBe(VideoControl.Resume);
    expect(rig.videoPlayerState.isSeeking).toBe(false);
    expect(findView(rig, 'captionAreaVideo').state.captionRenderArea.y).toBe(240);
  });

  it('does not seek before the timeline is ready or on Replay key release', () => {
    const rig = createRig();
    rig.onAppear();
    rig.onInputEvent({ key: Key.Replay, isKeyPress: true } as HsInputEvent);
    expect(rig.videoPlayerState.seek).toBeUndefined();
    expect(rig.videoPlayerState.control).toBe(VideoControl.Play);

    rig.videoPlayerState.duration = 900;
    rig.onInputEvent({ key: Key.Replay, isKeyPress: false } as HsInputEvent);
    expect(rig.videoPlayerState.seek).toBeUndefined();
    expect(rig.videoPlayerState.control).toBe(VideoControl.Play);
  });

  it('stops when hidden and returns pooled sessions to the lower position with clean playback state', () => {
    const rig = createRig();
    rig.onAppear();
    const playerState = rig.videoPlayerState;
    playerState.duration = 900;
    playerState.position = 160;
    playerState.subtitleTrack = 'dash/text/23';
    findView(rig, 'captionAreaCycle').state.onClick();

    rig.onDisappear();
    expect(playerState.control).toBe(VideoControl.Stop);
    expect(findView(rig, 'captionAreaVideo').state.content).toBeUndefined();

    instancePool.release(rig);
    const reused = createRig();
    expect(reused).toBe(rig);
    expect(reused.isDirty).toBe(false);
    expect(reused.videoPlayerState).toBe(playerState);
    expect(playerState).toMatchObject({ control: VideoControl.None, position: 0, duration: 0, subtitleTrack: '' });
    expect(findView(reused, 'captionAreaVideo').state.content).toBeUndefined();
    expect(findView(reused, 'captionAreaVideo').state.captionRenderArea.y).toBe(640);
    expect(findView(reused, 'captionAreaStatus').state.text).toBe('Caption position: lower');
  });
});
