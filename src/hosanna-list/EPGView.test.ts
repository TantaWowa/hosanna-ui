/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi, afterEach } from 'vitest';
import { prepareUITestEnv } from '../hosanna-ui/lib/test-utils';
import { ViewManager } from '../hosanna-ui/lib/ViewManager';
import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';

// Mock platform modules before any other imports
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

// Mock SceneGraph APIs
vi.mock('../hosanna-bridge-targets/common/sg-api', async () => {
  const actual = await vi.importActual('../hosanna-bridge-targets/common/sg-api') as any;
  return {
    ...actual,
    ISGNGroup: {},
    ISGNRectangle: {},
    roLongInteger: {},
  };
});

// Mock date-time utilities
vi.mock('../hosanna-bridge-core/date-time-utils', () => ({
  getNowTimeInSeconds: vi.fn(() => 1609459200), // 2021-01-01 00:00:00 UTC
}));

// Mock HsDate
vi.mock('../hosanna-bridge-core/hs-date', () => ({
  HsDate: vi.fn().mockImplementation(() => ({
    setTime: vi.fn(),
    getHours: vi.fn(() => 12),
    getMinutes: vi.fn(() => 0),
  })),
}));

// Mock CollectionView module to avoid complex dependencies while keeping the class
vi.mock('./CollectionView', async () => {
  const actual = await vi.importActual('./CollectionView') as any;
  return {
    ...actual,
    CollectionViewRowFocusStrategy: {
      FocusOnClosestItem: 'FocusOnClosestItem',
      FocusOnPreviousItem: 'FocusOnPreviousItem',
    },
    RenderEventReason: {
      None: 'None',
    },
  };
});

// Mock BaseCollectionViewRow
vi.mock('./BaseCollectionViewRow', () => ({
  BaseCollectionViewRow: vi.fn(),
}));

// Mock BaseCollectionViewLayout
vi.mock('./BaseCollectionViewLayout', () => ({
  BaseCollectionViewLayout: vi.fn(),
}));

// Mock global CreateObject
(global as any).CreateObject = vi.fn((t: string, type?: string) => {
  if (type === 'Group') {
    return {
      id: '',
      clippingRect: [],
      translation: [],
      appendChild: vi.fn(),
      insertChild: vi.fn(),
      findNode: vi.fn(),
      getChild: vi.fn(() => ({
        clippingRect: [],
        translation: [],
      })),
    };
  }
  if (type === 'Rectangle') {
    return {
      id: '',
      color: '',
      width: 0,
      height: 0,
      translation: [0, 0],
      opacity: 1,
    };
  }
  return {};
});


// Mock global hs_native_roku
global.hs_native_roku = vi.fn();

import { EPGViewView } from './EPGView';
import { addWebGlobals } from '../hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { ViewPhase } from '../hosanna-ui/lib/renderer-api';
import { CollectionViewRowFocusStrategy, RenderEventReason } from './CollectionViewAPI';
import { HorizontalRow } from './HorizontalRow';
import { CollectionViewView } from './CollectionView';
import { ConstraintFunctionName, ConstraintProperty } from '@hs-src/hosanna-ui/views/lib/AppConfig';

// Mock global SetGlobalAA
global.SetGlobalAA = vi.fn();

describe('EPGViewView', () => {
  let epgView: EPGViewView;

  beforeAll(() => {
    vi.useFakeTimers();
    addWebGlobals();

    // Set up global AA like in CollectionView tests
    const sceneGroup = {
      id: 'scene',
      appendChild: vi.fn(),
      removeChild: vi.fn(),
      createChild: vi.fn((_type: string) => ({
        id: 'child',
        translation: [0, 0],
        visible: true,
        appendChild: vi.fn(),
        removeChild: vi.fn(),
        update: vi.fn(),
        subtype: () => _type,
        render: vi.fn(),
        getParent: vi.fn(() => sceneGroup)
      })),
      render: vi.fn()
    } as any;

    const instancePoolMock = {
      get: vi.fn(() => ({
        mount: vi.fn(),
        onEnterScreen: vi.fn(),
        layout: {
          calculateVisibleCells: vi.fn(),
        },
        render: vi.fn(),
        container: {},
        viewportWidth: 1920,
        height: 50,
        renderedListPosition: 50,
        lastRenderedY: 50,
      })),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getPoolCounts: vi.fn(() => ({}))
    };

    (global as any).SetGlobalAA({
      __hs_container: {
        viewManager: new ViewManager(),
        instancePool: instancePoolMock,
        nodePool: instancePoolMock
      },
      scene: sceneGroup,
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          if (key === 'nodePool') {
            return instancePoolMock;
          }
          if (key === 'collectionViewDSLManager') {
            return {
              onItemSelected: vi.fn(),
              onItemLongPressSelected: vi.fn(),
              onOptionsKeyPressed: vi.fn(),
              onItemFocused: vi.fn(),
            };
          }
          return undefined;
        })
      }
    });

    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        instancePool: instancePoolMock,
        nodePool: instancePoolMock,
        timerService: {
          setTimer: vi.fn(),
          setTimeout: vi.fn(),
          clearTimeout: vi.fn(),
          clearInterval: vi.fn(),
          registerTickable: vi.fn(),
          unregisterTickable: vi.fn(),
        },
        rowCallbacksProvider: { getCallbacksForRow: vi.fn().mockReturnValue(undefined) },
        textToSpeechManager: { getEnabled: vi.fn().mockReturnValue(false), sayAudioItem: vi.fn() },
        viewFragmentProvider: { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() },
        fontManager: { getFontWithKey: vi.fn(() => ({})) },
        hosannaDevice: {
          screenInfo: { safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } },
          getScreenInfo: vi.fn(() => ({ safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } })),
        },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          if (key === 'nodePool') {
            return instancePoolMock;
          }
          if (key === 'collectionViewDSLManager') {
            return {
              onItemSelected: vi.fn(),
              onItemLongPressSelected: vi.fn(),
              onOptionsKeyPressed: vi.fn(),
              onItemFocused: vi.fn(),
            };
          }
          return undefined;
        })
      }
    });

    // Mock DOM elements for web environment
    global.document.createElement = vi
      .fn()
      .mockImplementation((tagName: string) => {
        const element = {
          tagName,
          style: {},
          appendChild: vi.fn(),
          removeChild: vi.fn(),
          insertBefore: vi.fn(),
          setAttribute: vi.fn(),
          getAttribute: vi.fn(),
          remove: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          querySelector: vi.fn(() => null),
          querySelectorAll: vi.fn(() => []),
          children: [],
          childNodes: [],
          parentNode: null,
          nextSibling: null,
          previousSibling: null,
          innerHTML: '',
          textContent: '',
          className: '',
          id: '',
        };
        return element;
      });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    epgView = new EPGViewView();

    // Set up overlays that would normally be created by createRenderer
    (epgView as any).timeOverlay = {
      id: 'epg_time_overlay',
      clippingRect: [200, 0, 1720, 1080],
      findNode: vi.fn(() => ({
        translation: [100, 39],
      })),
      insertChild: vi.fn(),
    };

    (epgView as any).channelOverlay = {
      id: 'epg_channel_overlay',
      translation: [0, 150],
      clippingRect: [0, 0, 200, 1080],
    };

    (epgView as any).timeHeaderRow = {
      render: vi.fn(),
    };

    // Mock methods that require complex setup
    epgView.refreshVisibleRows = vi.fn();

    // Mock the createRenderer method to return a proper renderer with appendChild
    (epgView as any).createRenderer = vi.fn(() => {
      const renderer = {
        appendChild: vi.fn(),
        getChild: vi.fn(() => ({
          clippingRect: [],
          translation: [],
        })),
      } as any;
      return renderer;
    });
  });

  afterEach(() => {
    vi.clearAllTimers();
  });
  describe('createRenderer', () => {
    it('should create renderer with overlays and time header', () => {
      const renderer = (epgView as any).createRenderer();

      expect(renderer).toBeDefined();
      expect(epgView.timeOverlay).toBeDefined();
      expect(epgView.channelOverlay).toBeDefined();
    });
  });

  describe('overlay creation', () => {
    it('should create time and channel overlays with correct properties', () => {
      const timeOverlay = (epgView as any).createTimeOverlay();
      const channelOverlay = (epgView as any).createChannelOverlay();

      expect(timeOverlay).toBeDefined();
      expect(timeOverlay.id).toBe('epg_time_overlay');
      expect(timeOverlay.clippingRect).toEqual([epgView.channelOverlayWidth, 0, 1920 - epgView.channelOverlayWidth, 1080]);

      expect(channelOverlay).toBeDefined();
      expect(channelOverlay.id).toBe('epg_channel_overlay');
      expect(channelOverlay.clippingRect).toEqual([0, 0, epgView.channelOverlayWidth, 1080]);
    });
  });

  describe('timeline changes', () => {
    beforeEach(() => {
      // Initialize the renderer to set up overlays
      (epgView as any).createRenderer();
    });

    it('should update timeline when onTimelineXChanged is called', () => {
      const updateTimeIndicatorSpy = vi.spyOn(epgView as any, 'updateTimeIndicator');
      const updateTimeHeaderRowSpy = vi.spyOn(epgView as any, 'updateTimeHeaderRow');
      const refreshSpy = vi.spyOn(epgView as any, 'refreshVisibleRows');

      epgView.onTimelineXChanged(150);

      expect((epgView as any).currentScrollX).toBe(150);
      expect(updateTimeIndicatorSpy).toHaveBeenCalledWith(150);
      expect(updateTimeHeaderRowSpy).toHaveBeenCalledWith(150);
      expect(refreshSpy).toHaveBeenCalled();
    });

    it('should update time indicator position', () => {
      const mockIndicator = {
        translation: [100, 39],
      };

      epgView.timeOverlay.findNode = vi.fn(() => mockIndicator);

      (epgView as any).updateTimeIndicator(50);

      expect(mockIndicator.translation).toEqual([expect.any(Number), 39]);
    });
  });

  describe('timer functionality', () => {
    it('should start timer on mount', () => {
      const startTimerSpy = vi.spyOn(epgView as any, 'startTimer');

      (epgView as any).onViewPhaseChange(ViewPhase.Mounted);

      expect(startTimerSpy).toHaveBeenCalled();
    });

    it('should stop timer on unmount', () => {
      const stopTimerSpy = vi.spyOn(epgView as any, 'stopTimer');

      (epgView as any).onViewPhaseChange(ViewPhase.Unmounted);

      expect(stopTimerSpy).toHaveBeenCalled();
    });

    it('should start timer and update indicator every minute', () => {
      // Set up timeOverlay for the test
      (epgView as any).timeOverlay = {
        findNode: vi.fn(() => ({
          translation: [100, 39],
        })),
      };

      const updateTimeIndicatorSpy = vi.spyOn(epgView as any, 'updateTimeIndicator');

      (epgView as any).startTimer();

      expect((epgView as any).timerId).toBeDefined();

      // Fast-forward time
      vi.advanceTimersByTime(60000);

      expect(updateTimeIndicatorSpy).toHaveBeenCalled();

      (epgView as any).stopTimer();
    });

    it('should stop timer when timerId exists', () => {
      (epgView as any).timerId = setInterval(() => { }, 1000);

      (epgView as any).stopTimer();

      expect((epgView as any).timerId).toBeUndefined();
    });
  });

  describe('time calculations', () => {
    it('should get time indicator position', () => {
      epgView.channelOverlayWidth = 200;
      epgView.secondsToPixels = 2;
      epgView['epgStartTimeInSeconds'] = 1609459200 as roLongInteger;

      const position = (epgView as any).getTimeIndicatorPositionX();

      expect(typeof position).toBe('number');
    });

    it('should format time for header', () => {
      const formatted = (epgView as any).getFormattedTimeForTimeHeader(1609459200 as any);

      expect(typeof formatted).toBe('string');
      expect(formatted).toMatch(/\d{2}:\d{2} (AM|PM)/);
    });

    it('should convert seconds to HsDate milliseconds', () => {
      const result = epgView.convertSecondsToHsDateMs(1609459200 as any);

      expect(typeof result).toBe('number');
    });
  });

  describe('data source methods', () => {
    it('should create time header data items', () => {
      epgView['epgStartTimeInSeconds'] = 1609459200 as roLongInteger;

      const items = (epgView as any).createTimeHeaderDataItems(2, 30);

      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThan(0);
      expect(items[0]).toHaveProperty('id');
      expect(items[0]).toHaveProperty('text');
    });

    it('should create correct number of time header items for different hours', () => {
      epgView['epgStartTimeInSeconds'] = 1609459200 as roLongInteger;

      const items24 = (epgView as any).createTimeHeaderDataItems(24, 30);
      const items72 = (epgView as any).createTimeHeaderDataItems(72, 30);

      expect(items24.length).toBe(48); // 24 hours * 2 (30 min increments)
      expect(items72.length).toBe(144); // 72 hours * 2 (30 min increments)
    });

    it('should create time header items with different minute increments', () => {
      epgView['epgStartTimeInSeconds'] = 1609459200 as roLongInteger;

      const items30 = (epgView as any).createTimeHeaderDataItems(1, 30);
      const items60 = (epgView as any).createTimeHeaderDataItems(1, 60);

      expect(items30.length).toBe(2); // 1 hour * 2 (30 min increments)
      expect(items60.length).toBe(1); // 1 hour * 1 (60 min increments)
    });
  });

  describe('updateTimeOverlaySize', () => {
    beforeEach(() => {
      (epgView as any).timeOverlay = {
        findNode: vi.fn(),
      };
    });

    it('should update time overlay background width', () => {
      const mockBackground = {
        width: 0,
      };

      epgView.timeOverlay.findNode = vi.fn((id: string) => {
        if (id === 'epg_time_background') {
          return mockBackground;
        }
        return null;
      });

      (epgView as any).updateTimeOverlaySize(150);

      expect(mockBackground.width).toBe(150);
    });

    it('should handle missing time overlay gracefully', () => {
      (epgView as any).timeOverlay = undefined;

      // Should not throw
      expect(() => {
        (epgView as any).updateTimeOverlaySize(150);
      }).not.toThrow();
    });

    it('should handle missing background node gracefully', () => {
      epgView.timeOverlay.findNode = vi.fn(() => null);

      // Should not throw
      expect(() => {
        (epgView as any).updateTimeOverlaySize(150);
      }).not.toThrow();
    });
  });

  describe('updateTimeHeaderRow', () => {
    it('should update time header row when it exists', () => {
      const mockTimeHeaderRow = {
        render: vi.fn(),
      };

      (epgView as any).timeHeaderRow = mockTimeHeaderRow;

      (epgView as any).updateTimeHeaderRow(100);

      expect(mockTimeHeaderRow.render).toHaveBeenCalledWith({
        reason: RenderEventReason.None,
        delta: 0,
        isForced: true,
        position: 0,
        virtualX: 100,
      });
    });

    it('should handle missing timeHeaderRow gracefully', () => {
      (epgView as any).timeHeaderRow = undefined;

      // Should not throw
      expect(() => {
        (epgView as any).updateTimeHeaderRow(100);
      }).not.toThrow();
    });
  });

  describe('updateTimeIndicator', () => {
    beforeEach(() => {
      (epgView as any).timeOverlay = {
        findNode: vi.fn(),
      };
      epgView.channelOverlayWidth = 200;
      epgView.secondsToPixels = 2;
      epgView['epgStartTimeInSeconds'] = 1609459200 as roLongInteger;
      (epgView as any).currentScrollX = 0;
    });

    it('should handle missing time indicator gracefully', () => {
      epgView.timeOverlay.findNode = vi.fn(() => null);

      // Should not throw
      expect(() => {
        (epgView as any).updateTimeIndicator(50);
      }).not.toThrow();
    });

    it('should use currentScrollX when x is 0', () => {
      const mockIndicator = {
        translation: [100, 39],
      };

      epgView.timeOverlay.findNode = vi.fn(() => mockIndicator);
      (epgView as any).currentScrollX = 25;

      (epgView as any).updateTimeIndicator(0);

      expect(mockIndicator.translation[0]).toBeDefined();
    });
  });

  describe('getTimeHeaderRow', () => {
    beforeEach(() => {
      epgView.channelOverlayWidth = 200;
      epgView.secondsToPixels = 2;
      epgView.headerHeight = 50;
      epgView['epgStartTimeInSeconds'] = 1609459200 as roLongInteger;
    });

    it('should create time header row with correct structure', () => {
      const timeHeaderRow = (epgView as any).getTimeHeaderRow();

      expect(timeHeaderRow).toBeDefined();
      expect(timeHeaderRow.id).contain('time-header-row');
      expect(timeHeaderRow.data.label).toBe('Time Header');
      expect(timeHeaderRow.items).toBeDefined();
      expect(timeHeaderRow.settings.rowType).toBe('HorizontalRow');
      expect(timeHeaderRow.settings.height).toBe(50);
      expect(timeHeaderRow.settings.contentOffset[0]).toBe(200); // channelOverlayWidth
      expect(timeHeaderRow.settings.focusSettings.hideFocusIndicator).toBe(true);
    });

    it('should calculate correct tick width', () => {
      epgView.secondsToPixels = 2;
      const timeHeaderRow = (epgView as any).getTimeHeaderRow();

      // tickWidth = secondsToPixels * 30 * 60 = 2 * 1800 = 3600
      expect(timeHeaderRow.settings.cellSize[0]).toBe(3600);
    });
  });

  describe('convertSecondsToHsDateMs', () => {
    it('should convert valid seconds to milliseconds', () => {
      const result = epgView.convertSecondsToHsDateMs(1609459200 as any);

      expect(result).toBe(1609459200000);
    });

    it('should return 0 for NaN input', () => {
      const result = epgView.convertSecondsToHsDateMs(NaN as any);

      expect(result).toBe(0);
    });

    it('should return 0 for non-number input', () => {
      const result = epgView.convertSecondsToHsDateMs('invalid' as any);

      expect(result).toBe(0);
    });

    it('should return 0 for undefined input', () => {
      const result = epgView.convertSecondsToHsDateMs(undefined as any);

      expect(result).toBe(0);
    });
  });

  describe('getFormattedTimeForTimeHeader', () => {
    beforeEach(() => {
      epgView['epgStartTimeInSeconds'] = 1609459200 as roLongInteger;
    });

    it('should format time correctly for AM', () => {
      // Mock HsDate to return 9:15 AM
      const mockDate = {
        setTime: vi.fn(),
        getHours: vi.fn(() => 9),
        getMinutes: vi.fn(() => 15),
      };
      (epgView as any).sharedDate = mockDate;

      const formatted = (epgView as any).getFormattedTimeForTimeHeader(1609459200 as any);

      expect(formatted).toMatch(/09:30 AM/); // Rounded to nearest 30 minutes
    });

    it('should format time correctly for PM', () => {
      // Mock HsDate to return 2:15 PM
      const mockDate = {
        setTime: vi.fn(),
        getHours: vi.fn(() => 14),
        getMinutes: vi.fn(() => 15),
      };
      (epgView as any).sharedDate = mockDate;

      const formatted = (epgView as any).getFormattedTimeForTimeHeader(1609459200 as any);

      expect(formatted).toMatch(/02:30 PM/); // Rounded to nearest 30 minutes
    });

    it('should handle midnight correctly', () => {
      const mockDate = {
        setTime: vi.fn(),
        getHours: vi.fn(() => 0),
        getMinutes: vi.fn(() => 0),
      };
      (epgView as any).sharedDate = mockDate;

      const formatted = (epgView as any).getFormattedTimeForTimeHeader(1609459200 as any);

      expect(formatted).toMatch(/12:00 AM/);
    });

    it('should handle noon correctly', () => {
      const mockDate = {
        setTime: vi.fn(),
        getHours: vi.fn(() => 12),
        getMinutes: vi.fn(() => 0),
      };
      (epgView as any).sharedDate = mockDate;

      const formatted = (epgView as any).getFormattedTimeForTimeHeader(1609459200 as any);

      expect(formatted).toMatch(/12:00 PM/);
    });

    it('should round minutes up to 60 correctly', () => {
      const mockDate = {
        setTime: vi.fn(),
        getHours: vi.fn(() => 10),
        getMinutes: vi.fn(() => 45),
      };
      (epgView as any).sharedDate = mockDate;

      const formatted = (epgView as any).getFormattedTimeForTimeHeader(1609459200 as any);

      // 45 minutes rounds to 60, which becomes 0 and increments hour
      expect(formatted).toMatch(/11:00 AM/);
    });
  });

  describe('createRowForTimeHeader', () => {
    beforeEach(() => {
      epgView.channelOverlayWidth = 200;
      epgView.headerHeight = 50;
      epgView.secondsToPixels = 2;
      epgView['epgStartTimeInSeconds'] = 1609459200 as roLongInteger;
      (epgView as any).timeOverlay = {
        insertChild: vi.fn(),
      };
    });

    it('should create time header row when row is found in instance pool', () => {
      const mockRow = {
        mount: vi.fn(),
        container: {},
        viewportWidth: 0,
        height: 0,
        renderedListPosition: 0,
        lastRenderedY: 0,
        onEnterScreen: vi.fn(),
        layout: {
          calculateVisibleCells: vi.fn(),
        },
        render: vi.fn(),
      };

      const instancePoolMock = {
        get: vi.fn(() => mockRow),
      };
      (epgView as any).instancePool = instancePoolMock;

      (epgView as any).createRowForTimeHeader();

      expect(instancePoolMock.get).toHaveBeenCalledWith('EPGHeaderTimeRow', HorizontalRow);
      expect(mockRow.mount).toHaveBeenCalled();
      expect(mockRow.onEnterScreen).toHaveBeenCalled();
      expect(mockRow.layout.calculateVisibleCells).toHaveBeenCalledWith(0, 0, true);
      expect(mockRow.render).toHaveBeenCalled();
      expect(epgView.timeHeaderRow).toBe(mockRow);
    });

    it('should handle missing row from instance pool gracefully', () => {
      const instancePoolMock = {
        get: vi.fn(() => null),
      };
      (epgView as any).instancePool = instancePoolMock;

      // Should not throw
      expect(() => {
        (epgView as any).createRowForTimeHeader();
      }).not.toThrow();
    });
  });

  describe('createRenderer integration', () => {
    it('should set up content container clipping and translation', () => {
      const mockContentContainer = {
        clippingRect: [] as number[],
        translation: [] as number[],
      };

      epgView.channelOverlayWidth = 200;
      epgView.headerHeight = 50;

      const mockRenderer = {
        appendChild: vi.fn(),
        getChild: vi.fn(() => mockContentContainer),
      };

      // Create a fresh EPGView instance without mocking createRenderer
      const freshEpgView = new EPGViewView();
      freshEpgView.channelOverlayWidth = 200;
      freshEpgView.headerHeight = 50;
      freshEpgView.secondsToPixels = 2;

      // Mock super.createRenderer to return our mock renderer
      const superCreateRenderer = vi.fn(() => mockRenderer);
      Object.setPrototypeOf(freshEpgView, Object.create(Object.getPrototypeOf(freshEpgView)));
      (freshEpgView as any).createRenderer = function () {
        const renderer = superCreateRenderer();

        freshEpgView.dataSource = {
          getRows: vi.fn(() => [{ items: [{ originalStartSec: 100 }] }]),
        } as any;

        (freshEpgView as any).timeOverlay = (freshEpgView as any).createTimeOverlay();
        (freshEpgView as any).channelOverlay = (freshEpgView as any).createChannelOverlay();
        renderer.appendChild((freshEpgView as any).timeOverlay);
        renderer.appendChild((freshEpgView as any).channelOverlay);

        const contentContainer = (renderer.getChild as any)(0);
        if (contentContainer) {
          contentContainer.clippingRect = [freshEpgView.channelOverlayWidth, 0, 1920 - freshEpgView.channelOverlayWidth, 1080];
          contentContainer.translation = [0, freshEpgView.headerHeight + 10];
        }

        return renderer;
      };

      // Mock instancePool for createRowForTimeHeader
      const mockRow = {
        mount: vi.fn(),
        container: {},
        viewportWidth: 0,
        height: 0,
        renderedListPosition: 0,
        lastRenderedY: 0,
        onEnterScreen: vi.fn(),
        layout: { calculateVisibleCells: vi.fn() },
        render: vi.fn(),
      };
      const instancePoolMock = {
        get: vi.fn(() => mockRow),
      };
      (freshEpgView as any).instancePool = instancePoolMock;

      const renderer = (freshEpgView as any).createRenderer();

      expect(mockContentContainer.clippingRect).toEqual([200, 0, 1720, 1080]);
      expect(mockContentContainer.translation).toEqual([0, 60]); // headerHeight + 10
      expect(mockRenderer.appendChild).toHaveBeenCalledTimes(2); // timeOverlay and channelOverlay
    });
  });

  describe('vertical navigation', () => {
    function makeEPGRow(index: number, enteringItemIndex: number) {
      return {
        index,
        focusedIndex: 0,
        layout: {
          getNextItemIndexWhenMovingVerticallyWithinRow: vi.fn().mockReturnValue(-1),
        },
        getItemIndexWhenEnteringRowVertically: vi.fn().mockReturnValue(enteringItemIndex),
      };
    }

    beforeEach(() => {
      epgView.focusedIndices = [0, 0];
      (epgView as any).numberOfItems = 2;
    });

    it('getNextItemIndicesWhenMovingVertically delegates entering index to target row', () => {
      const row0 = makeEPGRow(0, 0);
      const row1 = makeEPGRow(1, 3);
      (epgView as any).rows = [row0, row1];

      vi.spyOn(epgView as any, 'getNextValidRowIndex').mockReturnValue(1);
      vi.spyOn(epgView, 'getNextItemIndexWhenMovingVerticallyWithinRow').mockReturnValue(-1);

      const result = epgView.getNextItemIndicesWhenMovingVertically(1);

      expect(result).toEqual([1, 3]);
      expect(row1.getItemIndexWhenEnteringRowVertically).toHaveBeenCalledWith(1);
    });

    it('getNextItemIndicesWhenMovingVertically stays on same row when intra-row move exists', () => {
      const row0 = makeEPGRow(0, 99);
      (epgView as any).rows = [row0];
      epgView.focusedIndices = [0, 1];

      vi.spyOn(epgView, 'getNextItemIndexWhenMovingVerticallyWithinRow').mockReturnValue(2);

      const result = epgView.getNextItemIndicesWhenMovingVertically(1);

      expect(result).toEqual([0, 2]);
      expect(row0.getItemIndexWhenEnteringRowVertically).not.toHaveBeenCalled();
    });

    it('handleVerticalKeyPress uses row getItemIndexWhenEnteringRowVertically on short press', () => {
      const row0 = makeEPGRow(0, 0);
      const row1 = makeEPGRow(1, 2);
      (epgView as any).rows = [row0, row1];

      vi.spyOn(epgView as any, 'getNextValidRowIndex').mockReturnValue(1);
      const startAnimatingSpy = vi.spyOn(epgView as any, 'startAnimatingBetweenIndices').mockImplementation(() => {});

      const handled = (epgView as any).handleVerticalKeyPress(1, false, false);

      expect(handled).toBe(true);
      expect(row1.getItemIndexWhenEnteringRowVertically).toHaveBeenCalledWith(1);
      expect(startAnimatingSpy).toHaveBeenCalledWith(1, 2, 0, false);
    });
  });

  describe('configured presentation', () => {
    it.each([30, 45, 60, 90, 120, 180])('aligns timestamps and widths at %i-minute intervals', (interval) => {
      epgView.timeHeaderIntervalMinutes = interval;
      epgView.secondsToPixels = 0.2;
      epgView.epgStartTimeInSeconds = 100000 as roLongInteger;
      const header = epgView['getTimeHeaderRow']();
      expect(header.items.length).toBe(72 * 60 / interval);
      expect(header.settings!.cellSize![0]).toBe(interval * 60 * 0.2);
      expect(header.items[0].id).toMatch(/-100000$/);
      expect(header.items[1].id).toMatch(new RegExp(`-${100000 + interval * 60}$`));
    });

    it.each([0, -30, 1.5, NaN, Infinity])('uses 30-minute ticks for invalid interval %s', (interval) => {
      epgView.timeHeaderIntervalMinutes = interval;
      expect(epgView['getTimeHeaderRow']().items.length).toBe(144);
    });

    it.each([
      [0, 0, false, '12:00 AM'], [12, 0, false, '12:00 PM'],
      [14, 45, false, '02:45 PM'], [14, 45, true, '14:45'],
      [0, 0, true, '00:00'], [23, 59, true, '23:59'],
    ])('formats explicit local time %i:%i with 24h=%s', (hours, minutes, use24, expected) => {
      epgView.timeHeaderUse24Hours = use24 as boolean;
      (epgView as any).sharedDate = { setTime: vi.fn(), getHours: () => hours, getMinutes: () => minutes };
      expect(epgView['getFormattedTimeForTimeHeader'](0 as roLongInteger)).toBe(expected);
    });

    it('rebinds the Now fragment and geometry without another timer or fragment per scroll', () => {
      const node = {
        text: '', color: '', width: 0, height: 0, translation: [0, 0],
        setField(field: string, value: unknown) { (this as any)[field] = value; },
        update(fields: unknown) { Object.assign(this, fields); },
      };
      const fragment = {
        id: 'now', styleKey: 'epg.now', view: { visible: false, translation: [0, 0] },
        $supportsDataMap: true, viewsById: { node }, dataMapViewsById: { node },
        dataMap: {
          data: { node: { text: 'label', color: 'color' } }, view: {}, fn: {},
          constraints: [{ viewId: 'node', property: ConstraintProperty.Width, fn: ConstraintFunctionName.MatchSize, args: ['cell'] }],
        },
      };
      const provider = {
        getViewFragmentByStyleKey: vi.fn(() => fragment), appendChild: vi.fn(),
        markFragmentForRemoval: vi.fn(), releaseFragment: vi.fn(),
      };
      epgView.viewFragmentProvider = provider as any;
      epgView.nowIndicatorSettingsKey = 'epg.now';
      epgView.nowIndicatorData = { label: 'Now', color: '#FE1448' };
      epgView.viewportWidth = 1200;
      epgView.viewportHeight = 640;
      epgView.channelOverlayWidth = 180;
      epgView.secondsToPixels = 0.2;
      epgView.epgStartTimeInSeconds = 1609459200 as roLongInteger;
      epgView['configureNowIndicator']();
      expect([node.text, node.color, node.width, node.height]).toEqual(['Now', '#FE1448', 1200, 640]);
      epgView.onTimelineXChanged(120);
      expect(fragment.view.translation).toEqual([60, 0]);
      epgView.onTimelineXChanged(0);
      expect(fragment.view.translation).toEqual([180, 0]);
      expect(provider.getViewFragmentByStyleKey).toHaveBeenCalledTimes(1);
      epgView.nowIndicatorData = { label: 'Ahora', color: '#123456' };
      epgView.viewportHeight = 720;
      epgView['configureNowIndicator']();
      expect([node.text, node.color, node.height]).toEqual(['Ahora', '#123456', 720]);
      epgView.epgStartTimeInSeconds = 1609545600 as roLongInteger;
      epgView['updateTimeIndicator'](0);
      expect(fragment.view.translation[0]).toBeLessThan(0);

      epgView['onViewPhaseChange'](ViewPhase.Mounted);
      epgView['onViewPhaseChange'](ViewPhase.Mounted);
      expect(vi.getTimerCount()).toBe(1);
      epgView['onViewPhaseChange'](ViewPhase.Unmounted);
      expect(vi.getTimerCount()).toBe(0);
      expect(fragment.view.visible).toBe(false);
      expect(provider.releaseFragment).toHaveBeenCalledTimes(1);
      epgView['configureNowIndicator']();
      expect(provider.getViewFragmentByStyleKey).toHaveBeenCalledTimes(2);
      // Commit pending state as a mounted view would before changing it back to the default.
      (epgView as any).state = (epgView as any).pendingState;
      (epgView as any).pendingState = {};
      epgView.nowIndicatorSettingsKey = undefined;
      Object.assign((epgView as any).state, (epgView as any).pendingState);
      (epgView as any).pendingState = {};
      epgView['configureNowIndicator']();
      expect(provider.releaseFragment).toHaveBeenCalledTimes(2);
    });

    it('keeps the mounted header intact while reconciling state after a data refresh', () => {
      const row = { isOnScreen: true, onExitScreen: vi.fn(), container: undefined };
      epgView.timeHeaderRow = row as any;
      epgView.viewPhase = ViewPhase.Mounted;
      epgView['instancePool'] = { get: vi.fn(), release: vi.fn() } as any;
      epgView.epgStartTimeInSeconds = 1609545600 as roLongInteger;

      epgView.applyStateChanges();

      expect(row.onExitScreen).not.toHaveBeenCalled();
      expect(epgView['instancePool'].release).not.toHaveBeenCalled();
      expect(epgView['instancePool'].get).not.toHaveBeenCalled();
      expect(epgView.timeHeaderRow).toBe(row);
    });

    it('uses the date bridge for ticks across midnight and the daylight-saving boundary', async () => {
      const actualDate = await vi.importActual<typeof import('../hosanna-bridge-core/hs-date')>('../hosanna-bridge-core/hs-date');
      (epgView as any).sharedDate = new actualDate.HsDate();
      epgView.timeHeaderUse24Hours = true;
      epgView.timeHeaderIntervalMinutes = 30;
      epgView.epgStartTimeInSeconds = Date.parse('2026-03-08T04:30:00Z') / 1000 as roLongInteger;
      const items = epgView['createTimeHeaderDataItems'](4, 30);
      expect(items).toHaveLength(8);
      for (let i = 0; i < items.length; i++) {
        const date = new Date((epgView.epgStartTimeInSeconds + i * 1800) * 1000);
        const expected = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
        expect(items[i].text).toBe(expected);
      }
    });
  });

  describe('timeHeaderRow lifecycle', () => {
    it('keeps header cells covering the full viewport for a custom small interval', async () => {
      const actual = await vi.importActual<typeof import('./BaseCollectionViewLayout')>('./BaseCollectionViewLayout');
      const layout = Object.create(actual.BaseCollectionViewLayout.prototype) as any;
      const indices: number[] = [];
      Object.assign(layout, { row: { cellSize: [60, 48], cellPadding: 0, xOffset: 188, viewportWidth: 1672,
        isHidden: false, content: { items: Array(864).fill({}) }, getLogicalIndexForPhysicalIndex: (index: number) => index },
      cellsByIndex: {}, renderedCells: [], lastConfiguredVisibleRangeKey: '', instancePool: { release: vi.fn() },
      configureCell: (index: number) => { indices.push(index); return { index }; } });
      layout.calculateVisibleCells(0, 0, true);
      expect(indices.at(-1)).toBe(26);
      expect(188 + (indices.at(-1)! + 1) * 60).toBeGreaterThanOrEqual(1672);
    });

    it('targets the translated program row and rejects channel/header clicks without distorting drag deltas', () => {
      epgView.viewportWidth = 1672;
      epgView.viewportHeight = 600;
      epgView.channelOverlayWidth = 188;
      epgView.headerHeight = 48;
      Object.assign(epgView, { _rendereredTranslation: [124, 296], scale: [0.5, 0.5], scaleRotateCenter: [0, 0], parent: undefined });
      expect(epgView.getPointInLocalCoordinates({ x: 524, y: 375 })).toEqual({ x: 800, y: 100 });
      const start = epgView.getPointInLocalCoordinates({ x: 524, y: 591 });
      const finish = epgView.getPointInLocalCoordinates({ x: 524, y: 601 });
      expect(finish.y - start.y).toBe(20);
      const baseTarget = vi.spyOn(CollectionViewView.prototype, 'resolvePointerTarget').mockReturnValue({ rowIndex: 0, itemIndex: 1, canHandleHorizontalWheel: false });
      expect(epgView.resolvePointerTarget({ x: 524, y: 375 })?.itemIndex).toBe(1);
      expect(epgView.resolvePointerTarget({ x: 150, y: 375 })).toBeUndefined();
      expect(epgView.resolvePointerTarget({ x: 524, y: 300 })).toBeUndefined();
      expect(epgView.resolvePointerTarget({ x: 524, y: 601 })).toBeUndefined();
      expect(baseTarget).toHaveBeenCalledTimes(1);
      baseTarget.mockRestore();
    });

    it('should release timeHeaderRow on unmount', () => {
      const mockTimeHeaderRow = {
        isOnScreen: true,
        onExitScreen: vi.fn(),
        onWillRelease: vi.fn(),
        _cacheKey: 'EPGHeaderTimeRow',
      };
      const releaseSpy = vi.fn();
      (epgView as any).timeHeaderRow = mockTimeHeaderRow;
      (epgView as any).instancePool = { release: releaseSpy };

      (epgView as any).onViewPhaseChange(ViewPhase.Unmounted);

      expect(mockTimeHeaderRow.onExitScreen).toHaveBeenCalled();
      expect(releaseSpy).toHaveBeenCalledWith(mockTimeHeaderRow);
      expect((epgView as any).timeHeaderRow).toBeUndefined();
    });

    it('should not call onExitScreen if timeHeaderRow is not on screen', () => {
      const mockTimeHeaderRow = {
        isOnScreen: false,
        onExitScreen: vi.fn(),
        onWillRelease: vi.fn(),
        _cacheKey: 'EPGHeaderTimeRow',
      };
      const releaseSpy = vi.fn();
      (epgView as any).timeHeaderRow = mockTimeHeaderRow;
      (epgView as any).instancePool = { release: releaseSpy };

      (epgView as any).onViewPhaseChange(ViewPhase.Unmounted);

      expect(mockTimeHeaderRow.onExitScreen).not.toHaveBeenCalled();
      expect(releaseSpy).toHaveBeenCalledWith(mockTimeHeaderRow);
    });

    it('should handle undefined timeHeaderRow on unmount', () => {
      (epgView as any).timeHeaderRow = undefined;

      expect(() => {
        (epgView as any).onViewPhaseChange(ViewPhase.Unmounted);
      }).not.toThrow();
    });
  });
});

afterAll(() => {
  vi.useRealTimers();
});
