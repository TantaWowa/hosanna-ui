import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { AbstractAsyncHandler, command, commandCategory } from './AbstractAsyncHandler';
import { AsyncCommandState, IAsyncCommand } from './AsyncApi';
import {
  LivePlaylistManager,
} from '@hs-src/hosanna-ui/lib/video/live-playlist/LivePlaylistManager';
import {
  LivePlaylistSetPlayerTimeArgs,
  LivePlaylistMoveIndexArgs,
  LivePlaylistEndSessionArgs,
  LivePlaylistSessionResult,
  LivePlaylistSetUrlsArgs,
} from '@hs-src/hosanna-ui/lib/video/live-playlist/LivePlaylistTypes';
import {
  MemoryLivePlaylistSink,
  RokuTmpLivePlaylistSink,
} from '@hs-src/hosanna-ui/lib/video/live-playlist/LivePlaylistSinks';
import { HttpMethod } from './http-commands-api';

@commandCategory('LivePlaylist')
export class LivePlaylistCommands extends AbstractAsyncHandler {
  private managerInstance?: LivePlaylistManager;
  private debugId = 'dbg_fs_hls_0518';

  @command('SetPlaylistUrls')
  setPlaylistUrls(command: IAsyncCommand<LivePlaylistSetUrlsArgs>) {
    const urls = command.args?.urls ?? [];
    const selectedIndex = command.args?.selectedIndex ?? 0;
    this.log('command.SetPlaylistUrls.start', {
      commandId: command.id,
      urlCount: urls.length,
      selectedIndex,
      sessionId: command.args?.sessionId ?? '',
      useVersionedPlaybackUrl: command.args?.useVersionedPlaybackUrl === true,
    });
    const manager = this.livePlaylistManager();
    const useVersionedPlaybackUrl = command.args?.useVersionedPlaybackUrl === true;
    this.applyDebugFlags(manager, useVersionedPlaybackUrl);
    manager
      .setPlaylistUrls(urls, selectedIndex, command.args?.sessionId ?? '', useVersionedPlaybackUrl)
      .then((result) => {
        this.log('command.SetPlaylistUrls.complete', {
          commandId: command.id,
          playlistUrl: result.playlistUrl,
          playlistPath: result.playlistPath,
          segmentCount: result.segmentCount,
          selectedIndex: result.selectedIndex,
          writeInfo: result.writeInfo,
        });
        this.complete({ id: command.id, data: this.addExecutionInfo(result), state: AsyncCommandState.Completed });
      })
      .catch((reason) => {
        this.log('command.SetPlaylistUrls.failed', {
          commandId: command.id,
          reason: String(reason),
        });
        this.complete({ id: command.id, data: reason, state: AsyncCommandState.Failed });
      });
  }

  @command('MoveIndex')
  moveIndex(command: IAsyncCommand<LivePlaylistMoveIndexArgs>) {
    const manager = this.livePlaylistManager();
    const useVersionedPlaybackUrl = command.args?.useVersionedPlaybackUrl === true;
    const currentStreamingSegmentUri = command.args?.currentStreamingSegmentUri ?? '';
    this.applyDebugFlags(manager, useVersionedPlaybackUrl);
    this.log('command.MoveIndex.start', {
      commandId: command.id,
      index: command.args?.index ?? 0,
      time: command.args?.time ?? 0,
      minMediaSequence: command.args?.minMediaSequence,
      useVersionedPlaybackUrl,
      currentStreamingSegmentUri,
    });
    manager
      .moveIndex(
        command.args?.index ?? 0,
        command.args?.time ?? 0,
        command.args?.minMediaSequence,
        useVersionedPlaybackUrl,
        currentStreamingSegmentUri
      )
      .then((result) => {
        this.log('command.MoveIndex.complete', {
          commandId: command.id,
          playlistUrl: result.playlistUrl,
          playlistPath: result.playlistPath,
          segmentCount: result.segmentCount,
          selectedIndex: result.selectedIndex,
          writeInfo: result.writeInfo,
        });
        this.complete({ id: command.id, data: this.addExecutionInfo(result), state: AsyncCommandState.Completed });
      })
      .catch((reason) => {
        this.log('command.MoveIndex.failed', {
          commandId: command.id,
          reason: String(reason),
        });
        this.complete({ id: command.id, data: reason, state: AsyncCommandState.Failed });
      });
  }

  @command('SetPlayerTime')
  setPlayerTime(command: IAsyncCommand<LivePlaylistSetPlayerTimeArgs>) {
    const manager = this.livePlaylistManager();
    const currentStreamingSegmentUri = command.args?.currentStreamingSegmentUri ?? '';
    this.applyDebugFlags(manager);
    this.log('command.SetPlayerTime.start', {
      commandId: command.id,
      time: command.args?.time ?? 0,
      currentStreamingSegmentUri,
    });
    manager
      .setPlayerTime(command.args?.time ?? 0, currentStreamingSegmentUri)
      .then((result) => {
        this.log('command.SetPlayerTime.complete', {
          commandId: command.id,
          playlistUrl: result.playlistUrl,
          playlistPath: result.playlistPath,
          segmentCount: result.segmentCount,
          selectedIndex: result.selectedIndex,
          writeInfo: result.writeInfo,
        });
        this.complete({ id: command.id, data: this.addExecutionInfo(result), state: AsyncCommandState.Completed });
      })
      .catch((reason) => {
        this.log('command.SetPlayerTime.failed', {
          commandId: command.id,
          reason: String(reason),
        });
        this.complete({ id: command.id, data: reason, state: AsyncCommandState.Failed });
      });
  }

  @command('GetTimeMap')
  getTimeMap(command: IAsyncCommand<void>) {
    this.complete({
      id: command.id,
      data: this.livePlaylistManager().getTimeMap(),
      state: AsyncCommandState.Completed,
    });
  }

  @command('EndSession')
  endSession(command: IAsyncCommand<LivePlaylistEndSessionArgs>) {
    this.log('command.EndSession', {
      commandId: command.id,
      sessionId: command.args?.sessionId ?? '',
    });
    this.complete({
      id: command.id,
      data: this.livePlaylistManager().endSession(command.args?.sessionId ?? ''),
      state: AsyncCommandState.Completed,
    });
  }

  private addExecutionInfo(result: LivePlaylistSessionResult): LivePlaylistSessionResult {
    let isAsyncManagerTask = false;
    try {
      isAsyncManagerTask = AppUtils.resolve<boolean>('isAsyncManagerTask', false) === true;
    } catch {
      isAsyncManagerTask = false;
    }
    return {
      ...result,
      executionInfo: {
        taskId: this.manager.taskId,
        isAsyncManagerTask,
        platform: AppUtils.getPlatform(),
      },
    };
  }

  private applyDebugFlags(manager: LivePlaylistManager, forceVersionedRokuUrls = false): void {
    const forceShortStreams = this.getForceShortStreamsFlag();
    const useVersionedRokuUrls = this.getUseVersionedRokuUrlsFlag();
    const isRoku = AppUtils.getPlatform() === PlatformType.Roku;
    const shouldUseVersionedRokuUrls = useVersionedRokuUrls || forceVersionedRokuUrls;
    const playlistMode = 'event';
    const includeStartTag = !(isRoku && !shouldUseVersionedRokuUrls);
    manager.setMaxSourceDurationSeconds(forceShortStreams ? 6 : undefined);
    manager.setVerboseLogging(this.getVerboseLoggingFlag());
    manager.setPlaylistMode(playlistMode);
    manager.setIncludeStartTag(includeStartTag);
    this.log('command.applyDebugFlags', {
      forceShortStreams,
      verboseLogging: this.getVerboseLoggingFlag(),
      platform: AppUtils.getPlatform(),
      playlistMode,
      useVersionedRokuUrls,
      forceVersionedRokuUrls,
      includeStartTag,
    });
  }

  private getForceShortStreamsFlag(): boolean {
    return this.developerUtils.getFlag<boolean>('forceShortStreams', false) === true
      || this.developerUtils.getFlag<boolean>('livePlaylist.forceShortStreams', false) === true;
  }

  private getVerboseLoggingFlag(): boolean {
    return this.developerUtils.getFlag<boolean>('livePlaylist.verboseLogging', false) === true;
  }

  private getUseVersionedRokuUrlsFlag(): boolean {
    return this.developerUtils.getFlag<boolean>('livePlaylist.rokuUseVersionedPlaylistUrls', false) === true;
  }

  private livePlaylistManager(): LivePlaylistManager {
    if (!this.managerInstance) {
      const useVersionedRokuUrls = this.getUseVersionedRokuUrlsFlag();
      const sink = AppUtils.getPlatform() === PlatformType.Roku
        ? new RokuTmpLivePlaylistSink({ useVersionedPlaybackUrls: useVersionedRokuUrls })
        : new MemoryLivePlaylistSink();
      this.log('command.createManager', {
        platform: AppUtils.getPlatform(),
        sinkName: AppUtils.getPlatform() === PlatformType.Roku ? 'RokuTmpLivePlaylistSink' : 'MemoryLivePlaylistSink',
        useVersionedRokuUrls,
      });
      this.managerInstance = new LivePlaylistManager((url) => {
        this.log('command.fetchText.start', {
          url,
        });
        return this.hsFetch.fetch(url, { forceText: true, method: HttpMethod.GET }).then((response) => response.text ?? '');
      }, sink);
    }
    return this.managerInstance;
  }

  private log(message: string, data: Record<string, unknown>): void {
    console.info('[FSHLS ' + this.debugId + '] ' + message + ' ' + JSON.stringify(data));
  }
}
