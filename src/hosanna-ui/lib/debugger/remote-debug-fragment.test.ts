import { describe, expect, it } from 'vitest';
import { computeDataMapValues, serializeFragmentSGTree } from './remote-debug-fragment';

describe('fragment image serialization', () => {
  it('exposes Poster readiness and dimensions for deterministic image assertions', () => {
    const poster = {
      id: 'poster',
      uri: 'pkg:/assets/poster.jpg',
      loadStatus: 'ready',
      width: 384,
      height: 216,
      loadWidth: 384,
      loadHeight: 216,
      bitmapWidth: 1280,
      bitmapHeight: 720,
      subtype: () => 'Poster',
      Keys: () => [],
      getField: () => undefined,
      getChildCount: () => 0,
      getChildren: () => [],
      update: () => undefined,
    };

    expect(serializeFragmentSGTree(poster, undefined)).toMatchObject({
      id: 'poster',
      label: 'Poster',
      image: {
        uri: 'pkg:/assets/poster.jpg',
        loadStatus: 'ready',
        width: 384,
        height: 216,
        loadWidth: 384,
        loadHeight: 216,
        bitmapWidth: 1280,
        bitmapHeight: 720,
      },
    });
  });

  it('omits image state when a Poster has no URI', () => {
    const poster = {
      id: 'emptyPoster',
      uri: '   ',
      loadStatus: 'none',
      subtype: () => 'Poster',
      Keys: () => [],
      getField: () => undefined,
      getChildCount: () => 0,
      getChildren: () => [],
      update: () => undefined,
    };

    expect(serializeFragmentSGTree(poster, undefined)).not.toHaveProperty('image');
  });
});


describe('fragment bound node serialization', () => {
  it('represents circular Effect bindings by identity without changing the item', () => {
    const effect = { id: 'rounded', _hid: 'effect-1', subtype: () => 'Effect', parent: undefined as unknown };
    effect.parent = { children: [effect] };
    const item = { posterEffect: effect, posterUrl: 'pkg:/assets/poster.jpg' };
    const values = computeDataMapValues({ poster: { effect: 'posterEffect', uri: 'posterUrl' } }, item);

    expect(values).toEqual({
      poster: {
        effect: { path: 'posterEffect', value: { id: 'rounded', _hid: 'effect-1', subtype: 'Effect' } },
        uri: { path: 'posterUrl', value: 'pkg:/assets/poster.jpg' },
      },
    });
    expect(() => JSON.stringify(values)).not.toThrow();
    expect(item.posterEffect).toBe(effect);
  });

  it('preserves ordinary scalar and array binding values', () => {
    const item = { title: 'City', radius: [8, 56, 8, 56], count: 4 };
    const values = computeDataMapValues({ poster: { title: 'title', radius: 'radius', count: 'count' } }, item);
    expect(values?.poster).toEqual({
      title: { path: 'title', value: 'City' },
      radius: { path: 'radius', value: item.radius },
      count: { path: 'count', value: 4 },
    });
  });
});
