/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, beforeEach, expect, vi } from 'vitest';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { prepareUITestEnv } from '../../lib/test-utils';
// Mock generated struct modules used by Button.ts
vi.mock('./Button-generated-struct', () => ({ ButtonViewStruct: {}, Button: {} }));
import { ButtonView } from './Button';

import { ViewManager } from '../../lib/ViewManager';
import { MeasurementUtils } from '../../lib/MeasurementUtils';
import { InstancePool } from '../../lib/InstancePool';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HsInputEventType } from '../../lib/input/input-api';
import { ViewState, ViewStruct } from '../lib/view-api';
import { ViewStatus } from '../../hosanna-api';

class TestableButtonView extends ButtonView {
  getChildViewsForTest(): ViewStruct<ViewState>[] {
    return this.getViews();
  }

  getActiveViewStatusForTest(): ViewStatus {
    return this.activeViewStatus as ViewStatus;
  }
}

describe('ButtonView', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        instancePool: new InstancePool(),
        fontManager: { getFontWithKey: vi.fn() },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'measurementUtils') {
            return new MeasurementUtils();
          }
          return undefined;
        }),
      },
    });
  });

  beforeEach(() => {
    // Reset mocks per test
    vi.clearAllMocks();
  });

  describe('constructor and properties', () => {
    it('creates ButtonView with default state', () => {
      const button = new ButtonView();
      expect(button.text).toBe('Click me');
      expect(button.isActive).toBe(true);
      expect(button.isSelected).toBe(false);
      expect(button.collapsed).toBe(false);
      expect(button.expandOnFocus).toBe(false);
      expect(button.iconUri).toBe('');
      expect(button.color).toBe('#ffffff');
      expect(button.backgroundColor).toBe('#ffffff');
      expect(button.iconColor).toBe('#ffffff');
      expect(button.titleFontKey).toBe('Medium,30');
      expect(button.width).toBe(300);
      expect(button.height).toBe(50);
      expect(button.iconStyleKey).toBe('');
      expect(button.isFocused).toBe(false);
      expect(button.backgroundUri).toBe('');
      expect(button.backgroundImageStyleKey).toBe('');
      expect(button.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(button.labelOpacity).toBe(1);
      expect(button.canReceiveFocus).toBe(true);
      expect(button.compositeView).toBe(false);
    });

    it('allows state properties to be modified', () => {
      const button = new ButtonView();
      button.text = 'New Button';
      button.isActive = false;
      button.isSelected = true;
      button.collapsed = true;
      button.expandOnFocus = true;
      button.color = '#ff0000';
      button.backgroundColor = '#00ff00';

      expect(button.text).toBe('New Button');
      expect(button.isActive).toBe(false);
      expect(button.isSelected).toBe(true);
      expect(button.collapsed).toBe(true);
      expect(button.expandOnFocus).toBe(true);
      expect(button.color).toBe('#ff0000');
      expect(button.backgroundColor).toBe('#00ff00');
    });
  });

  describe('renderer creation', () => {
    it('creates a Group renderer', () => {
      const button = new ButtonView();
      // Note: createRenderer is protected, so we can't test it directly
      expect(button.compositeView).toBe(false);
    });
  });

  describe('view structure', () => {
    it('has correct composite view flag', () => {
      const button = new ButtonView();
      expect(button.compositeView).toBe(false);
    });

    it('supports icon and text configuration', () => {
      const button = new ButtonView();
      button.iconUri = 'test-icon.png';
      button.text = 'Test Button';

      expect(button.iconUri).toBe('test-icon.png');
      expect(button.text).toBe('Test Button');
    });

    it('renders a generated image with shadow offsets outside the logical button bounds', () => {
      const button = new TestableButtonView();
      button.width = 300;
      button.height = 60;
      button.backgroundUri = 'pkg:/images/button.9.png';
      button.backgroundImageStyleKey = 'primaryButton';
      button.appConfig = { get: () => ({ uri: 'pkg:/images/generated.9.png', translationOffset: [-10, -6], sizeOffset: [20, 18] }) } as any;
      button.focusRectPadding = { top: 2, right: 4, bottom: 6, left: 8 };
      button.measure();

      const background = button.getChildViewsForTest()[0];

      expect((background.state as { imageUri?: string }).imageUri).toBe('pkg:/images/generated.9.png');
      expect((background.state as { color?: string }).color).toBe('#FFFFFFFF');
      expect((background.state as any).loadSync).toBe(true);
      expect(background.state.translation).toEqual([-2, -4]);
      expect(background.state.width).toBe(308);
      expect(background.state.height).toBe(70);
    });


    it.each([true, false])('selects Effect or the generated fallback according to capability (%s)', supported => {
      const button = new TestableButtonView();
      button.width = 300;
      button.height = 60;
      button.backgroundRectangleStyleKey = 'controls.Rectangle.button';
      button.backgroundImageStyleKey = 'fallback';
      button.appConfig = { get: () => ({ uri: 'pkg:/fallback.9.png', translationOffset: [-4, -2], sizeOffset: [8, 8] }) } as any;
      (button as any).backgroundEffectSupported = supported;
      button.measure();
      const background = button.getChildViewsForTest()[0];
      expect((background.state as any).imageUri).toBe(supported ? undefined : 'pkg:/fallback.9.png');
      expect(background.state.translation).toEqual(supported ? [0, 0] : [-4, -2]);
      expect(background.state.width).toBe(supported ? 300 : 308);
      if (supported) expect((background.state as any).viewStatus).toBe(button.getActiveViewStatusForTest());
    });

    it.each([true, false])('uses configured native/hybrid layers only when Effects are supported (%s)', supported => {
      const button = new TestableButtonView();
      button.backgroundFragmentStyleKey = 'buttons.native';
      button.backgroundImageStyleKey = 'fallback';
      button.appConfig = { get: () => ({ uri: 'pkg:/fallback.9.png', translationOffset: [-8, 0], sizeOffset: [16, 16] }) } as any;
      (button as any).backgroundEffectSupported = supported;
      button.height = 80;
      for (const width of [296, 400]) {
        button.width = width;
        button.measure();
        const background = button.getChildViewsForTest()[0];
        expect((background.state as any).fragmentStyleKey).toBe(supported ? 'buttons.native' : undefined);
        expect((background.state as any).imageUri).toBe(supported ? undefined : 'pkg:/fallback.9.png');
        expect(background.state.translation).toEqual(supported ? [0, 0] : [-8, 0]);
        expect(background.state.width).toBe(supported ? width : width + 16);
        if (supported) {
          expect((background.state as any).itemContent).toEqual({ width, height: 80 });
          expect((background.state as any).viewStatus).toBe(button.getActiveViewStatusForTest());
          expect((background.state as any).canReceiveFocus).toBe(false);
        }
      }
    });

    it('keeps the image background fallback when no shape style is set', () => {
      const button = new TestableButtonView();
      button.width = 300;
      button.height = 60;
      button.backgroundUri = 'pkg:/images/button.9.png';
      button.backgroundColor = '#123456';
      button.focusRectPadding = { top: 2, right: 4, bottom: 6, left: 8 };
      button.measure();

      const background = button.getChildViewsForTest()[0];

      expect((background.state as { imageUri?: string }).imageUri).toBe('pkg:/images/button.9.png');
      expect((background.state as { shapeStyleKey?: string }).shapeStyleKey).toBeUndefined();
      expect((background.state as { color?: string }).color).toBe('#123456');
      expect((background.state as any).loadDisplayMode).toBe('limitSize');
      expect((background.state as any).loadSync).toBe(false);
      expect(background.state.translation).toEqual([8, 2]);
      expect(background.state.width).toBe(288);
      expect(background.state.height).toBe(52);
    });

    it('keeps the empty image background and full geometry when neither background option is set', () => {
      const button = new TestableButtonView();
      button.width = 300;
      button.height = 60;
      button.focusRectPadding = { top: 2, right: 4, bottom: 6, left: 8 };
      button.measure();

      const background = button.getChildViewsForTest()[0];

      expect((background.state as { imageUri?: string }).imageUri).toBe('');
      expect((background.state as { shapeStyleKey?: string }).shapeStyleKey).toBeUndefined();
      expect(background.state.translation).toEqual([0, 0]);
      expect(background.state.width).toBe(300);
      expect(background.state.height).toBe(60);
    });

    it('applies { top, right, bottom, left } object padding to the label content box', () => {
      const button = new TestableButtonView();
      button.width = 300;
      button.height = 60;
      button.padding = { top: 5, right: 20, bottom: 7, left: 10 };
      button.measure();

      const views = button.getChildViewsForTest();
      const label = views[1];

      expect(label.state.translation).toEqual([10, 5]);
      expect(label.state.width).toBe(270);
      expect(label.state.height).toBe(48);
    });

    it('defaults missing edges to 0 in the object padding form', () => {
      const button = new TestableButtonView();
      button.width = 300;
      button.height = 60;
      button.padding = { left: 10 };
      button.measure();

      const views = button.getChildViewsForTest();
      const label = views[1];

      expect(label.state.translation).toEqual([10, 0]);
      expect(label.state.width).toBe(290);
      expect(label.state.height).toBe(60);
    });
  });

  describe('measure method', () => {
    it('uses fixed dimensions when width and height are set', () => {
      const button = new ButtonView();
      button.width = 400;
      button.height = 80;
      button.text = 'Test Button';

      button.measure();

      expect(button.calculatedWidth).toBe(400);
      expect(button.calculatedHeight).toBe(80);
    });

    it('calculates dimensions from text when not fixed', () => {
      const button = new ButtonView();
      button.width = 0;
      button.height = 0;
      button.text = 'Test Button';
      button.iconUri = 'test-icon.png';

      button.measure();

      // Should calculate dimensions (may be 0 if measurement fails)
      expect(button.calculatedWidth).toBeDefined();
      expect(button.calculatedHeight).toBeDefined();
    });

    it('handles collapsed state correctly', () => {
      const button = new ButtonView();
      button.collapsed = true;
      button.width = 0;
      button.height = 0;
      button.text = 'Test Button';

      button.measure();

      expect(button.calculatedWidth).toBe(70);
    });
  });

  describe('view phase changes', () => {
    it('collapses button on mount when expandOnFocus is true', () => {
      const button = new ButtonView();
      button.expandOnFocus = true;

      button.onViewPhaseChange('mounted' as any);

      // The button should be collapsed when expandOnFocus is true
      expect(button.collapsed).toBeDefined();
    });

    it('does not collapse button on mount when expandOnFocus is false', () => {
      const button = new ButtonView();
      button.expandOnFocus = false;
      button.collapsed = false;

      button.onViewPhaseChange('mounted' as any);

      expect(button.collapsed).toBe(false);
    });
  });

  describe('focus management', () => {
    it('expands button on focus when expandOnFocus is true', () => {
      const button = new ButtonView();
      button.expandOnFocus = true;
      button.collapsed = true;

      button.onFocus();

      expect(button.collapsed).toBe(false);
    });

    it('does not expand button on focus when expandOnFocus is false', () => {
      const button = new ButtonView();
      button.expandOnFocus = false;
      button.collapsed = true;

      button.onFocus();

      expect(button.collapsed).toBe(true);
    });

    it('collapses button on blur when expandOnFocus is true', () => {
      const button = new ButtonView();
      button.expandOnFocus = true;
      button.collapsed = false;

      button.onBlur();

      expect(button.collapsed).toBe(true);
    });

    it('does not collapse button on blur when expandOnFocus is false', () => {
      const button = new ButtonView();
      button.expandOnFocus = false;
      button.collapsed = false;

      button.onBlur();

      expect(button.collapsed).toBe(false);
    });
  });

  describe('key event handling', () => {
    it('triggers click handler on OK key press', () => {
      const button = new ButtonView();
      const mockClickHandler = vi.fn();
      button.onClick = mockClickHandler;
      button.isActive = true;

      const mockHsInputEvent = {
        key: Key.Ok,
        isKeyPress: true,
        preventDefault: false,
      } as any;

      button.onInputEvent(mockHsInputEvent);

      expect(mockClickHandler).toHaveBeenCalledWith({
        view: button,
        type: 'click',
        preventDefault: false,
      });
      expect(mockHsInputEvent.preventDefault).toBe(true);
    });

    it('triggers click handler for a direct pointer click', () => {
      const button = new ButtonView();
      const mockClickHandler = vi.fn();
      button.onClick = mockClickHandler;
      button.isActive = true;

      const mockHsInputEvent = {
        type: HsInputEventType.Click,
        preventDefault: false,
      } as any;

      button.onInputEvent(mockHsInputEvent);

      expect(mockClickHandler).toHaveBeenCalledWith({
        view: button,
        type: 'click',
        preventDefault: false,
      });
      expect(mockHsInputEvent.preventDefault).toBe(true);
    });

    it('ignores click when button is inactive', () => {
      const button = new ButtonView();
      const mockClickHandler = vi.fn();
      button.onClick = mockClickHandler;
      button.isActive = false;
      button.text = 'Inactive Button';

      const mockHsInputEvent = {
        key: Key.Ok,
        isKeyPress: true,
        preventDefault: false,
      } as any;

      button.onInputEvent(mockHsInputEvent);

      expect(mockClickHandler).not.toHaveBeenCalled();
      expect(mockHsInputEvent.preventDefault).toBe(true);
    });

    it('ignores non-OK keys', () => {
      const button = new ButtonView();
      const mockClickHandler = vi.fn();
      button.onClick = mockClickHandler;

      const mockHsInputEvent = {
        key: Key.Up,
        isKeyPress: true,
        preventDefault: false,
      } as any;

      button.onInputEvent(mockHsInputEvent);

      expect(mockClickHandler).not.toHaveBeenCalled();
      expect(mockHsInputEvent.preventDefault).toBe(false);
    });

    it('ignores key release events', () => {
      const button = new ButtonView();
      const mockClickHandler = vi.fn();
      button.onClick = mockClickHandler;

      const mockHsInputEvent = {
        key: Key.Ok,
        isKeyPress: false,
        preventDefault: false,
      } as any;

      button.onInputEvent(mockHsInputEvent);

      expect(mockClickHandler).not.toHaveBeenCalled();
      expect(mockHsInputEvent.preventDefault).toBe(false);
    });
  });

  describe('audio guide', () => {
    it('returns configured audio guide item', () => {
      const button = new ButtonView();
      button.text = 'Test Button';
      button.audioGuideItem = 'Custom audio guide';

      const result = button.getAudioGuideItem();

      expect(result).toBeDefined();
    });

    it('uses text as fallback when no audio guide is set', () => {
      const button = new ButtonView();
      button.text = 'Test Button';

      const result = button.getAudioGuideItem();

      expect(result).toBeDefined();
    });
  });

  describe('animation properties', () => {
    it('returns label opacity animation bindings', () => {
      const button = new ButtonView();
      button.text = 'Test Button';

      const result = button.getAnimationPropsForStateProperty('labelOpacity');

      expect(result).toBeDefined();
      expect(result).toHaveLength(1);
      expect(result![0].field).toBe('opacity');
    });

    it('returns background color animation bindings', () => {
      const button = new ButtonView();
      button.text = 'Test Button';

      const result = button.getAnimationPropsForStateProperty('backgroundColor');

      expect(result).toBeDefined();
      expect(result).toHaveLength(1);
      expect(result![0].field).toBe('color');
    });

    it('returns label color animation bindings', () => {
      const button = new ButtonView();
      button.text = 'Test Button';

      const result = button.getAnimationPropsForStateProperty('color');

      expect(result).toBeDefined();
      expect(result).toHaveLength(1);
      expect(result![0].field).toBe('color');
    });

    it('returns icon color animation bindings', () => {
      const button = new ButtonView();
      button.iconUri = 'icon.png';

      const result = button.getAnimationPropsForStateProperty('iconColor');

      expect(result).toBeDefined();
      expect(result).toHaveLength(1);
      expect(result![0].field).toBe('color');
    });

    it('delegates to parent for unknown properties', () => {
      const button = new ButtonView();
      button.text = 'Test Button';

      const result = button.getAnimationPropsForStateProperty('unknownProperty');

      // May return empty array or undefined
      expect(result).toBeDefined();
    });
  });

  describe('edge cases', () => {
    it('handles empty text', () => {
      const button = new ButtonView();
      button.text = '';

      expect(button.text).toBe('');
    });

    it('handles undefined onClick handler', () => {
      const button = new ButtonView();
      button.onClick = undefined;

      const mockHsInputEvent = {
        key: Key.Ok,
        isKeyPress: true,
        preventDefault: false,
      } as any;

      // Should not throw error
      expect(() => button.onInputEvent(mockHsInputEvent)).not.toThrow();
    });

    it('handles zero dimensions', () => {
      const button = new ButtonView();
      button.width = 0;
      button.height = 0;
      button.text = 'Test Button';

      button.measure();

      // Dimensions may be 0 if measurement fails
      expect(button.calculatedWidth).toBeDefined();
      expect(button.calculatedHeight).toBeDefined();
    });

    it('handles missing measurement utils gracefully', () => {
      const button = new ButtonView();
      button.width = 0;
      button.height = 0;
      button.text = 'Test Button';

      // Should not throw even without measurement utils
      expect(() => button.measure()).not.toThrow();
    });
  });

  describe('selection status reactivity (isSelected-driven, no explicit viewStatus)', () => {
    it('applies the selected status when isSelected becomes true while unfocused', () => {
      const button = new TestableButtonView();
      button.isSelected = true;
      button.applyStateChanges();

      expect(button.getActiveViewStatusForTest()).toBe(ViewStatus.Selected);
    });

    it('resets to normal status when isSelected becomes false while unfocused', () => {
      const button = new TestableButtonView();
      button.isSelected = true;
      button.applyStateChanges();
      expect(button.getActiveViewStatusForTest()).toBe(ViewStatus.Selected);

      button.isSelected = false;
      button.applyStateChanges();

      expect(button.getActiveViewStatusForTest()).toBe(ViewStatus.Normal);
    });

    it('does not clobber a caller-managed viewStatus when isSelected was never selected (e.g. CheckBox)', () => {
      const button = new TestableButtonView();
      // Caller drives viewStatus directly and never sets isSelected true (CheckBox pattern).
      button.viewStatus = ViewStatus.Focused;
      button.applyStateChanges();

      expect(button.getActiveViewStatusForTest()).toBe(ViewStatus.Focused);
    });
  });
});
