import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { TabControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/TabController';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { NotificationCenter } from '@hs-src/hosanna-ui/lib/NotificationCenter';
import { toggleNotificationSubscription } from '@hs-src/hosanna-ui/lib/notification-api';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { HsObservable, HsViewModel } from '@hs-src/hosanna-ui/hosanna-api';
import type { ClosureArenaOwner, ClosureHandleLike } from '@hs-src/hosanna-ui/lib/closure-arena';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import {
  assertNoReferenceCycles,
  assertNoRetainedGlobalReferences,
  collectGlobalContainerSingletons,
  findReferenceCycles,
  findRetainedGlobalReferences,
} from './memoryGraphAssert';

class TestObservable extends HsObservable {
  title = 'initial';
}

class TestViewModel extends HsViewModel {
  count = 0;
}

class TestLeafView extends BaseView<ViewState> {
  static readonly className = 'TestLeafView';
}

class TestDataSource extends CollectionViewDataSource {
  constructor() {
    super([]);
  }
}

describe('memoryGraphAssert helper', () => {
  it('detects direct, multi-hop, and Map/Set reference cycles', () => {
    const a: Record<string, unknown> = { name: 'a' };
    const b: Record<string, unknown> = { name: 'b', parent: a };
    a.child = b;

    const directCycles = findReferenceCycles(a, { rootLabel: 'a' });
    expect(directCycles.length).toBeGreaterThan(0);
    expect(directCycles[0].description).toBe('a.child.parent -> a');
    expect(() => assertNoReferenceCycles(a, { rootLabel: 'a' })).toThrow(/reference cycle/i);

    const n1: Record<string, unknown> = {};
    const n2 = new Map<string, unknown>();
    const n3 = new Set<unknown>();
    n1.map = n2;
    n2.set('set', n3);
    n3.add(n1);

    const collectionCycles = findReferenceCycles(n1, { rootLabel: 'n1' });
    expect(collectionCycles.length).toBeGreaterThan(0);
    expect(collectionCycles[0].targetPath).toBe('n1');
  });

  it('passes on acyclic DAGs and respects ignoreObjects', () => {
    const shared = { label: 'shared' };
    const singleton: Record<string, unknown> = {};
    singleton.self = singleton;
    const root = {
      left: shared,
      right: shared,
      service: singleton,
    };

    expect(findReferenceCycles(root, { ignoreObjects: [singleton] })).toEqual([]);
    expect(() => assertNoReferenceCycles(root, { ignoreObjects: [singleton] })).not.toThrow();
  });

  it('detects retained global references and reports shortest path', () => {
    const released = { id: 'leaked-view' };
    const globals = {
      notificationCenter: {
        handlers: {
          UserChanged: [{ owner: released }],
        },
      },
      emptyCache: {},
    };

    const retained = findRetainedGlobalReferences([released], globals);
    expect(retained).toHaveLength(1);
    expect(retained[0].path).toBe('notificationCenter.handlers.UserChanged[0].owner');
    expect(() => assertNoRetainedGlobalReferences([released], globals)).toThrow(
      /retained global reference/i
    );
  });

  it('supports ignorePaths for idle pool buckets while still scanning active maps', () => {
    const pooled = { id: 'pooled-view' };
    const instancePool = {
      pool: { TestLeafView: [pooled] },
      inUseByClassName: { TestLeafView: [] },
    };

    expect(
      findRetainedGlobalReferences([pooled], { instancePool }, {
        ignorePaths: ['instancePool.pool'],
      })
    ).toEqual([]);
  });
});

describe('released Hosanna views and controllers have zero cycles and zero retained global refs', () => {
  let instancePool: InstancePool;
  let notificationCenter: NotificationCenter;
  let timerService: TimerService;
  let viewManager: ViewManager;

  beforeEach(() => {
    const globalAA: Record<string, unknown> = {
      __hs_container: {},
      __hs_pre_init_commands: [],
    };
    SetGlobalAA(globalAA);
    prepareUITestEnv(globalAA);

    instancePool = new InstancePool();
    notificationCenter = new NotificationCenter();
    timerService = new TimerService();
    viewManager = new ViewManager();

    AppUtils.register('viewBuilder', instancePool);
    AppUtils.register('instancePool', instancePool);
    AppUtils.register('notificationCenter', notificationCenter);
    AppUtils.register('timerService', timerService);
    AppUtils.register('viewManager', viewManager);
    AppUtils.register('textToSpeechManager', {
      say: vi.fn(),
      silence: vi.fn(),
      isEnabled: () => false,
    });
    AppUtils.register('collectionViewDSLManager', {
      getSelectedRowForTabGroup: vi.fn(),
      setSelectedRowForTabGroup: vi.fn(),
    });
    AppUtils.register('viewFragmentProvider', {
      getFragment: vi.fn(),
      releaseFragment: vi.fn(),
    });
    AppUtils.register('rowCallbacksProvider', {
      getRowCallbacks: vi.fn(),
    });
    AppUtils.register('hosannaDevice', {
      getDisplaySize: () => ({ w: 1920, h: 1080 }),
      getSafeZone: () => ({ x: 0, y: 0, w: 1920, h: 1080 }),
    });
  });

  afterEach(() => {
    timerService?.clearTimers();
    timerService?.clearTickables();
    instancePool?.clear();
  });

  function wireServices<T extends BaseView<ViewState>>(view: T, cacheKey?: string): T {
    const mutable = view as unknown as Record<string, unknown>;
    if (cacheKey) {
      mutable._cacheKey = cacheKey;
    }
    mutable.viewBuilder = instancePool;
    mutable.instancePool = instancePool;
    mutable.notificationCenter = notificationCenter;
    mutable.timerService = timerService;
    mutable.viewManager = viewManager;
    return view;
  }

  function buildActiveGlobals(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      notificationCenter,
      timerService,
      viewManager,
      instancePool,
      ...extra,
    };
  }

  it('BaseView with subviews, observable, viewModel, notifications, and closure arena releases cleanly', () => {
    const owner = wireServices(instancePool.get('TestLeafView', TestLeafView as never) as TestLeafView, 'TestLeafView');
    const child = wireServices(instancePool.get('TestLeafView', TestLeafView as never) as TestLeafView, 'TestLeafView');
    const observable = new TestObservable();
    const ownedVm = new TestViewModel();
    const audioGuideItem: Record<string, unknown> = { text: 'Card title' };

    owner.id = 'owner-view';
    child.id = 'child-view';
    owner.viewPhase = ViewPhase.Mounted;
    child.viewPhase = ViewPhase.Mounted;

    // Wire parent <-> child, owner back-ref, audio guide origin, observable, notification, closure arena
    child.parent = owner;
    child.viewOwner = owner;
    owner.subViews = [child];
    owner.subViewsById = { [child.id]: child };
    owner.children = [child];
    owner.childrenById = { [child.id]: child };

    owner.configureAudioGuideItem(audioGuideItem as never);
    owner.setState({ id: 'owner-view', audioGuideItem: audioGuideItem as never });
    (owner as unknown as Record<string, unknown>).state = {
      ...((owner as unknown as Record<string, unknown>).state as Record<string, unknown>),
      audioGuideItem,
    };
    observable.addObserver('title', owner, vi.fn());
    (owner as unknown as Record<string, unknown>).observableObjects = { item: observable };
    owner.adoptViewModel(ownedVm, true);
    owner.notificationHandlers = [{ name: 'ProfileUpdated', handler: vi.fn() }];
    toggleNotificationSubscription(owner, true);
    owner.eventHandlers = { onSelect: vi.fn() };
    viewManager.registerControlWithError(owner);

    // Populate Roku-shaped closure slot + render arena referencing the view (real reference cycle)
    const slotClosure: ClosureHandleLike = {
      context: owner,
      func: () => owner.id,
      scope: { vars: { self: owner } },
    };
    const arenaClosure: ClosureHandleLike = {
      context: owner,
      func: () => owner.id,
      _hsArenaManaged: true,
      _hsArenaScope: { vars: { owner } },
    };
    const arenaOwner = owner as unknown as ClosureArenaOwner;
    arenaOwner.__hsClosureSlots = { slot0: slotClosure };
    arenaOwner.__hsRenderArena = {
      buffers: [[arenaClosure], []],
      activeIdx: 0,
      stagingIdx: 1,
      stagingCursor: 0,
      usedCounts: [1, 0],
    };
    arenaOwner.__hsRenderArenaDepth = 0;

    // Confirm a real cycle exists BEFORE release (parent <-> child, closure slot -> owner, audioGuideItem.origin -> owner)
    const preReleaseSingletons = collectGlobalContainerSingletons();
    expect(
      findReferenceCycles(owner, { ignoreObjects: preReleaseSingletons, rootLabel: 'owner' }).length
    ).toBeGreaterThan(0);

    owner.release();
    viewManager.clearViewsWithErrors();

    const singletons = collectGlobalContainerSingletons();
    assertNoReferenceCycles(owner, { ignoreObjects: singletons, rootLabel: 'owner' });
    assertNoReferenceCycles(child, { ignoreObjects: singletons, rootLabel: 'child' });
    assertNoReferenceCycles(ownedVm, { ignoreObjects: singletons, rootLabel: 'ownedVm' });
    assertNoReferenceCycles(observable, { ignoreObjects: singletons, rootLabel: 'observable' });
    assertNoReferenceCycles(slotClosure, { ignoreObjects: singletons, rootLabel: 'slotClosure' });
    assertNoReferenceCycles(arenaClosure, { ignoreObjects: singletons, rootLabel: 'arenaClosure' });

    const targets = [owner, child, ownedVm];
    assertNoRetainedGlobalReferences(
      targets,
      buildActiveGlobals({ observable, audioGuideItem, slotClosure, arenaClosure }),
      { ignorePaths: ['instancePool.pool'] }
    );

    instancePool.clear();
    assertNoRetainedGlobalReferences(
      targets,
      buildActiveGlobals({ observable, audioGuideItem, slotClosure, arenaClosure })
    );
  });

  it('CollectionView with datasource, notifications, and tickable registration releases cleanly', () => {
    const cv = wireServices(
      instancePool.get('CollectionViewView', CollectionViewView as never) as CollectionViewView,
      'CollectionViewView'
    );
    const dataSource = new TestDataSource();
    const owner = wireServices(instancePool.get('TestLeafView', TestLeafView as never) as TestLeafView, 'TestLeafView');

    cv.id = 'catalog-cv';
    cv.viewPhase = ViewPhase.Mounted;
    cv.viewOwner = owner;
    cv.notificationHandlers = [{ name: 'CatalogRefresh', handler: vi.fn() }];
    toggleNotificationSubscription(cv, true);
    timerService.registerTickable(cv, cv.id);

    const cvAny = cv as unknown as Record<string, unknown>;
    cvAny._dataSource = dataSource;
    const boundDsHandler = vi.fn();
    cvAny._boundOnDataSourceChanged = boundDsHandler;
    dataSource.onDataSourceChanged(boundDsHandler);
    dataSource.setCollectionView(cv);

    // Pre-release cycle: cv._dataSource -> dataSource.collectionView -> cv
    const preSingletons = collectGlobalContainerSingletons();
    expect(
      findReferenceCycles(cv, { ignoreObjects: preSingletons, rootLabel: 'cv' }).length
    ).toBeGreaterThan(0);

    cv.release();

    const singletons = collectGlobalContainerSingletons();
    assertNoReferenceCycles(cv, { ignoreObjects: singletons, rootLabel: 'cv' });
    assertNoReferenceCycles(dataSource, { ignoreObjects: singletons, rootLabel: 'dataSource' });

    assertNoRetainedGlobalReferences([cv], buildActiveGlobals({ dataSource }), {
      ignorePaths: ['instancePool.pool'],
    });

    instancePool.clear();
    assertNoRetainedGlobalReferences([cv], buildActiveGlobals({ dataSource }));
  });

  it('CollectionView cleanly reattaches helpers on pool reuse and releases again with zero cycles', () => {
    const cv = wireServices(
      instancePool.get('CollectionViewView', CollectionViewView as never) as CollectionViewView,
      'CollectionViewView'
    );
    cv.id = 'pooled-cv';
    cv.viewPhase = ViewPhase.Mounted;
    cv.release();

    const reused = instancePool.get('CollectionViewView', CollectionViewView as never) as CollectionViewView;
    expect(reused).toBe(cv);
    reused.id = 'pooled-cv-2';
    reused.viewPhase = ViewPhase.Mounted;
    expect((reused as unknown as Record<string, unknown>).verticalFocusAnimationStrategy).toBeDefined();
    expect((reused.collectionViewFocusManager as unknown as Record<string, unknown>).collectionView).toBe(reused);
    expect((reused as unknown as Record<string, Record<string, unknown>>).eventDispatcher.view).toBe(reused);

    reused.release();
    const singletons = collectGlobalContainerSingletons();
    assertNoReferenceCycles(reused, { ignoreObjects: singletons, rootLabel: 'reused-cv' });
    instancePool.clear();
    assertNoRetainedGlobalReferences([reused], buildActiveGlobals());
  });

  it('NavControllerView with hidden and active stack screens releases cleanly', () => {
    const nav = wireServices(instancePool.get('NavControllerView', NavControllerView as never) as NavControllerView, 'NavControllerView');
    const rootScreen = wireServices(instancePool.get('TestLeafView', TestLeafView as never) as TestLeafView, 'TestLeafView');
    const detailScreen = wireServices(instancePool.get('TestLeafView', TestLeafView as never) as TestLeafView, 'TestLeafView');

    nav.id = 'main-nav';
    rootScreen.id = 'root-screen';
    detailScreen.id = 'detail-screen';

    nav.viewPhase = ViewPhase.Mounted;
    rootScreen.viewPhase = ViewPhase.Mounted;
    detailScreen.viewPhase = ViewPhase.Mounted;

    rootScreen.aggregateView = nav;
    detailScreen.aggregateView = nav;
    detailScreen.parent = nav;
    nav.subViews = [detailScreen];
    nav.subViewsById = { [detailScreen.id]: detailScreen };
    nav.children = [detailScreen];
    nav.childrenById = { [detailScreen.id]: detailScreen };
    nav.viewStack = [rootScreen, detailScreen];
    nav.currentView = detailScreen;

    rootScreen.notificationHandlers = [{ name: 'SessionExpired', handler: vi.fn() }];
    detailScreen.notificationHandlers = [{ name: 'SessionExpired', handler: vi.fn() }];
    toggleNotificationSubscription(rootScreen, true);
    toggleNotificationSubscription(detailScreen, true);

    nav.release();

    const singletons = collectGlobalContainerSingletons();
    for (const [label, obj] of [
      ['nav', nav],
      ['rootScreen', rootScreen],
      ['detailScreen', detailScreen],
    ] as const) {
      assertNoReferenceCycles(obj, { ignoreObjects: singletons, rootLabel: label });
    }

    const targets = [nav, rootScreen, detailScreen];
    assertNoRetainedGlobalReferences(targets, buildActiveGlobals(), {
      ignorePaths: ['instancePool.pool'],
    });

    instancePool.clear();
    assertNoRetainedGlobalReferences(targets, buildActiveGlobals());
  });

  it('TabControllerView with active and hidden tab NavControllers releases cleanly', () => {
    const tabs = wireServices(instancePool.get('TabControllerView', TabControllerView as never) as TabControllerView, 'TabControllerView');
    const homeNav = wireServices(instancePool.get('NavControllerView', NavControllerView as never) as NavControllerView, 'NavControllerView');
    const searchNav = wireServices(instancePool.get('NavControllerView', NavControllerView as never) as NavControllerView, 'NavControllerView');
    const homeScreen = wireServices(instancePool.get('TestLeafView', TestLeafView as never) as TestLeafView, 'TestLeafView');
    const searchScreen = wireServices(instancePool.get('TestLeafView', TestLeafView as never) as TestLeafView, 'TestLeafView');

    tabs.id = 'root-tabs';
    homeNav.id = 'home-nav';
    searchNav.id = 'search-nav';
    homeScreen.id = 'home-screen';
    searchScreen.id = 'search-screen';

    for (const v of [tabs, homeNav, searchNav, homeScreen, searchScreen]) {
      v.viewPhase = ViewPhase.Mounted;
    }

    homeScreen.aggregateView = homeNav;
    homeScreen.parent = homeNav;
    homeNav.subViews = [homeScreen];
    homeNav.viewStack = [homeScreen];
    homeNav.currentView = homeScreen;

    searchScreen.aggregateView = searchNav;
    searchScreen.parent = searchNav;
    searchNav.subViews = [searchScreen];
    searchNav.viewStack = [searchScreen];
    searchNav.currentView = searchScreen;

    homeNav.parent = tabs;
    homeNav.aggregateView = tabs;
    searchNav.aggregateView = tabs;

    tabs.subViews = [homeNav];
    tabs.subViewsById = { [homeNav.id]: homeNav };
    tabs.children = [homeNav];
    tabs.childrenById = { [homeNav.id]: homeNav };
    tabs.currentView = homeNav;
    (tabs as unknown as Record<string, unknown>).activeViews = {
      home: homeNav,
      search: searchNav,
    };

    homeScreen.notificationHandlers = [{ name: 'TabEvent', handler: vi.fn() }];
    searchScreen.notificationHandlers = [{ name: 'TabEvent', handler: vi.fn() }];
    toggleNotificationSubscription(homeScreen, true);
    toggleNotificationSubscription(searchScreen, true);

    tabs.release();

    const singletons = collectGlobalContainerSingletons();
    const targets = [tabs, homeNav, searchNav, homeScreen, searchScreen];
    for (const target of targets) {
      assertNoReferenceCycles(target, { ignoreObjects: singletons, rootLabel: target.id });
    }

    assertNoRetainedGlobalReferences(targets, buildActiveGlobals(), {
      ignorePaths: ['instancePool.pool'],
    });

    instancePool.clear();
    assertNoRetainedGlobalReferences(targets, buildActiveGlobals());
  });
});
