import {
  LivePlaylistAnchorMatch,
  LivePlaylistManifest,
  LivePlaylistSegment,
  LivePlaylistStitchRequest,
  LivePlaylistStitchResult,
  LivePlaylistTimeMapEntry,
} from './LivePlaylistTypes';

interface SelectedSource {
  manifest: LivePlaylistManifest;
  playlistIndex: number;
  segmentStart: number;
  count: number;
  maxDurationSeconds?: number;
  isAnchor?: boolean;
}

const FAST_STREAM_DEBUG_ID = 'dbg_fs_hls_0518';

export class DefaultLivePlaylistStitcher {
  currentSegmentCount = 2;
  nextVideoCount = 3;
  nextVideoSegmentCount = 1;

  stitch(request: LivePlaylistStitchRequest): LivePlaylistStitchResult {
    const clampedIndex = this.clampIndex(request.currentIndex, request.manifests.length);
    const effectiveCurrentIndex = this.findEffectiveCurrentIndex(request.manifests, clampedIndex);
    if (effectiveCurrentIndex !== clampedIndex) {
      this.log('stitcher.skip.brokenManifest', {
        originalIndex: clampedIndex,
        effectiveIndex: effectiveCurrentIndex,
        reason: 'emptyManifest',
        attemptedUrl: this.shorten(request.manifests[clampedIndex]?.sourceUrl ?? ''),
      });
    }

    const playlistMode = request.playlistMode ?? 'event';
    const anchorMatch = this.findAnchor(request.manifests, request.currentStreamingSegmentUri);
    const shouldPrependAnchor = playlistMode === 'event'
      && anchorMatch !== undefined
      && anchorMatch.playlistIndex !== effectiveCurrentIndex;

    if (request.currentStreamingSegmentUri) {
      if (!anchorMatch) {
        this.log('stitcher.anchor.fallback', {
          reason: 'unmatched',
          currentIndex: effectiveCurrentIndex,
          currentStreamingSegmentUri: this.shorten(request.currentStreamingSegmentUri),
        });
      } else if (anchorMatch.playlistIndex === effectiveCurrentIndex) {
        this.log('stitcher.anchor.fallback', {
          reason: 'anchorIsCurrent',
          currentIndex: effectiveCurrentIndex,
          anchorPlaylistIndex: anchorMatch.playlistIndex,
        });
      } else {
        this.log('stitcher.anchor.lookup', {
          currentStreamingSegmentUri: this.shorten(request.currentStreamingSegmentUri),
          matchedPlaylistIndex: anchorMatch.playlistIndex,
          matchedSegmentIndex: anchorMatch.segmentIndex,
          matchStrategy: anchorMatch.matchStrategy,
        });
      }
    }

    const selected: SelectedSource[] = [];
    if (shouldPrependAnchor && anchorMatch) {
      const anchorManifest = request.manifests[anchorMatch.playlistIndex];
      if (anchorManifest) {
        selected.push({
          manifest: anchorManifest,
          playlistIndex: anchorMatch.playlistIndex,
          segmentStart: anchorMatch.segmentIndex,
          count: 1,
          maxDurationSeconds: request.maxSourceDurationSeconds,
          isAnchor: true,
        });
      }
    }

    const currentManifest = request.manifests[effectiveCurrentIndex];
    if (currentManifest) {
      selected.push({
        manifest: currentManifest,
        playlistIndex: effectiveCurrentIndex,
        segmentStart: this.findSegmentIndexForTime(currentManifest, request.currentTime),
        count: playlistMode === 'vod' ? this.currentSegmentCount + this.nextVideoCount : this.currentSegmentCount,
        maxDurationSeconds: request.maxSourceDurationSeconds,
      });
    }
    const nextVideoCount = playlistMode === 'vod' ? 0 : this.nextVideoCount;
    for (let i = 1; i <= nextVideoCount; i++) {
      const nextIndex = effectiveCurrentIndex + i;
      const manifest = request.manifests[nextIndex];
      if (manifest && manifest.segments.length > 0) {
        selected.push({
          manifest,
          playlistIndex: nextIndex,
          segmentStart: 0,
          count: this.nextVideoSegmentCount,
          maxDurationSeconds: request.maxSourceDurationSeconds,
        });
      }
    }

    const targetDuration = this.getTargetDuration(selected);
    const lines: string[] = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      playlistMode === 'vod' ? '#EXT-X-PLAYLIST-TYPE:VOD' : '#EXT-X-PLAYLIST-TYPE:EVENT',
      `#EXT-X-TARGETDURATION:${Math.max(1, Math.ceil(targetDuration))}`,
    ];
    if (playlistMode === 'event') {
      lines.push(
        `#EXT-X-MEDIA-SEQUENCE:${request.mediaSequence}`,
        `#EXT-X-HS-SELECTED-INDEX:${effectiveCurrentIndex}`,
        `#EXT-X-HS-PLAYLIST-VERSION:${request.playlistVersion ?? request.mediaSequence}`,
      );
      if (request.includeStartTag !== false) {
        lines.push('#EXT-X-START:TIME-OFFSET=0,PRECISE=YES');
      }
    }
    const timeMap: LivePlaylistTimeMapEntry[] = [];
    let virtualTime = 0;
    let lastSourceIndex = -1;
    let lastMapLine = '';
    let lastKeyLine = '';
    let segmentCount = 0;
    let discontinuityAfterAnchorEmitted = false;

    for (const item of selected) {
      const segmentEndIndex = Math.min(item.manifest.segments.length, item.segmentStart + item.count);
      let selectedDuration = 0;
      for (let i = item.segmentStart; i < segmentEndIndex; i++) {
        const segment = item.manifest.segments[i];
        if (!segment) continue;
        if (this.isAtOrPastSourceDurationCap(item.maxDurationSeconds, segment)) {
          break;
        }
        const outputDuration = this.getOutputDuration(segment, item.maxDurationSeconds, selectedDuration);
        if (outputDuration <= 0) {
          break;
        }
        if (lastSourceIndex !== -1 && lastSourceIndex !== item.playlistIndex) {
          lines.push('#EXT-X-DISCONTINUITY');
          lastMapLine = '';
          lastKeyLine = '';
          if (shouldPrependAnchor && !discontinuityAfterAnchorEmitted) {
            discontinuityAfterAnchorEmitted = true;
          }
        } else if (segment.discontinuityBefore) {
          lines.push('#EXT-X-DISCONTINUITY');
          lastMapLine = '';
          lastKeyLine = '';
        }
        lastSourceIndex = item.playlistIndex;
        if (segment.keyLine && segment.keyLine !== lastKeyLine) {
          lines.push(segment.keyLine);
          lastKeyLine = segment.keyLine;
        }
        if (segment.mapUri && segment.mapUri !== lastMapLine) {
          lines.push(segment.mapUri);
          lastMapLine = segment.mapUri;
        }
        for (const tag of segment.rawTags) {
          lines.push(tag);
        }
        lines.push(`#EXTINF:${this.formatDuration(outputDuration)},${segment.title}`);
        lines.push(segment.uri);
        timeMap.push({
          virtualStart: virtualTime,
          virtualEnd: virtualTime + outputDuration,
          playlistIndex: item.playlistIndex,
          clipStart: segment.startTime,
          clipEnd: segment.startTime + outputDuration,
          segmentUri: segment.uri,
        });
        virtualTime += outputDuration;
        selectedDuration += outputDuration;
        segmentCount++;
      }
    }

    if (playlistMode === 'vod') {
      lines.push('#EXT-X-ENDLIST');
    }

    if (shouldPrependAnchor && anchorMatch) {
      this.log('stitcher.anchor.prepend', {
        anchorUri: this.shorten(anchorMatch.uri),
        anchorPlaylistIndex: anchorMatch.playlistIndex,
        targetPlaylistIndex: effectiveCurrentIndex,
        emittedMediaSequence: request.mediaSequence,
        discontinuityEmitted: discontinuityAfterAnchorEmitted,
      });
    }

    return {
      playlistText: lines.join('\n') + '\n',
      targetDuration,
      mediaSequence: request.mediaSequence,
      timeMap,
      segmentCount,
      effectiveCurrentIndex,
      anchorMatch: shouldPrependAnchor ? anchorMatch : undefined,
    };
  }

  private clampIndex(index: number, length: number): number {
    if (length <= 0) return -1;
    if (index < 0) return 0;
    if (index >= length) return length - 1;
    return index;
  }

  private findEffectiveCurrentIndex(manifests: LivePlaylistManifest[], startIndex: number): number {
    if (manifests.length === 0 || startIndex < 0) {
      return startIndex;
    }
    for (let i = startIndex; i < manifests.length; i++) {
      const manifest = manifests[i];
      if (manifest && manifest.segments.length > 0) {
        return i;
      }
    }
    return startIndex;
  }

  private findAnchor(manifests: LivePlaylistManifest[], uri: string | undefined): LivePlaylistAnchorMatch | undefined {
    if (!uri) return undefined;
    const targetFileName = this.fileName(uri);
    let fileNameMatch: LivePlaylistAnchorMatch | undefined;
    for (let playlistIndex = 0; playlistIndex < manifests.length; playlistIndex++) {
      const manifest = manifests[playlistIndex];
      if (!manifest) continue;
      for (let segmentIndex = 0; segmentIndex < manifest.segments.length; segmentIndex++) {
        const segment = manifest.segments[segmentIndex];
        if (!segment) continue;
        if (segment.uri === uri) {
          return { uri: segment.uri, playlistIndex, segmentIndex, matchStrategy: 'exact' };
        }
        if (!fileNameMatch && targetFileName && this.fileName(segment.uri) === targetFileName) {
          fileNameMatch = { uri: segment.uri, playlistIndex, segmentIndex, matchStrategy: 'filename' };
        }
      }
    }
    return fileNameMatch;
  }

  private findSegmentIndexForTime(manifest: LivePlaylistManifest, time: number): number {
    if (manifest.segments.length === 0) return 0;
    const safeTime = Math.max(0, time);
    for (let i = 0; i < manifest.segments.length; i++) {
      const segment = manifest.segments[i];
      if (safeTime >= segment.startTime && safeTime < segment.startTime + segment.duration) {
        return i;
      }
    }
    return Math.max(0, manifest.segments.length - 1);
  }

  private getTargetDuration(items: Array<{ manifest: LivePlaylistManifest }>): number {
    let targetDuration = 2;
    for (const item of items) {
      if (item.manifest.targetDuration > targetDuration) {
        targetDuration = item.manifest.targetDuration;
      }
    }
    return targetDuration;
  }

  private isAtOrPastSourceDurationCap(maxDurationSeconds: number | undefined, segment: LivePlaylistSegment): boolean {
    return maxDurationSeconds !== undefined && maxDurationSeconds > 0 && segment.startTime >= maxDurationSeconds;
  }

  private getOutputDuration(segment: LivePlaylistSegment, maxDurationSeconds: number | undefined, selectedDuration: number): number {
    if (maxDurationSeconds === undefined || maxDurationSeconds <= 0) {
      return segment.duration;
    }
    const remainingSourceDuration = Math.max(0, maxDurationSeconds - segment.startTime);
    const remainingSelectedDuration = Math.max(0, maxDurationSeconds - selectedDuration);
    return Math.max(0, Math.min(segment.duration, remainingSourceDuration, remainingSelectedDuration));
  }

  private formatDuration(duration: number): string {
    if (isNaN(duration)) return '0';
    return (duration.toFixed(3) || '0').replace(/0+$/, '').replace(/\.$/, '');
  }

  private fileName(uri: string): string {
    if (!uri) return '';
    const clean = uri.split('?')[0];
    const slash = clean.lastIndexOf('/');
    return slash >= 0 ? clean.substring(slash + 1) : clean;
  }

  private shorten(value: string): string {
    if (!value) return '';
    if (value.length <= 140) return value;
    return value.substring(0, 90) + '...' + value.substring(value.length - 35);
  }

  private log(message: string, data: Record<string, unknown>): void {
    console.info('[FSHLS ' + FAST_STREAM_DEBUG_ID + '] ' + message + ' ' + JSON.stringify(data));
  }
}
