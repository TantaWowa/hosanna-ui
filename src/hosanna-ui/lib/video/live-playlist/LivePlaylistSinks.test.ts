import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LivePlaylistRegistry } from './LivePlaylistRegistry';
import { MemoryLivePlaylistSink, RokuTmpLivePlaylistSink } from './LivePlaylistSinks';

const PLAYLIST_PATH = 'tmp:/live-playlist/session.m3u8';
const PLAYLIST_URL = 'tmp:/live-playlist/session.m3u8';
const PLAYLIST_TEXT = '#EXTM3U\n#EXT-X-TARGETDURATION:2\n';

function stubCreateObject(
  fileSystem?: { CreateDirectory(path: string): unknown; Delete(path: string): unknown },
  urlTransfer?: { SetCertificatesFile(path: string): unknown; SetUrl(url: string): unknown; GetToFile(path: string): number },
): void {
  vi.stubGlobal('CreateObject', vi.fn((type: string) => {
    if (type === 'roFileSystem') {
      return fileSystem;
    }
    if (type === 'roUrlTransfer') {
      return urlTransfer;
    }
    return {
      ToLocalTime: () => true,
      Mark: () => true,
      AsSeconds: () => 123,
      FromSeconds: () => true,
    };
  }));
}

describe('LivePlaylistSinks', () => {
  beforeEach(() => {
    LivePlaylistRegistry.clear();
  });

  afterEach(() => {
    LivePlaylistRegistry.clear();
    vi.unstubAllGlobals();
  });

  it('writes memory playlists to the registry and clears them', () => {
    const writeAsciiFile = vi.fn();
    stubCreateObject();
    vi.stubGlobal('WriteAsciiFile', writeAsciiFile);
    const sink = new MemoryLivePlaylistSink();

    expect(sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT)).toBe(true);

    expect(LivePlaylistRegistry.get(PLAYLIST_URL)).toBe(PLAYLIST_TEXT);
    expect(writeAsciiFile).toHaveBeenCalledWith(PLAYLIST_PATH, PLAYLIST_TEXT);
    expect(sink.getPlaybackUrl(PLAYLIST_PATH, PLAYLIST_URL)).toBe(PLAYLIST_URL);
    expect(sink.getLastWriteInfo()).toMatchObject({
      sinkName: 'MemoryLivePlaylistSink',
      path: PLAYLIST_PATH,
      url: PLAYLIST_URL,
      didWrite: true,
      usedWriteAsciiFile: true,
      byteLength: PLAYLIST_TEXT.length,
    });

    sink.clear(PLAYLIST_PATH, PLAYLIST_URL);

    expect(LivePlaylistRegistry.get(PLAYLIST_URL)).toBeUndefined();
    expect(sink.getLastWriteInfo()).toBeUndefined();
  });

  it('creates the Roku tmp directory before writing and uses the tmp path for playback', () => {
    const operations: string[] = [];
    const createDirectory = vi.fn((path: string) => {
      operations.push('mkdir:' + path);
      return true;
    });
    const deleteFile = vi.fn((path: string) => {
      operations.push('delete:' + path);
      return true;
    });
    const writeAsciiFile = vi.fn((path: string, text: string) => {
      operations.push('write:' + path + ':' + text.length);
      return true;
    });
    stubCreateObject({
      CreateDirectory: createDirectory,
      Delete: deleteFile,
    });
    vi.stubGlobal('WriteAsciiFile', writeAsciiFile);
    const sink = new RokuTmpLivePlaylistSink();

    expect(sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT)).toBe(true);

    expect(createDirectory).toHaveBeenCalledWith('tmp:/live-playlist');
    expect(writeAsciiFile).toHaveBeenCalledWith(PLAYLIST_PATH, PLAYLIST_TEXT);
    expect(operations.slice(0, 2)).toEqual([
      'mkdir:tmp:/live-playlist',
      'write:tmp:/live-playlist/session.m3u8:' + PLAYLIST_TEXT.length,
    ]);
    expect(LivePlaylistRegistry.get(PLAYLIST_URL)).toBe(PLAYLIST_TEXT);
    expect(sink.getPlaybackUrl(PLAYLIST_PATH, PLAYLIST_URL)).toBe(PLAYLIST_PATH);
    expect(sink.getLastWriteInfo()).toMatchObject({
      sinkName: 'RokuTmpLivePlaylistSink',
      path: PLAYLIST_PATH,
      url: PLAYLIST_URL,
      didWrite: true,
      usedWriteAsciiFile: true,
      byteLength: PLAYLIST_TEXT.length,
    });

    sink.clear(PLAYLIST_PATH, PLAYLIST_URL);

    expect(deleteFile).toHaveBeenCalledWith(PLAYLIST_PATH);
    expect(LivePlaylistRegistry.get(PLAYLIST_URL)).toBeUndefined();
    expect(sink.getLastWriteInfo()).toBeUndefined();
  });

  it('rewrites the stable Roku tmp playlist without changing playback URL by default', () => {
    const writeAsciiFile = vi.fn(() => true);
    stubCreateObject({
      CreateDirectory: () => true,
      Delete: () => true,
    });
    vi.stubGlobal('WriteAsciiFile', writeAsciiFile);
    const sink = new RokuTmpLivePlaylistSink();

    sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT);
    const firstUrl = sink.getPlaybackUrl(PLAYLIST_PATH, PLAYLIST_URL);
    sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT);
    const secondUrl = sink.getPlaybackUrl(PLAYLIST_PATH, PLAYLIST_URL);

    expect(firstUrl).toBe(PLAYLIST_PATH);
    expect(secondUrl).toBe(PLAYLIST_PATH);
    expect(writeAsciiFile).toHaveBeenNthCalledWith(1, PLAYLIST_PATH, PLAYLIST_TEXT);
    expect(writeAsciiFile).toHaveBeenNthCalledWith(2, PLAYLIST_PATH, PLAYLIST_TEXT);
  });

  it('can write Roku playlist updates to versioned tmp files as a fallback', () => {
    const writeAsciiFile = vi.fn(() => true);
    stubCreateObject({
      CreateDirectory: () => true,
      Delete: () => true,
    });
    vi.stubGlobal('WriteAsciiFile', writeAsciiFile);
    const sink = new RokuTmpLivePlaylistSink({ useVersionedPlaybackUrls: true });

    sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT);
    const firstUrl = sink.getPlaybackUrl(PLAYLIST_PATH, PLAYLIST_URL);
    sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT);
    const secondUrl = sink.getPlaybackUrl(PLAYLIST_PATH, PLAYLIST_URL);

    expect(firstUrl).toBe('tmp:/live-playlist/session-1.m3u8');
    expect(secondUrl).toBe('tmp:/live-playlist/session-2.m3u8');
    expect(writeAsciiFile).toHaveBeenNthCalledWith(1, 'tmp:/live-playlist/session-1.m3u8', PLAYLIST_TEXT);
    expect(writeAsciiFile).toHaveBeenNthCalledWith(2, 'tmp:/live-playlist/session-2.m3u8', PLAYLIST_TEXT);
  });

  it('can version only the next Roku tmp playlist write', () => {
    const writeAsciiFile = vi.fn(() => true);
    stubCreateObject({
      CreateDirectory: () => true,
      Delete: () => true,
    });
    vi.stubGlobal('WriteAsciiFile', writeAsciiFile);
    const sink = new RokuTmpLivePlaylistSink();

    sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT);
    sink.setUseVersionedPlaybackUrlForNextWrite(true);
    sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT);
    sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT);

    expect(writeAsciiFile).toHaveBeenNthCalledWith(1, PLAYLIST_PATH, PLAYLIST_TEXT);
    expect(writeAsciiFile).toHaveBeenNthCalledWith(2, 'tmp:/live-playlist/session-2.m3u8', PLAYLIST_TEXT);
    expect(writeAsciiFile).toHaveBeenNthCalledWith(3, PLAYLIST_PATH, PLAYLIST_TEXT);
    expect(sink.getPlaybackUrl(PLAYLIST_PATH, PLAYLIST_URL)).toBe(PLAYLIST_PATH);
  });

  it('clears pending one-shot Roku versioned writes when clearing the session', () => {
    const writeAsciiFile = vi.fn(() => true);
    stubCreateObject({
      CreateDirectory: () => true,
      Delete: () => true,
    });
    vi.stubGlobal('WriteAsciiFile', writeAsciiFile);
    const sink = new RokuTmpLivePlaylistSink();

    sink.setUseVersionedPlaybackUrlForNextWrite(true);
    sink.clear(PLAYLIST_PATH, PLAYLIST_URL);
    sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT);

    expect(writeAsciiFile).toHaveBeenCalledWith(PLAYLIST_PATH, PLAYLIST_TEXT);
    expect(sink.getPlaybackUrl(PLAYLIST_PATH, PLAYLIST_URL)).toBe(PLAYLIST_PATH);
  });

  it('keeps Roku versioned tmp paths increasing across session clears', () => {
    const writeAsciiFile = vi.fn(() => true);
    stubCreateObject({
      CreateDirectory: () => true,
      Delete: () => true,
    });
    vi.stubGlobal('WriteAsciiFile', writeAsciiFile);
    const sink = new RokuTmpLivePlaylistSink();

    sink.setUseVersionedPlaybackUrlForNextWrite(true);
    sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT);
    sink.clear(PLAYLIST_PATH, PLAYLIST_URL);
    sink.setUseVersionedPlaybackUrlForNextWrite(true);
    sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT);

    expect(writeAsciiFile).toHaveBeenNthCalledWith(1, 'tmp:/live-playlist/session-1.m3u8', PLAYLIST_TEXT);
    expect(writeAsciiFile).toHaveBeenNthCalledWith(2, 'tmp:/live-playlist/session-2.m3u8', PLAYLIST_TEXT);
    expect(sink.getPlaybackUrl(PLAYLIST_PATH, PLAYLIST_URL)).toBe('tmp:/live-playlist/session-2.m3u8');
  });

  it('keeps remote Roku segment URLs in the tmp playlist', () => {
    const operations: string[] = [];
    const writeAsciiFile = vi.fn((path: string, text: string) => {
      operations.push('write:' + path);
      operations.push(text);
      return true;
    });
    const setUrl = vi.fn((url: string) => operations.push('url:' + url));
    const getToFile = vi.fn((path: string) => {
      operations.push('download:' + path);
      return 200;
    });
    stubCreateObject(
      {
        CreateDirectory: () => true,
        Delete: (path: string) => {
          operations.push('delete:' + path);
          return true;
        },
      },
      {
        SetCertificatesFile: vi.fn(),
        SetUrl: setUrl,
        GetToFile: getToFile,
      },
    );
    vi.stubGlobal('WriteAsciiFile', writeAsciiFile);
    const sink = new RokuTmpLivePlaylistSink();
    const playlistText = '#EXTM3U\n#EXTINF:10,\nhttps://example.com/video/seg.ts\n#EXT-X-ENDLIST\n';

    expect(sink.write(PLAYLIST_PATH, PLAYLIST_URL, playlistText)).toBe(true);

    expect(setUrl).not.toHaveBeenCalled();
    expect(getToFile).not.toHaveBeenCalled();
    expect(writeAsciiFile).toHaveBeenCalledWith(
      PLAYLIST_PATH,
      playlistText,
    );
  });

  it('captures Roku directory creation failures without blocking playlist writes', () => {
    stubCreateObject({
      CreateDirectory: () => {
        throw new Error('mkdir failed');
      },
      Delete: () => true,
    });
    vi.stubGlobal('WriteAsciiFile', vi.fn(() => true));
    const sink = new RokuTmpLivePlaylistSink();

    expect(sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT)).toBe(true);

    expect(sink.getLastWriteInfo()).toMatchObject({
      didWrite: true,
      error: 'Error: mkdir failed',
    });
  });

  it('captures false Roku directory creation results without blocking playlist writes', () => {
    stubCreateObject({
      CreateDirectory: () => false,
      Delete: () => true,
    });
    vi.stubGlobal('WriteAsciiFile', vi.fn(() => true));
    const sink = new RokuTmpLivePlaylistSink();

    expect(sink.write(PLAYLIST_PATH, PLAYLIST_URL, PLAYLIST_TEXT)).toBe(true);

    expect(sink.getLastWriteInfo()).toMatchObject({
      didWrite: true,
      error: 'CreateDirectory returned false for tmp:/live-playlist',
    });
  });
});
