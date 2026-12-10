/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareUITestEnv } from '../../lib/test-utils';
import { ViewAnimator } from '../../lib/animation';
import { ViewPhase } from '../../lib/renderer-api';
import { SpinnerView } from './Spinner';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({ PlatformTaskAppInitializer: {}, default: {} }));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../lib/animation', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/animation')>(),
  ViewAnimator: vi.fn(function () { return { start: vi.fn(), stop: vi.fn() }; }),
}));
vi.mock('../primitives/Image', () => ({ Image: (state: unknown) => ({ state }) }));

describe('Spinner image animation', () => {
  beforeEach(() => {
    prepareUITestEnv({});
    vi.clearAllMocks();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('animates the fallback image and stops it when inactive or hibernated', () => {
    const view = new SpinnerView();
    const renderer: any = {};
    vi.spyOn(view, 'getSubViewRenderer').mockReturnValue(renderer);
    const image = (view as any).getViews()[0].state;
    expect(image.id).toBe('spinnerImage');
    const animator = vi.mocked(ViewAnimator).mock.results[0].value;
    expect(animator.start).toHaveBeenCalledOnce();
    view.active = false;
    expect((view as any).getViews()[0].state.visible).toBe(false);
    expect(animator.stop).toHaveBeenCalledOnce();
    view.active = true;
    (view as any).getViews();
    const restartedAnimator = vi.mocked(ViewAnimator).mock.results[1].value;
    (view as any).onViewPhaseChange(ViewPhase.Hibernating);
    expect(restartedAnimator.stop).toHaveBeenCalledOnce();
  });

  it('starts after child layout when the renderer was unavailable during composition and mounting', () => {
    const view = new SpinnerView();
    const childRenderer = vi.spyOn(view, 'getSubViewRenderer').mockReturnValue(undefined);
    (view as any).getViews();
    (view as any).onViewPhaseChange(ViewPhase.Mounted);
    expect(ViewAnimator).not.toHaveBeenCalled();
    childRenderer.mockReturnValue({} as any);
    view.layoutChildren();
    expect(ViewAnimator).toHaveBeenCalledOnce();
    expect(vi.mocked(ViewAnimator).mock.results[0].value.start).toHaveBeenCalledOnce();
    view.layoutChildren();
    expect(ViewAnimator).toHaveBeenCalledOnce();
  });
});
