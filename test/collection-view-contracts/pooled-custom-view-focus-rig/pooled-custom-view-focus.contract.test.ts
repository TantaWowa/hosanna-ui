/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-src/hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { beforeEach, describe, expect, it } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { FocusManager } from '@hs-src/hosanna-bridge-lib/FocusManager';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { CustomViewRow } from '@hs-src/hosanna-list/CustomViewRow';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { ViewBuilder } from '@hs-src/hosanna-ui/views/lib/ViewBuilder';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import {
  ACTION_STYLE_KEY,
  createLoadedRows,
  createLoadingRows,
  FOCUSED_ACTION_COLOR,
  NORMAL_ACTION_COLOR,
  POOLED_CUSTOM_VIEW_TYPE,
  PooledCustomViewFocusContractView,
} from './pooled-custom-view-focus.fixture';

interface ContractRuntime {
  collectionView: CollectionViewView;
  dataSource: CollectionViewDataSource;
  focusManager: FocusManager;
  instancePool: InstancePool;
  viewManager: ViewManager;
}

function createNodePool() {
  return {
    get: vi.fn((subType: string) => CreateObject<ISGNNode>('roSGNode', subType)),
    release: vi.fn((node: ISGNNode) => node.getParent()?.removeChild(node)),
    cleanupRetainedNodesForParent: vi.fn(),
    getPoolCounts: vi.fn(() => ({ total: 0, availableNodesById: {}, createdNodesById: {} })),
    hydratePristineDefaultsFromLoadedConfig: vi.fn(),
    prepopulate: vi.fn(),
  };
}

function createAppConfig() {
  const actionStyle = {
    normal: { backgroundColor: NORMAL_ACTION_COLOR },
    focused: { backgroundColor: FOCUSED_ACTION_COLOR },
  };
  return {
    get: vi.fn((key: string) => key === ACTION_STYLE_KEY
      ? actionStyle
      : { normal: {} }),
    translate: vi.fn((key: string) => key),
    isLoaded: vi.fn(() => false),
  };
}

function flushViews(viewManager: ViewManager): void {
  for (let pass = 0; pass < 4; pass++) {
    viewManager._tick();
  }
}

function setupRuntime(): ContractRuntime {
  addWebGlobals();
  const instancePool = new InstancePool();
  const viewManager = new ViewManager();
  const nodePool = createNodePool();
  const textToSpeechManager = {
    getEnabled: vi.fn(() => false),
    sayAudioItem: vi.fn(),
  };
  const collectionViewDSLManager = {
    onItemSelected: vi.fn(),
    onItemLongPressSelected: vi.fn(),
    onOptionsKeyPressed: vi.fn(),
    onItemFocused: vi.fn(),
    onItemBlurred: vi.fn(),
    onInputEvent: vi.fn(() => false),
  };
  const container: Record<string, unknown> = {
    appConfig: createAppConfig(),
    collectionViewDSLManager,
    fontManager: { getFontWithKey: vi.fn(() => ({})) },
    hosannaDevice: {
      screenInfo: { safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } },
      getScreenInfo: vi.fn(() => ({ safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } })),
    },
    instancePool,
    measurementUtils: { getTextSize: vi.fn(() => ({ width: 160, height: 48 })) },
    nodePool,
    notificationCenter: {
      dispatch: vi.fn(),
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
    },
    remoteDebugClient: { sendExternalDebugResponse: vi.fn() },
    rowCallbacksProvider: { getCallbacksForRow: vi.fn(() => undefined) },
    textToSpeechManager,
    timerService: {
      registerTickable: vi.fn(),
      unregisterTickable: vi.fn(),
    },
    viewFragmentProvider: {
      getViewFragment: vi.fn(),
      getViewFragmentByStyleKey: vi.fn(),
      markFragmentForRemoval: vi.fn(),
      releaseFragment: vi.fn(),
      synchronizeRemovedViews: vi.fn(),
    },
    viewManager,
  };

  prepareUITestEnv({
    __hs_container: container,
    __hs_ioc: {
      resolve: vi.fn((key: string) => container[key]),
    },
  });
  const viewBuilder = new ViewBuilder();
  const focusManager = new FocusManager();
  container.viewBuilder = viewBuilder;
  container.focusManager = focusManager;
  Object.defineProperty(globalThis.document, 'body', {
    configurable: true,
    value: {
      appendChild: vi.fn(),
      removeChild: vi.fn(),
    },
  });
  Object.defineProperty(globalThis.document, 'fonts', {
    configurable: true,
    value: { add: vi.fn() },
  });
  globalThis.FontFace = vi.fn().mockImplementation(() => {
    const face = { load: vi.fn() };
    face.load.mockResolvedValue(face);
    return face;
  }) as unknown as typeof FontFace;
  AppUtils.register('focusManager', focusManager);

  viewBuilder.instancePool = instancePool;
  instancePool.prepopulate('CustomViewRow', CustomViewRow, 1);
  instancePool.prepopulate(POOLED_CUSTOM_VIEW_TYPE, PooledCustomViewFocusContractView, 1);

  const dataSource = new CollectionViewDataSource(createLoadingRows());
  const root = new BaseView<ViewState>();
  root.id = 'contract-root';
  root.renderer = CreateObject('roSGNode', 'Group');
  root.viewPhase = ViewPhase.Mounted;

  const collectionView = new CollectionViewView();
  collectionView.parent = root;
  collectionView.applyInitialState({
    id: 'pooled-custom-view-collection',
    dataSource,
    viewportWidth: 920,
    viewportHeight: 360,
  });
  collectionView.onMount(root);
  flushViews(viewManager);

  return { collectionView, dataSource, focusManager, instancePool, viewManager };
}

function pressRight(focusManager: FocusManager): void {
  focusManager.handleInputEvent({
    type: HsInputEventType.Key,
    key: Key.Right,
    keyState: KeyState.Press,
    direction: Direction.Right,
    isKeyPress: true,
    isKeyRelease: false,
    timestamp: 1,
    preventDefault: false,
    sourceAdapter: 'pooled-custom-view-focus-contract',
    sceneX: 0,
    sceneY: 0,
    consumed: false,
    isInputCancelled: false,
    view: focusManager.focusedView as any,
  });
}

describe('HUMAN-MAINTAINED executable contract: pooled custom-view focus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('owns one deterministic same-type loading-to-loaded replacement', () => {
    const loadingRows = createLoadingRows();
    const loadedRows = createLoadedRows();

    expect(loadingRows.map((row) => [
      row.id,
      row.settings?.rowType,
      row.settings?.customViewType,
      row.data?.phase,
    ])).toEqual([[
      'loading-custom-view-row',
      'CustomViewRow',
      POOLED_CUSTOM_VIEW_TYPE,
      'loading',
    ]]);
    expect(loadedRows.map((row) => [
      row.id,
      row.settings?.rowType,
      row.settings?.customViewType,
      row.data?.phase,
    ])).toEqual([[
      'loaded-custom-view-row',
      'CustomViewRow',
      POOLED_CUSTOM_VIEW_TYPE,
      'loaded',
    ]]);
  });

  it('hands focus from the released loading subtree to the reused loaded actions', () => {
    const runtime = setupRuntime();
    const loadingRow = runtime.collectionView.getRowForIndex(0) as CustomViewRow;
    const pooledCustomView = loadingRow.customView as PooledCustomViewFocusContractView;
    const loadingAction = pooledCustomView.getSubView<BaseView<ViewState>>('loading-action', true)!;
    const releaseCustomView = vi.spyOn(pooledCustomView, 'release');

    runtime.focusManager.setFocus(runtime.collectionView);
    flushViews(runtime.viewManager);

    expect(runtime.focusManager.focusedView?.id).toBe('loading-action');
    expect(loadingAction.isInFocusChain()).toBe(true);

    runtime.dataSource.replaceAllRows(createLoadedRows());
    expect(runtime.focusManager.focusedView === loadingAction).toBe(false);
    runtime.viewManager._tick();

    const loadedRow = runtime.collectionView.getRowForIndex(0) as CustomViewRow;
    const reusedCustomView = loadedRow.customView as PooledCustomViewFocusContractView;
    const firstAction = reusedCustomView.getSubView<BaseView<ViewState>>('loaded-action-1', true)!;
    const secondAction = reusedCustomView.getSubView<BaseView<ViewState>>('loaded-action-2', true)!;

    expect(reusedCustomView).toBe(pooledCustomView);
    expect(releaseCustomView).toHaveBeenCalledOnce();
    expect(firstAction.viewPhase).toBe(ViewPhase.Mounted);
    expect(secondAction.viewPhase).toBe(ViewPhase.Mounted);
    expect(runtime.focusManager.focusedView).toBe(firstAction);
    expect(firstAction.isDescendantOf(reusedCustomView)).toBe(true);
    expect(firstAction.canReceiveFocus).toBe(true);
    expect(firstAction.isFocused).toBe(true);
    expect((firstAction as any).activeViewStatus).toBe(ViewStatus.Focused);
    expect((firstAction as any).backgroundColor).toBe(FOCUSED_ACTION_COLOR);
    expect([firstAction, secondAction].filter((action) => action.isFocused)).toEqual([firstAction]);

    pressRight(runtime.focusManager);
    flushViews(runtime.viewManager);

    expect(runtime.focusManager.focusedView).toBe(secondAction);
    expect(firstAction.isFocused).toBe(false);
    expect(secondAction.isFocused).toBe(true);
    expect((firstAction as any).activeViewStatus).toBe(ViewStatus.Normal);
    expect((secondAction as any).activeViewStatus).toBe(ViewStatus.Focused);
    expect((firstAction as any).backgroundColor).toBe(NORMAL_ACTION_COLOR);
    expect((secondAction as any).backgroundColor).toBe(FOCUSED_ACTION_COLOR);
    expect([firstAction, secondAction].filter((action) => action.isFocused)).toEqual([secondAction]);

    const refocus = vi.spyOn(runtime.focusManager, 'setFocus').mockImplementation(() => ({
      success: true,
    }) as never);
    (runtime.collectionView as any).collectionViewFocusManager.applyFocusToRow(true);
    flushViews(runtime.viewManager);

    expect(refocus).not.toHaveBeenCalled();
    expect(runtime.focusManager.focusedView).toBe(secondAction);
    expect(firstAction.isFocused).toBe(false);
    expect(secondAction.isFocused).toBe(true);
    expect((firstAction as any).activeViewStatus).toBe(ViewStatus.Normal);
    expect((secondAction as any).activeViewStatus).toBe(ViewStatus.Focused);
    expect([firstAction, secondAction].filter((action) => action.isFocused)).toEqual([secondAction]);
    expect(runtime.instancePool.getPoolCounts()[POOLED_CUSTOM_VIEW_TYPE]).toEqual({ free: 0, total: 1 });
  });
});
