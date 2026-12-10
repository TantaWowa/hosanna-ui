/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Expression } from '@hs-src/hosanna-bridge-core/api';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import appConfigJson from '../../../../assets/meta/app.config.json';
import { CollectionViewMixedRowsRigView } from './CollectionViewMixedRowsRig';

function flatten(structs: any[]): any[] {
  return structs.flatMap((struct) => [struct, ...flatten(struct._children ?? [])]);
}

describe('Mixed Rows Roku presentation', () => {
  let device: any;
  let appConfig: AppConfig;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('CreateObject', vi.fn(() => ({})));
    device = {
      expression: Expression.TV,
      resolutionInfo: { width: 1920, height: 1080 },
      screenInfo: { safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } },
    };
    appConfig = new AppConfig();
    appConfig.setConfig(appConfigJson);
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: device,
        appConfig,
        viewManager: { forceInvalidateViewState: vi.fn(), invalidateViewLayout: vi.fn(), reportError: vi.fn() },
        instancePool: { get: vi.fn((_key, ctor) => new ctor()), release: vi.fn(), getClassDefaults: vi.fn(() => ({})) },
        notificationCenter: { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() },
      },
    });
  });

  function collection(rig: CollectionViewMixedRowsRigView): any {
    return flatten((rig as any).getViews()).find((view) => view.state.id === 'collectionView-mixed-rows').state;
  }

  it('retains the authored TV row geometry', () => {
    device.expression = Expression.TV;
    device.resolutionInfo = { width: 1920, height: 1080 };
    const state = collection(new CollectionViewMixedRowsRigView());
    const row = (state.dataSource as CollectionViewDataSource).getRow(1);
    expect(row.settings!.contentOffset).toEqual([255, 0]);
    expect(row.settings!.cellSize).toEqual([384, 216]);
    expect(row.settingsOverrides).toBeUndefined();
    expect((state.dataSource as CollectionViewDataSource).getRows().map(row => row.items.length)).toEqual([0, 12, 11, 12, 3, 12, 12]);
  });
});
