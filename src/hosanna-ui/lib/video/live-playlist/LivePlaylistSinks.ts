import { LivePlaylistRegistry } from './LivePlaylistRegistry';
import { LivePlaylistSink, LivePlaylistWriteInfo } from './LivePlaylistTypes';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';

interface RoFileSystem {
  CreateDirectory(path: string): unknown;
  Delete(path: string): unknown;
}

const FAST_STREAM_DEBUG_ID = 'dbg_fs_hls_0518';

export class MemoryLivePlaylistSink implements LivePlaylistSink {
  private lastWriteInfo?: LivePlaylistWriteInfo;

  write(path: string, url: string, playlistText: string): boolean {
    LivePlaylistRegistry.set(url, playlistText);
    let message: string | undefined;
    let usedWriteAsciiFile = false;
    try {
      WriteAsciiFile(path, playlistText);
      usedWriteAsciiFile = true;
    } catch (writeError) {
      message = String(writeError);
      console.warn('[MemoryLivePlaylistSink] Failed to mirror playlist file:', message);
    }
    this.lastWriteInfo = this.makeWriteInfo('MemoryLivePlaylistSink', path, url, playlistText, true, usedWriteAsciiFile, message);
    return true;
  }

  clear(_path: string, url: string): void {
    LivePlaylistRegistry.delete(url);
    this.lastWriteInfo = undefined;
  }

  getLastWriteInfo(): LivePlaylistWriteInfo | undefined {
    return this.lastWriteInfo;
  }

  getPlaybackUrl(_path: string, url: string): string {
    return url;
  }

  private makeWriteInfo(sinkName: string, path: string, url: string, playlistText: string, didWrite: boolean, usedWriteAsciiFile: boolean, error?: string): LivePlaylistWriteInfo {
    return {
      sinkName,
      path,
      url,
      didWrite,
      usedWriteAsciiFile,
      wroteAtMs: HsDate.now(),
      byteLength: playlistText.length,
      error,
    };
  }
}

export class RokuTmpLivePlaylistSink implements LivePlaylistSink {
  private lastWriteInfo?: LivePlaylistWriteInfo;
  private writeCount = 0;
  private writtenPaths: string[] = [];
  private useVersionedPlaybackUrlForNextWrite = false;

  constructor(private options: { useVersionedPlaybackUrls?: boolean } = {}) {}

  write(path: string, url: string, playlistText: string): boolean {
    LivePlaylistRegistry.set(url, playlistText);
    this.writeCount++;
    const useVersionedPlaybackUrls = this.options.useVersionedPlaybackUrls === true || this.useVersionedPlaybackUrlForNextWrite;
    this.useVersionedPlaybackUrlForNextWrite = false;
    const writePath = useVersionedPlaybackUrls
      ? this.getVersionedPath(path, this.writeCount)
      : path;
    this.log('sink.write.start', {
      basePath: path,
      writePath,
      registryUrl: url,
      useVersionedPlaybackUrls,
      byteLength: playlistText.length,
      remoteSegmentCount: this.countRemoteSegments(playlistText),
      firstRemoteSegment: this.firstRemoteSegment(playlistText),
    });
    let didWrite = false;
    let message: string | undefined;
    const directoryMessage = this.ensureDirectory(writePath);
    if (directoryMessage) {
      message = directoryMessage;
    }
    this.log('segments.rewrite.skip', {
      writePath,
      reason: 'Roku Video rejects tmp-local TS segment URIs with mediaerror:9 last_err:401',
      remoteSegmentCount: this.countRemoteSegments(playlistText),
    });
    try {
      didWrite = WriteAsciiFile(writePath, playlistText) !== false;
    } catch (error) {
      message = this.appendMessage(message, String(error));
      console.warn('[RokuTmpLivePlaylistSink] Failed to write playlist:', message);
    }
    if (this.writtenPaths.indexOf(writePath) < 0) {
      this.writtenPaths.push(writePath);
    }
    this.lastWriteInfo = {
      sinkName: 'RokuTmpLivePlaylistSink',
      path: writePath,
      url,
      didWrite,
      usedWriteAsciiFile: didWrite,
      wroteAtMs: HsDate.now(),
      byteLength: playlistText.length,
      error: message,
    };
    this.log('sink.write.finish', {
      basePath: path,
      writePath,
      didWrite,
      byteLength: playlistText.length,
      playbackUrl: this.getPlaybackUrl(path, url),
      useVersionedPlaybackUrls,
      error: message,
      writtenPathCount: this.writtenPaths.length,
    });
    return didWrite;
  }

  setUseVersionedPlaybackUrlForNextWrite(isEnabled: boolean): void {
    this.useVersionedPlaybackUrlForNextWrite = isEnabled;
  }

  clear(path: string, url: string): void {
    LivePlaylistRegistry.delete(url);
    this.lastWriteInfo = undefined;
    const paths = this.writtenPaths.slice();
    if (paths.indexOf(path) < 0) {
      paths.push(path);
    }
    this.writtenPaths = [];
    this.useVersionedPlaybackUrlForNextWrite = false;
    let versionedPathsCount = 0;
    for (const writtenPath of paths) {
      if (writtenPath !== path) {
        versionedPathsCount++;
      }
    }
    let deletedSuccessfully = true;
    try {
      const fs = CreateObject<RoFileSystem>('roFileSystem');
      for (const writtenPath of paths) {
        const ok = fs.Delete(writtenPath);
        if (ok === false) {
          deletedSuccessfully = false;
        }
      }
    } catch {
      deletedSuccessfully = false;
      console.warn('[RokuTmpLivePlaylistSink] Failed to delete playlist');
    }
    this.log('sink.clear', {
      basePath: path,
      registryUrl: url,
      useVersionedPlaybackUrls: this.options.useVersionedPlaybackUrls === true,
      writtenPathsCount: paths.length,
      versionedPathsCount,
      deletedSuccessfully,
      paths,
    });
  }

  getLastWriteInfo(): LivePlaylistWriteInfo | undefined {
    return this.lastWriteInfo;
  }

  getPlaybackUrl(path: string, _url: string): string {
    return this.lastWriteInfo?.path ?? path;
  }

  private getVersionedPath(path: string, version: number): string {
    const slashIndex = path.lastIndexOf('/');
    const dotIndex = path.lastIndexOf('.');
    const insertIndex = dotIndex > slashIndex ? dotIndex : path.length;
    return path.substring(0, insertIndex) + '-' + version + path.substring(insertIndex);
  }

  private ensureDirectory(path: string): string | undefined {
    const slashIndex = path.lastIndexOf('/');
    if (slashIndex <= 0) {
      return undefined;
    }
    const directory = path.substring(0, slashIndex);
    try {
      const fs = CreateObject<RoFileSystem>('roFileSystem');
      const didCreate = fs.CreateDirectory(directory);
      this.log('sink.mkdir', {
        directory,
        result: didCreate,
      });
      if (didCreate === false) {
        return 'CreateDirectory returned false for ' + directory;
      }
    } catch (error) {
      const message = String(error);
      console.warn('[RokuTmpLivePlaylistSink] Failed to create playlist directory:', message);
      return message;
    }
    return undefined;
  }

  private appendMessage(previous: string | undefined, nextMessage: string): string {
    return previous ? previous + '; ' + nextMessage : nextMessage;
  }

  private countRemoteSegments(playlistText: string): number {
    return playlistText.split('\n')
      .filter((line) => {
        const trimmed = line.trim();
        return trimmed.startsWith('http://') || trimmed.startsWith('https://');
      })
      .length;
  }

  private firstRemoteSegment(playlistText: string): string {
    const line = playlistText.split('\n')
      .find((candidate) => {
        const trimmed = candidate.trim();
        return trimmed.startsWith('http://') || trimmed.startsWith('https://');
      });
    return line ? this.shorten(line.trim()) : '';
  }

  private shorten(value: string): string {
    if (value.length <= 140) {
      return value;
    }
    return value.substring(0, 90) + '...' + value.substring(value.length - 35);
  }

  private log(message: string, data: Record<string, unknown>): void {
    console.info('[FSHLS ' + FAST_STREAM_DEBUG_ID + '] ' + message + ' ' + JSON.stringify(data));
  }
}
