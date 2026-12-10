/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../../hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { BaseVideoRigView } from './BaseVideoRig';
import { VideoControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '../../../hosanna-ui/lib/test-utils';
import { ViewManager } from '../../../hosanna-ui/lib/ViewManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';

function makeVideoComponent(): any {
  return {
    control: VideoControl.Play,
    visible: true,
    getParent: vi.fn(),
    unobserveFieldScoped: vi.fn(),
  };
}

describe('BaseVideoRigView.onWillReuse', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' },
        },
        developerUtils: { getFlag: vi.fn() },
        viewManager: new ViewManager(),
        instancePool: { get: vi.fn(), release: vi.fn(), getClassDefaults: vi.fn(() => ({})) },
        notificationCenter: { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return { setFocus: vi.fn(), focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) } };
          }
          if (key === 'notificationCenter') {
            return { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() };
          }
          return undefined;
        }),
      },
    });
    (global as any).CreateObject = vi.fn().mockReturnValue({});
  });

  afterAll(() => vi.unstubAllGlobals());

  let rig: BaseVideoRigView;

  beforeEach(() => {
    rig = new BaseVideoRigView() as any;
    (rig as any)._cacheKey = 'BaseVideoRig';
  });

  it('stops the video component and nulls both SG refs when a session was active', () => {
    const videoComponent = makeVideoComponent();
    const videoContent: any = { url: 'https://example.com/video.m3u8' };
    (rig as any).videoComponent = videoComponent;
    (rig as any).videoContent = videoContent;

    rig.onWillReuse();

    expect(videoComponent.control).toBe(VideoControl.Stop);
    expect((rig as any).videoComponent).toBeUndefined();
    expect((rig as any).videoContent).toBeUndefined();
  });

  it('is a safe no-op when there was no active session', () => {
    expect((rig as any).videoComponent).toBeUndefined();
    expect((rig as any).videoContent).toBeUndefined();

    expect(() => rig.onWillReuse()).not.toThrow();

    expect((rig as any).videoComponent).toBeUndefined();
    expect((rig as any).videoContent).toBeUndefined();
  });

  it('invokes super.onWillReuse() so framework internals get reset', () => {
    // BaseView.onWillReuse resets pendingState and clears subViews. We assert a
    // couple of observable framework side-effects rather than coupling to a specific
    // private field — enough to confirm super ran.
    (rig as any).subViews = [{ id: 'stale' }];
    (rig as any).isDirty = true;

    rig.onWillReuse();

    expect((rig as any).subViews).toEqual([]);
    expect((rig as any).isDirty).toBe(false);
  });

  it('regression: pool release → onWillReuse cycle leaves the rig clean for the next session', () => {
    // Session 1
    const firstComponent = makeVideoComponent();
    (rig as any).videoComponent = firstComponent;
    (rig as any).videoContent = { url: 'first' };

    // Simulate what InstancePool does when popping: calls onWillReuse on the cached instance
    rig.onWillReuse();

    // Session 2: caller assigns new SG refs via createRenderer equivalent
    const secondComponent = makeVideoComponent();
    (rig as any).videoComponent = secondComponent;
    (rig as any).videoContent = { url: 'second' };

    // Session 2 teardown
    rig.onWillReuse();

    expect(firstComponent.control).toBe(VideoControl.Stop);
    expect(secondComponent.control).toBe(VideoControl.Stop);
    expect((rig as any).videoComponent).toBeUndefined();
    expect((rig as any).videoContent).toBeUndefined();
  });

  function attachVideo() {
    const video = makeVideoComponent();
    const children = [video];
    const group = {
      unmount: vi.fn(),
      removeChild: vi.fn((child: any) => {
        children.splice(children.indexOf(child), 1);
        video.getParent.mockReturnValue(undefined);
        return true;
      }),
    };
    video.getParent.mockReturnValue(group);
    video.content = { url: 'https://example.com/video.mpd' };
    (rig as any).videoComponent = video;
    (rig as any).videoContent = video.content;
    (rig as any)._renderer = group;
    const release = vi.fn(() => {
      // The native parent must be clean before another view can reserve it.
      expect(children).toEqual([]);
    });
    (rig as any).nodePool = { release };
    return { video, group, children, release };
  }

  it('detaches the native Video before its renderer is returned to the pool without Back', () => {
    const { video, group, release } = attachVideo();

    rig.onUnmount();

    expect(release).toHaveBeenCalledWith(group);
    expect(video.control).toBe(VideoControl.Stop);
    expect(video.visible).toBe(false);
    expect(video.content).toBeUndefined();
    expect(video.unobserveFieldScoped.mock.calls).toEqual([['state'], ['errorCode'], ['errorInfo']]);
    expect((rig as any).videoComponent).toBeUndefined();
  });

  it('detaches on Back even when navigation releases the renderer synchronously', () => {
    const { group, release } = attachVideo();
    vi.spyOn(rig, 'dismiss').mockImplementation(() => rig.onUnmount());

    rig.onInputEvent({ key: Key.Back, isKeyPress: true } as any);

    expect(release).toHaveBeenCalledWith(group);
    expect(group.removeChild).toHaveBeenCalledTimes(1);
    expect((rig as any).videoComponent).toBeUndefined();
  });

  it('detaches stale native children on reuse and tolerates repeated cleanup', () => {
    const { group, children } = attachVideo();

    rig.onWillReuse();
    rig.onWillReuse();

    expect(children).toEqual([]);
    expect(group.removeChild).toHaveBeenCalledTimes(1);
  });
});
