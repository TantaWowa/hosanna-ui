import { beforeEach, expect, it, vi } from 'vitest';
import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { SimpleAddRemoveReuseRigViewView } from './SimpleAddRemoveReuseRigView';
import { SimpleTabChildViewView } from './SimpleTabChildView';

const pool = { get: vi.fn(), release: vi.fn(), getClassDefaults: vi.fn(() => ({})) };

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  prepareUITestEnv({
    __hs_container: {
      hosannaDevice: {
        resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' },
      },
      instancePool: pool,
      notificationCenter: { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() },
      viewManager: { registerControlWithError: vi.fn() },
    },
  });
  vi.spyOn(BaseExampleScreenView.prototype, 'onInputEvent').mockImplementation(() => {});
});

it('performs one pooled add or remove for each complete Select gesture', () => {
  const rig = new SimpleAddRemoveReuseRigViewView();
  const child = new SimpleTabChildViewView();
  pool.get.mockReturnValue(child);
  vi.spyOn(child, 'setState').mockImplementation(() => {});
  vi.spyOn(child, 'release').mockImplementation(() => {});
  vi.spyOn(rig, 'addSubView').mockImplementation(() => {});
  vi.spyOn(rig, 'addChild').mockImplementation(() => {});
  vi.spyOn(rig, 'removeSubView').mockImplementation(() => {});
  vi.spyOn(rig, 'removeChild').mockImplementation(() => {});
  const select = () => {
    for (const isKeyPress of [false, true]) {
      rig.onInputEvent({
        type: HsInputEventType.Key, timestamp: 0, key: Key.Ok, isKeyPress,
        keyState: isKeyPress ? KeyState.Press : KeyState.Release, direction: Direction.None, view: rig,
      });
    }
  };

  select();
  expect(pool.get).toHaveBeenCalledWith('SimpleTabChildViewView', SimpleTabChildViewView);
  expect(rig.addChild).toHaveBeenCalledOnce();
  expect(rig.removeChild).not.toHaveBeenCalled();
  expect(child.release).not.toHaveBeenCalled();

  select();
  expect(rig.removeChild).toHaveBeenCalledExactlyOnceWith(child);
  expect(child.release).toHaveBeenCalledOnce();

  select();
  expect(rig.addChild).toHaveBeenCalledTimes(2);
  expect(child.release).toHaveBeenCalledOnce();
  expect(pool.release).not.toHaveBeenCalled();
});
