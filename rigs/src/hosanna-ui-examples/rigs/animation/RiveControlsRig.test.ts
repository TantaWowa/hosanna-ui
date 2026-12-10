import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { RiveControlsRigView } from './RiveControlsRig';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

function flattenStructs(
  structs: ViewStruct<ViewState>[]
): ViewStruct<ViewState>[] {
  const result: ViewStruct<ViewState>[] = [];
  for (const struct of structs) {
    result.push(struct);
    result.push(...flattenStructs(struct._children));
  }
  return result;
}

describe('RiveControlsRig shared slider', () => {
  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' },
        },
        riveManager: { ensureFile: vi.fn(), areAssetsReady: vi.fn(() => true) },
        timerService: { registerTickable: vi.fn(), unregisterTickable: vi.fn(), setTimeout: vi.fn(), clearTimeout: vi.fn() },
        instancePool: {
          get: vi.fn((_key: string, ctor: new () => unknown) => new ctor()),
          release: vi.fn(),
          getClassDefaults: vi.fn(() => ({})),
        },
        notificationCenter: {
          subscribe: vi.fn(),
          unsubscribe: vi.fn(),
          dispatch: vi.fn(),
        },
      },
    });
  });

  it('retains Rive progress ownership when the shared slider changes value', () => {
    const rig = new RiveControlsRigView();
    const structs = flattenStructs(
      (rig as unknown as { getViews(): ViewStruct<ViewState>[] }).getViews()
    );
    const scrubber = structs.find(struct => struct.state?.id === 'riveScrubber');
    const progressLabel = structs.find(struct => struct.state?.id === 'riveScrubProgress');
    const sliderState = scrubber?.state as
      | (ViewState & { onValueChange?: (event: { value: number }) => void })
      | undefined;
    const onValueChange = sliderState?.onValueChange;

    expect(progressLabel?.state.text).toContain('0%');
    expect(onValueChange).toBeTypeOf('function');

    onValueChange?.({ value: 0.75 });

    expect(rig.progress).toBe(0.75);
  });
});
