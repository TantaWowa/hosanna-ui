/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BaseApp } from './BaseApp';
import { AppUtils } from '../../hosanna-bridge-core/AppUtils';
import { ToastDisplayMode, ToastScreenPosition } from '../views/toasts/ToastManager';
import { ViewStruct, ViewState } from '../views/lib/view-api';
import { prepareUITestEnv } from './test-utils';

beforeEach(() => {
  prepareUITestEnv({
    __hs_container: {
      timerService: { setTimeout: vi.fn(), clearTimeout: vi.fn() },
      deviceLayout: { designWidth: 1920, designHeight: 1080 },
    },
  });
});

describe('BaseApp toast ownership', () => {
  it('delegates configuration and presentation to the single app manager', () => {
    const app = Object.create(BaseApp.prototype) as any;
    const toast = new ViewStruct<ViewState>();
    app.toastManager = {
      configure: vi.fn(() => true),
      present: vi.fn(() => 'toast-9'),
    };
    const managerOptions = {
      displayMode: ToastDisplayMode.Stack,
      maxVisibleToasts: 4,
      screenPosition: ToastScreenPosition.Top,
    };

    expect(app.getAppToastManager()).toBe(app.toastManager);
    expect(app.configureToastManager(managerOptions)).toBe(true);
    expect(app.showToast(toast, { autoDismissTimeMs: 7000 })).toBe('toast-9');
    expect(app.toastManager.configure).toHaveBeenCalledWith(managerOptions);
    expect(app.toastManager.present).toHaveBeenCalledWith(toast, { autoDismissTimeMs: 7000 });
  });

  it('appends hs_toastHolder after dialogs and popups', () => {
    const childIds: string[] = [];
    const holder = {
      id: 'hs_appHolderGroup',
      createChild: vi.fn(() => {
        const node = { id: '' };
        childIds.push('');
        Object.defineProperty(node, 'id', {
          get: () => childIds[childIds.length - 1],
          set: (value: string) => { childIds[childIds.length - 1] = value; },
        });
        return node;
      }),
      appendChild: vi.fn((node: { id: string }) => childIds.push(node.id)),
    };
    const app = Object.create(BaseApp.prototype) as any;
    app.scene = {
      findNode: vi.fn(() => undefined),
      createChild: vi.fn(() => holder),
    };
    app.addDialogManager = vi.fn(() => holder.appendChild({ id: 'dialogManagerRenderer' }));
    app.addChild = vi.fn((manager: any) => {
      Object.defineProperty(manager, 'renderer', {
        value: { id: '' },
        configurable: true,
      });
    });

    app.addSceneLevelViews();

    expect(childIds).toEqual(['dialogManagerRenderer', 'hs_popupHolder', 'hs_toastHolder']);
    expect(app.toastManager.renderer.id).toBe('hs_toastHolder');
  });

  it('restores the toast holder as the final layer after system messages initialize', () => {
    const toastHolder = { id: 'hs_toastHolder' };
    const childIds = ['hs_toastHolder'];
    const appHolder = {
      appendChild: vi.fn((node: { id: string }) => childIds.push(node.id)),
      removeChild: vi.fn((node: { id: string }) => {
        const index = childIds.indexOf(node.id);
        if (index !== -1) childIds.splice(index, 1);
      }),
    };
    const init = vi.fn(() => appHolder.appendChild({ id: 'systemMessage' }));
    const resolve = vi.spyOn(AppUtils, 'resolve').mockReturnValue({ init } as never);
    const app = Object.create(BaseApp.prototype) as any;
    app.appHolderGroup = appHolder;
    app.toastManager = { renderer: toastHolder };

    try {
      app.initializeSystemMessageManager();
    } finally {
      resolve.mockRestore();
    }

    expect(appHolder.removeChild).toHaveBeenCalledWith(toastHolder);
    expect(childIds).toEqual(['systemMessage', 'hs_toastHolder']);
  });
});
