import { TileInfo } from '@hs-src/hosanna-ui/lib/video/ThumbnailManager';

export interface TileInfoDictionary {
  [key: string]: TileInfo[];
}


export class HlsParser {
  /**
   * Fetches and parses an HLS manifest to extract thumbnail information.
   * @param url - The URL of the HLS manifest to fetch.
   * @returns A promise resolving to a TileInfoDictionary containing thumbnail data.
   */
  public async fetchAndParseManifest(url: string): Promise<TileInfoDictionary> {
    try {

      const manifestText = await this.fetchManifest(url);
      return await this.parseThumbnailsFromManifest(manifestText, url);
    } catch (error) {
      console.error(`Failed to parse manifest from ${url}:`, error);
      return {};
    }
  }

  /**
   * Fetches the text content of a manifest from a given URL.
   * @param url - The URL to fetch the manifest from.
   * @returns A promise resolving to the manifest text.
   * @throws Error if the fetch fails.
   */
  private async fetchManifest(url: string): Promise<string> {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}: ${response.statusText}`);
    }
    return response.text();
  }

  /**
   * Parses thumbnail information from an HLS manifest.
   * @param manifestText - The text content of the HLS manifest.
   * @param baseUri - The base URI for resolving relative URLs.
   * @returns A TileInfoDictionary with parsed thumbnail data.
   */
  private async parseThumbnailsFromManifest(manifestText: string, baseUri: string): Promise<TileInfoDictionary> {
    //TODO hack to fix transpiling issue
    // return undefined;
    const tileInfoDict: TileInfoDictionary = {};
    const lines = manifestText.split("\n").map((line) => line.trim());

    for (const line of lines) {
      if (line.startsWith("#EXT-X-IMAGE-STREAM-INF")) {
        const uriMatch = line.match(/URI="([^"]+)"/);
        const bandwidthMatch = line.match(/BANDWIDTH=(\d+)/);
        const resolutionMatch = line.match(/RESOLUTION=(\d+x\d+)/);

        if (!uriMatch) {
          console.warn(`Missing URI in #EXT-X-IMAGE-STREAM-INF: ${line}`);
          continue;
        }

        const thumbnailPlaylistUri = new URL(uriMatch[1], baseUri).href;
        console.info(`Found thumbnail playlist: ${thumbnailPlaylistUri}`);

        try {
          const thumbnailPlaylistText = await this.fetchManifest(thumbnailPlaylistUri);
          const parsedTiles = this.parseThumbnailPlaylist(
            thumbnailPlaylistText,
            thumbnailPlaylistUri,
            bandwidthMatch ? parseInt(bandwidthMatch[1], 10) : 0,
            resolutionMatch ? resolutionMatch[1] : "unknown"
          );
          Object.assign(tileInfoDict, parsedTiles);
        } catch (error) {
          console.error(`Error processing thumbnail playlist ${thumbnailPlaylistUri}:`, error);
        }
      }
    }

    if (Object.keys(tileInfoDict).length === 0) {
      console.warn("No valid #EXT-X-IMAGE-STREAM-INF entries found in manifest.");
    }
    return tileInfoDict;
  }

  /**
   * Parses a thumbnail playlist to extract tile information.
   * @param playlistText - The text content of the thumbnail playlist.
   * @param baseUri - The base URI for resolving sprite URLs.
   * @param bandwidth - The bandwidth of the stream.
   * @param resolution - The resolution string (e.g., "320x180").
   * @returns A TileInfoDictionary with the parsed tile data.
   */
  private parseThumbnailPlaylist(
    playlistText: string,
    baseUri: string,
    bandwidth: number,
    resolution: string
  ): TileInfoDictionary {
    const tileInfoDict: TileInfoDictionary = {};
    const lines = playlistText.split("\n").map((line) => line.trim());
    let currentTime = 0;

    // Collect all tiles for a single TileInfo object
    const allTiles: [string, number, string][] = [];
    let minInitialTime = Infinity;
    let maxFinalTime = -Infinity;
    let tileWidth = 320;  // Default tile width
    let tileHeight = 180; // Default tile height
    let htiles = 5;       // Default horizontal tiles
    let vtiles = 4;       // Default vertical tiles
    let totalSpriteDuration = 200; // Default sprite duration
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startsWith("#EXTINF:")) {
        const durationMatch = lines[i].match(/#EXTINF:([\d.]+)/);
        totalSpriteDuration = durationMatch ? parseFloat(durationMatch[1]) : 200.0;

        // Parse #EXT-X-TILES if present
        if (lines[i + 1]?.startsWith("#EXT-X-TILES")) {
          const tileInfoLine = lines[i + 1];
          const resolutionMatch = tileInfoLine.match(/RESOLUTION=(\d+)x(\d+)/);
          const layoutMatch = tileInfoLine.match(/LAYOUT=(\d+)x(\d+)/);

          if (resolutionMatch) {
            tileWidth = parseInt(resolutionMatch[1], 10);
            tileHeight = parseInt(resolutionMatch[2], 10);
          }
          if (layoutMatch) {
            htiles = parseInt(layoutMatch[1], 10);
            vtiles = parseInt(layoutMatch[2], 10);
          }
          i++; // Skip the #EXT-X-TILES line
        }

        // Get the sprite URL
        const spriteUrlLine = lines[i + 1]?.trim();
        if (!spriteUrlLine || spriteUrlLine.startsWith("#")) {
          console.warn(`No valid sprite URL after #EXTINF at line ${i}`);
          continue;
        }

        const spriteUrl = new URL(spriteUrlLine, baseUri).href;
        allTiles.push([spriteUrl, currentTime, ""]);
        minInitialTime = Math.min(minInitialTime, currentTime);
        maxFinalTime = Math.max(maxFinalTime, currentTime + totalSpriteDuration);

        currentTime += totalSpriteDuration;
        i++; // Skip the URL line
      }
    }

    if (allTiles.length > 0) {
      // Create a single TileInfo object for the entire playlist
      const tileInfo: TileInfo = {
        isEmpty: false,
        initial_time: minInitialTime,
        final_time: maxFinalTime,
        duration: allTiles.length > 1 ? allTiles[1][1] - allTiles[0][1] : totalSpriteDuration,
        width: tileWidth,
        height: tileHeight,
        htiles,
        vtiles,
        tiles: allTiles,
      };

      // Generate a key mimicking Roku's format
      const formattedDuration = ((tileInfo.duration ?? totalSpriteDuration) * 1000).toFixed(0);
      const formattedStartTime = minInitialTime.toFixed(6);
      const key = `hls_${bandwidth}bps_${resolution}[${htiles}x${vtiles}]${formattedDuration}_(${formattedStartTime})`;

      tileInfoDict[key] = [tileInfo];
    }

    return tileInfoDict;
  }
}
