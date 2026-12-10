/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
// These do not exist in the web test environment and must be mocked BEFORE any imports execute
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));
// Mock decorators to ensure @inject exists and is a no-op in unit tests
vi.mock('@hs-src/hosanna-bridge-lib/decorators', () => ({
  inject: () => (target: any, _key: string) => void 0,
  injectObservable: vi.fn(),
  injectState: vi.fn(),
  injectFlag: vi.fn(),
  sgField: vi.fn(),
  sgFieldReadOnly: vi.fn(),
  platformGlobal: vi.fn(),
  platformAppGlobal: vi.fn(),
}));

import { describe, it, beforeEach, beforeAll, expect } from 'vitest';
import { EPGProgramLayout } from './EPGProgramLayout';
import { ICollectionViewRowSettings, RenderEvent } from './CollectionViewAPI';
import { RowState } from './CollectionViewAPI';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNFont, ISGNLabel, ISGNGroup, SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppConfig, ConstraintFunctionName, ConstraintProperty } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { FontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { IEPGView } from './EPGViewApi';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

describe('EPG variable duration hit testing and focus bounds', () => {
  it('uses row bounds when the optional focus-area methods are absent', () => {
    const layout = Object.create(EPGProgramLayout.prototype) as EPGProgramLayout;
    Object.assign(layout, { startXs: [0, 500], widths: [500, 1200], row: {
      isVariableWidth: true, cellSize: [600, 126], xOffset: 188, floatingFocusAreaWidth: 1672,
      content: { items: [{ id: 'short' }, { id: 'long' }] },
    } });
    expect(layout.isIndexInModifiedFloatingFocusAreaAtPosition(1, 0)).toBe(false);
    expect(layout.isIndexInModifiedFloatingFocusAreaAtPosition(1, 300)).toBe(true);
  });

  it('resolves the program actually under the pointer across unequal intervals', () => {
    const layout = Object.create(EPGProgramLayout.prototype) as EPGProgramLayout;
    Object.assign(layout, { startXs: [0, 300], widths: [300, 900], row: {
      isVariableWidth: true, cellSize: [600, 126], xOffset: 188,
      content: { items: [{ id: 'short' }, { id: 'long' }] },
      getFocusAreaLeft: () => 188, getFocusAreaRight: () => 1672,
    } });
    expect(layout.getCellIndexAtVirtualPosition(299)).toBe(0);
    expect(layout.getCellIndexAtVirtualPosition(300)).toBe(1);
    expect(layout.getCellIndexAtVirtualPosition(400)).toBe(1);
    expect(layout.getCellWidth(1)).toBe(900);
    layout.startXs = [0, 500];
    layout.widths = [500, 1200];
    expect(layout.isIndexInModifiedFloatingFocusAreaAtPosition(1, 0)).toBe(false);
    expect(layout.isIndexInModifiedFloatingFocusAreaAtPosition(1, 300)).toBe(true);
  });
});

describe('EPGProgramLayout', () => {
  let mockRow: any;
  let layout: EPGProgramLayout;
  let mockAppConfig: AppConfig;
  let mockFontManager: FontManager;
  let mockChannelOverlay: ISGNGroup;
  let mockEPGView: IEPGView;

  beforeAll(() => {
    addWebGlobals();
    SetGlobalAA({
      __hs_container: {
        instancePool: { get: vi.fn(), release: vi.fn() },
        nodePool: { get: vi.fn(), release: vi.fn() },
        fontManager: { getFontWithKey: vi.fn() },
        viewFragmentProvider: { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() },
        appConfig: { get: vi.fn(() => undefined) },
      },
    });
    (global as any).SetGlobalAA = vi.fn();
  });

  beforeEach(() => {
    // Mock AppConfig - MUST be created before EPGProgramLayout instantiation
    // because channelLabelGroupNormalSettings is initialized at class field level
    mockAppConfig = {
      get: vi.fn().mockReturnValue(undefined),
    } as any;

    // Mock FontManager
    mockFontManager = {
      getFontWithKey: vi.fn().mockReturnValue(undefined),
      fontLabel: {} as ISGNLabel,
      getFont: vi.fn().mockReturnValue({}),
      cachedFonts: {},
    } as unknown as FontManager;

    // Mock channel overlay
    mockChannelOverlay = {
      id: 'channel-overlay',
      appendChild: vi.fn(),
      removeChild: vi.fn(),
      getParent: vi.fn().mockReturnValue(null),
      translation: [0, 0],
      visible: true,
    } as any;

    // Mock EPG View
    mockEPGView = {
      channelOverlay: mockChannelOverlay,
      timeOverlay: {} as any,
      timeHeaderRow: {} as any,
      onTimelineXChanged: vi.fn(),
      epgStartTimeInSeconds: 0 as roLongInteger,
    } as any;

    mockRow = {
      focusedIndex: 0,
      selectedIndex: -1,
      showSelectedStyles: false,
      id: '0',
      _hid: '0',
      targetIndex: 0,
      content: {
        items: [],
        data: { label: 'Test Channel' },
        settings: {
          secondsToPixels: 1,
          epgStartTimeInSeconds: 0 as roLongInteger,
          channelColumnWidth: 200,
        } as ICollectionViewRowSettings,
      },
      viewportWidth: 1000,
      renderedListPosition: 250,
      lastRenderedY: 0,
      index: 0,
      isOnScreen: true,
      isHidden: false,
      calculatedHeight: 50,
      rowState: RowState.None,
      container: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
      },
      overlaysContainer: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
      },
      parent: mockEPGView,
      xOffset: 200,
    };

    // Set appConfig on prototype before creating instance to avoid field initialization error
    // This ensures appConfig exists when channelLabelGroupNormalSettings is initialized
    Object.defineProperty(EPGProgramLayout.prototype, 'appConfig', {
      value: mockAppConfig,
      writable: true,
      configurable: true,
    });

    // Create instance - appConfig is now available during field initialization
    layout = new EPGProgramLayout();
    layout['appConfig'] = mockAppConfig;
    layout['fontManager'] = mockFontManager;
    layout['viewFragmentProvider'] = {
      synchronizeRemovedViews: vi.fn(),
    } as any;
    // Re-initialize channelLabelGroupNormalSettings after appConfig is set (in case it wasn't set correctly)
    layout['channelLabelGroupNormalSettings'] = mockAppConfig.get<JsonData>('controls.EPGProgramLayout.channelLabelGroup.normal');
    layout['nodePool'] = {
      get: vi.fn().mockImplementation((type: string) => {
        if (type === 'Group') {
          return {
            id: 'mock-group',
            visible: true,
            translation: [0, 0],
            appendChild: vi.fn(),
            removeChild: vi.fn(),
            getParent: vi.fn().mockReturnValue(null),
            update: vi.fn(function (this: any, props: any) {
              Object.assign(this, props);
            }),
          };
        }
        if (type === 'Poster') {
          return {
            id: 'mock-poster',
            uri: '',
            blendColor: '',
            width: 0,
            height: 0,
            visible: true,
            appendChild: vi.fn(),
            update: vi.fn(function (this: any, props: any) {
              Object.assign(this, props);
            }),
          };
        }
        if (type === 'Label') {
          return {
            id: 'mock-label',
            text: '',
            color: '',
            font: null,
            width: 0,
            height: 0,
            visible: true,
            horizAlign: SGHorizontalAlignment.Left,
            vertAlign: SGVerticalAlignment.Top,
            appendChild: vi.fn(),
            update: vi.fn(function (this: any, props: any) {
              Object.assign(this, props);
            }),
          };
        }
        return {};
      }),
      release: vi.fn(),
      cleanupRetainedNodesForParent: vi.fn(),
      prepopulate: vi.fn(),
      hydratePristineDefaultsFromLoadedConfig: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    };

    layout.assignRow(mockRow);
  });

  describe('configured channel fragment', () => {
    it('binds logos and row bounds on reuse, clears a missing logo, and releases on exit', () => {
      const poster = {
        uri: '', width: 0, height: 0, translation: [0, 0],
        setField(field: string, value: unknown) { (this as any)[field] = value; },
        update(fields: unknown) { Object.assign(this, fields); },
      };
      const fragment = {
        id: 'channel', styleKey: 'channels.test', view: { visible: false, translation: [0, 0] },
        $supportsDataMap: true, viewsById: { poster }, dataMapViewsById: { poster },
        dataMap: {
          data: { poster: { uri: 'logo' } }, view: {}, fn: {},
          constraints: [{ viewId: 'poster', property: ConstraintProperty.Width, fn: ConstraintFunctionName.MatchSize, args: ['cell'] }],
        },
      };
      const provider = {
        getViewFragmentByStyleKey: vi.fn(() => fragment), appendChild: vi.fn(),
        markFragmentForRemoval: vi.fn(), releaseFragment: vi.fn(), synchronizeRemovedViews: vi.fn(),
      };
      layout['viewFragmentProvider'] = provider as any;
      mockRow.cellSize = [400, 160];
      mockRow.content.settings.channelSettingsKey = 'channels.test';
      mockRow.content.data = { label: 'A', logo: 'a.png' };
      layout.assignRow(mockRow);
      layout['createChannelLabelGroup'](20);
      expect(poster.uri).toBe('a.png');
      expect([poster.width, poster.height]).toEqual([200, 160]);
      expect(fragment.view.translation).toEqual([0, 20]);
      layout['createChannelLabelGroup'](40);
      expect(provider.getViewFragmentByStyleKey).toHaveBeenCalledTimes(1);
      expect(provider.appendChild).toHaveBeenCalledTimes(1);

      mockRow.content.data = { label: 'B', logo: 'b.png' };
      mockRow.cellSize = [400, 96];
      layout.assignRow(mockRow);
      layout['createChannelLabelGroup'](40);
      expect(poster.uri).toBe('b.png');
      expect(poster.height).toBe(96);
      layout.onExitScreen();
      expect(fragment.view.visible).toBe(false);
      expect(provider.markFragmentForRemoval).toHaveBeenCalledWith(fragment);
      expect(provider.releaseFragment).toHaveBeenCalledTimes(1);

      mockRow.content.data = { label: 'No logo', logo: '' };
      layout.assignRow(mockRow);
      layout['createChannelLabelGroup'](0);
      expect(provider.getViewFragmentByStyleKey).toHaveBeenCalledTimes(2);
      expect(poster.uri).toBe('');
      expect(layout['channelLabelGroup']).toBeUndefined();

      mockRow.content.settings.channelSettingsKey = undefined;
      layout.assignRow(mockRow);
      layout['createChannelLabelGroup'](0);
      expect(provider.releaseFragment).toHaveBeenCalledTimes(2);
      expect(layout['channelLabel']?.text).toBe('No logo');
    });
  });

  describe('Configuration reading', () => {
    it('should read channelLabelGroupNormalSettings from appConfig on initialization', () => {
      const mockConfig: JsonData = {
        textColor: '#ff0000',
        fontKey: '~theme.fonts.text-bold-24',
        backgroundColor: '#2F373F4D',
        backgroundImageUri: 'pkg:/assets/test/image.png',
      };

      vi.mocked(mockAppConfig.get).mockReturnValue(mockConfig);
      // Ensure appConfig is on prototype before creating instance
      Object.defineProperty(EPGProgramLayout.prototype, 'appConfig', {
        value: mockAppConfig,
        writable: true,
        configurable: true,
      });

      const newLayout = new EPGProgramLayout();
      newLayout['appConfig'] = mockAppConfig;
      newLayout['fontManager'] = mockFontManager;
      newLayout['nodePool'] = layout['nodePool'];
      // Re-initialize channelLabelGroupNormalSettings after appConfig is set
      newLayout['channelLabelGroupNormalSettings'] = mockAppConfig.get<JsonData>('controls.EPGProgramLayout.channelLabelGroup.normal');

      // @ts-expect-error - accessing private property
      expect(newLayout.channelLabelGroupNormalSettings).toEqual(mockConfig);
      expect(mockAppConfig.get).toHaveBeenCalledWith('controls.EPGProgramLayout.channelLabelGroup.normal');
    });

    it('should handle undefined config gracefully', () => {
      vi.mocked(mockAppConfig.get).mockReturnValue(undefined);
      // Ensure appConfig is on prototype before creating instance
      Object.defineProperty(EPGProgramLayout.prototype, 'appConfig', {
        value: mockAppConfig,
        writable: true,
        configurable: true,
      });

      const newLayout = new EPGProgramLayout();
      newLayout['appConfig'] = mockAppConfig;
      newLayout['fontManager'] = mockFontManager;
      newLayout['nodePool'] = layout['nodePool'];
      // Re-initialize channelLabelGroupNormalSettings after appConfig is set
      newLayout['channelLabelGroupNormalSettings'] = mockAppConfig.get<JsonData>('controls.EPGProgramLayout.channelLabelGroup.normal');

      // @ts-expect-error - accessing private property
      expect(newLayout.channelLabelGroupNormalSettings).toBeUndefined();
    });
  });

  describe('createChannelLabelGroup', () => {
    beforeEach(() => {
      // Clean up any existing channel label group from previous tests
      // @ts-expect-error - accessing private property
      if (layout.channelLabelGroup) {
        // @ts-expect-error - accessing private method
        layout.cleanupChannelLabelGroup();
      }
      layout['channelLabelGroup'] = undefined;
      layout['channelBackgroundImage'] = undefined;
      layout['channelLabel'] = undefined;

      const mockConfig: JsonData = {
        textColor: '#ff0000',
        fontKey: '~theme.fonts.text-bold-24',
        backgroundColor: '#2F373F4D',
        backgroundImageUri: 'pkg:/assets/test/image.png',
      };
      vi.mocked(mockAppConfig.get).mockReturnValue(mockConfig);
      layout['channelLabelGroupNormalSettings'] = mockConfig;

      vi.mocked(mockFontManager.getFontWithKey).mockReturnValue(undefined);

      // Reset mock row to default state
      mockRow.content.data = { label: 'Test Channel' };
      mockRow.content.settings = {
        secondsToPixels: 1,
        epgStartTimeInSeconds: 0 as roLongInteger,
        channelColumnWidth: 200,
      } as ICollectionViewRowSettings;
      mockRow.isOnScreen = true;
      layout.assignRow(mockRow);
    });

    it('should create channel label group with config values', () => {
      const mockFont = { uri: 'pkg:/assets/fonts/mock.ttf', size: 24 } as ISGNFont;
      vi.mocked(mockFontManager.getFontWithKey).mockReturnValue(mockFont);

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // @ts-expect-error - accessing private property
      expect(layout.channelLabelGroup).toBeDefined();
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage).toBeDefined();
      // @ts-expect-error - accessing private property
      expect(layout.channelLabel).toBeDefined();

      // Verify background image uses config values
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage!.uri).toBe('pkg:/assets/test/image.png');
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage!.blendColor).toBe('#2F373F4D');

      // Verify label uses config values
      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.color).toBe('#ff0000');
      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.font).toBe(mockFont);
      expect(mockFontManager.getFontWithKey).toHaveBeenCalledWith('~theme.fonts.text-bold-24');

      // Verify group is appended to channel overlay
      expect(mockChannelOverlay.appendChild).toHaveBeenCalled();
    });

    it('should use fallback values when config is missing', () => {
      layout['channelLabelGroupNormalSettings'] = undefined;

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // Verify fallback values are used
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage!.uri).toBe('');
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage!.blendColor).toBe('#ffffff');
      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.color).toBe('#000000');
      expect(mockFontManager.getFontWithKey).toHaveBeenCalledWith('');
    });

    it('should use fallback values when config properties are missing', () => {
      const partialConfig: JsonData = {
        textColor: '#00ff00',
        // Missing other properties
      };
      layout['channelLabelGroupNormalSettings'] = partialConfig;

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // Verify partial config values are used where available
      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.color).toBe('#00ff00');
      // Verify fallbacks for missing properties
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage!.uri).toBe('');
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage!.blendColor).toBe('#ffffff');
    });

    it('should set channel label text from row content data', () => {
      mockRow.content.data = { label: 'My Channel' };
      layout.assignRow(mockRow);

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.text).toBe('My Channel');
    });

    it('should handle missing channel label in row content', () => {
      mockRow.content.data = {};
      layout.assignRow(mockRow);

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.text).toBe('');
    });

    it('should set correct label alignment', () => {
      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.horizAlign).toBe(SGHorizontalAlignment.Center);
      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.vertAlign).toBe(SGVerticalAlignment.Center);
    });

    it('should set correct dimensions', () => {
      mockRow.content.settings.channelColumnWidth = 200;
      layout.assignRow(mockRow);

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.height).toBe(120);
      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.width).toBe(170); // 200 - 30 (gap)
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage!.width).toBe(170);
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage!.height).toBe(120);
    });

    it('should set group translation and visibility', () => {
      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(150);

      // @ts-expect-error - accessing private property
      expect(layout.channelLabelGroup!.translation).toEqual([0, 150]);
      // @ts-expect-error - accessing private property
      expect(layout.channelLabelGroup!.visible).toBe(true);
    });

    it('should respect row isOnScreen state', () => {
      mockRow.isOnScreen = false;
      layout.assignRow(mockRow);

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // @ts-expect-error - accessing private property
      expect(layout.channelLabelGroup!.visible).toBe(false);
      // @ts-expect-error - accessing private property
      expect(layout.channelLabel!.visible).toBe(false);
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage!.visible).toBe(false);
    });

    it('should only call channelOverlay.appendChild once across multiple calls', () => {
      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);
      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(200);

      // appendChild should only be called once (on creation), not on every render
      expect(mockChannelOverlay.appendChild).toHaveBeenCalledTimes(1);
    });

    it('should reuse existing channel label group on subsequent calls', () => {
      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // @ts-expect-error - accessing private property
      const firstGroup = layout.channelLabelGroup;

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(200);

      // @ts-expect-error - accessing private property
      expect(layout.channelLabelGroup).toBe(firstGroup);
      // @ts-expect-error - accessing private property
      expect(layout.channelLabelGroup!.translation).toEqual([0, 200]);
    });

    it('should reuse existing background image on subsequent calls', () => {
      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // @ts-expect-error - accessing private property
      const firstBackground = layout.channelBackgroundImage;

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(200);

      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage).toBe(firstBackground);
    });

    it('should reuse existing label on subsequent calls', () => {
      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // @ts-expect-error - accessing private property
      const firstLabel = layout.channelLabel;

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(200);

      // @ts-expect-error - accessing private property
      expect(layout.channelLabel).toBe(firstLabel);
    });

    it('should handle font manager returning undefined', () => {
      vi.mocked(mockFontManager.getFontWithKey).mockReturnValue(undefined);

      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      // font only set when getFontWithKey returns a font
      expect(layout['channelLabel']!.font).toBeNull();
    });
  });

  describe('cleanupChannelLabelGroup', () => {
    beforeEach(() => {
      const mockConfig: JsonData = {
        textColor: '#ff0000',
        fontKey: '~theme.fonts.text-bold-24',
        backgroundColor: '#2F373F4D',
        backgroundImageUri: 'pkg:/assets/test/image.png',
      };
      vi.mocked(mockAppConfig.get).mockReturnValue(mockConfig);
      layout['channelLabelGroupNormalSettings'] = mockConfig;
      // Ensure channelOverlay.appendChild is set up to track parent relationship
      let appendedGroup: any = null;
      mockChannelOverlay.appendChild = vi.fn().mockImplementation((child: any) => {
        appendedGroup = child;
        if (child && typeof child.getParent === 'function') {
          child.getParent = vi.fn().mockReturnValue(mockChannelOverlay);
        }
      });
      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);
    });

    it('should release all nodes to nodePool and clear references', () => {
      // @ts-expect-error - accessing private method
      layout.cleanupChannelLabelGroup();

      const nodePool = layout['nodePool'];
      expect(nodePool.release).toHaveBeenCalledTimes(3);
      // @ts-expect-error - accessing private property
      expect(layout.channelLabelGroup).toBeUndefined();
      // @ts-expect-error - accessing private property
      expect(layout.channelBackgroundImage).toBeUndefined();
      // @ts-expect-error - accessing private property
      expect(layout.channelLabel).toBeUndefined();
    });

    it('should release children before parent group', () => {
      // @ts-expect-error - accessing private property
      const group = layout.channelLabelGroup;
      // @ts-expect-error - accessing private property
      const poster = layout.channelBackgroundImage;
      // @ts-expect-error - accessing private property
      const label = layout.channelLabel;

      // @ts-expect-error - accessing private method
      layout.cleanupChannelLabelGroup();

      const nodePool = layout['nodePool'];
      const releaseCalls = vi.mocked(nodePool.release).mock.calls;
      // Children (poster, label) released before parent (group)
      expect(releaseCalls[0][0]).toBe(poster);
      expect(releaseCalls[1][0]).toBe(label);
      expect(releaseCalls[2][0]).toBe(group);
    });

    it('should handle missing channel label group gracefully', () => {
      // @ts-expect-error - accessing private property
      layout.channelLabelGroup = undefined;

      // Should not throw
      expect(() => {
        // @ts-expect-error - accessing private method
        layout.cleanupChannelLabelGroup();
      }).not.toThrow();
      expect(layout['nodePool'].release).not.toHaveBeenCalled();
    });
  });

  describe('onExitScreen', () => {
    it('should cleanup channel label group when exiting screen', () => {
      const mockConfig: JsonData = {
        textColor: '#ff0000',
        fontKey: '~theme.fonts.text-bold-24',
        backgroundColor: '#2F373F4D',
        backgroundImageUri: 'pkg:/assets/test/image.png',
      };
      vi.mocked(mockAppConfig.get).mockReturnValue(mockConfig);
      layout['channelLabelGroupNormalSettings'] = mockConfig;
      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      const cleanupSpy = vi.spyOn(layout as any, 'cleanupChannelLabelGroup');

      layout.onExitScreen();

      expect(cleanupSpy).toHaveBeenCalled();
    });
  });

  describe('onWillRelease', () => {
    it('should cleanup channel label group when releasing', () => {
      const mockConfig: JsonData = {
        textColor: '#ff0000',
        fontKey: '~theme.fonts.text-bold-24',
        backgroundColor: '#2F373F4D',
        backgroundImageUri: 'pkg:/assets/test/image.png',
      };
      vi.mocked(mockAppConfig.get).mockReturnValue(mockConfig);
      layout['channelLabelGroupNormalSettings'] = mockConfig;
      // @ts-expect-error - accessing private method
      layout.createChannelLabelGroup(100);

      const cleanupSpy = vi.spyOn(layout as any, 'cleanupChannelLabelGroup');

      layout.onWillRelease();

      expect(cleanupSpy).toHaveBeenCalled();
    });
  });

  describe('render', () => {
    beforeEach(() => {
      // Clean up any existing channel label group
      // @ts-expect-error - accessing private property
      if (layout.channelLabelGroup) {
        // @ts-expect-error - accessing private method
        layout.cleanupChannelLabelGroup();
      }
      layout['channelLabelGroup'] = undefined;
      layout['channelBackgroundImage'] = undefined;
      layout['channelLabel'] = undefined;

      // Set up renderedCells for render method
      layout['renderedCells'] = [];
      // Set up header-related properties to avoid errors
      layout['hasHeader'] = false;
      layout['headerFragment'] = undefined;
      layout['headerLabel'] = undefined;
      // Set up startXs for getCellXPosition
      layout['startXs'] = [];
      // Mock renderHeader to prevent errors
      layout['renderHeader'] = vi.fn();
    });

    it('should call createChannelLabelGroup during render', () => {
      const mockConfig: JsonData = {
        textColor: '#ff0000',
        fontKey: '~theme.fonts.text-bold-24',
        backgroundColor: '#2F373F4D',
        backgroundImageUri: 'pkg:/assets/test/image.png',
      };
      vi.mocked(mockAppConfig.get).mockReturnValue(mockConfig);
      layout['channelLabelGroupNormalSettings'] = mockConfig;

      // Ensure headerHeight is set so y calculation is correct
      // createChannelLabelGroup is called with y = event.position + headerHeight
      mockRow.headerHeight = 0;
      layout.assignRow(mockRow);

      const createSpy = vi.spyOn(layout as any, 'createChannelLabelGroup');

      const renderEvent: RenderEvent = {
        position: 100,
        virtualX: 0,
        reason: 'None' as any,
        delta: 0,
        isForced: false,
      };

      layout.render(renderEvent);

      // y = event.position (100) + headerHeight (0) = 100
      expect(createSpy).toHaveBeenCalledWith(100);
    });
  });

  describe('correctHorizontalPositionWhenEnteringRowVertically', () => {
    it('retains the shared timeline when an opt-in program overlaps its visible left edge', () => {
      const timelineRef = { x: 600 };
      mockEPGView.onTimelineXChanged = vi.fn();
      mockRow.content.settings = { ...mockRow.content.settings, timelineRef };
      mockRow.isVariableWidth = true;
      layout.assignRow(mockRow);
      layout.virtualPosition = 600;
      layout.startXs = [0];
      layout.widths = [28000];
      layout.correctHorizontalPositionWhenEnteringRowVertically(0);
      expect(timelineRef.x).toBe(600);
      expect(mockEPGView.onTimelineXChanged).not.toHaveBeenCalled();
    });
    it('updates timelineRef and notifies EPG view when item starts left of virtual position', () => {
      const timelineRef = { x: 400 };
      mockEPGView.onTimelineXChanged = vi.fn();
      mockRow.content.settings = {
        ...mockRow.content.settings,
        timelineRef,
      };
      layout.assignRow(mockRow);
      layout.virtualPosition = 300;
      layout.startXs = [120, 360, 600];

      layout.correctHorizontalPositionWhenEnteringRowVertically(0);

      expect(timelineRef.x).toBe(120);
      expect(mockEPGView.onTimelineXChanged).toHaveBeenCalledWith(120);
    });

    it('does nothing when item start is not left of virtual position', () => {
      const timelineRef = { x: 100 };
      mockEPGView.onTimelineXChanged = vi.fn();
      mockRow.content.settings = {
        ...mockRow.content.settings,
        timelineRef,
      };
      layout.assignRow(mockRow);
      layout.virtualPosition = 50;
      layout.startXs = [120];

      layout.correctHorizontalPositionWhenEnteringRowVertically(0);

      expect(timelineRef.x).toBe(100);
      expect(mockEPGView.onTimelineXChanged).not.toHaveBeenCalled();
    });
  });
});
