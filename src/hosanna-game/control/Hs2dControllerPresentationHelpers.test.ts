import { describe, expect, it, vi } from 'vitest';
import {
  bindHs2dControllerPresentation,
  createHs2dDungeonControllerPresentation,
  createHs2dRacingControllerPresentation,
} from './Hs2dControllerPresentationHelpers';

describe('Hs2dControllerPresentationHelpers', () => {
  it('owns install, publish, and cleanup as one idempotent binding', () => {
    const host = {
      setControllerPresentation: vi.fn(),
      publishControllerPresentation: vi.fn(),
    };
    const presentation = createHs2dDungeonControllerPresentation(() => ({ health: 80 }));
    const binding = bindHs2dControllerPresentation(host, presentation);

    expect(host.setControllerPresentation).toHaveBeenCalledWith(presentation);
    binding.publish();
    expect(host.publishControllerPresentation).toHaveBeenCalledOnce();

    binding.dispose();
    binding.dispose();
    binding.publish();
    expect(host.setControllerPresentation).toHaveBeenLastCalledWith();
    expect(host.setControllerPresentation).toHaveBeenCalledTimes(2);
    expect(host.publishControllerPresentation).toHaveBeenCalledOnce();
  });

  it('can leave presentation ownership with a parent controller', () => {
    const host = {
      setControllerPresentation: vi.fn(),
      publishControllerPresentation: vi.fn(),
    };
    const binding = bindHs2dControllerPresentation(host, createHs2dRacingControllerPresentation(), false);

    binding.publish();
    binding.dispose();
    expect(host.setControllerPresentation).not.toHaveBeenCalled();
    expect(host.publishControllerPresentation).not.toHaveBeenCalled();
  });

  it('builds the shared dungeon and racing presets with live state hooks', () => {
    const dungeon = createHs2dDungeonControllerPresentation(index => ({ heroName: 'Hero ' + String(index + 1) }));
    const racing = createHs2dRacingControllerPresentation(() => ({ speed: 123 }));

    expect(dungeon.id).toBe('gauntlet-dungeon');
    expect(dungeon.renderHtml(1, 'session')).toContain('Hero 2');
    expect(dungeon.getState?.(0)).toEqual({ heroName: 'Hero 1' });
    expect(racing.id).toBe('outrun');
    expect(racing.renderHtml(0, 'session')).toContain('data-hs2d-state="speed"');
    expect(racing.getState?.(0)).toEqual({ speed: 123 });
    expect(racing.motion).toMatchObject({ control: 'steering', rangeDegrees: 45 });
    expect(racing.buttonLabels).toEqual({ a: 'Gas', b: 'Brake' });
  });
});
