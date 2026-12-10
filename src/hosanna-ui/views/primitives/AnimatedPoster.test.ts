/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimatedPosterView } from './AnimatedPoster';
import { prepareUITestEnv } from '../../lib/test-utils';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

describe('AnimatedPosterView', () => {
  let view: AnimatedPosterView;
  let root: any;
  let poster: any;

  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {
        timerService: {
          registerTickable: vi.fn(),
          unregisterTickable: vi.fn(),
        },
      },
    });
    view = new AnimatedPosterView();
    root = {
      appendChild: vi.fn().mockReturnValue(true),
      createChild: vi.fn().mockImplementation((type: unknown) => {
        return type === 'Poster' ? poster : {};
      }),
      removeChild: vi.fn().mockReturnValue(true),
    };
    poster = {};
    vi.spyOn(view as any, 'reserveRenderer').mockImplementation((type: unknown) => {
      return type === 'Group' ? root : {};
    });
    vi.spyOn(view as any, 'releasePooledNode').mockImplementation(() => undefined);
  });

  it('creates a group renderer with an internal child poster', () => {
    const renderer = (view as any).createRenderer();

    expect(renderer).toBe(root);
    expect(root.createChild).toHaveBeenCalledWith('Poster');
  });

  it('configures the animated poster manager during render', () => {
    (view as any).createRenderer();
    view.setState({
      spriteSheetUri: 'pkg:/sprites/player.png',
      frameOffsets: [[0, 0], [64, 0]],
      width: 64,
      height: 80,
      frameDurationMs: 120,
      loopMode: 'loop',
      isPlaying: true,
    });

    view.render({});

    expect(root.clippingRect).toEqual([0, 0, 64, 80]);
    expect(poster.uri).toBe('pkg:/sprites/player.png');
    expect(poster.translation).toEqual([0, 0]);
  });
});
