/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, beforeAll, vi } from 'vitest';
import { ComboBoxView } from './ComboBox';
import { BaseView } from '../../lib/BaseView';
import { DropdownPosition } from '../../../hosanna-api';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '../../../lib/test-utils';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../../../hosanna-bridge-core/AppUtils', () => ({
  AppUtils: {
    instance: {
      __hs_global: {
        __hs_ioc: {
          resolve: vi.fn()
        }
      }
    },
    resolve: vi.fn(() => ({})),
    sayText: vi.fn()
  }
}));
vi.mock('@hs-src/hosanna-ui/lib/HosannaAppUtils', () => ({
  HosannaAppUtils: {
    sayText: vi.fn(),
  },
}));

describe('ComboBoxView', () => {
  let comboBox: ComboBoxView;
  let mockItems: any[];

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: {
          registerControlWithError: vi.fn()
        }
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'viewManager') {
            return {
              registerControlWithError: vi.fn()
            };
          }
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    mockItems = [
      { id: '1', label: 'Option 1' },
      { id: '2', label: 'Option 2' },
      { id: '3', label: 'Option 3' }
    ];

    comboBox = new ComboBoxView();
    comboBox.setState({
      items: mockItems,
      width: 200,
      height: 50
    });
  });

  describe('constructor and properties', () => {
    it('creates ComboBoxView with default state', () => {
      expect(comboBox).toBeInstanceOf(ComboBoxView);
      expect(comboBox.items).toEqual(mockItems);
      expect(comboBox.selectedIndex).toBeUndefined();
      expect(comboBox.isDropdownOpen).toBe(false);
      expect(comboBox.placeholder).toBe('');
      expect(comboBox.dropdownPosition).toBe(DropdownPosition.Bottom);
    });

    it('allows state properties to be modified', () => {
      comboBox.setState({
        selectedIndex: 1,
        isDropdownOpen: true,
        placeholder: 'Select option',
        dropdownPosition: DropdownPosition.Top
      });

      expect(comboBox.selectedIndex).toBe(1);
      expect(comboBox.isDropdownOpen).toBe(true);
      expect(comboBox.placeholder).toBe('Select option');
      expect(comboBox.dropdownPosition).toBe(DropdownPosition.Top);
    });
  });

  describe('view structure', () => {
    it('has correct composite view flag', () => {
      expect(comboBox.compositeView).toBe(true);
    });

    it('supports icon and text configuration', () => {
      comboBox.setState({
        iconUri: 'icon.png',
        iconColor: '#ff0000',
        color: '#ffffff',
        backgroundColor: '#000000'
      });

      expect(comboBox.iconUri).toBe('icon.png');
      expect(comboBox.iconColor).toBe('#ff0000');
      expect(comboBox.color).toBe('#ffffff');
      expect(comboBox.backgroundColor).toBe('#000000');
    });
  });

  describe('measure method', () => {
    it('sets calculated dimensions from width and height', () => {
      comboBox.measure();

      expect(comboBox.calculatedWidth).toBe(200);
      expect(comboBox.calculatedHeight).toBe(50);
    });

    it('handles zero dimensions', () => {
      comboBox.setState({ width: 0, height: 0 });
      comboBox.measure();

      expect(comboBox.calculatedWidth).toBe(0);
      expect(comboBox.calculatedHeight).toBe(0);
    });
  });

  describe('dropdown positioning', () => {
    it('calculates bottom dropdown translation correctly', () => {
      comboBox.setState({ dropdownPosition: DropdownPosition.Bottom });

      // Mock getSubView to return a mock container
      const mockContainer = {
        getBoundsInApp: () => ({ x: 10, y: 20 })
      };
      vi.spyOn(comboBox, 'getSubView').mockReturnValue(mockContainer as any);

      // Access private method through any cast for testing
      const result = (comboBox as any).getDropdownTranslation();

      expect(result).toEqual([10, 79]); // x: 10, y: 20 + 50 + 9 (actual calculation)
    });

    it('calculates top dropdown translation correctly', () => {
      comboBox.setState({ dropdownPosition: DropdownPosition.Top });

      const mockContainer = {
        getBoundsInApp: () => ({ x: 10, y: 20 })
      };
      vi.spyOn(comboBox, 'getSubView').mockReturnValue(mockContainer as any);

      const result = (comboBox as any).getDropdownTranslation();

      expect(result).toEqual([10, 11]); // x: 10, y: 20 - 9 - 150 (actual calculation)
    });

    it('uses maxVisibleItems when calculating dropdown translation', () => {
      comboBox.setState({ dropdownPosition: DropdownPosition.Top, maxVisibleItems: 2 });
      (comboBox as any).itemsCount = mockItems.length;

      const mockContainer = {
        getBoundsInApp: () => ({ x: 10, y: 220 })
      };
      vi.spyOn(comboBox, 'getSubView').mockReturnValue(mockContainer as any);

      const result = (comboBox as any).getDropdownTranslation();

      expect(result).toEqual([10, 111]); // x: 10, y: 220 - 9 - (2 * 50)
    });

    it('leaves dropdown uncapped when maxVisibleItems is zero', () => {
      comboBox.setState({ maxVisibleItems: 0 });
      (comboBox as any).itemsCount = mockItems.length;

      expect((comboBox as any).getVisibleItemsCount()).toBe(3);
    });

    it('caps dropdown visible item count when maxVisibleItems is set', () => {
      comboBox.setState({ maxVisibleItems: 2 });
      (comboBox as any).itemsCount = mockItems.length;

      expect((comboBox as any).getVisibleItemsCount()).toBe(2);
    });

    it('handles missing container bounds gracefully', () => {
      vi.spyOn(comboBox, 'getSubView').mockReturnValue(undefined);

      const result = (comboBox as any).getDropdownTranslation();

      expect(result).toEqual([0, 59]); // Default values for bottom position
    });
  });

  describe('focus URI selection', () => {
    it('returns alone focus URI for single item', () => {
      comboBox.setState({ items: [mockItems[0]] });

      const result = (comboBox as any).getItemFocusUri(0);

      expect(result).toBe(comboBox.itemAloneFocusUri);
    });

    it('returns top focus URI for first item', () => {
      const result = (comboBox as any).getItemFocusUri(0);

      expect(result).toBe(comboBox.itemTopFocusUri);
    });

    it('returns bottom focus URI for last item', () => {
      const result = (comboBox as any).getItemFocusUri(2);

      expect(result).toBe(comboBox.itemBottomFocusUri);
    });

    it('returns middle focus URI for middle items', () => {
      const result = (comboBox as any).getItemFocusUri(1);

      expect(result).toBe(comboBox.itemMiddleFocusUri);
    });
  });

  describe('key event handling', () => {
    it('closes dropdown on Back key press', () => {
      comboBox.setState({ isDropdownOpen: true });

      const mockEvent = {
        isKeyPress: true,
        key: Key.Back,
        preventDefault: false
      };

      comboBox.onInputEvent(mockEvent as any);

      expect(comboBox.isDropdownOpen).toBe(false);
      expect(mockEvent.preventDefault).toBe(true);
    });

    it('closes dropdown on directional keys when open', () => {
      comboBox.setState({ isDropdownOpen: true });

      const mockEvent = {
        isKeyPress: true,
        key: Key.Right,
        preventDefault: false
      };

      comboBox.onInputEvent(mockEvent as any);

      expect(comboBox.isDropdownOpen).toBe(false);
      expect(mockEvent.preventDefault).toBe(true);
    });

    it('delegates to parent for unhandled keys', () => {
      const mockEvent = {
        isKeyPress: true,
        key: Key.Ok,
        preventDefault: false
      };

      const superSpy = vi.spyOn(BaseView.prototype, 'onInputEvent');

      comboBox.onInputEvent(mockEvent as any);

      expect(superSpy).toHaveBeenCalledWith(mockEvent);
    });
  });

  describe('focus management', () => {
    it('sets button focus on focus event', () => {
      const setFocusedSubviewSpy = vi.spyOn(comboBox as any, 'setFocusedSubview');

      comboBox.onFocus();

      expect(setFocusedSubviewSpy).toHaveBeenCalledWith('button');
      expect(comboBox.isButtonFocusShown).toBe(true);
    });

    it('hides button focus on blur', () => {
      comboBox.isButtonFocusShown = true;

      comboBox.onBlur();

      expect(comboBox.isButtonFocusShown).toBe(false);
    });

    it('detects when ComboBox or child is focused', () => {
      comboBox.isFocused = true;

      const result = (comboBox as any).isFocusedOrHasFocusedChild();

      expect(result).toBe(true);
    });

    it('detects when child is focused', () => {
      comboBox.isFocused = false;
      comboBox.children = [
        { isFocused: true, id: 'child1' } as any
      ];

      const result = (comboBox as any).isFocusedOrHasFocusedChild();

      expect(result).toBe(true);
    });
  });

  describe('dropdown item selection', () => {
    it('handles item selection from dropdown', () => {
      comboBox.setState({ isDropdownOpen: true });
      const mockView = { getCustomData: () => 1 };
      const mockEvent = { key: Key.Ok, view: mockView, isKeyPress: true };

      const setFocusedSubviewSpy = vi.spyOn(comboBox as any, 'setFocusedSubview');

      (comboBox as any).onCardsContainerHsInputEventHandler(mockEvent);

      expect(comboBox.selectedIndex).toBe(1);
      expect(comboBox.isDropdownOpen).toBe(false);
      expect(setFocusedSubviewSpy).toHaveBeenCalledWith('button');
    });

    it('consumes the OK event so it does not reopen the dropdown via the button', () => {
      comboBox.setState({ isDropdownOpen: true });
      const mockView = { getCustomData: () => 1 };
      const mockEvent = { key: Key.Ok, view: mockView, isKeyPress: true, preventDefault: false };

      (comboBox as any).onCardsContainerHsInputEventHandler(mockEvent);

      expect(mockEvent.preventDefault).toBe(true);
    });

    it('calls selection change handler when provided', () => {
      const mockHandler = vi.fn();
      comboBox.setState({
        isDropdownOpen: true,
        onSelectionChange: mockHandler
      });

      const mockView = { getCustomData: () => 0 };
      const mockEvent = { key: Key.Ok, view: mockView, isKeyPress: true };

      (comboBox as any).onCardsContainerHsInputEventHandler(mockEvent);

      expect(mockHandler).toHaveBeenCalledWith({
        view: comboBox,
        type: 'selectionChange',
        index: 0
      });
    });

    it('ignores non-OK keys in dropdown', () => {
      comboBox.setState({ isDropdownOpen: true });
      const mockView = { getCustomData: () => 0 };
      const mockEvent = { key: Key.Up, view: mockView };

      const originalSelectedIndex = comboBox.selectedIndex;

      (comboBox as any).onCardsContainerHsInputEventHandler(mockEvent);

      expect(comboBox.selectedIndex).toBe(originalSelectedIndex);
      expect(comboBox.isDropdownOpen).toBe(true);
    });
  });

  describe('button text generation', () => {
    it('returns selected item label when index is set', () => {
      comboBox.setState({ selectedIndex: 1 });

      const result = (comboBox as any).getButtonText();

      expect(result).toBe('Option 2');
    });

    it('returns placeholder when no item is selected', () => {
      comboBox.setState({ placeholder: 'Select an option' });

      const result = (comboBox as any).getButtonText();

      expect(result).toBe('Select an option');
    });

    it('handles undefined selected index', () => {
      comboBox.setState({ selectedIndex: undefined });

      const result = (comboBox as any).getButtonText();

      expect(result).toBe('');
    });

    it('handles out of bounds selected index', () => {
      comboBox.setState({ selectedIndex: 999 });

      const result = (comboBox as any).getButtonText();

      expect(result).toBeUndefined();
    });
  });

  describe('audio guide', () => {
    it('returns configured audio guide item', () => {
      const audioGuide = { text: 'Custom guide', priority: 5, flushPrevious: false };
      comboBox.setState({ audioGuideItem: audioGuide });

      const result = comboBox.getAudioGuideItem();

      expect(result).toBeDefined();
    });

    it('generates default audio guide when none configured', () => {
      const result = comboBox.getAudioGuideItem();

      expect(result).toBeDefined();
      expect(typeof result.text).toBe('string');
    });

    it('includes dropdown state in audio guide', () => {
      comboBox.setState({ isDropdownOpen: true });

      const result = comboBox.getAudioGuideItem();

      expect(result.text).toContain('opened');
    });
  });

  describe('edge cases', () => {
    it('handles empty items array', () => {
      comboBox.setState({ items: [] });

      expect(comboBox.items).toEqual([]);
      // itemsCount is private, so we can't test it directly
      expect(comboBox.items.length).toBe(0);
    });

    it('allows an explicit undefined write to replace queued items', () => {
      // The initial items are still queued: the final write must replace them.
      comboBox.setState({ items: undefined as any });

      expect(comboBox.items).toBeUndefined();
      expect(comboBox.getField('items')).toBeUndefined();
    });

    it('handles missing onSelectionChange handler', () => {
      comboBox.setState({ isDropdownOpen: true });
      const mockView = { getCustomData: () => 0 };
      const mockEvent = { key: Key.Ok, view: mockView };

      // Should not throw when handler is undefined
      expect(() => {
        (comboBox as any).onCardsContainerHsInputEventHandler(mockEvent);
      }).not.toThrow();
    });

    it('handles zero button list gap', () => {
      comboBox.setState({ buttonListGap: 0 });

      // Should not throw when calculating dropdown translation
      expect(() => {
        (comboBox as any).getDropdownTranslation();
      }).not.toThrow();
    });
  });
});
