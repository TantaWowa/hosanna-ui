import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ThumbnailManager } from './ThumbnailManager';
import type { ThumbnailTiles, TileInfo, IVttThumbnailCue } from './ThumbnailManager';

describe('ThumbnailManager', () => {
  let manager: ThumbnailManager;

  beforeEach(() => {
    manager = new ThumbnailManager();
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  describe('setActive', () => {
    it('resets state when active is false', () => {
      manager.setActive(true, { '1080': [{ initial_time: 0, final_time: 100 }] });
      expect(manager.hasThumbnails).toBe(true);

      manager.setActive(false);
      expect(manager.hasThumbnails).toBe(false);
      expect(manager.getThumbnailInfoForPosition(1)).toEqual({
        isValid: false,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        url: '',
      });
    });

    it('sets hasThumbnails false when active with empty tiles', () => {
      manager.setActive(true, {});
      expect(manager.hasThumbnails).toBe(false);
    });

    it('sets hasThumbnails true when active with non-empty tiles', () => {
      const tiles: ThumbnailTiles = {
        '1080': [{ initial_time: 0, final_time: 60 }],
      };
      manager.setActive(true, tiles);
      expect(manager.hasThumbnails).toBe(true);
    });
  });

  describe('setActiveFromVttCues', () => {
    it('resets when cues is undefined', () => {
      manager.setActiveFromVttCues([{ start: 0, end: 1, url: 'u', x: 0, y: 0, w: 100, h: 56 }]);
      expect(manager.hasThumbnails).toBe(true);
      manager.setActiveFromVttCues(undefined);
      expect(manager.hasThumbnails).toBe(false);
    });

    it('resets when cues is empty array', () => {
      manager.setActiveFromVttCues([]);
      expect(manager.hasThumbnails).toBe(false);
    });

    it('activates from VTT cues and sets hasThumbnails true', () => {
      const cues: IVttThumbnailCue[] = [
        { start: 0, end: 5, url: 'https://thumb/0.jpg', x: 0, y: 0, w: 160, h: 90 },
        { start: 5, end: 10, url: 'https://thumb/1.jpg', x: 0, y: 0, w: 160, h: 90 },
      ];
      manager.setActiveFromVttCues(cues);
      expect(manager.hasThumbnails).toBe(true);
    });
  });

  describe('getThumbnailInfoForPosition (VTT)', () => {
    it('returns invalid when no VTT cues are set', () => {
      manager.setActive(true, {});
      expect(manager.getThumbnailInfoForPosition(1)).toEqual({
        isValid: false,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        url: '',
      });
    });

    it('returns matching cue when position is within cue range', () => {
      const cues: IVttThumbnailCue[] = [
        { start: 0, end: 5, url: 'https://a.jpg', x: 10, y: 20, w: 160, h: 90 },
        { start: 5, end: 10, url: 'https://b.jpg', x: 0, y: 0, w: 320, h: 180 },
      ];
      manager.setActiveFromVttCues(cues);

      expect(manager.getThumbnailInfoForPosition(2)).toEqual({
        isValid: true,
        x: 10,
        y: 20,
        w: 160,
        h: 90,
        url: 'https://a.jpg',
      });
      expect(manager.getThumbnailInfoForPosition(7)).toEqual({
        isValid: true,
        x: 0,
        y: 0,
        w: 320,
        h: 180,
        url: 'https://b.jpg',
      });
    });

    it('returns invalid when position is before first cue', () => {
      const cues: IVttThumbnailCue[] = [
        { start: 10, end: 20, url: 'https://a.jpg', x: 0, y: 0, w: 160, h: 90 },
      ];
      manager.setActiveFromVttCues(cues);
      expect(manager.getThumbnailInfoForPosition(5)).toEqual({
        isValid: false,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        url: '',
      });
    });

    it('returns last cue when position is beyond last cue end', () => {
      const cues: IVttThumbnailCue[] = [
        { start: 0, end: 5, url: 'https://first.jpg', x: 1, y: 2, w: 160, h: 90 },
        { start: 5, end: 10, url: 'https://last.jpg', x: 3, y: 4, w: 320, h: 180 },
      ];
      manager.setActiveFromVttCues(cues);
      const result = manager.getThumbnailInfoForPosition(100);
      expect(result.isValid).toBe(true);
      expect(result.url).toBe('https://last.jpg');
      expect(result.x).toBe(3);
      expect(result.y).toBe(4);
      expect(result.w).toBe(320);
      expect(result.h).toBe(180);
    });

    it('returns last cue when position equals last cue start but is beyond last cue end', () => {
      const cues: IVttThumbnailCue[] = [
        { start: 10, end: 20, url: 'https://last.jpg', x: 0, y: 0, w: 160, h: 90 },
      ];
      manager.setActiveFromVttCues(cues);
      const result = manager.getThumbnailInfoForPosition(25);
      expect(result.isValid).toBe(true);
      expect(result.url).toBe('https://last.jpg');
    });
  });

  describe('getThumbnailInfoForPosition (tiles)', () => {
    it('maps a 10-second HLS image cadence to the interval-start thumbnail', () => {
      const tile: TileInfo = {
        initial_time: 0,
        final_time: 400,
        duration: 200,
        width: 320,
        height: 180,
        htiles: 5,
        vtiles: 4,
        tiles: [
          ['https://thumbs.example/sprite0.jpg', 0, ''],
          ['https://thumbs.example/sprite1.jpg', 200, ''],
        ],
      };
      manager.setActive(true, { hls: [tile] });

      expect(manager.getThumbnailInfoForPosition(49.999)).toMatchObject({
        url: 'https://thumbs.example/sprite0.jpg',
        x: 1280,
        y: 0,
      });
      expect(manager.getThumbnailInfoForPosition(50)).toMatchObject({
        url: 'https://thumbs.example/sprite0.jpg',
        x: 0,
        y: 180,
      });
      expect(manager.getThumbnailInfoForPosition(199.999)).toMatchObject({
        url: 'https://thumbs.example/sprite0.jpg',
        x: 1280,
        y: 540,
      });
      expect(manager.getThumbnailInfoForPosition(200)).toMatchObject({
        url: 'https://thumbs.example/sprite1.jpg',
        x: 0,
        y: 0,
      });
    });

    it('returns invalid when no tile bucket matches position', () => {
      const tiles: ThumbnailTiles = {
        '1080': [
          {
            initial_time: 0,
            final_time: 10,
            duration: 10,
            width: 160,
            height: 90,
            htiles: 5,
            vtiles: 4,
            tiles: [['https://sprite0.jpg', 0, '']],
          },
        ],
      };
      manager.setActive(true, tiles);
      expect(manager.getThumbnailInfoForPosition(50)).toEqual({
        isValid: false,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        url: '',
      });
    });

    it('returns invalid when tile bucket has invalid tile data (no duration)', () => {
      const tiles: ThumbnailTiles = {
        '1080': [
          {
            initial_time: 0,
            final_time: 10,
            width: 160,
            height: 90,
            htiles: 5,
            vtiles: 4,
            tiles: [['https://s.jpg', 0, '']],
          },
        ],
      };
      manager.setActive(true, tiles);
      expect(manager.getThumbnailInfoForPosition(1).isValid).toBe(false);
    });

    it('returns correct sprite coordinates for position in first tile', () => {
      const tile: TileInfo = {
        initial_time: 0,
        final_time: 10,
        duration: 10,
        width: 160,
        height: 90,
        htiles: 5,
        vtiles: 4,
        tiles: [['https://sprite0.jpg', 0, '']],
      };
      manager.setActive(true, { '1080': [tile] });
      const result = manager.getThumbnailInfoForPosition(0);
      expect(result.isValid).toBe(true);
      expect(result.url).toBe('https://sprite0.jpg');
      expect(result.w).toBe(160);
      expect(result.h).toBe(90);
      expect(result.x).toBe(0);
      expect(result.y).toBe(0);
    });

    it('returns correct sprite coordinates for position in second tile (row/col)', () => {
      const tile: TileInfo = {
        initial_time: 0,
        final_time: 10,
        duration: 10,
        width: 160,
        height: 90,
        htiles: 5,
        vtiles: 4,
        tiles: [['https://sprite0.jpg', 0, '']],
      };
      manager.setActive(true, { '1080': [tile] });
      // 20 tiles per sprite, timePerTile = 0.5s. Position 2.5s → tile index 5. htiles=5 → col=0, row=1 → x=0, y=90
      const result = manager.getThumbnailInfoForPosition(2.5);
      expect(result.isValid).toBe(true);
      expect(result.x).toBe(0);
      expect(result.y).toBe(90);
      expect(result.w).toBe(160);
      expect(result.h).toBe(90);
    });

    it('returns correct sprite when position falls in second sprite', () => {
      const tile: TileInfo = {
        initial_time: 0,
        final_time: 30,
        duration: 10,
        width: 160,
        height: 90,
        htiles: 5,
        vtiles: 4,
        tiles: [
          ['https://sprite0.jpg', 0, ''],
          ['https://sprite1.jpg', 10, ''],
          ['https://sprite2.jpg', 20, ''],
        ],
      };
      manager.setActive(true, { '1080': [tile] });
      const result = manager.getThumbnailInfoForPosition(15);
      expect(result.isValid).toBe(true);
      expect(result.url).toBe('https://sprite1.jpg');
    });
  });
});
