import { describe, expect, it } from 'vitest';
import { RiveArtboard, RiveLinearAnimation } from './RiveFileParser';
import { interpolateRiveTrack, RiveTimeline } from './RiveTimeline';

const animation: RiveLinearAnimation = {
  name: 'test',
  fps: 60,
  durationFrames: 60,
  startFrame: 0,
  endFrame: 60,
  durationMs: 1000,
  speed: 1,
  loopValue: 1,
  tracks: [
    {
      objectId: 1,
      propertyKey: 13,
      keyframes: [
        { frame: 0, value: 0, interpolationType: 1, interpolatorId: -1 },
        { frame: 60, value: 100, interpolationType: 1, interpolatorId: -1 },
      ],
    },
  ],
};

const artboard: RiveArtboard = {
  name: 'test',
  width: 100,
  height: 100,
  originX: 0,
  originY: 0,
  objects: [],
  animations: [animation],
};

describe('RiveTimeline', () => {
  it('plays once and stops at the end', () => {
    const timeline = new RiveTimeline(animation);
    timeline.loopMode = 'once';
    timeline.play();
    const result = timeline.advance(1200);
    expect(result.didComplete).toBe(true);
    expect(timeline.progress).toBe(1);
    expect(timeline.isPlaying).toBe(false);
  });

  it('loops and ping-pongs within an exact progress range', () => {
    const timeline = new RiveTimeline(animation);
    timeline.setRange(0.2, 0.8);
    timeline.loopMode = 'ping-pong';
    timeline.play();
    timeline.advance(500);
    expect(timeline.progress).toBeCloseTo(0.7);
    timeline.advance(300);
    expect(timeline.progress).toBeCloseTo(0.6);
  });

  it('moves smoothly to an exact timeline point in either direction', () => {
    const timeline = new RiveTimeline(animation);
    timeline.setProgress(0.9);
    timeline.moveToProgress(0.25, 500);
    timeline.advance(250);
    expect(timeline.progress).toBeGreaterThan(0.25);
    expect(timeline.progress).toBeLessThan(0.9);
    timeline.advance(250);
    expect(timeline.progress).toBeCloseTo(0.25);
    expect(timeline.isPlaying).toBe(false);
  });

  it('interpolates official frame-based tracks', () => {
    expect(
      interpolateRiveTrack(animation.tracks[0], animation, artboard, 0.35)
    ).toBeCloseTo(35);
  });

  it('honors hold interpolation from the starting keyframe', () => {
    const track = {
      ...animation.tracks[0],
      keyframes: [
        { frame: 0, value: 10, interpolationType: 0, interpolatorId: -1 },
        { frame: 60, value: 90, interpolationType: 1, interpolatorId: -1 },
      ],
    };
    expect(interpolateRiveTrack(track, animation, artboard, 0.5)).toBe(10);
  });
});
