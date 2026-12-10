/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { AsyncCommandState, IAsyncEvent } from './AsyncApi';
import { IAsyncManager } from './AbstractAsyncHandler';
import { LivePlaylistCommands } from './LivePlaylistCommands';
import { LivePlaylistSessionResult } from '@hs-src/hosanna-ui/lib/video/live-playlist/LivePlaylistTypes';
import { HttpMethod } from './http-commands-api';

function createCommandHarness(platform: PlatformType) {
  new IoCContainer([
    { key: 'hsFetch', value: {} },
    { key: 'developerUtils', value: { getFlag: (_path: string, defaultValue: unknown) => defaultValue } },
  ]);
  const events: IAsyncEvent<LivePlaylistSessionResult>[] = [];
  const asyncManager = {
    taskId: 'default-0',
    taskNode: { id: 'default-0' },
    completeCommandWithEvent(event: IAsyncEvent<LivePlaylistSessionResult>) {
      events.push(event);
    },
    cancelCommand() {
      return undefined;
    },
  } as unknown as IAsyncManager;
  vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(platform);
  const commands = new LivePlaylistCommands(asyncManager, {});
  commands.developerUtils = {
    getFlag: (_path: string, defaultValue: unknown) => defaultValue,
  } as any;
  commands.hsFetch = {
    fetch: (url: string, init: { method: HttpMethod; forceText: boolean }) => {
      expect(init).toMatchObject({ forceText: true, method: HttpMethod.GET });
      return HsPromise.resolve({
        text: playlist(url),
      });
    },
  } as any;
  return { commands, events };
}

function playlist(prefix: string): string {
  return `#EXTM3U
#EXT-X-TARGETDURATION:2
#EXTINF:2,
${prefix}-0.ts
#EXTINF:2,
${prefix}-1.ts
#EXT-X-ENDLIST
`;
}

function stubCreateObject(fileSystem?: { CreateDirectory(path: string): unknown; Delete(path: string): unknown }): void {
  vi.stubGlobal('CreateObject', vi.fn((type: string) => {
    if (type === 'roFileSystem') {
      return fileSystem;
    }
    return {
      ToLocalTime: () => true,
      Mark: () => true,
      AsSeconds: () => 123,
      FromSeconds: () => true,
    };
  }));
}

describe('LivePlaylistCommands', () => {
  beforeEach(() => {
    stubCreateObject({
      CreateDirectory: () => true,
      Delete: () => true,
    });
    vi.stubGlobal('WriteAsciiFile', vi.fn(() => true));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('returns the web registry URL on web', () => {
    const { commands, events } = createCommandHarness(PlatformType.Web);

    commands.setPlaylistUrls({
      id: 'cmd-1',
      scope: 'LivePlaylist',
      handler: 'SetPlaylistUrls',
      args: { urls: ['a'], selectedIndex: 0 },
    });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      id: 'cmd-1',
      state: AsyncCommandState.Completed,
      data: {
        playlistUrl: 'tmp:/live-playlist/session.m3u8',
        playlistPath: 'tmp:/live-playlist/session.m3u8',
        writeInfo: {
          sinkName: 'MemoryLivePlaylistSink',
        },
      },
    });
  });

  it('returns the stable Roku tmp playlist path on Roku by default', () => {
    const { commands, events } = createCommandHarness(PlatformType.Roku);

    commands.setPlaylistUrls({
      id: 'cmd-1',
      scope: 'LivePlaylist',
      handler: 'SetPlaylistUrls',
      args: { urls: ['a'], selectedIndex: 0 },
    });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      id: 'cmd-1',
      state: AsyncCommandState.Completed,
      data: {
        playlistUrl: 'tmp:/live-playlist/session.m3u8',
        playlistPath: 'tmp:/live-playlist/session.m3u8',
        writeInfo: {
          sinkName: 'RokuTmpLivePlaylistSink',
          path: 'tmp:/live-playlist/session.m3u8',
          url: 'tmp:/live-playlist/session.m3u8',
        },
      },
    });
    const result = events[0]!.data!;
    expect(result.playlistText).toContain('#EXT-X-PLAYLIST-TYPE:EVENT');
    expect(result.playlistText).not.toContain('#EXT-X-ENDLIST');
    expect(result.playlistText).not.toContain('#EXT-X-START:TIME-OFFSET=0,PRECISE=YES');
  });

  it('can return versioned Roku tmp playlist paths behind the fallback flag', () => {
    const { commands, events } = createCommandHarness(PlatformType.Roku);
    commands.developerUtils = {
      getFlag: (path: string, defaultValue: unknown) => path === 'livePlaylist.rokuUseVersionedPlaylistUrls' ? true : defaultValue,
    } as any;

    commands.setPlaylistUrls({
      id: 'cmd-1',
      scope: 'LivePlaylist',
      handler: 'SetPlaylistUrls',
      args: { urls: ['a'], selectedIndex: 0 },
    });

    expect(events).toHaveLength(1);
    const result = events[0]!.data!;
    expect(result.playlistUrl).toBe('tmp:/live-playlist/session-1.m3u8');
    expect(result.playlistText).toContain('#EXT-X-PLAYLIST-TYPE:EVENT');
    expect(result.playlistText).toContain('#EXT-X-START:TIME-OFFSET=0,PRECISE=YES');
    expect(result.playlistText).not.toContain('#EXT-X-ENDLIST');
  });

  it('can force a single Roku set-url command to return a versioned tmp playlist URL', () => {
    const { commands, events } = createCommandHarness(PlatformType.Roku);

    commands.setPlaylistUrls({
      id: 'cmd-1',
      scope: 'LivePlaylist',
      handler: 'SetPlaylistUrls',
      args: { urls: ['a'], selectedIndex: 0, useVersionedPlaybackUrl: true },
    });

    expect(events).toHaveLength(1);
    const result = events[0]!.data!;
    expect(result.playlistUrl).toBe('tmp:/live-playlist/session-1.m3u8');
    expect(result.writeInfo?.path).toBe('tmp:/live-playlist/session-1.m3u8');
    expect(result.playlistText).toContain('#EXT-X-PLAYLIST-TYPE:EVENT');
    expect(result.playlistText).toContain('#EXT-X-START:TIME-OFFSET=0,PRECISE=YES');
  });

  it('passes a requested minimum media sequence through Roku move commands', () => {
    const { commands, events } = createCommandHarness(PlatformType.Roku);

    commands.setPlaylistUrls({
      id: 'cmd-1',
      scope: 'LivePlaylist',
      handler: 'SetPlaylistUrls',
      args: { urls: ['a', 'b'], selectedIndex: 0 },
    });
    commands.moveIndex({
      id: 'cmd-2',
      scope: 'LivePlaylist',
      handler: 'MoveIndex',
      args: { index: 1, minMediaSequence: 88 },
    });

    expect(events).toHaveLength(2);
    const result = events[1]!.data!;
    expect(result.mediaSequence).toBe(88);
    expect(result.playlistText).toContain('#EXT-X-MEDIA-SEQUENCE:88');
  });

  it('can force a single Roku move command to return a versioned tmp playlist URL', () => {
    const { commands, events } = createCommandHarness(PlatformType.Roku);

    commands.setPlaylistUrls({
      id: 'cmd-1',
      scope: 'LivePlaylist',
      handler: 'SetPlaylistUrls',
      args: { urls: ['a', 'b'], selectedIndex: 0 },
    });
    commands.moveIndex({
      id: 'cmd-2',
      scope: 'LivePlaylist',
      handler: 'MoveIndex',
      args: { index: 1, minMediaSequence: 12, useVersionedPlaybackUrl: true },
    });
    commands.moveIndex({
      id: 'cmd-3',
      scope: 'LivePlaylist',
      handler: 'MoveIndex',
      args: { index: 0, minMediaSequence: 13 },
    });

    expect(events).toHaveLength(3);
    const forcedResult = events[1]!.data!;
    const stableResult = events[2]!.data!;
    expect(forcedResult.playlistUrl).toBe('tmp:/live-playlist/session-2.m3u8');
    expect(forcedResult.writeInfo?.path).toBe('tmp:/live-playlist/session-2.m3u8');
    expect(forcedResult.playlistText).toContain('#EXT-X-PLAYLIST-TYPE:EVENT');
    expect(forcedResult.playlistText).toContain('#EXT-X-START:TIME-OFFSET=0,PRECISE=YES');
    expect(forcedResult.playlistText).not.toContain('#EXT-X-ENDLIST');
    expect(stableResult.playlistUrl).toBe('tmp:/live-playlist/session.m3u8');
    expect(stableResult.playlistText).toContain('#EXT-X-PLAYLIST-TYPE:EVENT');
    expect(stableResult.playlistText).not.toContain('#EXT-X-START:TIME-OFFSET=0,PRECISE=YES');
  });
});
