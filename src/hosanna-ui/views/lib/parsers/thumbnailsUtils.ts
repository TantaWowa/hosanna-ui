import { ThumbnailTiles, TileInfo, IVttThumbnailCue } from '../../../lib/video/ThumbnailManager';

/**
 * Creates thumbnail tiles from a VTT string.
 * @param vttString The VTT string to parse.
 * @param baseUrl The base URL to prepend to image paths.
 * @param tileId The ID for the tile set.
 * @returns A ThumbnailTiles object or undefined if parsing fails.
 */
export function createThumbnailTilesFromVttString(vttString: string, baseUrl: string, tileId = 'default_tile_id'): ThumbnailTiles | undefined {
  if (!vttString) {
    console.info('No VTT string provided, returning undefined');
    return undefined;
  }

  const lines = vttString.split('\n').map(line => line.trim());

  const tileInfo: TileInfo = {
    htiles: 0,
    vtiles: 0,
    width: 0,
    height: 0,
    duration: 0,
    initial_time: 0,
    final_time: 0,
    tiles: []
  };

  const result: ThumbnailTiles = {};
  result[tileId] = [tileInfo];

  determineTileInfoMainProps(lines, tileInfo);

  let final_time = tileInfo.final_time || 0;
  const tiles = tileInfo.tiles ?? [];
  let i = 0;
  let isNewTile = true;
  let lastImagePath = '';
  while (i < lines.length) {
    const line = lines[i].trim();
    const startsWithWebVTT = line.startsWith('WEBVTT');
    if (startsWithWebVTT) {
      i++;
      continue;
    }
    const isEmpty = line === '';
    const startsWithNote = line.startsWith('NOTE');
    if (isEmpty || startsWithNote) {
      i++;
      continue;
    }

    const timeMatch = lines[i].match(/^(\d{2}:\d{2}(?::\d{2})?\.\d{3}) --> (\d{2}:\d{2}(?::\d{2})?\.\d{3})$/);

    if (timeMatch) {
      const startTime = timeToSeconds(timeMatch[1]);
      const endTime = timeToSeconds(timeMatch[2]);
      const imageLine = lines[i + 1];

      if (final_time < endTime) {
        final_time = endTime;
      }

      if (imageLine) {
        const [imagePath, fragment] = imageLine.split('#');
        const xywhMatch = fragment?.match(/xywh=(\d+),(\d+),(\d+),(\d+)/);
        isNewTile = imagePath !== lastImagePath;

        if (xywhMatch && isNewTile) {
          tiles.push([baseUrl + imagePath, startTime, '']);
          lastImagePath = imagePath;
          i++; // skip image line as it has been processed
        }
      }
    }

    i++;
  }

  tileInfo.final_time = final_time;
  tileInfo.duration = determineDurationFromTiles(tiles, final_time);
  return result;
};

/**
 * Extracts the base URL from a given track URL.
 * @param trackUrl The full URL of the track.
 * @returns The base URL, or an empty string if the input is invalid.
 */
export function extractBaseUrlFromTrackUrl(trackUrl: string): string {
  if (!trackUrl) {
    console.warn('No track URL provided, returning empty string');
    return '';
  }

  const parts = trackUrl.split('/');
  if (parts.length < 2) {
    console.warn('Invalid track URL format, returning empty string');
    return '';
  }
  parts.pop(); // Remove the last part (file name)
  return parts.join('/') + '/';
}

/**
 * Parses a VTT thumbnails file and returns a list of cues with absolute image URLs and xywh cropping data.
 */
export function parseVttThumbnailsToCues(vttString: string, baseUrl: string): IVttThumbnailCue[] {
  if (!vttString) {
    console.info('No VTT string provided, returning empty cues');
    return [];
  }
  const lines = vttString.split('\n').map(line => line.trim());
  const cues: IVttThumbnailCue[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isEmpty = line.length === 0;
    const startsWithWebVTT = line.startsWith('WEBVTT');
    const startsWithNote = line.startsWith('NOTE');

    if (isEmpty || startsWithWebVTT || startsWithNote) continue;

    const timeMatch = line.match(/^(\d{2}:\d{2}(?::\d{2})?\.\d{3}) --> (\d{2}:\d{2}(?::\d{2})?\.\d{3})$/);
    console.info(`Processing line ${i}: ${line}, timeMatch: ${timeMatch}`);
    if (timeMatch) {
      const startTime = timeToSeconds(timeMatch[1]);
      const endTime = timeToSeconds(timeMatch[2]);
      console.info(`Start time: ${startTime}, End time: ${endTime}`);
      const imageLine = lines[i + 1];
      if (!imageLine) continue;
      const [imagePath, fragment] = imageLine.split('#');
      const xywhMatch = fragment?.match(/xywh=(\d+),(\d+),(\d+),(\d+)/);
      console.info(`Image line: ${imageLine}, xywhMatch: ${xywhMatch}`);
      if (imagePath && xywhMatch) {
        const x = specificParseInt(xywhMatch[1]);
        const y = specificParseInt(xywhMatch[2]);
        const w = specificParseInt(xywhMatch[3]);
        const h = specificParseInt(xywhMatch[4]);
        const url = baseUrl + imagePath;
        console.info(`Image URL: ${url}, Coordinates: ${x}, ${y}, ${w}, ${h}`);
        cues.push({ 'start': startTime, 'end': endTime, url, x, y, w, h });
        i++; // Skip processed image line
      }
    }
  }

  return cues;
}


/**
 * Converts a time string in the format "MM:SS", "MM:SS.sss", "HH:MM:SS" or "HH:MM:SS.sss" to seconds.
 * @param time The time string to convert.
 * @returns The total number of seconds.
 */
export function timeToSeconds(time: string): number {
  const parts = time.split(':');
  if (parts.length === 2) {
    const [min, sec] = time.split(':');
    return specificParseInt(min) * 60 + specificParseFloat(sec);
  } else if (parts.length === 3) {
    const [hour, min, sec] = time.split(':');
    return specificParseInt(hour) * 3600 + specificParseInt(min) * 60 + specificParseFloat(sec);
  }
  console.warn(`Invalid time format: ${time}`);
  return 0;
}


/**
 * Determines the main properties of the tile info from the VTT lines.
 * @param lines The lines of the VTT file.
 * @param tileInfo The TileInfo object to populate.
 * @returns void
 * properties to determine are: initial_time, width, height, htiles, vtiles
 */
export function determineTileInfoMainProps(lines: string[], tileInfo: TileInfo): void {
  let isInitialTimeDetermined = false;
  let isTileWidthHeightDetermined = false;
  let htiles = 0;
  let vtiles = 0;
  let isNewTile = false;
  let lastImagePath = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const startsWithWebVTT = line.startsWith('WEBVTT');
    if (startsWithWebVTT) {
      continue;
    }
    const isEmpty = line === '';
    const startsWithNote = line.startsWith('NOTE');
    if (isEmpty || startsWithNote) {
      continue;
    }

    if (!isInitialTimeDetermined) {
      const timeMatch = line.match(/^(\d{2}:\d{2}\.\d{3}) --> (\d{2}:\d{2}\.\d{3})$/);
      if (timeMatch) {
        const startTime = timeToSeconds(timeMatch[1]);
        tileInfo.initial_time = startTime;
        isInitialTimeDetermined = true;
        // console.info(`Initial time determined: ${tileInfo.initial_time}, continue to next line`);
        continue;
      }
    }

    if (!isTileWidthHeightDetermined) {
      const xywhMatch = line.match(/xywh=(\d+),(\d+),(\d+),(\d+)/);
      if (xywhMatch) {
        tileInfo.width = specificParseInt(xywhMatch[3]);
        tileInfo.height = specificParseInt(xywhMatch[4]);
        isTileWidthHeightDetermined = true;
        // console.info(`Tile width and height determined: ${tileInfo.width}x${tileInfo.height}, continue line processing`);
      }
    }

    if (line.includes('#')) {
      const [imagePath, fragment] = line.split('#');
      const xywhMatch = fragment?.match(/xywh=(\d+),(\d+),(\d+),(\d+)/);
      isNewTile = imagePath !== lastImagePath && lastImagePath !== '';

      if (isNewTile) {
        // console.info(`New tile detected, so we can set htiles and vtiles values and break the loop`);
        tileInfo.htiles = tileInfo.width ? Math.round(htiles / (tileInfo.width)) : 0;
        tileInfo.vtiles = tileInfo.height ? Math.round(vtiles / (tileInfo.height)) : 0;
        break;
      }

      if (xywhMatch && !isNewTile) {
        /* eslint-disable @typescript-eslint/no-explicit-any */
        const values = (xywhMatch as any[]).map(item => specificParseInt(item));
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const [_, x, y, w, h] = values;
        if (htiles < x + w) {
          htiles = x + w;
        }
        if (vtiles < y + h) {
          vtiles = y + h;
        }
      }
      lastImagePath = imagePath;
    }
  }

  if (!isNewTile) {
    // console.info(`Lines include no new tile (one sprite for all), so we can set htiles and vtiles values`);
    tileInfo.htiles = tileInfo.width ? Math.round(htiles / (tileInfo.width)) : 0;
    tileInfo.vtiles = tileInfo.height ? Math.round(vtiles / (tileInfo.height)) : 0;
  }
}

/**
 * Determines the duration for the TileInfo based on the thumbnail tiles.
 * @param tiles The thumbnail tiles
 * @param final_time The final time to consider
 * @returns The duration in seconds
 */
export function determineDurationFromTiles(tiles: [string, number, string][], final_time: number): number {
  if (!tiles || tiles.length === 0) {
    return 0;
  } else if (tiles.length === 1) {
    const startTime = tiles[0][1];
    return final_time - startTime;
  } else {
    const startTime = tiles[0][1];
    const endTime = tiles[1][1];
    return endTime - startTime;
  }
}


/**
 *! The functions specificParseInt and specificParseFloat are utility workaround functions that parse strings into numbers while handling specific edge cases.
 *! Once the issue with parsing numbers in the transpiled code is resolved, these functions can be replaced with standard parsing methods.
 */
/**
 * Parses a string to an integer, returning 0 for specific cases.
 * @param value The string value to parse.
 * @returns The parsed integer or 0 if the value is '00', '00.000', or '0'.
 */
export function specificParseInt(value: string | undefined): number {
  if (value === '00' || value === '00.000' || value === '0') {
    return 0;
  } else if (value) {
    return parseInt(value, 10) ?? 0;
  }
  return 0;
}


/**
 * Parses a string to a float, returning 0 for specific cases.
 * @param value The string value to parse.
 * @returns The parsed float or 0 if the value is '00', '00.000', or '0'.
 */
export function specificParseFloat(value: string | undefined): number {
  if (value === '00' || value === '00.000' || value === '0') {
    return 0;
  } else if (value) {
    return parseFloat(value) || 0;
  }
  return 0;
}