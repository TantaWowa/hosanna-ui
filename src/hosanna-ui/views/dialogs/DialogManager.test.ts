/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DialogManagerView } from './DialogManager';
import type { IHosannaView, ViewState, ViewStruct } from '../lib/view-api';
import { Key } from '../../../hosanna-bridge-core/api';
import { AppUtils } from '../../../hosanna-bridge-core/AppUtils';
import { prepareUITestEnv } from '../../lib/test-utils';

beforeEach(() => {
  prepareUITestEnv({
    __hs_container: {
      deviceLayout: {
        designWidth: 1920,
        designHeight: 1080,
      },
    },
  });
});

function createDialogManagerWithNav() {
  const dialogManager = new DialogManagerView() as any;
  const navController = {
    push: vi.fn(),
  };

  dialogManager.getSubView = vi.fn().mockReturnValue(navController);
  dialogManager.focusManager = {
    setFocus: vi.fn(),
    _setFocusLocked: vi.fn(),
  };

  return { dialogManager, navController };
}

describe('DialogManagerView', () => {
  it('shows and animates a dialog by default', () => {
    const { dialogManager, navController } = createDialogManagerWithNav();
    const setShowOnScreen = vi.spyOn(dialogManager, 'setShowOnScreen').mockImplementation(() => undefined);
    const dialog = {} as ViewStruct<ViewState>;

    dialogManager.addDialog(dialog);

    expect(navController.push).toHaveBeenCalledWith(dialog, true, undefined);
    expect(dialogManager.getSubView).toHaveBeenCalledWith('dialogNavController', true);
    expect(setShowOnScreen).toHaveBeenCalledWith(true);
  });

  it('preserves an explicit non-animated override', () => {
    const { dialogManager, navController } = createDialogManagerWithNav();
    vi.spyOn(dialogManager, 'setShowOnScreen').mockImplementation(() => undefined);
    const dialog = {} as ViewStruct<ViewState>;

    dialogManager.addDialog(dialog, { animated: false });

    expect(navController.push).toHaveBeenCalledWith(dialog, false, undefined);
  });

  it('uses a requested transition style', () => {
    const { dialogManager, navController } = createDialogManagerWithNav();
    vi.spyOn(dialogManager, 'setShowOnScreen').mockImplementation(() => undefined);
    const dialog = {} as ViewStruct<ViewState>;

    dialogManager.addDialog(dialog, { transitionStyleKey: 'controls.NavController.transition.dialog' });

    expect(navController.push).toHaveBeenCalledWith(dialog, true, 'controls.NavController.transition.dialog');
  });

  it('queues presentation until the nested nav controller is available', () => {
    vi.useFakeTimers();
    const dialogManager = new DialogManagerView() as any;
    const navController = { push: vi.fn() };
    dialogManager.getSubView = vi.fn()
      .mockReturnValueOnce(undefined)
      .mockReturnValue(navController);
    dialogManager.focusManager = {
      setFocus: vi.fn(),
      _setFocusLocked: vi.fn(),
    };
    const dialog = {} as ViewStruct<ViewState>;

    try {
      dialogManager.addDialog(dialog, {
        animated: false,
        transitionStyleKey: 'controls.NavController.transition.dialog',
      });
      expect(navController.push).not.toHaveBeenCalled();

      vi.runAllTimers();

      expect(navController.push).toHaveBeenCalledWith(dialog, false, 'controls.NavController.transition.dialog');
      expect(dialogManager.focusManager.setFocus).toHaveBeenCalledWith(navController, true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports no active dialog before the nav controller has been created', () => {
    const dialogManager = new DialogManagerView() as any;
    dialogManager.getSubView = vi.fn().mockReturnValue(undefined);

    expect(dialogManager.getIsShowingDialog()).toBe(false);
    expect(dialogManager.getSubView).toHaveBeenCalledWith('dialogNavController', true);
  });

  it('ignores Back input before the nav controller has been created', () => {
    const dialogManager = new DialogManagerView() as any;
    dialogManager.getSubView = vi.fn().mockReturnValue(undefined);

    expect(() => dialogManager.onInputEvent({ key: Key.Back, isKeyPress: true })).not.toThrow();
    expect(dialogManager.getSubView).toHaveBeenCalledWith('dialogNavController', true);
  });

  it('keeps focus locked to the modal when a child page is removed and another remains', () => {
    const dialogManager = new DialogManagerView() as any;
    const navController = { numberOfViews: 1 };
    const focusManager = {
      _setFocusLocked: vi.fn(),
      _setFocusUnlocked: vi.fn(),
    };
    const dismissed = vi.fn();
    dialogManager.getSubView = vi.fn().mockReturnValue(navController);
    dialogManager.focusManager = focusManager;
    dialogManager.state.onDialogDismissed = dismissed;
    const callbacks = getDialogNavCallbacks(dialogManager);
    const removedView = {} as IHosannaView<ViewState>;

    callbacks.onViewRemoved?.(removedView);

    expect(focusManager._setFocusLocked).toHaveBeenCalledTimes(1);
    expect(focusManager._setFocusLocked).toHaveBeenCalledWith(dialogManager);
    expect(focusManager._setFocusUnlocked).not.toHaveBeenCalled();
    expect(dismissed).toHaveBeenCalledWith(removedView);
  });

  it('unlocks focus exactly once when the final dialog page is removed', () => {
    const dialogManager = new DialogManagerView() as any;
    const navController = { numberOfViews: 0 };
    const focusManager = {
      _setFocusLocked: vi.fn(),
      _setFocusUnlocked: vi.fn(),
    };
    const lastDismissed = vi.fn();
    dialogManager.getSubView = vi.fn().mockReturnValue(navController);
    dialogManager.focusManager = focusManager;
    dialogManager.state.onLastDialogDismissed = lastDismissed;
    const callbacks = getDialogNavCallbacks(dialogManager);
    const removedView = {} as IHosannaView<ViewState>;

    callbacks.onViewRemoved?.(removedView);
    callbacks.onLastViewRemoved?.(removedView);

    expect(focusManager._setFocusLocked).not.toHaveBeenCalled();
    expect(focusManager._setFocusUnlocked).toHaveBeenCalledTimes(1);
    expect(lastDismissed).toHaveBeenCalledTimes(1);
  });
});

function getDialogNavCallbacks(dialogManager: DialogManagerView) {
  const resolve = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
    if (key === 'deviceLayout') return { designWidth: 1920, designHeight: 1080 } as never;
    if (key !== 'instancePool') throw new Error(`Unexpected dependency: ${key}`);
    return {
      get: (_name: string, clazz?: new () => unknown) => {
        if (!clazz) throw new Error(`Missing constructor for ${_name}`);
        return new clazz();
      },
    } as never;
  });
  vi.spyOn(dialogManager as any, 'getStyle').mockReturnValue('#000000cc');

  try {
    const roots = (dialogManager as any).getViews() as ViewStruct<ViewState>[];
    const navStruct = roots[0]._children.find(child => child.state.id === 'dialogNavController');
    if (!navStruct) throw new Error('DialogManager did not construct its private NavController.');
    return navStruct.state as ViewState & {
      onViewRemoved?: (view: IHosannaView<ViewState>) => void;
      onLastViewRemoved?: (view: IHosannaView<ViewState>) => void;
    };
  } finally {
    resolve.mockRestore();
  }
}
