import { beforeAll, describe, expect, it } from 'vitest';
import { addWebGlobals } from './sg-global-functions-web';
import type { WebSGEffect } from './WebSGEffect';
import type { WebSGFloatArrayFieldInterpolator } from './WebSGFloatArrayFieldInterpolator';
import { WebSGGroup } from './WebSGGroup';

describe('FloatArrayFieldInterpolator', () => {
  beforeAll(() => addWebGlobals());

  function fixture() {
    const parent = new WebSGGroup();
    const shape = CreateObject<WebSGEffect>('roSGNode', 'Effect');
    shape.id = 'shape';
    const track = CreateObject<WebSGFloatArrayFieldInterpolator>('roSGNode', 'FloatArrayFieldInterpolator');
    parent.appendChild(shape);
    parent.appendChild(track);
    track.fieldToInterp = 'shape.borderRadius';
    track.key = [0, 0.5, 1];
    track.keyValue = [[90, 0, 50, 0], [0, 80, 0, 100], [90, 0, 50, 0]];
    return { shape, track };
  }

  it('constructs the measured nonvisual hierarchy and interpolates every corner on the Ultra 4850X, OS 16.0.4', () => {
    const { shape, track } = fixture();
    expect(shape.isSubtype('Group')).toBe(false);
    expect(track.isSubtype('BaseFieldInterpolator')).toBe(true);
    expect(track.isSubtype('Node')).toBe(true);
    expect(track.focusable).toBe(false);
    track.fraction = 0.25;
    expect(shape.borderRadius).toEqual([45, 40, 25, 50]);
    track.fraction = 0.375;
    expect(shape.borderRadius).toEqual([22.5, 60, 12.5, 75]);
    track.fraction = 0.5;
    expect(shape.borderRadius).toEqual([0, 80, 0, 100]);
    track.fraction = 1;
    expect(shape.borderRadius).toEqual([90, 0, 50, 0]);
  });

  it('mirrors a reversed track, clamps, accepts descending keys and skips mismatched arrays', () => {
    const { shape, track } = fixture();
    track.key = [0.25, 0.75];
    track.keyValue = [[0, 0], [80, 60]];
    track.reverse = true;
    track.fraction = 0.375;
    expect(shape.borderRadius).toEqual([60, 45]);
    track.fraction = 2;
    expect(shape.borderRadius).toEqual([0, 0]);
    track.key = [1, 0];
    track.fraction = 0.25;
    expect(shape.borderRadius).toEqual([20, 15]);
    track.keyValue = [[20], [80, 80]];
    track.fraction = 0.5;
    expect(shape.borderRadius).toEqual([20, 15]);
  });
});
