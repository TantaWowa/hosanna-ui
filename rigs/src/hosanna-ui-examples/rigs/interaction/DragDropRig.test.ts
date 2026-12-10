/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Direction } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { DragDropRigView } from './DragDropRig';

describe('DragDropRigView', () => {
  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' },
        },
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

  it('commits the remotely selected target while retaining tile focus ownership', () => {
    const rig = new DragDropRigView() as any;
    const onIntent = tileIntentHandler(rig);

    onIntent({ intent: 'start', input: 'key' });
    onIntent({ intent: 'move', input: 'key', direction: Direction.Right });
    onIntent({ intent: 'drop', input: 'key' });

    expect(rig.isCarrying).toBe(false);
    expect(rig.committedTargetId).toBe('east');
    expect(rig.tilePosition).toEqual([1375, 475]);
    expect(rig.status).toContain('Dropped in EAST');
  });

  it('rolls back to the pickup position when carrying is cancelled', () => {
    const rig = new DragDropRigView() as any;
    const onIntent = tileIntentHandler(rig);
    const originalPosition = [...rig.tilePosition];

    onIntent({ intent: 'start', input: 'key' });
    onIntent({ intent: 'move', input: 'key', direction: Direction.Down });
    onIntent({ intent: 'cancel', input: 'key' });

    expect(rig.isCarrying).toBe(false);
    expect(rig.committedTargetId).toBeUndefined();
    expect(rig.tilePosition).toEqual(originalPosition);
    expect(rig.status).toContain('Cancelled');
  });

  it('uses pointer coordinates to select and commit a passive zone', () => {
    const rig = new DragDropRigView() as any;
    const onIntent = tileIntentHandler(rig);

    onIntent({
      intent: 'start',
      input: 'pointer',
      sceneX: 900,
      sceneY: 520,
    });
    onIntent({
      intent: 'move',
      input: 'pointer',
      sceneX: 1490,
      sceneY: 540,
    });
    onIntent({
      intent: 'drop',
      input: 'pointer',
      sceneX: 1490,
      sceneY: 540,
    });

    expect(rig.committedTargetId).toBe('east');
    expect(rig.tilePosition).toEqual([1375, 475]);
  });
});

function tileIntentHandler(rig: any): (event: Record<string, unknown>) => void {
  const tile = rig.getViews().find((struct: any) => struct.state?.id === 'dragDropTile');
  return tile.state.onIntent;
}
