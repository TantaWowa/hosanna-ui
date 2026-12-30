
/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
// These do not exist in the web test environment and must be mocked BEFORE any imports execute
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-generated-async/AsyncManager-generated-map', () => ({
  __hosanna_integrateGeneratedInfo: vi.fn(),
}));

import { describe, it, beforeEach, beforeAll, expect } from 'vitest';
import { DynamicCell } from './DynamicCell';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ICollectionViewDataSourceRow, IBaseCollectionViewRow, CollectionViewRowFocusStrategy } from './CollectionViewAPI';
import { RowState } from './CollectionViewAPI';
import * as CoreUtils from '@hs-src/hosanna-ui/lib/FragmentUtils';
import * as FragmentComputed from '@hs-src/hosanna-ui/lib/FragmentComputed';
import { applyFragmentItemFocusStyle, compileFragmentFocusStyle } from '@hs-src/hosanna-ui/lib/FragmentFocusStyle';
import * as FragmentConstraints from '@hs-src/hosanna-ui/lib/FragmentConstraints';
import { IViewFragmentProvider, ViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { ComputedFunctionName, ConstraintFunctionName, ConstraintProperty, IViewFragment, AppConfig, ViewFragmentCallbackType } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { clearFragmentConstraintLayoutCache } from '@hs-src/hosanna-ui/lib/FragmentConstraints';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseHosannaDevice } from '@hs-src/hosanna-bridge-targets/common/device/HosannaDevice';

describe('DynamicCell', () => {
  let cell: DynamicCell;
  let mockViewFragmentProvider: IViewFragmentProvider;
  let mockFragment: IViewFragment;
  let mockChild: any;
  let mockRow: IBaseCollectionViewRow;
  let content: ICollectionViewDataSourceRow;
  let viewFragmentProvider: ViewFragmentProvider;
  let appConfig: AppConfig;

  beforeAll(() => {
    const container: Record<string, unknown> = {
      sharedHosannaDevicePlaybackInfo: {},
      deviceLayout: { sync: vi.fn(), configure: vi.fn() },
      deviceRegistry: { read: vi.fn(), write: vi.fn(), delete: vi.fn() },
      fontManager: { getFontWithKey: vi.fn(), getSimpleLabelFontInfoWithKey: vi.fn() },
    };
    prepareUITestEnv({
      __hs_container: container,
    });
    container.hosannaDevice = new BaseHosannaDevice();
    appConfig = new AppConfig();
    container.appConfig = appConfig;
    viewFragmentProvider = new ViewFragmentProvider();
    container.viewFragmentProvider = viewFragmentProvider;
    (viewFragmentProvider as any).appConfig = appConfig;

    vi.spyOn(appConfig, 'get').mockImplementation((key: string) => {
      return { id: key, children: [] };
    });

    vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  beforeEach(() => {
    clearFragmentConstraintLayoutCache();
    mockViewFragmentProvider = {
      getViewFragmentByStyleKey: vi.fn(),
      getViewFragmentForRow: vi.fn(),
      createViewFragmentsWithStyleKey: vi.fn(),
      releaseFragment: vi.fn(),
      applyViewStatus: vi.fn(),
      markFragmentForRemoval: vi.fn().mockImplementation(function (this: any, fragment: IViewFragment) {
        const fragmentViewId = fragment?.view?.id;
        if (fragmentViewId) {
          this.viewsThatNeedToBeRemovedById[fragmentViewId] = fragment.view;
        }
      }),
      appendChild: vi.fn().mockImplementation((parent: any, child: any) => {
        if (child) {
          child._parent = parent;
          // Also ensure getParent returns the same object reference
          if (child.getParent) {
            child.getParent = vi.fn(() => parent);
          }
        }
      }),
      // Override synchronizeRemovedViews to ensure it calls the correct parent
      synchronizeRemovedViews: vi.fn().mockImplementation(function (this: any) {
        for (const id in this.viewsThatNeedToBeRemovedById) {
          const view = this.viewsThatNeedToBeRemovedById[id];
          try {
            // Find the actual container object that has the removeChild spy
            const container = mockRow.container;
            if (container && container.removeChild) {
              container.removeChild(view);
            }
          } catch (e) {
            console.error(`Error synchronizing removed views: ${e}`);
          } finally {
            delete this.viewsThatNeedToBeRemovedById[id];
          }
        }
      }),
      registerViewFragmentCallback: vi.fn(),
      viewsThatNeedToBeRemovedById: {}
    } as unknown as IViewFragmentProvider;

    content = {
      id: 'row1',
      data: {},
      items: [],
    };

    mockFragment = {
      id: 'fragment1',
      styleKey: 'cells.regular',
      viewStatus: ViewStatus.Normal,
      view: { id: 'fragment1' } as ISGNGroup,
      dataMap: {
        view: {
          child1: { prop: 'viewProp' },
        },
        data: {
          child1: { prop: 'dataProp' },
        },
        fn: {
          child1: { prop: 'fnProp' },
        },
      },
      dataMapViewsById: {
        child1: {
          id: 'child1',
          setField: vi.fn(),
          update: vi.fn(),
        } as unknown as ISGNGroup,
      },
      viewsById: {
        child1: {
          id: 'child1',
          setField: vi.fn(),
          update: vi.fn(),
        } as unknown as ISGNGroup,
      },
      // Ensure callbacks always defined to avoid undefined access
      callbacks: {}
    };

    // Provide a default getParent so style comparisons don't throw
    (mockFragment.view as any).getParent = vi.fn(() => container);

    mockChild = {
      id: 'child1',
      setField: vi.fn(),
      update: vi.fn(),
    };

    const container = {
      id: 'container-root', // give container a stable id
      getChildren: vi.fn().mockReturnValue([mockChild]),
      appendChild: vi.fn(),
      removeChild: vi.fn(),
    } as unknown as ISGNGroup;

    mockRow = {
      content,
      id: '0',
      focusedIndex: 0,
      renderedListPosition: 0,
      lastRenderedY: 0,
      index: 0,
      targetIndex: 0,
      isOnScreen: true,
      calculatedHeight: 100,
      viewportWidth: 100,
      floatingFocusAreaWidth: 1920,
      selectedIndex: -1,
      showSelectedStyles: false,
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
      rowState: RowState.Ready,
      cellSettingsKey: 'cells.regular',
      loadingCellStyleKey: 'cells.regular',
      useMixedCellStyleKeys: false,
      tabGroupSelector: false,
      tabGroupName: '',
      parentTabGroupName: '',
      sectionName: '',
      parentSectionName: '',
      sectionHeader: false,
      clippingRect: [0, 0, 0, 0],
      container: container,
      overlaysContainer: container,
      getFocusInfo: vi.fn(),
      getCellForIndex: vi.fn(),
      getCellWidthForIndex: vi.fn().mockReturnValue(100),
      updateCellsViewStatus: vi.fn(),
      updateConfiguration: vi.fn(),
      canPeekInto: false,
      peekAheadHeight: 0,
      cellSize: [100, 100],
      numCols: 1,
      cellPadding: 0,
      headerHeight: 0,
      xOffset: 0,
      screenYPosition: 0,
      headerSettings: {},
      focusSettings: {}
    } as IBaseCollectionViewRow;

    cell = new DynamicCell();
    (cell as any).viewFragmentProvider = mockViewFragmentProvider;
    (cell as any).appConfig = appConfig;
    (cell as any).container = container;

    // Mock methods
    vi.spyOn(cell as any, 'addViewFragment');
    vi.spyOn(CoreUtils, 'applyDataMap').mockImplementation(vi.fn());
  });

  it('writes the Roku position without reading SceneGraph, including repeated targets', () => {
    const write = vi.fn();
    const view = {
      get translation(): number[] {
        throw new Error('Unexpected SceneGraph read');
      },
      set translation(value: number[]) {
        write(value);
      }
    };
    cell.viewFragment = { view } as unknown as IViewFragment;
    vi.stubGlobal('__ROKU__', true);
    try {
      cell.renderAt(4, 8);
      cell.renderAt(4, 8);
      expect(write.mock.calls).toEqual([[[4, 8]], [[4, 8]]]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('repairs external movement and positions replacement fragments at the same target', () => {
    const first = { translation: [0, 0], clippingRect: [0, 0, 100, 80] };
    const second = { translation: [4, 8] };
    cell.viewFragment = { view: first } as unknown as IViewFragment;
    cell.renderAt(-7.5, 19);
    expect(first.translation).toEqual([-7.5, 19]);
    const previous = first.translation;
    cell.renderAt(-7.5, 19);
    expect(first.translation).toBe(previous);
    first.translation = [12, 20];
    cell.renderAt(-7.5, 19);
    expect(first.translation).toEqual([-7.5, 19]);
    expect(first.clippingRect).toEqual([0, 0, 100, 80]);
    cell.viewFragment = undefined;
    cell.renderAt(1, 2);
    cell.viewFragment = { view: second } as unknown as IViewFragment;
    cell.renderAt(-7.5, 19);
    expect(second.translation).toEqual([-7.5, 19]);
    cell.renderAt(-7.5, 20);
    cell.renderAt(3, 20);
    expect(second.translation).toEqual([3, 20]);
    expect(first.translation).toEqual([-7.5, 19]);
  });

  describe('optional focus percentages', () => {
    function bindProgress(callbacks: IViewFragment['callbacks']): void {
      mockFragment.callbacks = callbacks;
      vi.mocked(mockViewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFragment);
      cell.setContent(mockRow, { id: 'progress-item' });
    }

    it('publishes a coherent pair and invokes only changed subscribed channels', () => {
      const samples: number[][] = [];
      const focus = vi.fn((fragment: IViewFragment, value: number) => {
        samples.push([value, fragment.focusPercent!, fragment.rowFocusPercent!]);
      });
      const rowFocus = vi.fn();
      bindProgress({ onFocusPercentChanged: [focus], onRowFocusPercentChanged: [rowFocus] });

      cell.setFocusPercents(0.25, 0.75);
      cell.setFocusPercents(0.25, 0.75);
      cell.setFocusPercents(0.5, 0.75);

      expect(samples).toEqual([[0.25, 0.25, 0.75], [0.5, 0.5, 0.75]]);
      expect(rowFocus).toHaveBeenCalledTimes(1);
      expect(rowFocus).toHaveBeenCalledWith(mockFragment, 0.75);
      expect(cell.focusPercent).toBe(0.5);
      expect(cell.rowFocusPercent).toBe(0.75);
    });

    it('does no content, style, computed, or constraint work while applying progress', () => {
      bindProgress({ onFocusPercentChanged: [vi.fn()] });
      const computed = vi.spyOn(FragmentComputed, 'applyFragmentComputed');
      const constraints = vi.spyOn(FragmentConstraints, 'applyFragmentConstraints');
      const status = vi.spyOn(cell, 'applyViewStatus');
      vi.mocked(CoreUtils.applyDataMap).mockClear();
      vi.mocked(appConfig.get).mockClear();

      cell.setFocusPercents(0.2, 0);
      cell.setFocusPercents(0.8, 1);

      expect(CoreUtils.applyDataMap).not.toHaveBeenCalled();
      expect(appConfig.get).not.toHaveBeenCalled();
      expect(status).not.toHaveBeenCalled();
      expect(computed).not.toHaveBeenCalled();
      expect(constraints).not.toHaveBeenCalled();
      expect(mockFragment).not.toHaveProperty('rowFocusPercent');
      computed.mockRestore();
      constraints.mockRestore();
    });

    it('keeps unsupported fragments free of progress properties and manager lookups', () => {
      bindProgress({ onFocusPercentChanged: [], onRowFocusPercentChanged: [] });
      const getFocusManager = vi.fn();
      mockRow.parent = { getFocusManager } as any;

      cell.setFocusPercents(1, 1, true);
      cell.setVisible(false);
      cell.reset();

      expect(cell.supportsFocusPercent).toBe(false);
      expect(cell.supportsRowFocusPercent).toBe(false);
      expect(mockFragment).not.toHaveProperty('focusPercent');
      expect(mockFragment).not.toHaveProperty('rowFocusPercent');
      expect(getFocusManager).not.toHaveBeenCalled();
    });

    it('forces an initial zero delivery and rebinds retained fragments without stale values', () => {
      const focus = vi.fn();
      bindProgress({ onFocusPercentChanged: [focus] });
      cell.setFocusPercents(0, 0);
      cell.setFocusPercents(0, 0, true);
      expect(focus).toHaveBeenCalledTimes(2);

      cell.setFocusPercents(1, 1);
      cell.reset();
      expect(cell.viewFragment).toBe(mockFragment);
      expect(mockFragment.focusPercent).toBeUndefined();
      cell.setContent(mockRow, { id: 'replacement-item' });
      cell.setFocusPercents(0, 0, true);

      expect(focus).toHaveBeenLastCalledWith(mockFragment, 0);
      expect(mockFragment.focusPercent).toBe(0);
    });

    it.each([ViewStatus.Disabled, ViewStatus.Error])('preserves %s on a versioned rebind and clears it on reset', status => {
      const style = {
        animated: { progress: 'focusPercent' as const, properties: { child1: ['opacity'] } },
        views: {
          base: [], normal: { child1: { opacity: 0.25 } }, focused: { child1: { opacity: 1 } },
          [status]: { child1: { opacity: 0.1 } },
        },
      };
      const config = new AppConfig();
      config.setConfig({ cells: { regular: style } });
      const provider = new ViewFragmentProvider();
      Object.assign(provider, { appConfig: config });
      vi.mocked(mockViewFragmentProvider.applyViewStatus).mockImplementation((fragment, value) => provider.applyViewStatus(fragment, value));
      const child = mockFragment.viewsById.child1;
      child.update = vi.fn(fields => Object.assign(child, fields));
      mockFragment.focusStyleTracks = compileFragmentFocusStyle(style, mockFragment.viewsById);
      bindProgress({ onFocusPercentChanged: [applyFragmentItemFocusStyle] });
      cell.applyViewStatus(status);
      expect(child.opacity).toBe(0.1);

      const updated = { id: 'progress-item', __hsVersion: 1 };
      cell.setContent(mockRow, updated);
      expect(mockViewFragmentProvider.getViewFragmentByStyleKey).toHaveBeenCalledTimes(1);
      expect(child.opacity).toBe(0.1);
      cell.setFocusPercents(0.5, 0);
      expect(child.opacity).toBe(0.1);
      cell.onWillRelease();
      expect(mockFragment.focusPercent).toBeUndefined();
      expect(mockFragment.viewStatus).toBe(status);
      expect(child.opacity).toBe(0.1);
      cell.reset();
      expect(mockFragment.viewStatus).toBe(ViewStatus.Normal);
      expect(child.opacity).toBe(0.25);
      cell.setContent(mockRow, { id: 'next' });
      cell.setFocusPercents(0.5, 0);
      expect(child.opacity).toBe(0.625);
    });

    it.each(['hide', 'release', 'reset', 'recycle'])('detaches before %s clears or hides its current binding', (lifecycle) => {
      const focus = vi.fn();
      bindProgress({ onFocusPercentChanged: [focus] });
      const unregister = vi.fn(() => {
        expect(cell.item?.id).toBe('progress-item');
        expect(cell.row).toBe(mockRow);
        expect(cell.viewFragment).toBe(mockFragment);
      });
      mockRow.parent = { getFocusManager: () => ({ unregisterFocusPercentCell: unregister }) } as any;
      cell.setFocusPercents(1, 1);

      if (lifecycle === 'hide') cell.setVisible(false);
      if (lifecycle === 'release') cell.onWillRelease();
      if (lifecycle === 'reset') cell.reset();
      if (lifecycle === 'recycle') cell.recycle();

      expect(unregister).toHaveBeenCalledWith(cell);
      expect(focus).toHaveBeenCalledTimes(1);
      if (lifecycle === 'recycle') {
        expect(cell.supportsFocusPercent).toBe(false);
        expect(cell.viewFragment).toBeUndefined();
      }
    });

    it('refreshes capabilities and detaches the old fragment when a mixed style changes', () => {
      const focus = vi.fn();
      bindProgress({ onFocusPercentChanged: [focus] });
      const unregister = vi.fn();
      mockRow.parent = { getFocusManager: () => ({ unregisterFocusPercentCell: unregister }) } as any;
      cell.setFocusPercents(1, 1);
      mockRow.useMixedCellStyleKeys = true;
      const replacement: IViewFragment = {
        ...mockFragment,
        id: 'replacement-fragment',
        view: { id: 'replacement-fragment', getParent: () => mockRow.container } as ISGNGroup,
        callbacks: {},
      };
      delete replacement.focusPercent;
      vi.mocked(mockViewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(replacement);

      cell.setContent(mockRow, { id: 'progress-item', __hsVersion: 1, cellSettingsKey: 'cells.noProgress' } as IIdentifiable);
      cell.setFocusPercents(0.5, 0.5, true);

      expect(unregister).toHaveBeenCalledWith(cell);
      expect(mockFragment.focusPercent).toBeUndefined();
      expect(cell.supportsFocusPercent).toBe(false);
      expect(cell.supportsRowFocusPercent).toBe(false);
      expect(replacement).not.toHaveProperty('focusPercent');
      expect(focus).toHaveBeenCalledTimes(1);
    });

    it.each(['registration', 'manager', 'both'])('detaches %s ownership once even after both capabilities are disabled', ownership => {
      bindProgress({ onFocusPercentChanged: [vi.fn()] });
      const unregister = vi.fn();
      const manager = { unregisterFocusPercentCell: unregister };
      if (ownership !== 'registration') {
        mockRow.parent = { getFocusManager: () => manager } as any;
        cell.setFocusPercents(1, 1);
      }
      if (ownership !== 'manager') {
        cell._focusPercentRegistration = { owner: manager } as any;
      }
      cell.supportsFocusPercent = false;
      cell.supportsRowFocusPercent = false;

      cell.setVisible(false);

      expect(unregister).toHaveBeenCalledTimes(1);
      expect(unregister).toHaveBeenCalledWith(cell);
      expect(mockFragment.view.visible).toBe(false);
    });

    it.each(['retained', 'pooled'])('shows a hidden %s cell after rebinding to an unsupported style', (reuse) => {
      bindProgress({ onFocusPercentChanged: [vi.fn()] });
      cell.setVisible(false);
      mockRow.useMixedCellStyleKeys = true;
      const nextContent = { id: 'progress-item', __hsVersion: 1, cellSettingsKey: 'cells.noProgress' };
      mockRow.content.items = [nextContent];
      const replacement: IViewFragment = {
        ...mockFragment,
        id: 'replacement-fragment',
        view: { id: 'replacement-fragment', visible: false, getParent: () => mockRow.container } as ISGNGroup,
        callbacks: {},
      };
      delete replacement.focusPercent;
      vi.mocked(mockViewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(replacement);
      const layout = new BaseCollectionViewLayout();
      layout.row = mockRow as any;
      layout.instancePool = { get: vi.fn().mockReturnValue(cell) } as any;
      if (reuse === 'retained') layout.cellsByIndex['0'] = cell;

      const configured = (layout as any).configureCell(0, nextContent);

      expect(configured).toBe(cell);
      expect(cell.viewFragment).toBe(replacement);
      expect(cell.supportsFocusPercent).toBe(false);
      expect(cell.supportsRowFocusPercent).toBe(false);
      expect(replacement.view.visible).toBe(true);
    });

    it('detaches the previous collection owner when setContent has already assigned another row', () => {
      const focus = vi.fn();
      bindProgress({ onFocusPercentChanged: [focus] });
      const oldUnregister = vi.fn();
      const newUnregister = vi.fn();
      mockRow.parent = { getFocusManager: () => ({ unregisterFocusPercentCell: oldUnregister }) } as any;
      cell.setFocusPercents(1, 1);
      const nextRow = {
        ...mockRow,
        parent: { getFocusManager: () => ({ unregisterFocusPercentCell: newUnregister }) },
      } as unknown as IBaseCollectionViewRow;

      cell.setContent(nextRow, { id: 'another-row-item' });

      expect(oldUnregister).toHaveBeenCalledWith(cell);
      expect(newUnregister).not.toHaveBeenCalled();
      expect(cell.focusPercent).toBeUndefined();
      cell.setFocusPercents(1, 1);
      expect(focus).toHaveBeenCalledTimes(2);
      cell.setVisible(false);
      expect(newUnregister).toHaveBeenCalledWith(cell);
    });

    it('rehydrates the same fragment after an actual content binding even at equal percentages', () => {
      const focus = vi.fn();
      bindProgress({ onFocusPercentChanged: [focus] });
      cell.setFocusPercents(0, 0);

      cell.setContent(mockRow, { id: 'progress-item', __hsVersion: 1 } as IIdentifiable);
      cell.setFocusPercents(0, 0);

      expect(cell.viewFragment).toBe(mockFragment);
      expect(focus).toHaveBeenCalledTimes(2);
    });
  });

  describe('mixed style binding', () => {
    beforeEach(() => {
      mockRow.useMixedCellStyleKeys = true;
      vi.mocked(mockViewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFragment);
    });

    it('replaces a retained fragment on an in-place style change even without a version bump', () => {
      const item = { id: 'stable', __hsVersion: 7, cellSettingsKey: 'cells.regular' };
      cell.setContent(mockRow, item);
      expect(cell.canReuseForScroll(mockRow, item)).toBe(true);
      item.cellSettingsKey = 'cells.hero';
      const next = { ...mockFragment, id: 'hero', styleKey: item.cellSettingsKey };
      vi.mocked(mockViewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(next);
      expect(cell.canReuseForScroll(mockRow, item)).toBe(false);
      cell.setContent(mockRow, item);
      expect(mockViewFragmentProvider.releaseFragment).toHaveBeenCalledWith(mockFragment);
      expect(cell.viewFragment).toBe(next);
      expect(cell.currentStyle).toBe('cells.hero');
      expect(CoreUtils.applyDataMap).toHaveBeenCalledWith(next, item);
    });

    it('drops an item override when the same row returns to a uniform style', () => {
      const item = { id: 'same', cellSettingsKey: 'cells.hero' };
      cell.setContent(mockRow, item);
      expect(cell.currentStyle).toBe('cells.hero');
      mockRow.useMixedCellStyleKeys = false;
      expect(cell.canReuseForScroll(mockRow, item)).toBe(false);
      cell.setContent(mockRow, item);
      expect(cell.currentStyle).toBe(mockRow.cellSettingsKey);
    });

    it('uses the live row default only when there is no item override', () => {
      const item = { id: 'stable', cellSettingsKey: 'cells.regular' };
      cell.setContent(mockRow, item);
      mockRow.cellSettingsKey = 'cells.other';
      expect(cell.canReuseForScroll(mockRow, item)).toBe(true);
      const fallback = { id: item.id };
      expect(cell.canReuseForScroll(mockRow, fallback)).toBe(false);
      cell.setContent(mockRow, fallback);
      expect(cell.currentStyle).toBe('cells.other');
      expect(cell.item).toBe(fallback);
    });

    it('rebinds a loaded item even when the placeholder used the same fallback style and id', () => {
      mockRow.loadingCellStyleKey = '';
      const item = { id: 'same', isLoadingItem: true, cellSettingsKey: 'cells.regular' };
      cell.setContent(mockRow, item);
      expect(cell.currentStyle).toBe('cells.regular');
      vi.mocked(CoreUtils.applyDataMap).mockClear();
      item.isLoadingItem = false;
      expect(cell.canReuseForScroll(mockRow, item)).toBe(false);
      cell.setContent(mockRow, item);
      expect(CoreUtils.applyDataMap).toHaveBeenCalledWith(mockFragment, item);
      expect(cell.canReuseForScroll(mockRow, item)).toBe(true);
    });

    it('keeps a placeholder out of the fast path and restores the item override once loaded', () => {
      mockRow.loadingCellStyleKey = 'cells.skeleton';
      const item = { id: 'same', isLoadingItem: false, cellSettingsKey: 'cells.cover' };
      cell.setContent(mockRow, item);
      expect(cell.canReuseForScroll(mockRow, item)).toBe(true);
      item.isLoadingItem = true;
      expect(cell.canReuseForScroll(mockRow, item)).toBe(false);
      cell.setContent(mockRow, item);
      expect(cell.currentStyle).toBe('cells.skeleton');
      expect(cell.canReuseForScroll(mockRow, item)).toBe(false);
      item.isLoadingItem = false;
      cell.setContent(mockRow, item);
      expect(cell.currentStyle).toBe('cells.cover');
      expect(cell.canReuseForScroll(mockRow, item)).toBe(true);
    });

    it('replaces retained fragments after a layout revision even when the style key is unchanged', () => {
      const config = new AppConfig();
      config.setConfig({ cells: { regular: { views: { base: [], normal: {}, focused: {} } } } });
      Object.assign(cell, { appConfig: config });
      const item = { id: 'same' };
      mockFragment.styleLayoutRevision = config.getStyleLayoutRevision();
      cell.setContent(mockRow, item);
      expect(cell.canReuseForScroll(mockRow, item)).toBe(true);
      vi.spyOn(config, 'getStyleLayoutRevision').mockReturnValue(mockFragment.styleLayoutRevision + 1);
      expect(cell.canReuseForScroll(mockRow, item)).toBe(false);
      cell.setContent(mockRow, item);
      expect(mockViewFragmentProvider.releaseFragment).toHaveBeenCalledWith(mockFragment);
    });

    it('refreshes an unchanged item after its resolved style is invalidated', () => {
      const config = new AppConfig();
      config.setConfig({ cells: { regular: { views: { base: [], normal: {}, focused: {} } } } });
      Object.assign(cell, { appConfig: config });
      config.get('cells.regular');
      mockFragment.resolvedStyleGeneration = config.getResolvedStyleGeneration('cells.regular');
      const item = { id: 'same' };
      cell.setContent(mockRow, item);
      expect(cell.canReuseForScroll(mockRow, item)).toBe(true);
      config.updateBranch('cells.regular.views.focused', { child1: { opacity: 0.5 } });
      expect(cell.canReuseForScroll(mockRow, item)).toBe(false);
      cell.setContent(mockRow, item);
      expect(mockViewFragmentProvider.releaseFragment).toHaveBeenCalledWith(mockFragment);
    });
  });

  describe('changeRowHidden', () => {
    it('should add the view fragment, store the data map, and apply the data map', () => {
      const row = {
        content: {
          id: 'content1',
          items: [],
          settings: {
            cellSettingsKey: 'cells.regular',
          },
          cell: '',
        },
        cellSettingsKey: 'cells.regular',
        useMixedCellStyleKeys: false,
        cellSize: [100, 100],
        container: {
          id: 'container1',
          getChildren: vi.fn().mockReturnValue([]),
          appendChild: vi.fn(),
          removeChild: vi.fn(),
        }
      } as any;

      const item = {
        id: 'item1',
      } as IIdentifiable;

      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(row, item);

      // @ts-expect-error private
      expect(cell.addViewFragment).toHaveBeenCalledWith(mockFragment);
      expect(CoreUtils.applyDataMap).toHaveBeenCalledWith(mockFragment, item);
      expect(cell['currentStyle']).toBe('cells.regular');
      expect(cell['viewFragment']).toBe(mockFragment);
    });

    it('uses loadingCellStyleKey for loading placeholder items', () => {
      mockRow.loadingCellStyleKey = 'cells.loading';
      mockRow.cellSettingsKey = 'cells.regular';
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);
      mockRow.container.id = 'container1';
      (mockFragment.view as any).getParent = vi.fn(() => ({ id: 'container1' } as any));

      const loadingItem = { id: 'loading-1', isLoadingItem: true } as IIdentifiable;
      cell.setContent(mockRow, loadingItem);

      expect(mockViewFragmentProvider.getViewFragmentByStyleKey).toHaveBeenCalledWith('cells.loading');
      expect(cell['currentStyle']).toBe('cells.loading');
    });

    it('falls back to cellSettingsKey when loadingCellStyleKey is empty for loading items', () => {
      mockRow.loadingCellStyleKey = '';
      mockRow.cellSettingsKey = 'cells.regular';
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);
      mockRow.container.id = 'container1';
      (mockFragment.view as any).getParent = vi.fn(() => ({ id: 'container1' } as any));

      const loadingItem = { id: 'loading-2', isLoadingItem: true } as IIdentifiable;
      cell.setContent(mockRow, loadingItem);

      expect(mockViewFragmentProvider.getViewFragmentByStyleKey).toHaveBeenCalledWith('cells.regular');
    });

    it('uses item cellSettingsKey when useMixedCellStyleKeys is true', () => {
      (mockRow as any).useMixedCellStyleKeys = true;
      mockRow.cellSettingsKey = 'cells.default';
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);
      mockRow.container.id = 'container1';
      (mockFragment.view as any).getParent = vi.fn(() => ({ id: 'container1' } as any));

      const item = { id: 'item-mixed', cellSettingsKey: 'cells.hero' } as IIdentifiable;
      cell.setContent(mockRow, item);

      expect(mockViewFragmentProvider.getViewFragmentByStyleKey).toHaveBeenCalledWith('cells.hero');
      expect(cell['currentStyle']).toBe('cells.hero');
    });

    it('falls back to row cellSettingsKey when useMixedCellStyleKeys is true but item omits cellSettingsKey', () => {
      (mockRow as any).useMixedCellStyleKeys = true;
      mockRow.cellSettingsKey = 'cells.default';
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);
      mockRow.container.id = 'container1';
      (mockFragment.view as any).getParent = vi.fn(() => ({ id: 'container1' } as any));

      const item = { id: 'item-plain' } as IIdentifiable;
      cell.setContent(mockRow, item);

      expect(mockViewFragmentProvider.getViewFragmentByStyleKey).toHaveBeenCalledWith('cells.default');
      expect(cell['currentStyle']).toBe('cells.default');
    });

    it('ignores item cellSettingsKey when useMixedCellStyleKeys is false', () => {
      (mockRow as any).useMixedCellStyleKeys = false;
      mockRow.cellSettingsKey = 'cells.regular';
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);
      mockRow.container.id = 'container1';
      (mockFragment.view as any).getParent = vi.fn(() => ({ id: 'container1' } as any));

      const item = { id: 'item-ignored', cellSettingsKey: 'cells.hero' } as IIdentifiable;
      cell.setContent(mockRow, item);

      expect(mockViewFragmentProvider.getViewFragmentByStyleKey).toHaveBeenCalledWith('cells.regular');
      expect(cell['currentStyle']).toBe('cells.regular');
    });

    it('prefers loading style over per-item cellSettingsKey when item is a loading placeholder', () => {
      (mockRow as any).useMixedCellStyleKeys = true;
      mockRow.loadingCellStyleKey = 'cells.loading';
      mockRow.cellSettingsKey = 'cells.default';
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);
      mockRow.container.id = 'container1';
      (mockFragment.view as any).getParent = vi.fn(() => ({ id: 'container1' } as any));

      const loadingItem = {
        id: 'loading-mixed',
        isLoadingItem: true,
        cellSettingsKey: 'cells.hero',
      } as IIdentifiable;
      cell.setContent(mockRow, loadingItem);

      expect(mockViewFragmentProvider.getViewFragmentByStyleKey).toHaveBeenCalledWith('cells.loading');
      expect(cell['currentStyle']).toBe('cells.loading');
    });

    it('passes cell dimensions into computed variables for data and status updates', () => {
      mockRow.cellSize = [320, 180];
      mockFragment.dataMap = {
        view: {
          child1: {
            width: 'computed.cellWidth',
            height: 'computed.cellHeight',
            visible: 'computed.focusVisible',
          },
        },
        data: {},
        fn: {},
        computed: [
          { name: 'cellWidth', fn: ComputedFunctionName.Add, args: ['cell.width', 0] },
          { name: 'cellHeight', fn: ComputedFunctionName.Add, args: ['cell.height', 0] },
          { name: 'focusVisible', fn: ComputedFunctionName.Select, args: ['focus', true, false] },
        ],
      };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      const item = { id: 'computed-item' } as IIdentifiable;
      cell.setContent(mockRow, item);

      expect(mockFragment.dataMapViewsById?.child1.update).toHaveBeenCalledWith({
        width: 320,
        height: 180,
        visible: false,
      }, true);

      cell.applyViewStatus(ViewStatus.Focused);

      expect(mockFragment.dataMapViewsById?.child1.update).toHaveBeenLastCalledWith({
        width: 320,
        height: 180,
        visible: true,
      }, true);
    });

    it('skips computed and constraint work for plain data-mapped fragments', () => {
      mockFragment.dataMap = {
        view: {},
        data: {
          child1: { prop: 'dataProp' },
        },
        fn: {},
      };
      mockFragment.computedValues = undefined;
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, { id: 'plain-item' });

      expect(mockFragment.computedValues).toBeUndefined();

      mockFragment.viewStatus = ViewStatus.Normal;
      cell.applyViewStatus(ViewStatus.Focused);

      expect(mockFragment.computedValues).toBeUndefined();
      expect(mockViewFragmentProvider.applyViewStatus).toHaveBeenCalledWith(mockFragment, ViewStatus.Focused);
    });
  });

  describe('applyViewStatus before a fragment exists', () => {
    it('records the status so setContent applies it when the fragment is created', () => {
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      // Fresh pool cells get their status in getCell(), before setContent() acquires a fragment
      cell.applyViewStatus(ViewStatus.Focused);
      expect(cell.viewStatus).toBe(ViewStatus.Focused);
      expect(mockViewFragmentProvider.applyViewStatus).not.toHaveBeenCalled();

      const item: IIdentifiable = { id: 'item1' };
      cell.setContent(mockRow, item);

      expect(mockViewFragmentProvider.applyViewStatus).toHaveBeenCalledWith(mockFragment, ViewStatus.Focused);
    });
  });

  describe('when the style key is the same', () => {
    it.each([false, true])('rebinds a retained fragment only when the style revision changes: %s', changed => {
      mockFragment.styleLayoutRevision = appConfig.getStyleLayoutRevision();
      cell.currentStyle = 'cells.regular';
      cell.viewFragment = mockFragment;
      cell.reset();
      if (changed) appConfig.setConfig({ theme: { fonts: { body: 'cachefs:/next/body.ttf,28' } } });
      const nextFragment = { ...mockFragment, id: 'next-fragment', styleLayoutRevision: appConfig.getStyleLayoutRevision() };
      vi.mocked(mockViewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(nextFragment);

      cell.setContent(mockRow, { id: 'same-item' });

      expect(cell.viewFragment).toBe(changed ? nextFragment : mockFragment);
      expect(mockViewFragmentProvider.releaseFragment).toHaveBeenCalledTimes(changed ? 1 : 0);
      expect(mockViewFragmentProvider.getViewFragmentByStyleKey).toHaveBeenCalledTimes(changed ? 1 : 0);
      expect(CoreUtils.applyDataMap).toHaveBeenCalledWith(changed ? nextFragment : mockFragment, { id: 'same-item' });
    });

    it('reacquires the retained fragment when only its own resolved style is invalidated', () => {
      const config = new AppConfig();
      config.setConfig({ cells: { regular: { views: { base: [], normal: {}, focused: {} } } } });
      Object.assign(cell, { appConfig: config });
      config.get('cells.regular');
      mockFragment.resolvedStyleGeneration = config.getResolvedStyleGeneration('cells.regular');
      mockFragment.styleLayoutRevision = config.getStyleLayoutRevision();
      cell.currentStyle = 'cells.regular';
      cell.viewFragment = mockFragment;
      cell.reset();
      config.updateBranch('cells.regular.views.focused', { child1: { opacity: 0.75 } });
      const replacement = { ...mockFragment, id: 'refreshed' };
      vi.mocked(mockViewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(replacement);

      cell.setContent(mockRow, { id: 'updated-item' });

      expect(config.getStyleLayoutRevision()).toBe(mockFragment.styleLayoutRevision);
      expect(mockViewFragmentProvider.releaseFragment).toHaveBeenCalledWith(mockFragment);
      expect(cell.viewFragment).toBe(replacement);
    });

    it('should not update the view fragment but apply the data map if container id matches parent id', () => {
      mockRow.content = {
        id: 'content1',
        data: {},
        items: [],
        settings: {
          cellSettingsKey: 'cells.regular',
        },
      };
      mockRow.cellSettingsKey = 'cells.regular';

      cell['currentStyle'] = 'cells.regular';
      cell['viewFragment'] = mockFragment;
      // Mock container id and parent id to be the same
      mockRow.container.id = 'container1';
      mockFragment.view.getParent = vi.fn(() => ({ id: 'container1' } as any));

      const item = {
        id: 'item1',
      } as IIdentifiable;
      cell.setContent(mockRow, item);

      expect(mockViewFragmentProvider.getViewFragmentForRow).not.toHaveBeenCalled();
      expect(cell['currentStyle']).toBe('cells.regular');
      expect(cell['viewFragment']).toBe(mockFragment);
      expect(CoreUtils.applyDataMap).toHaveBeenCalledWith(mockFragment, item);
    });

    it('should update the view fragment if container id does not match parent id', () => {
      mockRow.content = {
        id: 'content1',
        data: {},
        items: [],
        settings: {
          cellSettingsKey: 'cells.regular',
        },
      };
      mockRow.cellSettingsKey = 'cells.regular';

      cell['currentStyle'] = 'cells.regular';
      cell['viewFragment'] = mockFragment;
      // Mock container id and parent id to be different
      mockRow.container.id = 'container1';
      mockFragment.view.getParent = vi.fn(() => ({ id: 'container2' } as any));

      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      const item = {
        id: 'item1',
      } as IIdentifiable;
      cell.setContent(mockRow, item);

      expect(mockViewFragmentProvider.getViewFragmentByStyleKey).toHaveBeenCalledWith('cells.regular');
      expect(cell['currentStyle']).toBe('cells.regular');
      expect(cell['viewFragment']).toBe(mockFragment);
      expect(CoreUtils.applyDataMap).toHaveBeenCalledWith(mockFragment, item);
    });
  });

  describe('callbacks', () => {
    let item: IIdentifiable;

    beforeEach(() => {
      item = { id: 'item1' };
      mockRow.content = {
        id: 'content1',
        data: {},
        items: [],
        settings: {
          cellSettingsKey: 'cells.regular',
        },
      };
      mockRow.cellSettingsKey = 'cells.regular';
    });

    it('invokes onMount callbacks when fragment is added', () => {
      const onMount = vi.fn();
      mockFragment.callbacks = {
        [ViewFragmentCallbackType.OnMount]: [onMount],
      };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, item);

      expect(onMount).toHaveBeenCalledTimes(1);
      expect(onMount).toHaveBeenCalledWith(cell, mockFragment, item, ViewStatus.Normal);
    });

    it('invokes onApplyViewStatus callbacks after status change', () => {
      const onApply = vi.fn();
      mockFragment.callbacks = {
        [ViewFragmentCallbackType.OnApplyViewStatus]: [onApply],
      };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, item);
      cell.applyViewStatus(ViewStatus.Focused);

      expect(onApply).toHaveBeenCalledTimes(1);
      expect(onApply).toHaveBeenCalledWith(cell, mockFragment, item, ViewStatus.Focused);
    });

    it('replaces the fragment when a mixed-style item keeps its id but changes its resolved style', () => {
      const firstUnmount = vi.fn();
      const secondMount = vi.fn();
      (mockRow as any).useMixedCellStyleKeys = true;

      const fragmentA: IViewFragment = {
        ...mockFragment,
        id: 'fragmentA',
        view: { id: 'fragmentA', getParent: vi.fn(() => ({ id: 'container2' } as any)) } as unknown as ISGNGroup,
        callbacks: {
          [ViewFragmentCallbackType.OnUnmount]: [firstUnmount],
        },
      };

      const fragmentB: IViewFragment = {
        ...mockFragment,
        id: 'fragmentB',
        view: { id: 'fragmentB', getParent: vi.fn(() => ({ id: 'container1' } as any)) } as unknown as ISGNGroup,
        callbacks: {
          [ViewFragmentCallbackType.OnMount]: [secondMount],
        },
      };

      (mockViewFragmentProvider.getViewFragmentByStyleKey as any)
        .mockReturnValueOnce(fragmentA)
        .mockReturnValueOnce(fragmentB);

      const originalItem = { ...item, cellSettingsKey: 'cells.regular' } as IIdentifiable;
      const updatedItem = { ...item, __hsVersion: 0, cellSettingsKey: 'cells.regularError' } as IIdentifiable;
      cell.setContent(mockRow, originalItem);
      cell.setContent(mockRow, updatedItem);

      expect(firstUnmount).toHaveBeenCalledTimes(1);
      expect(secondMount).toHaveBeenCalledTimes(1);
      expect(mockViewFragmentProvider.releaseFragment).toHaveBeenCalledWith(fragmentA);
      expect((mockRow.container as any).removeChild).toHaveBeenCalledTimes(1);
      expect((mockRow.container as any).removeChild).toHaveBeenCalledWith(fragmentA.view);
    });

    it('invokes onUnmount when recycling the cell', () => {
      const onUnmount = vi.fn();
      mockFragment.callbacks = {
        [ViewFragmentCallbackType.OnUnmount]: [onUnmount],
      };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, item);
      cell.recycle();

      expect(onUnmount).toHaveBeenCalledTimes(1);
      expect(mockViewFragmentProvider.releaseFragment).toHaveBeenCalledWith(mockFragment);
      expect(cell.viewFragment).toBeUndefined();
    });

    it('invokes onDataChange callback after data map application on initial setContent', () => {
      const onDataChange = vi.fn();
      mockFragment.callbacks = {
        [ViewFragmentCallbackType.OnDataChange]: [onDataChange],
      };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, item);

      expect(onDataChange).toHaveBeenCalledTimes(1);
      expect(onDataChange).toHaveBeenCalledWith(cell, mockFragment, item, ViewStatus.Normal);
    });

    it('invokes onDataChange again when style remains same but content changes', () => {
      const onDataChange = vi.fn();
      mockFragment.callbacks = {
        [ViewFragmentCallbackType.OnDataChange]: [onDataChange],
      };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      // First content set
      cell.setContent(mockRow, item);
      // Second content set with different item (style unchanged -> branch applies data map again)
      const newItem: IIdentifiable = { id: 'item2' };
      cell.setContent(mockRow, newItem);

      expect(onDataChange).toHaveBeenCalledTimes(2);
      expect(onDataChange).toHaveBeenLastCalledWith(cell, mockFragment, { id: 'item2' }, ViewStatus.Normal);
    });

    it('uses cached constraint layout without running an uncached constraint pass first', () => {
      (mockRow.container as any).isSameNode = vi.fn((other: unknown) => other === mockRow.container);
      const poster = {
        id: 'poster',
        translation: [0, 0] as [number, number],
        width: 0,
        height: 0,
        localBoundingRect: vi.fn(() => ({ x: 0, y: 0, width: 80, height: 40 })),
        update: vi.fn(function (this: any, update: Record<string, unknown>) {
          Object.assign(this, update);
        }),
        getParent: vi.fn(() => mockRow.container),
      } as unknown as ISGNGroup;
      const title = {
        id: 'title',
        translation: [0, 0] as [number, number],
        width: 120,
        height: 20,
        update: vi.fn(function (this: any, update: Record<string, unknown>) {
          Object.assign(this, update);
        }),
        getParent: vi.fn(() => mockRow.container),
      } as unknown as ISGNGroup;

      mockFragment.dataMap = {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 12] },
        ],
      };
      mockFragment.viewsById = { poster, title };
      mockFragment.dataMapViewsById = { poster, title };
      vi.mocked(appConfig.get).mockReturnValueOnce({
        cacheFragmentConstraintLayout: true,
      } as any).mockReturnValue({
        cacheFragmentConstraintLayout: true,
      } as any);
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, { id: 'item-cache-a' });
      expect((poster as any).localBoundingRect).toHaveBeenCalledTimes(1);

      cell.setContent(mockRow, { id: 'item-cache-b' });

      expect((poster as any).localBoundingRect).toHaveBeenCalledTimes(1);
      expect((title as any).translation).toEqual([92, 0]);
    });

    it('layout cache hits on focus change when fragment does not reference focus', () => {
      (mockRow.container as any).isSameNode = vi.fn((other: unknown) => other === mockRow.container);
      const poster = {
        id: 'poster',
        translation: [0, 0] as [number, number],
        width: 0,
        height: 0,
        localBoundingRect: vi.fn(() => ({ x: 0, y: 0, width: 80, height: 40 })),
        update: vi.fn(function (this: any, update: Record<string, unknown>) {
          Object.assign(this, update);
        }),
        getParent: vi.fn(() => mockRow.container),
      } as unknown as ISGNGroup;
      const title = {
        id: 'title',
        translation: [0, 0] as [number, number],
        width: 120,
        height: 20,
        update: vi.fn(function (this: any, update: Record<string, unknown>) {
          Object.assign(this, update);
        }),
        getParent: vi.fn(() => mockRow.container),
      } as unknown as ISGNGroup;

      mockFragment.dataMap = {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 12] },
        ],
      };
      mockFragment.viewsById = { poster, title };
      mockFragment.dataMapViewsById = { poster, title };
      vi.mocked(appConfig.get).mockReturnValueOnce({
        cacheFragmentConstraintLayout: true,
      } as any).mockReturnValue({
        cacheFragmentConstraintLayout: true,
      } as any);
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, { id: 'item-cache-focus-a' });
      expect((poster as any).localBoundingRect).toHaveBeenCalledTimes(1);

      cell.applyViewStatus(ViewStatus.Focused);

      expect((poster as any).localBoundingRect).toHaveBeenCalledTimes(1);
    });

    it('builds only the consumed keys as a reused cell switches between constraint plans', () => {
      cell.currentStyle = 'cells.regular';
      cell.viewFragment = mockFragment;
      const fixed = { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 8] };
      const dynamic = { ...fixed, args: ['poster', 'left', 'right', 'computed.margin'] };
      mockFragment.dataMap = {
        view: {}, data: {}, fn: {},
        staticConstraints: [fixed],
        dynamicConstraints: [dynamic],
      };
      const dataMap = mockFragment.dataMap;
      const keys = (margin: number) => cell['getConstraintLayoutCacheKeys'](
        { width: 640, height: 480, views: { base: [], normal: {} }, cacheFragmentConstraintLayout: true },
        { margin },
        ViewStatus.Normal,
      );

      const both = keys(12);
      expect(both.geometryKey).toBeDefined();
      expect(both.fullKey).toBeDefined();
      expect(keys(16).geometryKey).toBe(both.geometryKey);
      expect(keys(16).fullKey).not.toBe(both.fullKey);

      dataMap.dynamicConstraints = [];
      expect(keys(12)).toStrictEqual({ geometryKey: both.geometryKey });
      dataMap.staticConstraints = [];
      expect(keys(12)).toStrictEqual({ fullKey: both.fullKey });
      dataMap.dynamicConstraints = [dynamic];
      expect(keys(12)).toStrictEqual({ fullKey: both.fullKey });
    });

    it('omits view status from constraint cache key when data map does not reference focus', () => {
      cell.currentStyle = 'cells.regular';
      (cell as any).cellSize = [100, 100];
      (cell as any).viewFragment = mockFragment;
      mockFragment.dataMap = {
        view: {},
        data: {},
        fn: {},
        computed: [{ name: 'w', fn: ComputedFunctionName.Add, args: ['cell.width', 1] }],
      };

      const keyNormal = (cell as any).getConstraintLayoutCacheKey(
        { cacheFragmentConstraintLayout: true },
        { w: 101 },
        ViewStatus.Normal,
      );
      const keyFocused = (cell as any).getConstraintLayoutCacheKey(
        { cacheFragmentConstraintLayout: true },
        { w: 101 },
        ViewStatus.Focused,
      );

      expect(keyNormal).toBe(keyFocused);
    });

    it('includes view status in constraint cache key when a computed variable references focus', () => {
      cell.currentStyle = 'cells.regular';
      (cell as any).cellSize = [100, 100];
      (cell as any).viewFragment = mockFragment;
      mockFragment.dataMap = {
        view: {},
        data: {},
        fn: {},
        computed: [{ name: 'm', fn: ComputedFunctionName.Select, args: ['focus', 10, 0] }],
      };

      const keyNormal = (cell as any).getConstraintLayoutCacheKey(
        { cacheFragmentConstraintLayout: true },
        { m: 10 },
        ViewStatus.Normal,
      );
      const keyFocused = (cell as any).getConstraintLayoutCacheKey(
        { cacheFragmentConstraintLayout: true },
        { m: 10 },
        ViewStatus.Focused,
      );

      expect(keyNormal).not.toBe(keyFocused);
    });

    it('builds distinct constraint cache keys when computed values contain delimiters', () => {
      cell.currentStyle = 'cells.regular';
      (cell as any).cellSize = [100, 100];

      const firstKey = (cell as any).getConstraintLayoutCacheKey(
        { cacheFragmentConstraintLayout: true },
        { a: 'b|c:d' },
        ViewStatus.Normal,
      );
      const secondKey = (cell as any).getConstraintLayoutCacheKey(
        { cacheFragmentConstraintLayout: true },
        { 'a:b': 'c', a: 'b' },
        ViewStatus.Normal,
      );

      expect(firstKey).not.toBe(secondKey);
    });
  });

  // NEW: applyViewStatus should NOT invoke applyDataMap again after setContent
  describe('applyViewStatus', () => {
    it('does not re-apply data map on status change', () => {
      mockRow.content = {
        id: 'content-ap',
        data: {},
        items: [],
        settings: { cellSettingsKey: 'cells.regular' },
      };
      mockRow.cellSettingsKey = 'cells.regular';
      const item: IIdentifiable = { id: 'item-ap' };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, item);
      expect(CoreUtils.applyDataMap).toHaveBeenCalledTimes(1);

      cell.applyViewStatus(ViewStatus.Focused);
      expect(CoreUtils.applyDataMap).toHaveBeenCalledTimes(1); // unchanged
    });

    it('handles ViewStatus.FocusSelected correctly', () => {
      mockRow.content = {
        id: 'content-focus-selected',
        data: {},
        items: [],
        settings: { cellSettingsKey: 'cells.regular' },
      };
      mockRow.cellSettingsKey = 'cells.regular';
      const item: IIdentifiable = { id: 'item-focus-selected' };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, item);

      // Apply FocusSelected status
      cell.applyViewStatus(ViewStatus.FocusSelected);

      expect(mockViewFragmentProvider.applyViewStatus).toHaveBeenCalledWith(mockFragment, ViewStatus.FocusSelected);
      expect(cell.viewStatus).toBe(ViewStatus.FocusSelected);
    });

    it('updates cell viewStatus even when fragment already has same status (avoids desync)', () => {
      mockRow.content = {
        id: 'content-sync',
        data: {},
        items: [],
        settings: { cellSettingsKey: 'cells.regular' },
      };
      mockRow.cellSettingsKey = 'cells.regular';
      const item: IIdentifiable = { id: 'item-sync' };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, item);
      cell.applyViewStatus(ViewStatus.Selected);
      // Simulate fragment already showing Selected (e.g. after provider applied it)
      mockFragment.viewStatus = ViewStatus.Selected;
      vi.mocked(mockViewFragmentProvider.applyViewStatus).mockClear();

      // Fragment already Selected; apply same status again (e.g. after reuse)
      cell.applyViewStatus(ViewStatus.Selected);

      // Provider not called (fragment already correct)
      expect(mockViewFragmentProvider.applyViewStatus).not.toHaveBeenCalled();
      // Cell viewStatus must stay in sync so changeRowHidden does not overwrite with stale Normal
      expect(cell.viewStatus).toBe(ViewStatus.Selected);
    });
  });

  describe('reset', () => {
    it('clears interacted status when released to the instance pool without reset', () => {
      mockRow.content = {
        id: 'content-release',
        data: {},
        items: [],
        settings: { cellSettingsKey: 'cells.regular' },
      };
      mockRow.cellSettingsKey = 'cells.regular';
      const item: IIdentifiable = { id: 'item-release' };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, item);
      cell.applyViewStatus(ViewStatus.Interacted);
      mockFragment.viewStatus = ViewStatus.Interacted;
      vi.mocked(mockViewFragmentProvider.applyViewStatus).mockClear();

      cell.onWillRelease();

      expect(cell.viewStatus).toBe(ViewStatus.Normal);
      expect(mockViewFragmentProvider.applyViewStatus).toHaveBeenCalledWith(mockFragment, ViewStatus.Normal);
    });

    it('keeps the fragment attached when resetting for pool reuse', () => {
      mockRow.content = {
        id: 'content-reset',
        data: {},
        items: [],
        settings: { cellSettingsKey: 'cells.regular' },
      };
      mockRow.cellSettingsKey = 'cells.regular';
      const item: IIdentifiable = { id: 'item-reset' };
      (mockViewFragmentProvider.getViewFragmentByStyleKey as any).mockReturnValue(mockFragment);

      cell.setContent(mockRow, item);
      cell.applyViewStatus(ViewStatus.Interacted);
      mockFragment.viewStatus = ViewStatus.Interacted;
      vi.mocked(mockViewFragmentProvider.applyViewStatus).mockClear();
      vi.mocked(mockViewFragmentProvider.releaseFragment).mockClear();
      vi.mocked(mockViewFragmentProvider.markFragmentForRemoval).mockClear();

      cell.reset();

      expect(cell.item).toBeUndefined();
      expect(cell.index).toBe(-1);
      expect(cell.viewStatus).toBe(ViewStatus.Normal);
      expect(cell.currentStyle).toBe('cells.regular');
      expect(cell.viewFragment).toBe(mockFragment);
      expect(mockViewFragmentProvider.applyViewStatus).toHaveBeenCalledWith(mockFragment, ViewStatus.Normal);
      expect(mockViewFragmentProvider.markFragmentForRemoval).not.toHaveBeenCalled();
      expect(mockViewFragmentProvider.releaseFragment).not.toHaveBeenCalled();
    });

    it('does not call applyViewStatus when no viewFragment', () => {
      cell['viewFragment'] = undefined;
      const applySpy = vi.spyOn(cell, 'applyViewStatus');

      cell.reset();

      expect(cell.viewStatus).toBe(ViewStatus.Normal);
      expect(applySpy).not.toHaveBeenCalled();
      applySpy.mockRestore();
    });
  });

  describe('reusing data-dependent fragments', () => {
    beforeEach(() => {
      mockRow.cellSize = [320, 180];
      mockFragment.dataMap = {
        view: { child1: { width: 'computed.fillWidth', visible: 'computed.focused' } },
        computed: [
          { name: 'fillWidth', fn: ComputedFunctionName.Multiply, args: ['cell.width', 'data.ratio'] },
          { name: 'focused', fn: ComputedFunctionName.Select, args: ['focus', true, false] },
        ],
      };
      vi.mocked(mockViewFragmentProvider.getViewFragmentByStyleKey).mockReturnValue(mockFragment);
      vi.mocked(mockViewFragmentProvider.applyViewStatus).mockImplementation((fragment, status) => {
        fragment.viewStatus = status;
      });
    });

    it('normalizes focused presentation with the old item before clearing it, and permits repeated reset', () => {
      const item = { id: 'first', ratio: 0.25 };
      const onStatus = vi.fn((_cell, _fragment, boundItem) => {
        expect(boundItem).toBe(item);
        expect(cell.row).toBe(mockRow);
      });
      mockFragment.callbacks = { [ViewFragmentCallbackType.OnApplyViewStatus]: [onStatus] };
      cell.setContent(mockRow, item);
      cell.applyViewStatus(ViewStatus.Focused);
      onStatus.mockClear();

      cell.reset();

      expect(onStatus).toHaveBeenCalledExactlyOnceWith(cell, mockFragment, item, ViewStatus.Normal);
      expect(mockFragment.dataMapViewsById?.child1.update).toHaveBeenLastCalledWith({ width: 80, visible: false }, true);
      expect(cell.item).toBeUndefined();
      expect(cell.row).toBeUndefined();
      expect(cell.index).toBe(-1);
      expect(cell.viewFragment).toBe(mockFragment);
      expect(mockFragment.viewStatus).toBe(ViewStatus.Normal);

      cell.reset();

      expect(onStatus).toHaveBeenCalledTimes(1);
      expect(cell.viewStatus).toBe(ViewStatus.Normal);
    });

    it('defers a pooled focus request until the next item is bound', () => {
      const nextItem = { id: 'second', ratio: 0.75 };
      const onStatus = vi.fn();
      mockFragment.callbacks = { [ViewFragmentCallbackType.OnApplyViewStatus]: [onStatus] };
      cell.setContent(mockRow, { id: 'first', ratio: 0.25 });
      cell.reset();
      vi.mocked(mockViewFragmentProvider.applyViewStatus).mockClear();
      vi.mocked(mockFragment.dataMapViewsById!.child1.update).mockClear();
      onStatus.mockClear();

      cell.applyViewStatus(ViewStatus.Focused);

      expect(cell.viewStatus).toBe(ViewStatus.Focused);
      expect(mockFragment.viewStatus).toBe(ViewStatus.Normal);
      expect(mockViewFragmentProvider.applyViewStatus).not.toHaveBeenCalled();
      expect(mockFragment.dataMapViewsById?.child1.update).not.toHaveBeenCalled();
      expect(onStatus).not.toHaveBeenCalled();

      mockRow.cellSize = [240, 120];
      cell.setContent(mockRow, nextItem);

      expect(mockFragment.viewStatus).toBe(ViewStatus.Focused);
      expect(mockFragment.dataMapViewsById?.child1.update).toHaveBeenLastCalledWith({ width: 180, visible: true }, true);
      expect(onStatus).toHaveBeenCalledExactlyOnceWith(cell, mockFragment, nextItem, ViewStatus.Focused);
    });

    it('rebinds data and geometry when the retained fragment already has the requested status', () => {
      cell.setContent(mockRow, { id: 'first', ratio: 0.25 });
      cell.reset();
      cell.applyViewStatus(ViewStatus.Normal);
      vi.mocked(mockViewFragmentProvider.applyViewStatus).mockClear();

      mockRow.cellSize = [240, 120];
      cell.setContent(mockRow, { id: 'second', ratio: 0.75 });

      expect(mockFragment.dataMapViewsById?.child1.update).toHaveBeenLastCalledWith({ width: 180, visible: false }, true);
      expect(mockViewFragmentProvider.applyViewStatus).not.toHaveBeenCalled();
    });

    it('reuses one constraintSession across passes and clears transient bounds after resolution', () => {
      cell.setContent(mockRow, { id: 'first', ratio: 0.25 });
      const firstSession = (cell as unknown as { constraintSession?: { boundsCacheByNodeId: Record<string, unknown> } }).constraintSession;
      expect(firstSession).toBeDefined();
      expect(Object.keys(firstSession!.boundsCacheByNodeId)).toHaveLength(0);

      cell.applyViewStatus(ViewStatus.Focused);
      const secondSession = (cell as unknown as { constraintSession?: { boundsCacheByNodeId: Record<string, unknown> } }).constraintSession;
      expect(secondSession).toBe(firstSession);
      expect(Object.keys(secondSession!.boundsCacheByNodeId)).toHaveLength(0);
    });
  });

});
