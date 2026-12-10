export interface ThumbnailInfo {
  isValid: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  url?: string;
}

export interface TileInfo {
  isEmpty?: boolean;
  initial_time?: number;
  final_time?: number;
  duration?: number;
  width?: number;
  height?: number;
  htiles?: number;
  vtiles?: number;
  bandwidth?: number;
  tiles?: [string, number, string][];
}

export interface ThumbnailTiles {
  [key: string]: Array<TileInfo>;
}

/**
 * Cue information parsed directly from a VTT thumbnails track.
 */
export interface IVttThumbnailCue {
  start: number;
  end: number;
  url: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export class ThumbnailManager {
  public hasThumbnails = false;
  private thumbnailTiles: ThumbnailTiles = {};
  private vttCues: IVttThumbnailCue[] | undefined = undefined;

  constructor() { }

  /**
   * Activates the manager and attaches it to a video player instance.
   * @param active Whether the manager should be active.
   * @param thumbnailsTiles The thumbnail tiles data.
   */
  setActive(active: boolean, thumbnailsTiles: ThumbnailTiles = {}): void {
    if (!active) {
      console.debug('Resetting ThumbnailManager');
      this.hasThumbnails = false;
      this.thumbnailTiles = {};
      this.vttCues = undefined;
    } else {
      console.debug('Setting ThumbnailManager active');
      this.thumbnailTiles = thumbnailsTiles;
      this.vttCues = undefined;
      this.hasThumbnails = Object.keys(this.thumbnailTiles).length > 0;
    }
  }

  /**
   * Activates the manager using VTT cues parsed externally.
   */
  setActiveFromVttCues(cues: IVttThumbnailCue[] | undefined): void {
    if (!cues || cues.length === 0) {
      this.setActive(false);
      return;
    }
    console.debug('Setting ThumbnailManager active from VTT cues');
    this.vttCues = cues;
    this.thumbnailTiles = {};
    this.hasThumbnails = true;
  }

  /**
   * Retrieves the closest matching thumbnail for a given video position.
   * @param position - The current playback position in seconds.
   * @returns ThumbnailInfo or an invalid placeholder.
   */
  getThumbnailInfoForPosition(position: number): ThumbnailInfo {
    console.debug(`Fetching thumbnail for position: ${position}`);
    // Prefer direct VTT cues if present
    if (this.vttCues && this.vttCues.length > 0) {
      const cue = this.findVttCueForPosition(position);
      if (!cue) {
        return { isValid: false, x: 0, y: 0, w: 0, h: 0, url: '' };
      }
      return { isValid: true, x: cue.x, y: cue.y, w: cue.w, h: cue.h, url: cue.url };
    }

    const tileBucket = this.findTileBucketForPosition(position);
    if (!tileBucket || !tileBucket.tiles) {
      return { isValid: false, x: 0, y: 0, w: 0, h: 0, url: '' };
    }

    const { spriteIndex, tileIndexInSprite } = this.getSpriteAndTileIndexForPosition(position, tileBucket);
    if (spriteIndex === -1 || tileIndexInSprite === -1) {
      return { isValid: false, x: 0, y: 0, w: 0, h: 0, url: '' };
    }

    const [spriteUrl, ,] = tileBucket.tiles[spriteIndex];
    const rowCol = this.getRowColumnForIndex(tileIndexInSprite, tileBucket);
    const x = rowCol[0] * (tileBucket.width ?? 0);
    const y = rowCol[1] * (tileBucket.height ?? 0);

    return {
      isValid: !!spriteUrl,
      x,
      y,
      w: tileBucket.width ?? 0,
      h: tileBucket.height ?? 0,
      url: spriteUrl,
    };
  }

  /**
   * Finds the VTT cue that matches the given position.
   * @param position - The video playback position.
   * @returns The matching VttThumbnailCue, the last cue if position is beyond all cues, or undefined.
   */
  private findVttCueForPosition(position: number): IVttThumbnailCue | undefined {
    if (!this.vttCues || this.vttCues.length === 0) return undefined;
    for (const cue of this.vttCues) {
      if (position >= cue.start && position < cue.end) {
        return cue;
      }
    }

    // If position is beyond all cues, return the last cue (latest thumbnail)
    const lastCue = this.vttCues[this.vttCues.length - 1];
    if (lastCue && position >= lastCue.start) {
      console.debug(`Position ${position} is beyond last cue (end: ${lastCue.end}), returning last cue thumbnail`);
      return lastCue;
    }

    return undefined;
  }

  /**
   * Finds the appropriate TileInfo bucket for the given position.
   * @param position - The video playback position.
   * @returns The matching TileInfo or undefined.
   */
  private findTileBucketForPosition(position: number): TileInfo | undefined {
    for (const key in this.thumbnailTiles) {
      const tileArray = this.thumbnailTiles[key];
      for (const tile of tileArray) {
        console.debug(`Checking tile: initial_time=${tile.initial_time}, final_time=${tile.final_time}`);
        if (
          tile.initial_time !== undefined &&
          tile.final_time !== undefined &&
          position >= tile.initial_time &&
          position < tile.final_time
        ) {
          console.debug(`Found matching tile bucket: ${key}`);
          return tile;
        }
      }
    }
    console.warn(`No tile bucket found for position: ${position}`);
    return undefined;
  }

  /**
   * Calculates the sprite index and tile index within that sprite for a given position.
   * @param position - The playback position.
   * @param tile - The tile information object.
   * @returns An object with spriteIndex and tileIndexInSprite.
   */
  private getSpriteAndTileIndexForPosition(position: number, tile: TileInfo): { spriteIndex: number; tileIndexInSprite: number } {
    if (!tile.tiles || !tile.duration || tile.duration <= 0 || !tile.htiles || !tile.vtiles) {
      console.warn(`Invalid tile data for position: ${position}`);
      return { spriteIndex: -1, tileIndexInSprite: -1 };
    }

    // Find the sprite that covers the position
    let spriteIndex = -1;
    for (let i = 0; i < tile.tiles.length; i++) {
      const [, spriteStartTime,] = tile.tiles[i];
      const spriteEndTime = spriteStartTime + (tile.duration ?? 0);
      if (position >= spriteStartTime && position < spriteEndTime) {
        spriteIndex = i;
        break;
      }
    }

    if (spriteIndex === -1) {
      console.warn(`No sprite found for position: ${position}`);
      return { spriteIndex: -1, tileIndexInSprite: -1 };
    }

    // Calculate tile index within the sprite
    const [, spriteStartTime,] = tile.tiles[spriteIndex];
    const numTilesPerSprite = (tile.htiles ?? 0) * (tile.vtiles ?? 0);
    const timePerTile = (tile.duration ?? 0) / numTilesPerSprite;

    if (timePerTile <= 0) {
      console.warn(`Invalid time per tile for position: ${position}`);
      return { spriteIndex, tileIndexInSprite: -1 };
    }

    const adjustedPosition = position - spriteStartTime;
    const tileIndexInSprite = Math.floor(adjustedPosition / timePerTile);

    if (tileIndexInSprite < 0 || tileIndexInSprite >= numTilesPerSprite) {
      console.warn(`Out of bounds tile index: ${tileIndexInSprite} for position: ${position}`);
      return { spriteIndex, tileIndexInSprite: -1 };
    }

    return { spriteIndex, tileIndexInSprite };
  }

  /**
   * Determines the row and column for a given tile index within a sprite.
   * @param index - The tile index within the sprite.
   * @param tile - The tile information object.
   * @returns A tuple [column, row].
   */
  private getRowColumnForIndex(index: number, tile: TileInfo): [number, number] {
    const htiles = tile.htiles ?? 1; // Default to 1 if undefined
    const col = index % htiles;
    const row = Math.floor(index / htiles);
    return [col, row];
  }
}