import { describe, expect, it } from 'vitest';
import { ISGNGroup, ISGNPoster } from '../sg-api';
import { SGAnimatedPosterManager } from './SGAnimatedPosterManager';

function createNodes(): { root: ISGNGroup; poster: ISGNPoster } {
  const poster = {} as ISGNPoster;
  const root = {
    appendChild: () => true,
    createChild: () => poster,
    removeChild: () => true,
  } as unknown as ISGNGroup;
  return { root, poster };
}

describe('SGAnimatedPosterManager', () => {
  it('applies clipping and frame translation from offsets', () => {
    const { root, poster } = createNodes();
    const manager = new SGAnimatedPosterManager(root, poster);

    manager.configure({
      spriteSheetUri: 'pkg:/sprites/player.png',
      frameOffsets: [[0, 0], [64, 0], [128, 0]],
      width: 64,
      height: 80,
      frameDurationMs: 100,
      loopMode: 'loop',
      isPlaying: false,
    });
    manager.setFrame(2);

    expect(root.clippingRect).toEqual([0, 0, 64, 80]);
    expect((root as unknown as { width: number; height: number }).width).toBe(64);
    expect((root as unknown as { width: number; height: number }).height).toBe(80);
    expect(poster.uri).toBe('pkg:/sprites/player.png');
    expect(poster.translation).toEqual([-128, 0]);
  });

  it('creates and owns an internal poster when only a root group is provided', () => {
    const { root, poster } = createNodes();
    const manager = new SGAnimatedPosterManager(root);

    manager.configure({
      spriteSheetUri: 'pkg:/sprites/player.png',
      frameOffsets: [[0, 0], [64, 0]],
      width: 64,
      height: 80,
      frameDurationMs: 100,
      loopMode: 'loop',
      isPlaying: false,
    });

    expect(manager.poster).toBe(poster);
    expect(poster.uri).toBe('pkg:/sprites/player.png');
  });

  it('loops to the first frame when advancing past the last frame', () => {
    const { root, poster } = createNodes();
    const manager = new SGAnimatedPosterManager(root, poster);

    manager.configure({
      spriteSheetUri: 'pkg:/sprites/player.png',
      frameOffsets: [[0, 0], [64, 0]],
      width: 64,
      height: 80,
      frameDurationMs: 100,
      loopMode: 'loop',
      isPlaying: true,
    });

    manager.tick(100);
    expect(manager.currentFrameIndex).toBe(1);
    manager.tick(100);
    expect(manager.currentFrameIndex).toBe(0);
  });

  it('stops on the last frame for once mode', () => {
    const { root, poster } = createNodes();
    const manager = new SGAnimatedPosterManager(root, poster);

    manager.configure({
      spriteSheetUri: 'pkg:/sprites/player.png',
      frameOffsets: [[0, 0], [64, 0]],
      width: 64,
      height: 80,
      frameDurationMs: 100,
      loopMode: 'once',
      isPlaying: true,
    });

    manager.tick(100);
    manager.tick(100);

    expect(manager.currentFrameIndex).toBe(1);
    expect(manager.isPlaying).toBe(false);
  });

  it('ping-pongs between edge frames', () => {
    const { root, poster } = createNodes();
    const manager = new SGAnimatedPosterManager(root, poster);

    manager.configure({
      spriteSheetUri: 'pkg:/sprites/player.png',
      frameOffsets: [[0, 0], [64, 0], [128, 0]],
      width: 64,
      height: 80,
      frameDurationMs: 100,
      loopMode: 'ping-pong',
      isPlaying: true,
    });

    manager.tick(100);
    expect(manager.currentFrameIndex).toBe(1);
    manager.tick(100);
    expect(manager.currentFrameIndex).toBe(2);
    manager.tick(100);
    expect(manager.currentFrameIndex).toBe(1);
  });
});
