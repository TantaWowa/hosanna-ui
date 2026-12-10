import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpringboardLayoutContext, SpringboardScreenView, ISpringboardScreenViewData } from './SpringboardScreen';
import { DeviceLayoutOrientation, Expression } from '@hs-src/hosanna-bridge-core/api';
import { ViewState, ViewStruct } from '../lib/view-api';

const unsupportedExpression = 'unsupported' as Expression;

const mocks = vi.hoisted(() => {
  const deviceLayout = {
    expression: 'tv',
    orientation: 'landscape',
    designWidth: 1920,
    designHeight: 1080,
    viewportWidth: 1920,
    viewportHeight: 1080,
    safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
  };
  return {
    registry: {
      read: vi.fn(),
      write: vi.fn(),
    },
    notificationCenter: {
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
    },
    nodePool: {
      get: vi.fn(() => ({
        appendChild: vi.fn(),
        insertChild: vi.fn(),
        mount: vi.fn(),
        unmount: vi.fn(),
        update: vi.fn(),
      })),
    },
    instancePool: {
      get: vi.fn(<T>(_key: string, StructCtor: new () => T) => new StructCtor()),
    },
    viewManager: {
      invalidateViewState: vi.fn(),
      invalidateViewLayout: vi.fn(),
      forceInvalidateViewState: vi.fn(),
    },
    deviceLayout,
    device: {
      expression: 'tv',
      deviceLayoutOrientation: 'landscape',
      resolutionInfo: {
        width: 1920,
        height: 1080,
      },
      layoutInfo: deviceLayout,
    },
  };
});

vi.stubGlobal('hs_native_roku', vi.fn());
vi.stubGlobal('hs_getBuildData', () => ({}));

vi.mock('@hs-src/hosanna-bridge-core/AppUtils', () => ({
  AppUtils: {
    resolve: vi.fn((key: string) => {
      if (key === 'hosannaDevice') {
        return mocks.device;
      }
      if (key === 'deviceLayout') {
        return mocks.deviceLayout;
      }
      if (key === 'notificationCenter') {
        return mocks.notificationCenter;
      }
      if (key === 'nodePool') {
        return mocks.nodePool;
      }
      if (key === 'instancePool') {
        return mocks.instancePool;
      }
      if (key === 'viewManager') {
        return mocks.viewManager;
      }
      return mocks.registry;
    }),
  },
}));

class TestSpringboard extends SpringboardScreenView {
  setData(viewData: ISpringboardScreenViewData[]): void {
    this.viewData = viewData;
  }

  filter(expression: Expression): ISpringboardScreenViewData[] {
    return this.getFilteredViewData(expression);
  }

  dispatchDeviceMetricsChange(): void {
    this.handleDeviceMetricsDidChange({} as never);
  }

  autoOpenForTest(): void {
    this.tryAutoOpen(0, 0);
  }

  rawPendingStateForTest(): Record<string, unknown> {
    return this.pendingState as unknown as Record<string, unknown>;
  }
}

class LayoutDispatchSpringboard extends TestSpringboard {
  render(): ViewStruct<ViewState>[] {
    return this.getViews();
  }

  protected override getViewsTv(context: SpringboardLayoutContext): ViewStruct<ViewState>[] {
    return [{ layout: 'tv', context } as never];
  }
}

class AutoOpenLifecycleSpringboard extends TestSpringboard {
  autoOpenAttempts = 0;

  protected override tryAutoOpen(): void {
    this.autoOpenAttempts++;
  }
}

class MountFilteringSpringboard extends LayoutDispatchSpringboard {
  protected override prepareData(): void {
    this.viewData = [
      {
        title: 'Shared',
        buttons: [{ label: 'Shared rig', view: AnyView }],
      },
      {
        title: 'Phone',
        buttons: [{ label: 'Phone rig', view: AnyView, expressions: [unsupportedExpression] }],
      },
      {
        title: 'TV',
        buttons: [{ label: 'TV rig', view: AnyView, expressions: [Expression.TV] }],
      },
    ];
  }

  mountForTest(): void {
    this.onMount({ addSubView: vi.fn() } as never);
  }
}

const AnyView = (() => ({ type: 'Label' })) as never;

beforeEach(() => {
  mocks.registry.read.mockReset();
  mocks.registry.write.mockReset();
  mocks.nodePool.get.mockClear();
  mocks.instancePool.get.mockClear();
  mocks.viewManager.invalidateViewState.mockClear();
  mocks.viewManager.invalidateViewLayout.mockClear();
  mocks.viewManager.forceInvalidateViewState.mockClear();
  mocks.registry.read.mockReturnValue(undefined);
  mocks.device.expression = 'tv';
  mocks.device.deviceLayoutOrientation = 'landscape';
  mocks.device.resolutionInfo = {
    width: 1920,
    height: 1080,
  };
  setMockDeviceLayout(Expression.TV, DeviceLayoutOrientation.Landscape, 1920, 1080);
});

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as { __hosannaWebDeviceSelection?: unknown }).__hosannaWebDeviceSelection;
  delete (globalThis as { __hosannaOrientation?: unknown }).__hosannaOrientation;
});

describe('SpringboardScreen expression filtering', () => {
  it('includes untagged items and matching tagged items, excludes nonmatching tagged items, and drops empty sections', () => {
    const springboard = new TestSpringboard();
    springboard.setData([
      {
        title: 'Shared',
        buttons: [
          { label: 'All expressions', view: AnyView },
          { label: 'Phone only', view: AnyView, expressions: [unsupportedExpression] },
          { label: 'TV only', view: AnyView, expressions: [Expression.TV] },
        ],
      },
      {
        title: 'TV Section',
        expressions: [Expression.TV],
        buttons: [{ label: 'TV section item', view: AnyView }],
      },
      {
        title: 'Empty After Filter',
        buttons: [{ label: 'Tablet only', view: AnyView, expressions: [unsupportedExpression] }],
      },
    ]);

    const filtered = springboard.filter(Expression.TV);

    expect(filtered).toHaveLength(2);
    expect(filtered[0].title).toBe('Shared');
    expect(filtered[0].buttons.map(button => button.label)).toEqual(['All expressions', 'TV only']);
  });

  it('keeps prepared view data intact while selecting the Roku sections', () => {
    mocks.registry.read.mockImplementation((_section: string, key: string) => key === 'autoOpenLastScreen' ? false : undefined);
    mocks.device.expression = unsupportedExpression;
    setMockDeviceLayout(unsupportedExpression, DeviceLayoutOrientation.Portrait, 393, 852);

    const springboard = new MountFilteringSpringboard();
    springboard.mountForTest();

    const phoneContext = springboard.render()[0] as never as { context: SpringboardLayoutContext };
    expect(phoneContext.context.allSections.map(section => section.title)).toEqual(['Shared', 'TV']);

    mocks.device.expression = Expression.TV;
    setMockDeviceLayout(Expression.TV, DeviceLayoutOrientation.Landscape, 1920, 1080);

    const tvContext = springboard.render()[0] as never as { context: SpringboardLayoutContext };
    expect(tvContext.context.allSections.map(section => section.title)).toEqual(['Shared', 'TV']);
  });
});

describe('SpringboardScreen layout dispatch', () => {
  it('initializes selection bookkeeping through BaseView state', () => {
    const springboard = new TestSpringboard();

    expect(springboard.rawPendingStateForTest().selectedSectionIndex).toBe(0);
    expect(springboard.rawPendingStateForTest().lastVisitedScreens).toEqual([]);
    expect(springboard.rawPendingStateForTest().version).toBe(1);
  });

  it('uses the Roku layout for legacy expression metadata', () => {
    const springboard = new LayoutDispatchSpringboard();
    springboard.setData([
      {
        title: 'Shared',
        buttons: [{ label: 'Any rig', view: AnyView }],
      },
    ]);

    const cases = [
      [unsupportedExpression, DeviceLayoutOrientation.Portrait, 'tv'],
      [unsupportedExpression, DeviceLayoutOrientation.Landscape, 'tv'],
      [unsupportedExpression, DeviceLayoutOrientation.Portrait, 'tv'],
      [unsupportedExpression, DeviceLayoutOrientation.Landscape, 'tv'],
      [unsupportedExpression, DeviceLayoutOrientation.Landscape, 'tv'],
      [Expression.TV, DeviceLayoutOrientation.Landscape, 'tv'],
    ] as const;

    for (const [expression, orientation, expectedLayout] of cases) {
      mocks.device.expression = expression;
      mocks.device.deviceLayoutOrientation = orientation;
      setMockDeviceLayout(expression, orientation);

      expect((springboard.render()[0] as never as { layout: string }).layout).toBe(expectedLayout);
    }
  });

  it('uses IHosannaDevice as the source of truth when web emulation updates device metrics', () => {
    const springboard = new LayoutDispatchSpringboard();
    springboard.setData([
      {
        title: 'Shared',
        buttons: [{ label: 'Any rig', view: AnyView }],
      },
    ]);
    mocks.device.expression = unsupportedExpression;
    mocks.device.deviceLayoutOrientation = DeviceLayoutOrientation.Portrait;
    mocks.device.resolutionInfo = {
      width: 393,
      height: 852,
    };
    setMockDeviceLayout(unsupportedExpression, DeviceLayoutOrientation.Portrait, 393, 852);

    const rendered = springboard.render()[0] as never as { layout: string; context: SpringboardLayoutContext };

    expect(rendered.layout).toBe('tv');
    expect(rendered.context.width).toBe(393);
    expect(rendered.context.height).toBe(852);
  });

  it('ignores device metric changes while covered by another screen', () => {
    const springboard = new TestSpringboard();

    springboard.isPresented = false;
    springboard.dispatchDeviceMetricsChange();

    expect(mocks.viewManager.forceInvalidateViewState).not.toHaveBeenCalled();
    expect(mocks.viewManager.invalidateViewLayout).not.toHaveBeenCalled();

    springboard.isPresented = true;
    springboard.dispatchDeviceMetricsChange();

    expect(mocks.viewManager.forceInvalidateViewState).toHaveBeenCalledWith(springboard);
    expect(mocks.viewManager.invalidateViewLayout).toHaveBeenCalledWith(springboard);
  });

  it('does not force springboard ComboBox dropdowns closed during parent renders', () => {
    const springboard = new TestSpringboard();
    springboard.setData([
      {
        title: 'First',
        buttons: [{ label: 'First section rig', view: AnyView }],
      },
      {
        title: 'Second',
        buttons: [{ label: 'Second section rig', view: AnyView }],
      },
    ]);
    const comboFactories = springboard as unknown as {
      getDeviceComboBox(width: number, height: number): ViewStruct<ViewState>;
    };

    const comboStates = [
      comboFactories.getDeviceComboBox(520, 52).state,
    ];

    for (const state of comboStates) {
      expect(Object.prototype.hasOwnProperty.call(state, 'isDropdownOpen')).toBe(false);
    }
  });

  it('delegates visible device selection to the host reload path when available', () => {
    const selectDevice = vi.fn();
    (globalThis as { __hosannaWebDeviceSelection?: { selectDevice(device: string): void } })
      .__hosannaWebDeviceSelection = { selectDevice };
    const springboard = new TestSpringboard();

    (springboard as unknown as { applyDevicePreset(device: string): void })
      .applyDevicePreset('car-display-standard');

    expect(selectDevice).toHaveBeenCalledWith('car-display-standard');
  });

  it('does not expose the legacy live device selector without the development host', () => {
    const springboard = new TestSpringboard();

    expect((springboard as unknown as { canSwitchDevicePreset(): boolean }).canSwitchDevicePreset())
      .toBe(false);
  });

  it('does not move the last visited rig section first by default', () => {
    mocks.registry.read.mockImplementation((_section: string, key: string) => {
      if (key === 'autoOpenLastScreen') {
        return false;
      }
      if (key === 'lastVisitedScreens') {
        return ['Second section rig'];
      }
      return undefined;
    });
    const springboard = new LayoutDispatchSpringboard();
    springboard.setData([
      {
        title: 'First',
        buttons: [{ label: 'First section rig', view: AnyView }],
      },
      {
        title: 'Second',
        buttons: [{ label: 'Second section rig', view: AnyView }],
      },
      {
        title: 'Third',
        buttons: [{ label: 'Third section rig', view: AnyView }],
      },
    ]);

    const rendered = springboard.render()[0] as never as { context: SpringboardLayoutContext };

    expect(rendered.context.allSections.map(section => section.title)).toEqual(['First', 'Second', 'Third']);
    expect(rendered.context.selectedSection?.title).toBe('First');
  });

  it('keeps the current section selected after saving the launched rig', () => {
    mocks.registry.read.mockImplementation((_section: string, key: string) => {
      if (key === 'autoOpenLastScreen') {
        return false;
      }
      if (key === 'lastVisitedScreens') {
        return ['First section rig'];
      }
      return undefined;
    });
    const springboard = new LayoutDispatchSpringboard();
    springboard.setData([
      {
        title: 'First',
        buttons: [{ label: 'First section rig', view: AnyView }],
      },
      {
        title: 'Second',
        buttons: [{ label: 'Second section rig', view: AnyView }],
      },
    ]);
    (springboard as never as { selectedSectionIndex: number }).selectedSectionIndex = 1;
    springboard.saveLastSelectedView('Second section rig');

    const rendered = springboard.render()[0] as never as { context: SpringboardLayoutContext };

    expect(rendered.context.allSections.map(section => section.title)).toEqual(['First', 'Second']);
    expect(rendered.context.selectedSection?.title).toBe('Second');
  });

  it('does not auto-open or reorder from stored last-visited screens by default', () => {
    vi.useFakeTimers();
    mocks.registry.read.mockImplementation((_section: string, key: string) => {
      if (key === 'lastVisitedScreens') {
        return ['Second section rig'];
      }
      return undefined;
    });
    const springboard = new LayoutDispatchSpringboard();
    springboard.setData([
      {
        title: 'First',
        buttons: [{ label: 'First section rig', view: AnyView }],
      },
      {
        title: 'Second',
        buttons: [{ label: 'Second section rig', view: AnyView }],
      },
    ]);
    vi.spyOn(springboard, 'present').mockImplementation(() => undefined);

    springboard.autoOpenForTest();
    vi.advanceTimersByTime(300);
    const rendered = springboard.render()[0] as never as { context: SpringboardLayoutContext };

    expect(springboard.present).not.toHaveBeenCalled();
    expect(rendered.context.allSections.map(section => section.title)).toEqual(['First', 'Second']);
    expect(rendered.context.selectedSection?.title).toBe('First');
  });
});

function setMockDeviceLayout(
  expression: Expression,
  orientation: DeviceLayoutOrientation,
  width = 1920,
  height = 1080
): void {
  mocks.deviceLayout.expression = expression;
  mocks.deviceLayout.orientation = orientation;
  mocks.deviceLayout.designWidth = width;
  mocks.deviceLayout.designHeight = height;
  mocks.deviceLayout.viewportWidth = width;
  mocks.deviceLayout.viewportHeight = height;
}

describe('SpringboardScreen auto-open lifecycle', () => {
  it('does not attempt auto-open while the springboard is still mounting', () => {
    const springboard = new AutoOpenLifecycleSpringboard();

    springboard.onMount({ addSubView: vi.fn() } as never);

    expect(springboard.autoOpenAttempts).toBe(0);
  });

  it('attempts auto-open from onAppear', () => {
    const springboard = new AutoOpenLifecycleSpringboard();

    springboard.onAppear();

    expect(springboard.autoOpenAttempts).toBe(1);
  });

  it('resolves stored last-visited screens by label without reading the view function name', () => {
    const springboard = new TestSpringboard();
    springboard.setData([
      {
        title: 'Saved',
        buttons: [
          {
            label: 'Saved rig',
            get view() {
              throw new Error('stored last-visited matching must not read button.view');
            },
          } as never,
        ],
      },
    ]);
    (springboard as never as { lastVisitedScreens: string[] }).lastVisitedScreens = ['Saved rig'];

    expect(springboard.getLastOpenedScreen()).toBe('Saved rig');
    expect(() => springboard.getShortcutSection()).not.toThrow();
  });
});
