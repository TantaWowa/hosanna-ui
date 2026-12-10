import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { addWebGlobals, hs_initializeClassRegistry } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import * as WebFontService from '@hs-src/hosanna-bridge-targets/web/lib/WebFontService';
import { ISGNGroup, ISGNLabel, ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HorizontalRow } from '@hs-src/hosanna-list/HorizontalRow';
import { BaseCell } from '@hs-src/hosanna-list/BaseCell';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewHeaderSettings, ICollectionViewSupplementaryPresentationState, RenderEventReason } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewSupplementaryView } from '@hs-src/hosanna-list/CollectionViewSupplementaryView';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { NodePool } from '@hs-src/hosanna-ui/lib/NodePool';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { ViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';

class RegisteredHeader extends CollectionViewSupplementaryView {
  protected override prepareFragmentData(data: Record<string, unknown>): Record<string, unknown> {
    return {
      title: data.title ?? '',
      logoUri: data.logoUri ?? '',
      logoVisible: typeof data.logoUri === 'string' && data.logoUri !== '',
      topic: data.topic ?? '',
      target: data.target ?? '',
      focused: this.isFocused,
      presentationTarget: this.presentationState?.targetIndex ?? -1,
    };
  }

  protected override measureHeight(): number {
    return this.row.content.data?.title ? (this.row.content.data.topic ? 92 : 60) : 0;
  }

  protected override shouldDisplay(): boolean {
    return !!this.row.content.data?.title;
  }
}

class AlternateHeader extends RegisteredHeader {}

const customSettings: ICollectionViewHeaderSettings = {
  headerClass: 'RegisteredHeader',
  headerComponent: 'headers.custom',
  isFocusable: true,
  positionOffset: [24, 12],
};

function presentationState(): ICollectionViewSupplementaryPresentationState {
  return {
    rowIndex: 0, itemCount: 4, focusedIndex: 2, targetIndex: 3, presentationIndex: 2,
    firstVisibleIndex: 0, lastVisibleIndex: 3, virtualPosition: 100, progress: 1, isAnimating: false,
  };
}

describe('registered CollectionView headers through the layout and real pools', () => {
  let pool: InstancePool;
  let provider: ViewFragmentProvider;
  let nodePool: NodePool;
  const layouts: HorizontalRow['layout'][] = [];

  beforeEach(async () => {
    addWebGlobals();
    vi.spyOn(WebFontService, 'registerFont').mockResolvedValue(undefined);
    const appConfig = new AppConfig();
    pool = new InstancePool();
    const container: Record<string, unknown> = {
      appConfig, instancePool: pool, viewManager: new ViewManager(),
      viewBuilder: {}, focusManager: {},
      collectionViewDSLManager: { onInputEvent: () => false },
      rowCallbacksProvider: { getCallbacksForRow: () => undefined },
      textToSpeechManager: { getEnabled: () => false, sayAudioItem: () => undefined },
      timerService: { registerTickable: () => undefined, unregisterTickable: () => undefined },
      hosannaDevice: {
        resolutionInfo: { scale: 1, width: 1920, height: 1080, suffix: 'fhd' },
        screenInfo: { safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } },
        getScreenInfo: () => ({ safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } }),
      },
      fontManager: { getFontWithKey: () => undefined },
    };
    SetGlobalAA({ __hs_container: container });
    Object.assign(AppUtils.instance, { __hs_global: GetGlobalAA() });
    appConfig.setConfig({
      classMap: {
        RegistryHeader: '@hs-src/hosanna-list/CollectionViewSupplementaryView.ts,CollectionViewSupplementaryView',
      },
      nodePoolPristineDefaults: {
        '*': { clippingRect: [-1000000000, -1000000000, 2147483000, 2147483000] },
        Poster: { bitmapMargins: { left: 0, top: 0, right: 0, bottom: 0 } },
        Video: { audioSelectionPreferences: [], subtitleSelectionPreferences: [] },
      },
      headers: {
        custom: {
          $supportsDataMap: true,
          views: { base: [
            { subType: 'Label', id: 'title', text: '${data.title}' },
            { subType: 'Poster', id: 'logo', uri: '${data.logoUri}', visible: '${data.logoVisible}' },
            { subType: 'Label', id: 'topic', text: '${data.topic}' },
            { subType: 'Label', id: 'target', text: '${data.target}' },
            { subType: 'Rectangle', id: 'focus', visible: '${data.focused}' },
            { subType: 'Label', id: 'presentation', text: '${data.presentationTarget}' },
          ], normal: {} },
        },
      },
    });
    provider = new ViewFragmentProvider();
    nodePool = new NodePool();
    container.viewFragmentProvider = provider;
    container.nodePool = nodePool;
    pool.prepopulate('RegisteredHeader', RegisteredHeader, 1);
    pool.prepopulate('AlternateHeader', AlternateHeader, 0);
    await hs_initializeClassRegistry();
  });

  afterEach(() => {
    for (const layout of layouts.splice(0)) layout.onWillRelease();
    provider.synchronizeRemovedViews();
    vi.restoreAllMocks();
  });

  function row(
    id = 'first',
    data: Record<string, unknown> = { title: 'First', topic: 'Nature', target: 'show-a' },
    settings = customSettings,
    result = new HorizontalRow(),
  ) {
    result.container = CreateObject<ISGNGroup>('roSGNode', 'Group');
    result.container.id = id;
    result.content = { id, data, items: [] };
    result.headerSettings = { ...settings };
    result.viewportWidth = 1000;
    result.cellSize = [320, 180];
    result.isOnScreen = true;
    Object.assign(result.layout, {
      instancePool: pool, viewFragmentProvider: provider, nodePool,
      fontManager: { getFontWithKey: () => undefined },
    });
    if (!layouts.includes(result.layout)) layouts.push(result.layout);
    return result;
  }

  function content(header: CollectionViewSupplementaryView) {
    const views = header.fragment!.viewsById;
    return {
      title: (views.title as ISGNLabel).text,
      logo: (views.logo as ISGNPoster).uri,
      logoVisible: (views.logo as ISGNPoster).visible,
      topic: (views.topic as ISGNLabel).text,
      target: (views.target as ISGNLabel).text,
      focused: (views.focus as ISGNGroup).visible,
      presentationTarget: (views.presentation as ISGNLabel).text,
    };
  }

  function collection(first: HorizontalRow) {
    const onSupplementarySelected = vi.fn();
    const onItemSelected = vi.fn();
    const cv = new CollectionViewView();
    Object.assign(cv, {
      rows: [first], focusedIndices: [0, 0], targetIndices: [0, 0], numberOfItems: 1,
      virtualY: 0, onSupplementarySelected, onItemSelected,
      collectionViewFocusManager: {
        applyCellViewStatus: vi.fn(), setFocusIndicatorSuppressed: vi.fn(), speakSupplementaryAudioGuideItem: vi.fn(),
      },
    });
    vi.spyOn(cv, 'isInFocusChain').mockReturnValue(true);
    return { cv, onSupplementarySelected, onItemSelected };
  }

  it('resolves the configured class by name and mounts initially bound content under its row', () => {
    const first = row();
    first.layout.assignRow(first);
    const header = first.layout.headerSupplementaryView!;

    expect(header).toBeInstanceOf(RegisteredHeader);
    expect(header.fragment!.view.getParent()).toBe(first.container);
    expect(first.container.getChildCount()).toBe(1);
    expect(content(header)).toMatchObject({ title: 'First', topic: 'Nature', target: 'show-a', focused: false });
    expect(header.fragment!.view.visible).toBe(false);
    expect(first.headerHeight).toBe(92);
    expect(pool.getPoolCounts().RegisteredHeader).toEqual({ free: 0, total: 1 });
  });

  it('constructs registered classes when their prepopulated instances are exhausted', () => {
    const first = row('first');
    const second = row('second');
    first.layout.assignRow(first);
    second.layout.assignRow(second);

    expect(second.layout.headerSupplementaryView).toBeInstanceOf(RegisteredHeader);
    expect(second.layout.headerSupplementaryView).not.toBe(first.layout.headerSupplementaryView);
    expect(second.layout.headerFragment!.view.getParent()).toBe(second.container);
    expect(pool.getPoolCounts().RegisteredHeader).toEqual({ free: 0, total: 2 });
  });

  it('fails clearly for missing class registration before mounting or allocating a fragment', () => {
    const first = row('missing', { title: 'Missing' }, { ...customSettings, headerClass: 'UnregisteredHeader' });

    expect(() => first.layout.assignRow(first)).toThrow('Class not found: UnregisteredHeader');
    expect(first.layout.headerSupplementaryView).toBeUndefined();
    expect(first.container.getChildCount()).toBe(0);
    expect(provider.getFragmentCounts().total).toBe(0);
    expect(pool.getPoolCounts().UnregisteredHeader).toEqual({ free: 0, total: 0 });
  });

  it('resolves classMap registration through reflection without prepopulating that pool key', () => {
    const first = row('registry', { title: 'Registry' }, { ...customSettings, headerClass: 'RegistryHeader', height: 48 });
    first.layout.assignRow(first);

    expect(first.layout.headerSupplementaryView?.constructor).toBe(CollectionViewSupplementaryView);
    expect(first.layout.headerFragment!.view.getParent()).toBe(first.container);
    expect(first.headerHeight).toBe(48);
    expect(pool.getPoolCounts().RegistryHeader).toEqual({ free: 0, total: 1 });
  });

  it('positions, hides and restores a retained header without duplicating its renderer', () => {
    const first = row();
    first.layout.assignRow(first);
    const fragment = first.layout.headerFragment!;
    first.content.items = [{ id: 'cell' }];
    const cell = pool.get('BaseCell', BaseCell);
    cell.index = 0;
    cell.row = first;
    first.layout.renderedCells = [cell];
    first.layout.cellsByIndex = { 0: cell };
    first.layout.render({ position: 100, delta: 0, reason: RenderEventReason.RenderOnScreen, isForced: true });

    expect(fragment.view.translation).toEqual([24, 112]);
    expect(fragment.view.visible).toBe(true);
    first.layout.onExitScreen();
    expect(fragment.view.visible).toBe(false);
    first.layout.onEnterScreen();
    first.layout.render({ position: 100, delta: 0, reason: RenderEventReason.RenderOnScreen, isForced: true });
    expect(fragment.view.visible).toBe(true);
    expect(first.layout.headerFragment).toBe(fragment);
    expect(first.container.getChildCount()).toBe(1);
    expect(provider.getFragmentCounts().total).toBe(1);
  });

  it('reassigns an active layout to a different row and binds only the new row data', () => {
    const first = row();
    first.layout.assignRow(first);
    const original = first.layout.headerSupplementaryView!;
    original.setFocused(true);
    const second = row('second', { title: 'Second' });
    first.layout.assignRow(second);
    provider.synchronizeRemovedViews();

    expect(first.layout.headerSupplementaryView).toBe(original);
    expect(first.layout.headerFragment!.view.getParent()).toBe(second.container);
    expect(first.container.getChildCount()).toBe(0);
    expect(second.container.getChildCount()).toBe(1);
    expect(content(original)).toMatchObject({ title: 'Second', topic: '', target: '', focused: false });
  });

  it('routes whole-header OK selection and restores cell focus through real supplementary behavior', () => {
    const first = row();
    first.layout.assignRow(first);
    const { cv, onSupplementarySelected, onItemSelected } = collection(first);

    expect(cv.onKeyPressUp(false, false)).toBe(true);
    expect(content(first.layout.headerSupplementaryView!).focused).toBe(true);
    expect(cv.onKeyPressOK(false)).toBe(true);
    expect(onSupplementarySelected).toHaveBeenCalledExactlyOnceWith({
      type: 'supplementarySelected', kind: 'header', rowIndex: 0, view: cv,
    });
    expect(onItemSelected).not.toHaveBeenCalled();
    expect(cv.onKeyPressDown(false, false)).toBe(true);
    expect(content(first.layout.headerSupplementaryView!).focused).toBe(false);
    expect(cv.focusedIndices).toEqual([0, 0]);
    expect(first.layout.headerFragment!.view.getChildCount()).toBe(6);
  });

  it.each([true, false])('allows whole-header pointer selection only when isFocusable is %s', (isFocusable) => {
    const first = row('pointer', { title: 'Pointer' }, { ...customSettings, isFocusable });
    first.content.items = [{ id: 'cell' }];
    first.renderedListPosition = 0;
    first.layout.assignRow(first);
    first.calculatedHeight = 272;
    first.layout.renderHeader(0);
    const { cv, onSupplementarySelected, onItemSelected } = collection(first);

    expect(cv.focusItemAtPoint({ x: 100, y: 25 }, { mode: 'press', commit: true })).toBe(isFocusable);
    expect(content(first.layout.headerSupplementaryView!).focused).toBe(isFocusable);
    if (isFocusable) {
      expect(cv.onKeyPressOK(false)).toBe(true);
      expect(onSupplementarySelected).toHaveBeenCalledExactlyOnceWith({
        type: 'supplementarySelected', kind: 'header', rowIndex: 0, view: cv,
      });
    } else {
      expect(cv.resolvePointerTarget({ x: 100, y: 25 })).toBeUndefined();
      expect(onSupplementarySelected).not.toHaveBeenCalled();
    }
    expect(onItemSelected).not.toHaveBeenCalled();
  });

  it('recycles the owning row and layout repeatedly without growing the header or renderer pools', () => {
    pool.prepopulate('HorizontalRow', HorizontalRow, 1);
    const reusable = pool.get<HorizontalRow>('HorizontalRow');
    const first = row('row-0', { title: 'First' }, customSettings, reusable);
    first.layout.assignRow(first);
    const original = first.layout.headerSupplementaryView!;
    const fragment = original.fragment!;

    for (let index = 1; index <= 5; index++) {
      original.setFocused(true);
      original.setVisible(true);
      pool.release(reusable);
      provider.synchronizeRemovedViews();
      expect(first.layout.headerSupplementaryView).toBeUndefined();
      expect(pool.getPoolCounts().RegisteredHeader).toEqual({ free: 1, total: 1 });
      const next = pool.get<HorizontalRow>('HorizontalRow');
      expect(next).toBe(reusable);
      row(`row-${index}`, { title: `Title ${index}` }, customSettings, next);
      next.layout.assignRow(next);
      expect(next.layout.headerSupplementaryView).toBe(original);
      expect(next.layout.headerFragment).toBe(fragment);
      expect(content(original)).toMatchObject({ title: `Title ${index}`, topic: '', target: '', focused: false });
      expect(fragment.view.visible).toBe(false);
      expect(next.container.getChildCount()).toBe(1);
      expect(provider.getFragmentCounts().total).toBe(1);
    }
    pool.release(reusable);
    provider.synchronizeRemovedViews();
    expect(pool.getPoolCounts().HorizontalRow).toEqual({ free: 1, total: 1 });
    expect(provider.getDanglingFragmentsForDebug()).toEqual([]);
  });

  it('rebinds changed content and measurements on the same controller without retaining optional data', () => {
    const first = row();
    first.layout.assignRow(first);
    const header = first.layout.headerSupplementaryView!;
    header.setFocused(true);
    header.updatePresentation(presentationState());
    first.content.data = { title: 'Replacement' };
    first.layout.updateSupplementaryContent();

    expect(first.layout.headerSupplementaryView).toBe(header);
    expect(content(header)).toMatchObject({ title: 'Replacement', logo: '', logoVisible: false, topic: '', target: '' });
    expect(first.headerHeight).toBe(60);
    expect(first.container.getChildCount()).toBe(1);
    first.content.data = {};
    first.layout.updateSupplementaryContent();
    expect(first.headerHeight).toBe(0);
    expect(first.layout.hasHeader).toBe(false);
    expect(header.canReceiveFocus()).toBe(false);
  });

  it('reuses the same controller and fragment with fresh content, focus, target, bounds and visibility', () => {
    const first = row('first', { title: 'First', logoUri: 'pkg:/first.png', topic: 'Nature', target: 'show-a' });
    first.layout.assignRow(first);
    const header = first.layout.headerSupplementaryView!;
    const fragment = header.fragment!;
    header.setFocused(true);
    header.updatePresentation(presentationState());
    header.renderAt(50, 400);
    header.setVisible(true);
    expect(content(header)).toMatchObject({ logo: 'pkg:/first.png', logoVisible: true, focused: true });
    first.layout.onWillRelease();
    provider.synchronizeRemovedViews();

    expect(first.container.getChildCount()).toBe(0);
    expect(fragment.view.visible).toBe(false);
    expect(header.fragment).toBeUndefined();
    expect(header.getMeasuredHeight()).toBe(0);
    expect(pool.getPoolCounts().RegisteredHeader).toEqual({ free: 1, total: 1 });

    const second = row('second', { title: 'Second' });
    second.layout.assignRow(second);
    expect(second.layout.headerSupplementaryView).toBe(header);
    expect(second.layout.headerFragment).toBe(fragment);
    expect(fragment.view.getParent()).toBe(second.container);
    expect(fragment.view.visible).toBe(false);
    expect(content(header)).toMatchObject({ title: 'Second', logo: '', logoVisible: false, topic: '', target: '', focused: false });
    expect(Number(content(header).presentationTarget)).toBe(-1);
    expect(header.getInteractionBounds()).toEqual({ x: 0, y: 0, width: 1000, height: 60 });
    header.updatePresentation(presentationState());
    expect(Number(content(header).presentationTarget)).toBe(3);
    expect(provider.getFragmentCounts().total).toBe(1);
  });

  it('reparents a reused fragment before deferred detach without losing or duplicating children', () => {
    const first = row('first');
    first.layout.assignRow(first);
    const fragment = first.layout.headerFragment!;
    first.layout.onWillRelease();
    const second = row('second', { title: 'Second' });
    second.layout.assignRow(second);
    provider.synchronizeRemovedViews();

    expect(second.layout.headerFragment).toBe(fragment);
    expect(fragment.view.getParent()).toBe(second.container);
    expect(first.container.getChildCount()).toBe(0);
    expect(second.container.getChildCount()).toBe(1);
    expect(provider.getFragmentCounts().total).toBe(1);
  });

  it('preserves custom, fragment, legacy, disabled and absent header transitions', () => {
    const first = row();
    first.layout.assignRow(first);
    const original = first.layout.headerSupplementaryView;
    first.headerSettings = { ...customSettings, headerClass: 'AlternateHeader' };
    first.layout.configureSupplementaryViews();
    expect(first.layout.headerSupplementaryView).toBeInstanceOf(AlternateHeader);
    expect(pool.getPoolCounts().RegisteredHeader.free).toBe(1);

    first.headerSettings = { headerComponent: 'headers.custom', height: 48 };
    first.layout.configureSupplementaryViews();
    expect(first.layout.headerSupplementaryView?.constructor).toBe(CollectionViewSupplementaryView);
    expect(first.headerHeight).toBe(48);
    expect(pool.getPoolCounts().AlternateHeader).toEqual({ free: 1, total: 1 });

    first.content.data = { label: 'Legacy' };
    first.headerSettings = { height: 40 };
    first.layout.configureSupplementaryViews();
    provider.synchronizeRemovedViews();
    expect(first.layout.headerSupplementaryView).toBeUndefined();
    expect(first.layout.headerLabel!.text).toBe('Legacy');
    expect(first.container.getChildCount()).toBe(1);

    first.headerSettings = { ...customSettings, headerAppearance: 'none' };
    first.layout.configureSupplementaryViews();
    expect(first.layout.hasHeader).toBe(false);
    expect(first.layout.headerLabel!.visible).toBe(false);
    expect(first.layout.headerSupplementaryView).toBeUndefined();

    first.content.data = {};
    first.headerSettings = {};
    first.layout.configureSupplementaryViews();
    expect(first.layout.headerLabel!.text).not.toBe('Legacy');
    first.content.data = { title: 'Restored' };
    first.headerSettings = { ...customSettings };
    first.layout.configureSupplementaryViews();
    provider.synchronizeRemovedViews();
    expect(first.layout.headerSupplementaryView).toBe(original);
    expect(content(original!)).toMatchObject({ title: 'Restored', focused: false });
    expect(first.layout.headerLabel!.visible).toBe(false);
    expect(provider.getFragmentCounts().total).toBe(1);
  });
});
