/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Expression } from '@hs-src/hosanna-bridge-core/api';
import { DataSourceChangeType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import appConfigJson from '../../../../assets/meta/app.config.json';
import {
  RESPONSIVE_COLLECTION_NARROW_STYLE,
  RESPONSIVE_COLLECTION_WIDE_STYLE,
  ResponsiveCollectionViewResizeRigView,
} from './ResponsiveCollectionViewResizeRig';

function flatten(structs: any[]): any[] {
  return structs.flatMap((struct) => [struct, ...flatten(struct._children ?? [])]);
}

describe('Responsive CollectionView resize rig', () => {
  let device: any;
  let viewManager: { forceInvalidateViewState: ReturnType<typeof vi.fn>; invalidateViewLayout: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('CreateObject', vi.fn(() => ({})));
    device = {
      expression: Expression.TV,
      resolutionInfo: { width: 1280, height: 900 },
      screenInfo: {
        safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
        interactionInsets: { top: 0, right: 0, bottom: 0, left: 0 },
      },
    };
    const appConfig = new AppConfig();
    appConfig.setConfig(appConfigJson);
    viewManager = {
      forceInvalidateViewState: vi.fn(),
      invalidateViewLayout: vi.fn(),
    };
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: device,
        appConfig,
        viewManager: { ...viewManager, reportError: vi.fn() },
        instancePool: {
          get: vi.fn((_key, ctor) => new ctor()),
          release: vi.fn(),
          getClassDefaults: vi.fn(() => ({})),
        },
        notificationCenter: { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() },
      },
    });
  });

  function views(rig: ResponsiveCollectionViewResizeRigView): any[] {
    return flatten((rig as any).getViews());
  }

  function collection(rig: ResponsiveCollectionViewResizeRigView): any {
    return views(rig).find((candidate) => candidate.state.id === 'responsiveResizeCollection').state;
  }

  it('starts wide with app-owned multi-column row styles', () => {
    const rig = new ResponsiveCollectionViewResizeRigView();
    const state = collection(rig);
    const dataSource = state.dataSource as CollectionViewDataSource;

    expect(state.viewportWidth).toBe(1280);
    expect(state.viewportHeight).toBe(768);
    expect(state.clippingRect).toEqual([0, 0, 1280, 768]);
    expect(dataSource.getRows().map((row) => row.settingsKey))
      .toEqual([RESPONSIVE_COLLECTION_WIDE_STYLE, RESPONSIVE_COLLECTION_WIDE_STYLE, RESPONSIVE_COLLECTION_WIDE_STYLE]);
    expect(dataSource.getRows().map((row) => row.id))
      .toEqual(['responsive-featured', 'responsive-latest', 'responsive-library']);
    expect(dataSource.getRow(0).settings!.numCols).toBe(4);
    expect(views(rig).find((candidate) => candidate.state.id === 'responsiveResizeMode').state.text)
      .toBe('WIDE · MULTI-COLUMN · 1280px');
  });

  it('changes the same rows to one column after a live size notification and preserves focus', () => {
    const rig = new ResponsiveCollectionViewResizeRigView();
    rig.isPresented = true;
    const dataSource = collection(rig).dataSource as CollectionViewDataSource;
    const rowsBefore = dataSource.getRows();
    const itemArraysBefore = rowsBefore.map((row) => row.items);
    dataSource.setCollectionView({ focusedIndices: [1, 3] } as any);
    const changed = vi.fn();
    dataSource.onDataSourceChanged(changed);

    device.resolutionInfo = { width: 540, height: 900 };
    (rig as any).handleDeviceMetricsDidChange({ reasons: ['resolution', 'viewport'] });

    const narrowState = collection(rig);
    expect(narrowState.dataSource).toBe(dataSource);
    expect(narrowState.viewportWidth).toBe(540);
    expect(narrowState.viewportHeight).toBe(768);
    expect(narrowState.clippingRect).toEqual([0, 0, 540, 768]);
    expect(dataSource.getRows().map((row) => row.id)).toEqual(rowsBefore.map((row) => row.id));
    expect(dataSource.getRows().map((row) => row.settingsKey))
      .toEqual([RESPONSIVE_COLLECTION_NARROW_STYLE, RESPONSIVE_COLLECTION_NARROW_STYLE, RESPONSIVE_COLLECTION_NARROW_STYLE]);
    expect(dataSource.getRows().map((row) => row.items)).toEqual(itemArraysBefore);
    expect(dataSource.getRow(0).settings).toEqual(expect.objectContaining({
      numCols: 1,
      cellSize: [492, 277],
      contentOffset: [24, 0],
      viewportWidth: 540,
      floatingFocusAreaWidth: 516,
    }));
    expect(changed).toHaveBeenCalledWith([expect.objectContaining({
      changeType: DataSourceChangeType.SetInitialData,
      newData: { restoreIndices: [1, 3] },
    })]);
    expect(views(rig).find((candidate) => candidate.state.id === 'responsiveResizeMode').state.text)
      .toBe('NARROW · 1 COLUMN · 540px');
    expect(viewManager.forceInvalidateViewState).toHaveBeenCalledWith(rig);
    expect(viewManager.invalidateViewLayout).toHaveBeenCalledWith(rig);
  });

  it('returns to the wide style when the app breakpoint is crossed again', () => {
    const rig = new ResponsiveCollectionViewResizeRigView();
    rig.isPresented = true;
    const dataSource = collection(rig).dataSource as CollectionViewDataSource;

    device.resolutionInfo = { width: 600, height: 900 };
    (rig as any).handleDeviceMetricsDidChange({ reasons: ['viewport'] });
    expect(dataSource.getRow(0).settingsKey).toBe(RESPONSIVE_COLLECTION_NARROW_STYLE);

    device.resolutionInfo = { width: 1024, height: 900 };
    (rig as any).handleDeviceMetricsDidChange({ reasons: ['viewport'] });
    expect(dataSource.getRow(0).settingsKey).toBe(RESPONSIVE_COLLECTION_WIDE_STYLE);
    expect(dataSource.getRow(0).settings!.numCols).toBe(3);
  });
});
