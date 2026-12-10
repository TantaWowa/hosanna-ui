import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import type { DragEvent } from '@hs-src/hosanna-ui/hosanna-api';
import {
  DragDropControlView,
  handleDragDropEnd,
  handleDragDropStart,
  handleDragDropUpdate,
} from './DragDropControl';

describe('DragDropControlView', () => {
  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: {
          registerControlWithError: vi.fn(),
        },
      },
    });
  });

  it('emits pointer start, move, drop, and cancel intents', () => {
    const onIntent = vi.fn();
    const control = new DragDropControlView();
    control.setState({ onIntent });

    expect(handleDragDropStart(dragEvent(control, 'start'))).toBe(true);
    handleDragDropUpdate(dragEvent(control, 'update'));
    handleDragDropEnd(dragEvent(control, 'end'));
    handleDragDropEnd(dragEvent(control, 'cancel', true));

    expect(onIntent.mock.calls.map(([event]) => event.intent)).toEqual([
      'start',
      'move',
      'drop',
      'cancel',
    ]);
    expect(onIntent.mock.calls.every(([event]) => event.input === 'pointer'))
      .toBe(true);
  });

  it('picks up and drops with normalized OK input', () => {
    const onIntent = vi.fn();
    const control = new DragDropControlView();
    control.setState({ onIntent, isCarrying: false });
    const pickUp = keyEvent(Key.Ok, 'rokuRemote');

    control.onInputEvent(pickUp as never);
    control.setState({ isCarrying: true });
    const drop = keyEvent(Key.Ok, 'keyboard');
    control.onInputEvent(drop as never);

    expect(onIntent.mock.calls.map(([event]) => event.intent)).toEqual([
      'start',
      'drop',
    ]);
    expect(onIntent.mock.calls.map(([event]) => event.sourceAdapter)).toEqual([
      'rokuRemote',
      'keyboard',
    ]);
    expect(pickUp.preventDefault).toBe(true);
    expect(drop.preventDefault).toBe(true);
  });

  it('consumes arrows only while carrying and emits their semantic direction', () => {
    const onIntent = vi.fn();
    const control = new DragDropControlView();
    control.setState({ onIntent, isCarrying: false });
    const ordinaryRight = keyEvent(Key.Right, 'rokuRemote');

    control.onInputEvent(ordinaryRight as never);
    expect(ordinaryRight.preventDefault).toBe(false);
    expect(onIntent).not.toHaveBeenCalled();

    control.setState({ isCarrying: true });
    const carryingRight = keyEvent(Key.Right, 'rokuRemote');
    control.onInputEvent(carryingRight as never);

    expect(carryingRight.preventDefault).toBe(true);
    expect(onIntent).toHaveBeenCalledWith(expect.objectContaining({
      intent: 'move',
      input: 'key',
      direction: Direction.Right,
    }));
  });

  it('consumes Back as cancellation only while carrying', () => {
    const onIntent = vi.fn();
    const control = new DragDropControlView();
    control.setState({ onIntent, isCarrying: true });
    const back = keyEvent(Key.Back, 'rokuRemote');

    control.onInputEvent(back as never);

    expect(back.preventDefault).toBe(true);
    expect(onIntent).toHaveBeenCalledWith(expect.objectContaining({
      intent: 'cancel',
      input: 'key',
    }));
  });
});

function keyEvent(key: Key, sourceAdapter: string) {
  return {
    key,
    isKeyPress: true,
    preventDefault: false,
    sourceAdapter,
  };
}

function dragEvent(
  control: DragDropControlView,
  phase: DragEvent['phase'],
  cancelled = false
): DragEvent {
  return {
    type: 'drag',
    phase,
    view: control,
    sceneX: 500,
    sceneY: 400,
    startSceneX: 420,
    startSceneY: 360,
    frameDeltaX: 10,
    frameDeltaY: 5,
    totalDeltaX: 80,
    totalDeltaY: 40,
    velocityX: 0,
    velocityY: 0,
    timestamp: 1000,
    sourceAdapter: 'touch',
    cancelled,
  };
}
