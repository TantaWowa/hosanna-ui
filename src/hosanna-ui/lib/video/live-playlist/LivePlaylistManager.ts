import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { DefaultLivePlaylistStitcher } from './DefaultLivePlaylistStitcher';
import { M3u8MediaPlaylistParser } from './M3u8MediaPlaylistParser';
import {
  LivePlaylistFetchText,
  LivePlaylistManifest,
  LivePlaylistSessionResult,
  LivePlaylistSink,
  LivePlaylistTimeMapEntry,
} from './LivePlaylistTypes';

export class LivePlaylistManager {
  private urls: string[] = [];
  private selectedIndex = 0;
  private currentTime = 0;
  private manifestCache: Record<string, LivePlaylistManifest> = {};
  private parser = new M3u8MediaPlaylistParser();
  private stitcher = new DefaultLivePlaylistStitcher();
  private mediaSequence = 0;
  private timeMap: LivePlaylistTimeMapEntry[] = [];
  private playlistText = '';
  private playlistPath = 'tmp:/live-playlist/session.m3u8';
  // Keep Browser registry playback and packaged Web-derived hosts on the shared
  // virtual filesystem instead of depending on a development-server root URL.
  private playlistUrl = this.playlistPath;
  private maxSourceDurationSeconds?: number;
  private playlistVersion = 0;
  private verboseLogging = false;
  private playlistMode: 'event' | 'vod' = 'event';
  private includeStartTag = true;
  private minNextMediaSequence = 0;
  private debugId = 'dbg_fs_hls_0518';
  private pendingAnchorUri = '';
  private lastEmittedSequenceByUri: Record<string, number> = {};
  private sessionGeneration = 0;
  private isSessionActive = false;
  private activeSessionId = '';

  constructor(
    private fetchText: LivePlaylistFetchText,
    private sink: LivePlaylistSink
  ) {}

  setPlaylistUrls(urls: string[], selectedIndex: number = 0, sessionId = '', useVersionedPlaybackUrl = false): HsPromise<LivePlaylistSessionResult> {
    this.log('manager.setPlaylistUrls', {
      urlCount: urls.length,
      selectedIndex,
      playlistMode: this.playlistMode,
      sessionId,
      useVersionedPlaybackUrl,
    });
    const generation = this.startNewSession(sessionId);
    this.urls = urls.slice();
    this.selectedIndex = this.clampIndex(selectedIndex);
    if (useVersionedPlaybackUrl === true) {
      this.sink.setUseVersionedPlaybackUrlForNextWrite?.(true);
    }
    return this.ensureWindowManifests(generation).then(() => this.rewriteNowIfCurrent(generation));
  }

  moveIndex(
    index: number,
    currentTime = 0,
    minMediaSequence?: number,
    useVersionedPlaybackUrl?: boolean,
    currentStreamingSegmentUri?: string
  ): HsPromise<LivePlaylistSessionResult> {
    this.log('manager.moveIndex', {
      previousIndex: this.selectedIndex,
      nextIndex: index,
      currentTime,
      minMediaSequence,
      useVersionedPlaybackUrl,
      playlistMode: this.playlistMode,
      currentStreamingSegmentUri: this.shorten(currentStreamingSegmentUri ?? ''),
    });
    this.selectedIndex = this.clampIndex(index);
    this.currentTime = Math.max(0, currentTime);
    this.setMinimumNextMediaSequence(minMediaSequence);
    this.pendingAnchorUri = currentStreamingSegmentUri ?? '';
    if (useVersionedPlaybackUrl === true) {
      this.sink.setUseVersionedPlaybackUrlForNextWrite?.(true);
    }
    const generation = this.sessionGeneration;
    if (!this.isSessionActive) {
      return HsPromise.resolve(this.makeResult(0));
    }
    return this.ensureWindowManifests(generation).then(() => this.rewriteNowIfCurrent(generation));
  }

  setPlayerTime(time: number, currentStreamingSegmentUri?: string): HsPromise<LivePlaylistSessionResult> {
    this.log('manager.setPlayerTime', {
      previousTime: this.currentTime,
      nextTime: time,
      selectedIndex: this.selectedIndex,
      playlistMode: this.playlistMode,
      currentStreamingSegmentUri: this.shorten(currentStreamingSegmentUri ?? ''),
    });
    this.currentTime = Math.max(0, time);
    this.pendingAnchorUri = currentStreamingSegmentUri ?? '';
    const generation = this.sessionGeneration;
    if (!this.isSessionActive) {
      return HsPromise.resolve(this.makeResult(0));
    }
    return this.ensureWindowManifests(generation).then(() => this.rewriteNowIfCurrent(generation));
  }

  setMaxSourceDurationSeconds(maxSourceDurationSeconds: number | undefined): void {
    this.maxSourceDurationSeconds = maxSourceDurationSeconds;
  }

  setVerboseLogging(isEnabled: boolean): void {
    this.verboseLogging = isEnabled;
  }

  setPlaylistMode(mode: 'event' | 'vod'): void {
    this.playlistMode = mode;
    this.log('manager.setPlaylistMode', { mode });
  }

  setIncludeStartTag(isEnabled: boolean): void {
    this.includeStartTag = isEnabled;
    this.log('manager.setIncludeStartTag', { isEnabled });
  }

  getTimeMap(): LivePlaylistTimeMapEntry[] {
    return this.timeMap.slice();
  }

  endSession(sessionId = ''): LivePlaylistSessionResult {
    if (sessionId && this.activeSessionId && sessionId !== this.activeSessionId) {
      this.log('manager.endSession.ignoredStale', {
        sessionId,
        activeSessionId: this.activeSessionId,
        sessionGeneration: this.sessionGeneration,
        isSessionActive: this.isSessionActive,
      });
      return this.makeResult(this.timeMap.length);
    }
    this.sessionGeneration++;
    this.isSessionActive = false;
    this.activeSessionId = '';
    this.urls = [];
    this.selectedIndex = 0;
    this.currentTime = 0;
    this.mediaSequence = 0;
    this.playlistVersion = 0;
    this.minNextMediaSequence = 0;
    this.timeMap = [];
    this.playlistText = '';
    this.manifestCache = {};
    this.pendingAnchorUri = '';
    this.lastEmittedSequenceByUri = {};
    this.sink.clear(this.playlistPath, this.playlistUrl);
    return this.makeResult(0);
  }

  private startNewSession(sessionId: string): number {
    this.sessionGeneration++;
    this.isSessionActive = true;
    this.activeSessionId = sessionId;
    this.currentTime = 0;
    this.mediaSequence = 0;
    this.playlistVersion = 0;
    this.minNextMediaSequence = 0;
    this.timeMap = [];
    this.playlistText = '';
    this.manifestCache = {};
    this.pendingAnchorUri = '';
    this.lastEmittedSequenceByUri = {};
    return this.sessionGeneration;
  }

  private ensureWindowManifests(generation: number): HsPromise<void> {
    const indexes = this.getNeededIndexes();
    const promises: HsPromise<LivePlaylistManifest>[] = [];
    this.log('manager.ensureWindowManifests', {
      indexes,
      selectedIndex: this.selectedIndex,
      cachedCount: Object.keys(this.manifestCache).length,
    });
    for (const index of indexes) {
      const url = this.urls[index];
      if (url && !this.manifestCache[url]) {
        promises.push(this.fetchAndParse(url, generation));
      }
    }
    if (promises.length === 0) {
      return HsPromise.resolve<void>(undefined as void);
    }
    return HsPromise.all(promises).then<void>(() => undefined as void);
  }

  private fetchAndParse(url: string, generation: number): HsPromise<LivePlaylistManifest> {
    this.log('manager.fetch.start', {
      url: this.shorten(url),
    });
    return this.fetchText(url).then((text) => {
      this.log('manager.fetch.finish', {
        url: this.shorten(url),
        byteLength: text.length,
        isMaster: this.isMasterPlaylist(text),
      });
      if (this.isMasterPlaylist(text)) {
        const variantUrl = this.getFirstVariantUrl(text, url);
        if (variantUrl) {
          this.log('manager.variant.fetch.start', {
            sourceUrl: this.shorten(url),
            variantUrl: this.shorten(variantUrl),
          });
          return this.fetchText(variantUrl).then((variantText) => {
            const manifest = this.parser.parse(variantText, variantUrl);
            if (this.isCurrentGeneration(generation)) {
              this.manifestCache[url] = manifest;
            }
            this.log('manager.variant.fetch.finish', {
              sourceUrl: this.shorten(url),
              variantUrl: this.shorten(variantUrl),
              byteLength: variantText.length,
              segmentCount: manifest.segments.length,
              targetDuration: manifest.targetDuration,
            });
            return manifest;
          }).catch((reason) => {
            console.warn('[LivePlaylistManager] Failed to fetch variant manifest:', variantUrl, reason);
            const manifest = this.emptyManifest(url);
            if (this.isCurrentGeneration(generation)) {
              this.manifestCache[url] = manifest;
            }
            return manifest;
          });
        }
      }
      const manifest = this.parser.parse(text, url);
      if (this.isCurrentGeneration(generation)) {
        this.manifestCache[url] = manifest;
      }
      this.log('manager.parse.finish', {
        url: this.shorten(url),
        segmentCount: manifest.segments.length,
        targetDuration: manifest.targetDuration,
      });
      return manifest;
    }).catch((reason) => {
      console.warn('[LivePlaylistManager] Failed to fetch manifest:', url, reason);
      const manifest = this.emptyManifest(url);
      if (this.isCurrentGeneration(generation)) {
        this.manifestCache[url] = manifest;
      }
      return manifest;
    });
  }

  private isMasterPlaylist(text: string): boolean {
    return text.indexOf('#EXT-X-STREAM-INF') >= 0;
  }

  private getFirstVariantUrl(text: string, baseUrl: string): string {
    const lines = text.split('\n').map((line) => line.trim()).filter((line) => line.length > 0);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startsWith('#EXT-X-STREAM-INF')) {
        const candidate = lines[i + 1];
        if (candidate && !candidate.startsWith('#')) {
          return this.resolveUri(candidate, baseUrl);
        }
      }
    }
    return '';
  }

  private resolveUri(uri: string, baseUrl: string): string {
    if (uri.startsWith('http://') || uri.startsWith('https://')) {
      return uri;
    }
    const cleanBase = baseUrl.split('?')[0];
    if (uri.startsWith('/')) {
      const protocolIndex = cleanBase.indexOf('://');
      if (protocolIndex < 0) return uri;
      const pathStart = cleanBase.indexOf('/', protocolIndex + 3);
      const origin = pathStart >= 0 ? cleanBase.substring(0, pathStart) : cleanBase;
      return origin + uri;
    }
    const lastSlash = cleanBase.lastIndexOf('/');
    return (lastSlash >= 0 ? cleanBase.substring(0, lastSlash + 1) : '') + uri;
  }

  private rewriteNowIfCurrent(generation: number): LivePlaylistSessionResult {
    if (!this.isCurrentGeneration(generation)) {
      this.log('manager.rewrite.staleSkipped', {
        generation,
        currentGeneration: this.sessionGeneration,
        isSessionActive: this.isSessionActive,
      });
      return this.makeResult(this.timeMap.length);
    }
    return this.rewriteNow();
  }

  private isCurrentGeneration(generation: number): boolean {
    return this.isSessionActive && generation === this.sessionGeneration;
  }

  private rewriteNow(): LivePlaylistSessionResult {
    this.playlistVersion++;
    const previousMediaSequence = this.mediaSequence;
    const anchorAbsoluteSequence = this.pendingAnchorUri ? this.lastEmittedSequenceByUri[this.pendingAnchorUri] : undefined;
    let nextMediaSequence = Math.max(previousMediaSequence + 1, this.minNextMediaSequence);
    if (anchorAbsoluteSequence !== undefined) {
      nextMediaSequence = Math.max(nextMediaSequence, anchorAbsoluteSequence);
      this.log('manager.sequence.anchorOverride', {
        previousMediaSequence,
        nextMediaSequence,
        anchorUri: this.shorten(this.pendingAnchorUri),
        anchorAbsoluteSequence,
        minNextMediaSequence: this.minNextMediaSequence,
      });
    }
    this.mediaSequence = nextMediaSequence;
    this.minNextMediaSequence = 0;
    const manifests: LivePlaylistManifest[] = [];
    for (const url of this.urls) {
      manifests.push(this.manifestCache[url] ?? this.emptyManifest(url));
    }
    const stitched = this.stitcher.stitch({
      manifests,
      currentIndex: this.selectedIndex,
      currentTime: this.currentTime,
      mediaSequence: this.mediaSequence,
      playlistVersion: this.playlistVersion,
      maxSourceDurationSeconds: this.maxSourceDurationSeconds,
      playlistMode: this.playlistMode,
      includeStartTag: this.includeStartTag,
      currentStreamingSegmentUri: this.pendingAnchorUri || undefined,
    });
    if (stitched.effectiveCurrentIndex !== this.selectedIndex) {
      this.log('manager.skip.brokenManifest', {
        originalIndex: this.selectedIndex,
        effectiveIndex: stitched.effectiveCurrentIndex,
        reason: 'emptyManifest',
        attemptedUrl: this.shorten(this.urls[this.selectedIndex] ?? ''),
      });
      this.selectedIndex = stitched.effectiveCurrentIndex;
    }
    this.updateLastEmittedSequenceByUri(stitched.timeMap, this.mediaSequence);
    this.log('manager.stitch.finish', {
      selectedIndex: this.selectedIndex,
      currentTime: this.currentTime,
      segmentCount: stitched.segmentCount,
      timeMapEntryCount: stitched.timeMap.length,
      playlistVersion: this.playlistVersion,
      mediaSequence: this.mediaSequence,
      playlistMode: this.playlistMode,
      includeStartTag: this.includeStartTag,
      anchorMatched: stitched.anchorMatch !== undefined,
      firstSegment: stitched.timeMap[0]?.segmentUri ? this.shorten(stitched.timeMap[0].segmentUri) : '',
      lastSegment: stitched.timeMap[stitched.timeMap.length - 1]?.segmentUri ? this.shorten(stitched.timeMap[stitched.timeMap.length - 1].segmentUri) : '',
    });
    this.pendingAnchorUri = '';
    this.timeMap = stitched.timeMap;
    this.playlistText = stitched.playlistText;
    const didWrite = this.sink.write(this.playlistPath, this.playlistUrl, stitched.playlistText);
    if (!didWrite) {
      console.warn('[LivePlaylistManager] Sink write failed');
    }
    console.info('[LivePlaylistManager] Rewrote live playlist', {
      playlistPath: this.playlistPath,
      playlistUrl: this.playlistUrl,
      selectedIndex: this.selectedIndex,
      currentTime: this.currentTime,
      segmentCount: stitched.segmentCount,
      timeMapEntryCount: stitched.timeMap.length,
      playlistVersion: this.playlistVersion,
      mediaSequence: this.mediaSequence,
    });
    if (this.verboseLogging) {
      console.info('[LivePlaylistManager] Generated M3U8:\n' + stitched.playlistText);
      console.info('[LivePlaylistManager] Time map', stitched.timeMap);
    }
    return this.makeResult(stitched.segmentCount);
  }

  private updateLastEmittedSequenceByUri(timeMap: LivePlaylistTimeMapEntry[], startingSequence: number): void {
    for (let i = 0; i < timeMap.length; i++) {
      const entry = timeMap[i];
      if (entry && entry.segmentUri) {
        this.lastEmittedSequenceByUri[entry.segmentUri] = startingSequence + i;
      }
    }
    this.log('manager.sequence.mapUpdate', {
      entryCount: timeMap.length,
      firstUri: timeMap[0] ? this.shorten(timeMap[0].segmentUri) : '',
      lastUri: timeMap[timeMap.length - 1] ? this.shorten(timeMap[timeMap.length - 1].segmentUri) : '',
      mediaSequence: startingSequence,
    });
  }

  private makeResult(segmentCount: number): LivePlaylistSessionResult {
    const playbackUrl = this.sink.getPlaybackUrl ? this.sink.getPlaybackUrl(this.playlistPath, this.playlistUrl) : this.playlistUrl;
    this.log('manager.result', {
      playbackUrl,
      playlistPath: this.playlistPath,
      registryUrl: this.playlistUrl,
      segmentCount,
      selectedIndex: this.selectedIndex,
      writeInfo: this.sink.getLastWriteInfo ? this.sink.getLastWriteInfo() : undefined,
    });
    return {
      playlistUrl: playbackUrl,
      playlistPath: this.playlistPath,
      playlistText: this.playlistText,
      selectedIndex: this.selectedIndex,
      mediaSequence: this.mediaSequence,
      segmentCount,
      timeMap: this.timeMap.slice(),
      writeInfo: this.sink.getLastWriteInfo ? this.sink.getLastWriteInfo() : undefined,
    };
  }

  private getNeededIndexes(): number[] {
    const indexes: number[] = [];
    const start = this.clampIndex(this.selectedIndex);
    if (start >= 0) {
      indexes.push(start);
    }
    for (let i = 1; i <= this.stitcher.nextVideoCount; i++) {
      const nextIndex = start + i;
      if (nextIndex >= 0 && nextIndex < this.urls.length) {
        indexes.push(nextIndex);
      }
    }
    return indexes;
  }

  private clampIndex(index: number): number {
    if (this.urls.length <= 0) return -1;
    if (index < 0) return 0;
    if (index >= this.urls.length) return this.urls.length - 1;
    return index;
  }

  private setMinimumNextMediaSequence(minMediaSequence: number | undefined): void {
    if (minMediaSequence === undefined || isNaN(minMediaSequence)) {
      return;
    }
    this.minNextMediaSequence = Math.max(this.minNextMediaSequence, Math.floor(minMediaSequence));
  }

  private emptyManifest(sourceUrl: string): LivePlaylistManifest {
    return {
      sourceUrl,
      targetDuration: 2,
      mediaSequence: 0,
      segments: [],
    };
  }

  private shorten(value: string): string {
    if (value.length <= 140) {
      return value;
    }
    return value.substring(0, 90) + '...' + value.substring(value.length - 35);
  }

  private log(message: string, data: Record<string, unknown>): void {
    console.info('[FSHLS ' + this.debugId + '] ' + message + ' ' + JSON.stringify(data));
  }
}
