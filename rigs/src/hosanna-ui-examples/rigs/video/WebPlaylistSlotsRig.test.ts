/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { VideoControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';

vi.mock('@hs-generated/hosanna-ui-examples/rigs/video/WebPlaylistSlotsRig-generated-struct', () => ({
  WebPlaylistSlotsRigViewStruct: {},
  WebPlaylistSlotsRig: vi.fn(),
}));

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../../hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { WebPlaylistSlotsRigView, createWebPlaylistSlotsUrls } from './WebPlaylistSlotsRig';

function createMockSgNode(type: string): any {
  const node: any = {
    type,
    children: [],
    controlWrites: [],
    appendChild(child: any) {
      this.children.push(child);
      return true;
    },
    render: vi.fn(),
    observeFieldScoped: vi.fn(),
    unobserveFieldScoped: vi.fn(),
  };
  Object.defineProperty(node, 'control', {
    configurable: true,
    get() {
      return this._control;
    },
    set(value) {
      this._control = value;
      this.controlWrites.push(value);
    },
  });
  return node;
}

function flattenStructs(structs: any[]): any[] {
  const flattened: any[] = [];
  for (const struct of structs) {
    flattened.push(struct);
    if (struct._children) {
      flattened.push(...flattenStructs(struct._children));
    }
  }
  return flattened;
}

describe('WebPlaylistSlotsRig', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' },
        },
        developerUtils: { getFlag: vi.fn() },
        instancePool: { get: vi.fn((_key: string, ctor: new () => unknown) => new ctor()), release: vi.fn(), getClassDefaults: vi.fn(() => ({})) },
        notificationCenter: { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'instancePool') {
            return { get: vi.fn((_poolKey: string, ctor: new () => unknown) => new ctor()), release: vi.fn(), getClassDefaults: vi.fn(() => ({})) };
          }
          if (key === 'notificationCenter') {
            return { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() };
          }
          if (key === 'focusManager') {
            return { setFocus: vi.fn(), focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) } };
          }
          return undefined;
        }),
      },
    });
    (globalThis as any).hs_native_roku = vi.fn();
    (globalThis as any).hs_equal = vi.fn((a: unknown, b: unknown) => a === b);
    (globalThis as any).CreateObject = vi.fn((_family: string, type: string) => createMockSgNode(type));
  });

  it('builds Cloudflare HLS URLs for folders a through t', () => {
    const urls = createWebPlaylistSlotsUrls();

    expect(urls).toHaveLength(20);
    expect(urls[0]).toBe('https://media.example.com/playlist-slots/ts/a/index.m3u8');
    expect(urls[19]).toBe('https://media.example.com/playlist-slots/ts/t/index.m3u8');
  });

  it('constructs one playlist ContentNode with child content nodes', () => {
    const rig = new WebPlaylistSlotsRigView() as any;

    rig.createRenderer();

    expect(rig.videoContent.children).toHaveLength(20);
    expect(rig.videoContent.children[0].url).toBe('https://media.example.com/playlist-slots/ts/a/index.m3u8');
    expect(rig.videoContent.children[0].streamFormat).toBe('hls');
    expect(rig.videoContent.children[0].live).toBe(false);
    expect(rig.videoComponent.contentIsPlaylist).toBe(true);
    expect(rig.videoComponent.contentIndex).toBeUndefined();
    expect(rig.videoComponent.loop).toBe(true);
    expect(rig.videoComponent.notificationInterval).toBe(0.1);
    expect(rig.videoComponent.nextContentIndex).toBe(0);
    expect(rig.videoComponent.controlWrites).toEqual([VideoControl.Prebuffer, VideoControl.Play]);
  });

  it('sets nextContentIndex then a single skipcontent write for remote navigation', () => {
    const rig = new WebPlaylistSlotsRigView() as any;
    rig.createRenderer();
    rig.videoComponent.contentIndex = 0;
    rig.videoComponent.controlWrites = [];

    rig.onInputEvent({ key: Key.FastForward, isKeyPress: true } as any);

    expect(rig.videoComponent.nextContentIndex).toBe(1);
    expect(rig.videoComponent.control).toBe(VideoControl.SkipContent);
    expect(rig.videoComponent.controlWrites).toEqual([VideoControl.SkipContent]);
  });

  it('updates last action for remote navigation', () => {
    const rig = new WebPlaylistSlotsRigView() as any;
    rig.createRenderer();
    rig.videoComponent.contentIndex = 0;

    rig.onInputEvent({ key: Key.Right, isKeyPress: true } as any);

    expect(rig.lastActionLabel.text).toContain('Last action: Key Right');
    expect(rig.lastActionLabel.text).toContain('next');
  });

  it('toggles play and pause from the play key', () => {
    const rig = new WebPlaylistSlotsRigView() as any;
    rig.createRenderer();
    rig.videoComponent.state = 'paused';
    rig.videoComponent.controlWrites = [];

    rig.onInputEvent({ key: Key.Play, isKeyPress: true } as any);
    expect(rig.videoComponent.control).toBe(VideoControl.Resume);

    rig.videoComponent.state = 'playing';
    rig.onInputEvent({ key: Key.Play, isKeyPress: true } as any);
    expect(rig.videoComponent.control).toBe(VideoControl.Pause);
    expect(rig.videoComponent.controlWrites).toEqual([VideoControl.Resume, VideoControl.Pause]);
  });

  it('creates diagnostic action buttons', () => {
    const rig = new WebPlaylistSlotsRigView() as any;

    const actionButtons = flattenStructs(rig.getViews()).filter((struct) => struct.state?.id?.startsWith('webPlaylist'));

    expect(actionButtons.map((struct) => struct.state.text)).toEqual(['Previous', 'Play/Pause', 'Next']);
  });

  it('runs next from diagnostic button click and updates last action', () => {
    const rig = new WebPlaylistSlotsRigView() as any;
    rig.createRenderer();
    rig.videoComponent.contentIndex = 0;
    rig.videoComponent.controlWrites = [];
    const nextButton = flattenStructs(rig.getViews()).find((struct) => struct.state?.id === 'webPlaylistNextButton');

    nextButton.state.onClick();

    expect(rig.videoComponent.nextContentIndex).toBe(1);
    expect(rig.videoComponent.control).toBe(VideoControl.SkipContent);
    expect(rig.videoComponent.controlWrites).toEqual([VideoControl.SkipContent]);
    expect(rig.lastActionLabel.text).toContain('Last action: Button Next');
  });

  it('shows the current playlist item title and URL', () => {
    const rig = new WebPlaylistSlotsRigView() as any;
    rig.createRenderer();
    rig.videoComponent.contentIndex = 2;
    rig.videoComponent.state = 'playing';
    rig.videoComponent.position = 12.3;

    rig.updateStatus();

    expect(rig.statusLabel.text).toContain('Playlist  index=2');
    expect(rig.statusLabel.text).toContain('title=Cloudflare c');
    expect(rig.bufferLabel.text).toContain('https://media.example.com/playlist-slots/ts/c/index.m3u8');
  });

  it('observes SG video diagnostics for duration, errors, and stream segments', () => {
    const rig = new WebPlaylistSlotsRigView() as any;
    rig.createRenderer();

    expect(rig.videoComponent.observeFieldScoped).toHaveBeenCalledWith('duration', expect.any(Function));
    expect(rig.videoComponent.observeFieldScoped).toHaveBeenCalledWith('errorInfo', expect.any(Function));
    expect(rig.videoComponent.observeFieldScoped).toHaveBeenCalledWith('bufferingStatus', expect.any(Function));
    expect(rig.videoComponent.observeFieldScoped).toHaveBeenCalledWith('streamingSegment', expect.any(Function));
    expect(rig.videoComponent.observeFieldScoped).toHaveBeenCalledWith('downloadedSegment', expect.any(Function));
  });

  it('displays observed stream and error diagnostics', () => {
    const rig = new WebPlaylistSlotsRigView() as any;
    rig.createRenderer();
    const observer = (field: string) => rig.videoComponent.observeFieldScoped.mock.calls.find((call: any[]) => call[0] === field)?.[1];

    observer('duration')({ getData: () => 42 });
    observer('bufferingStatus')({ getData: () => ({ bufferedAhead: 8, prebufferDone: true }) });
    observer('downloadedSegment')({ getData: () => ({ sequence: 3 }) });
    observer('streamingSegment')({ getData: () => ({ sequence: 2 }) });
    observer('errorInfo')({ getData: () => ({ ignored: 1, clipId: 0 }) });

    expect(rig.statusLabel.text).toContain('duration=42.0s');
    expect(rig.bufferLabel.text).toContain('bufferedAhead=8');
    expect(rig.streamLabel.text).toContain('bufferedSegment={"sequence":3}');
    expect(rig.streamLabel.text).toContain('playedSegment={"sequence":2}');
    expect(rig.errorLabel.text).toContain('errorInfo={"ignored":1,"clipId":0}');
  });

  it('does not throw when disappearing before the video node is created', () => {
    const rig = new WebPlaylistSlotsRigView() as any;

    expect(() => rig.onDisappear()).not.toThrow();
  });
});
