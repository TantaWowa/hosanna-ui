import { describe, it, expect } from 'vitest';
import {
  createThumbnailTilesFromVttString,
  extractBaseUrlFromTrackUrl,
  timeToSeconds,
  determineTileInfoMainProps,
  determineDurationFromTiles,
  parseVttThumbnailsToCues
} from './thumbnailsUtils';
import type { TileInfo } from '../../../lib/video/ThumbnailManager';
import { VTT_STRING_LONG } from './vttStrings.test';

describe('extractBaseUrlFromTrackUrl', () => {
  it('returns base url for a valid track url', () => {
    expect(extractBaseUrlFromTrackUrl('https://example.com/path/to/file.vtt')).toBe('https://example.com/path/to/');
  });
  it('returns empty string for empty input', () => {
    expect(extractBaseUrlFromTrackUrl('')).toBe('');
  });
  it('returns empty string for invalid format', () => {
    expect(extractBaseUrlFromTrackUrl('file.vtt')).toBe('');
  });
});

describe('timeToSeconds', () => {
  it('parses MM:SS', () => {
    expect(timeToSeconds('01:23')).toBe(83);
  });
  it('parses MM:SS.sss', () => {
    expect(timeToSeconds('01:23.456')).toBe(83.456);
  });
  it('parses HH:MM:SS', () => {
    expect(timeToSeconds('01:02:03')).toBe(3723);
  });
  it('parses HH:MM:SS.sss', () => {
    expect(timeToSeconds('01:02:03.789')).toBe(3723.789);
  });
  it('returns 0 for invalid format', () => {
    expect(timeToSeconds('invalid')).toBe(0);
  });
});

describe('determineTileInfoMainProps', () => {
  it('extracts initial_time, width, height, htiles, vtiles from VTT lines', () => {
    const lines = [
      'WEBVTT',
      '',
      '00:00.000 --> 00:10.000',
      'thumbs.jpg#xywh=0,0,160,90',
      '00:10.000 --> 00:20.000',
      'thumbs.jpg#xywh=160,0,160,90',
      '00:20.000 --> 00:30.000',
      'thumbs.jpg#xywh=0,90,160,90'
    ];
    const tileInfo: TileInfo = {
      htiles: 0, vtiles: 0, width: 0, height: 0, duration: 0, initial_time: 0, final_time: 0, tiles: []
    };
    determineTileInfoMainProps(lines, tileInfo);
    expect(tileInfo.initial_time).toBe(0);
    expect(tileInfo.width).toBe(160);
    expect(tileInfo.height).toBe(90);
    expect(tileInfo.htiles).toBe(2);
    expect(tileInfo.vtiles).toBe(2);
    expect(tileInfo.tiles?.length).toBe(0);
    expect(tileInfo.final_time).toBe(0);
    expect(tileInfo.duration).toBe(0);
  });
});

describe('determineDurationFromTiles', () => {
  it('returns 0 for empty tiles', () => {
    expect(determineDurationFromTiles([], 10)).toBe(0);
  });
  it('returns final_time - startTime for one tile', () => {
    expect(determineDurationFromTiles([['img.jpg', 3, '']], 10)).toBe(7);
  });
  it('returns endTime - startTime for more than one tile', () => {
    expect(determineDurationFromTiles([['img.jpg', 2, ''], ['img2.jpg', 4, '']], 10)).toBe(2);
    expect(determineDurationFromTiles([['img.jpg', 2, ''], ['img2.jpg', 4, '']], 20)).toBe(2);
    expect(determineDurationFromTiles([['img.jpg', 3, ''], ['img2.jpg', 6, '']], 1000)).toBe(3);
  });
});

describe('createThumbnailTilesFromVttString, short string', () => {
  const vttString = [
    'WEBVTT',
    '',
    '00:00.000 --> 00:10.000',
    'thumbs.jpg#xywh=0,0,160,90',
    '00:10.000 --> 00:20.000',
    'thumbs.jpg#xywh=160,0,160,90'
  ].join('\n');

  it('returns undefined for empty vttString', () => {
    expect(createThumbnailTilesFromVttString('', 'http://base/')).toBeUndefined();
  });

  it('parses VTT and returns ThumbnailTiles', () => {
    const result = createThumbnailTilesFromVttString(vttString, 'http://base/', 'tile1');
    expect(result).toBeDefined();
    expect(Object.keys(result!).length).toBe(1);
    // eslint-disable-next-line no-prototype-builtins
    expect(result?.hasOwnProperty('tile1')).toBe(true);
    expect(result?.tile1).toBeInstanceOf(Array);
    expect(result?.tile1[0].isEmpty).toBeUndefined();
    expect(result?.tile1[0].bandwidth).toBeUndefined();
    expect(result?.tile1[0].tiles?.length).toBe(1);
    expect(result?.tile1[0].width).toBe(160);
    expect(result?.tile1[0].height).toBe(90);
    expect(result?.tile1[0].htiles).toBe(2);
    expect(result?.tile1[0].vtiles).toBe(1);
    expect(result?.tile1[0].initial_time).toBe(0);
    expect(result?.tile1[0].final_time).toBe(20);
    expect(result?.tile1[0].duration).toBe(20);
    expect(result?.tile1[0].tiles?.[0]?.[0]).toBe('http://base/thumbs.jpg');
    expect(result?.tile1[0].tiles?.[0]?.[1]).toBe(0);
    expect(result?.tile1[0].tiles?.[0]?.[2]).toBe('');
  });
});

describe('createThumbnailTilesFromVttString, long string', () => {
  it('parses VTT and returns ThumbnailTiles', () => {
    const result = createThumbnailTilesFromVttString(VTT_STRING_LONG, 'http://base/', 'tile_2');
    expect(result).toBeDefined();
    expect(Object.keys(result!).length).toBe(1);
    // eslint-disable-next-line no-prototype-builtins
    expect(result?.hasOwnProperty('tile_2')).toBe(true);
    expect(result?.tile_2[0].isEmpty).toBeUndefined();
    expect(result?.tile_2[0].bandwidth).toBeUndefined();
    expect(result?.tile_2).toBeInstanceOf(Array);
    expect(result?.tile_2[0].tiles?.length).toBe(8);
    expect(result?.tile_2[0].width).toBe(320);
    expect(result?.tile_2[0].height).toBe(180);
    expect(result?.tile_2[0].htiles).toBe(5);
    expect(result?.tile_2[0].vtiles).toBe(4);
    expect(result?.tile_2[0].initial_time).toBe(0);
    expect(result?.tile_2[0].final_time).toBe(1514);
    expect(result?.tile_2[0].duration).toBe(200);
    expect(result?.tile_2[0].tiles?.[0]?.[0]).toBe('http://base/thumb-tile_1.jpg');
    expect(result?.tile_2[0].tiles?.[0]?.[1]).toBe(0);
    expect(result?.tile_2[0].tiles?.[0]?.[2]).toBe('');
    expect(result?.tile_2[0].tiles?.[3]?.[1]).toBe(600);
    expect(result?.tile_2[0].tiles?.[7]?.[0]).toBe('http://base/thumb-tile_8.jpg');
  });
});

describe('parseVttThumbnailsToCues', () => {
  const baseUrl = 'http://base/';
  const vttString = [
    'WEBVTT',
    '',
    '00:00.000 --> 00:10.000',
    'thumbs.jpg#xywh=0,0,160,90',
    '00:10.000 --> 00:20.000',
    'thumbs.jpg#xywh=160,0,160,90',
    '00:20.000 --> 00:30.000',
    'thumbs.jpg#xywh=0,90,160,90'
  ].join('\n');

  it('returns empty array for empty vttString', () => {
    expect(parseVttThumbnailsToCues('', baseUrl)).toEqual([]);
  });

  it('parses VTT and returns cues with correct fields', () => {
    const cues = parseVttThumbnailsToCues(vttString, baseUrl);
    expect(cues.length).toBe(3);
    expect(cues[0]).toMatchObject({
      start: 0,
      end: 10,
      url: 'http://base/thumbs.jpg',
      x: 0,
      y: 0,
      w: 160,
      h: 90
    });
    expect(cues[1]).toMatchObject({
      start: 10,
      end: 20,
      url: 'http://base/thumbs.jpg',
      x: 160,
      y: 0,
      w: 160,
      h: 90
    });
    expect(cues[2]).toMatchObject({
      start: 20,
      end: 30,
      url: 'http://base/thumbs.jpg',
      x: 0,
      y: 90,
      w: 160,
      h: 90
    });
  });

  it('ignores lines without valid time/image', () => {
    const vttStringWithNotes = [
      'WEBVTT',
      'NOTE this is a note',
      '',
      '00:00.000 --> 00:10.000',
      'thumbs.jpg#xywh=0,0,160,90',
      'invalid line',
      '00:10.000 --> 00:20.000',
      'thumbs.jpg#xywh=160,0,160,90'
    ].join('\n');
    const cues = parseVttThumbnailsToCues(vttStringWithNotes, baseUrl);
    expect(cues.length).toBe(2);
  });

  it('returns empty array if no cues found', () => {
    const vttStringNoCues = [
      'WEBVTT',
      '',
      'NOTE this is a note',
      '',
      'invalid line'
    ].join('\n');
    expect(parseVttThumbnailsToCues(vttStringNoCues, baseUrl)).toEqual([]);
  });
});
