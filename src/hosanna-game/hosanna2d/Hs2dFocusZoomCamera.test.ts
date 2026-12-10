import { describe, expect, it } from 'vitest';
import { Hs2dFocusZoomCamera } from './Hs2dFocusZoomCamera';

function createRig(zoom = 2): Hs2dFocusZoomCamera {
  return new Hs2dFocusZoomCamera({
    screenWidth: 1280,
    screenHeight: 720,
    worldWidth: 2000,
    worldHeight: 1200,
    minZoom: 1,
    maxZoom: 3,
    zoom,
    zoomPerSecond: 1.6,
  });
}

describe('Hs2dFocusZoomCamera', () => {
  it('derives the viewport from the screen size and zoom', () => {
    const rig = createRig(2);

    expect(rig.zoom).toBe(2);
    expect(rig.viewportWidth).toBe(640);
    expect(rig.viewportHeight).toBe(360);
  });

  it('clamps zoom on construction, setZoom, and held adjustments', () => {
    const rig = createRig(9);
    expect(rig.zoom).toBe(3);

    rig.setZoom(0.1);
    expect(rig.zoom).toBe(1);

    rig.adjustZoom(1, 500); // +0.8
    expect(rig.zoom).toBeCloseTo(1.8);
    rig.adjustZoom(-1, 250); // -0.4
    expect(rig.zoom).toBeCloseTo(1.4);
    rig.adjustZoom(0, 1000);
    expect(rig.zoom).toBeCloseTo(1.4);
    for (let i = 0; i < 20; i++) rig.adjustZoom(1, 1000);
    expect(rig.zoom).toBe(3);
  });

  it('centers the focus point and clamps to world bounds', () => {
    const rig = createRig(2);

    rig.focus(1000, 600);
    expect(rig.x).toBe(1000 - 320);
    expect(rig.y).toBe(600 - 180);

    rig.focus(0, 0);
    expect(rig.x).toBe(0);
    expect(rig.y).toBe(0);

    rig.focus(2000, 1200);
    expect(rig.x).toBe(2000 - 640);
    expect(rig.y).toBe(1200 - 360);
  });

  it('never goes negative when the world is smaller than the viewport', () => {
    const rig = new Hs2dFocusZoomCamera({
      screenWidth: 1280,
      screenHeight: 720,
      worldWidth: 400,
      worldHeight: 300,
      minZoom: 1,
      maxZoom: 2,
    });

    rig.focus(200, 150);
    expect(rig.x).toBe(0);
    expect(rig.y).toBe(0);
  });

  it('update combines held zoom and focus in one tick', () => {
    const rig = createRig(2);

    rig.update(500, { zoomDirection: 1, focusX: 1000, focusY: 600 });

    expect(rig.zoom).toBeCloseTo(2.8);
    expect(rig.x).toBeCloseTo(1000 - rig.viewportWidth / 2);
    expect(rig.y).toBeCloseTo(600 - rig.viewportHeight / 2);
  });
});
