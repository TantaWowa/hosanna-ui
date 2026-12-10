import { LivePlaylistManifest, LivePlaylistSegment } from './LivePlaylistTypes';

export class M3u8MediaPlaylistParser {
  parse(text: string, sourceUrl: string): LivePlaylistManifest {
    const lines = text.split('\n').map((line) => line.trim()).filter((line) => line.length > 0);
    const segments: LivePlaylistSegment[] = [];
    let targetDuration = 2;
    let mediaSequence = 0;
    let nextDuration = 0;
    let nextTitle = '';
    let pendingDiscontinuity = false;
    let currentMapUri = '';
    let currentKeyLine = '';
    let pendingRawTags: string[] = [];
    let currentTime = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith('#EXT-X-TARGETDURATION:')) {
        targetDuration = this.parseNumberAfterColon(line, targetDuration);
      } else if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
        mediaSequence = Math.floor(this.parseNumberAfterColon(line, mediaSequence));
      } else if (line.startsWith('#EXT-X-DISCONTINUITY')) {
        pendingDiscontinuity = true;
      } else if (line.startsWith('#EXT-X-MAP:')) {
        currentMapUri = this.rewriteUriAttribute(line, sourceUrl);
      } else if (line.startsWith('#EXT-X-KEY:')) {
        currentKeyLine = this.rewriteUriAttribute(line, sourceUrl);
      } else if (line.startsWith('#EXTINF:')) {
        const parsed = this.parseExtInf(line);
        nextDuration = parsed.duration;
        nextTitle = parsed.title;
      } else if (line.startsWith('#')) {
        if (!this.shouldDropTag(line)) {
          pendingRawTags.push(this.rewriteUriAttribute(line, sourceUrl));
        }
      } else {
        const duration = nextDuration > 0 ? nextDuration : targetDuration;
        const segment: LivePlaylistSegment = {
          uri: this.resolveUri(line, sourceUrl),
          duration,
          title: nextTitle,
          discontinuityBefore: pendingDiscontinuity,
          mapUri: currentMapUri,
          keyLine: currentKeyLine,
          rawTags: pendingRawTags,
          startTime: currentTime,
        };
        segments.push(segment);
        currentTime += duration;
        nextDuration = 0;
        nextTitle = '';
        pendingDiscontinuity = false;
        pendingRawTags = [];
      }
    }

    return {
      sourceUrl,
      targetDuration,
      mediaSequence,
      segments,
    };
  }

  private parseNumberAfterColon(line: string, fallback: number): number {
    const index = line.indexOf(':');
    if (index < 0) return fallback;
    return parseFloat(line.substring(index + 1)) || fallback;
  }

  private parseExtInf(line: string): { duration: number; title: string } {
    const value = line.substring('#EXTINF:'.length);
    const commaIndex = value.indexOf(',');
    const durationText = commaIndex >= 0 ? value.substring(0, commaIndex) : value;
    return {
      duration: parseFloat(durationText) || 0,
      title: commaIndex >= 0 ? value.substring(commaIndex + 1) : '',
    };
  }

  private shouldDropTag(line: string): boolean {
    return line === '#EXTM3U'
      || line.startsWith('#EXT-X-VERSION')
      || line.startsWith('#EXT-X-PLAYLIST-TYPE')
      || line.startsWith('#EXT-X-TARGETDURATION')
      || line.startsWith('#EXT-X-MEDIA-SEQUENCE')
      || line.startsWith('#EXT-X-ENDLIST')
      || line.startsWith('#EXT-X-INDEPENDENT-SEGMENTS')
      || line.startsWith('#EXT-X-ALLOW-CACHE');
  }

  private rewriteUriAttribute(line: string, baseUrl: string): string {
    const marker = 'URI="';
    const start = line.indexOf(marker);
    if (start < 0) return line;
    const valueStart = start + marker.length;
    const valueEnd = line.indexOf('"', valueStart);
    if (valueEnd < 0) return line;
    const uri = line.substring(valueStart, valueEnd);
    const resolved = this.resolveUri(uri, baseUrl);
    return line.substring(0, valueStart) + resolved + line.substring(valueEnd);
  }

  private resolveUri(uri: string, baseUrl: string): string {
    if (uri.startsWith('http://') || uri.startsWith('https://') || uri.startsWith('data:')) {
      return uri;
    }
    const queryIndex = baseUrl.indexOf('?');
    const cleanBase = queryIndex >= 0 ? baseUrl.substring(0, queryIndex) : baseUrl;
    if (uri.startsWith('/')) {
      const protocolIndex = cleanBase.indexOf('://');
      if (protocolIndex < 0) return uri;
      const pathStart = cleanBase.indexOf('/', protocolIndex + 3);
      const origin = pathStart >= 0 ? cleanBase.substring(0, pathStart) : cleanBase;
      return origin + uri;
    }
    const lastSlash = cleanBase.lastIndexOf('/');
    const prefix = lastSlash >= 0 ? cleanBase.substring(0, lastSlash + 1) : '';
    return prefix + uri;
  }
}
