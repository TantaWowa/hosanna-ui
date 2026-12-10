/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addWebGlobals } from '../sg/sg-global-functions-web';
import {
  getWebSceneDesignCoordinates,
  getWebSceneDesignDelta,
} from './web-design-resolution';

describe('web-design-resolution pointer helpers', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  beforeEach(() => {
    (globalThis as any).SetGlobalAA({
      __hs_design_width: 1920,
      __hs_design_height: 1080,
    });
  });

  it('converts browser coordinates into design coordinates using the rendered scene scale', () => {
    const sceneDiv = document.createElement('div');
    sceneDiv.getBoundingClientRect = () => ({
      left: 20,
      top: 10,
      width: 960,
      height: 540,
      right: 980,
      bottom: 550,
      x: 20,
      y: 10,
      toJSON: () => ({}),
    });

    expect(getWebSceneDesignCoordinates(sceneDiv, 260, 145)).toEqual({ x: 480, y: 270 });
  });

  it('converts browser deltas into design deltas using the rendered scene scale', () => {
    const sceneDiv = document.createElement('div');
    sceneDiv.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 960,
      height: 540,
      right: 960,
      bottom: 540,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    expect(getWebSceneDesignDelta(sceneDiv, 12, -18)).toEqual({ deltaX: 24, deltaY: -36 });
  });

  it.each(['rokuhd'])(
    'keeps %s pointer coordinates in the canonical FHD renderer space',
    (devicePreset) => {
      (globalThis as any).SetGlobalAA({
        __hs_design_width: 1280,
        __hs_design_height: 720,
        __hs_device_preset: devicePreset,
        __hs_device_orientation: 'landscape',
      });
      const sceneDiv = document.createElement('div');
      sceneDiv.getBoundingClientRect = () => ({
        left: 100,
        top: 50,
        width: 1920,
        height: 1080,
        right: 2020,
        bottom: 1130,
        x: 100,
        y: 50,
        toJSON: () => ({}),
      });

      expect(getWebSceneDesignCoordinates(sceneDiv, 1060, 590)).toEqual({ x: 960, y: 540 });

      sceneDiv.getBoundingClientRect = () => ({
        left: 100,
        top: 50,
        width: 1280,
        height: 720,
        right: 1380,
        bottom: 770,
        x: 100,
        y: 50,
        toJSON: () => ({}),
      });

      expect(getWebSceneDesignCoordinates(sceneDiv, 740, 410)).toEqual({ x: 960, y: 540 });
      expect(getWebSceneDesignDelta(sceneDiv, 10, -20)).toEqual({ deltaX: 15, deltaY: -30 });
    },
  );
});
