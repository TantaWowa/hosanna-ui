/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, beforeAll, vi } from 'vitest';
import { CheckBoxView } from './CheckBox';
import { ViewStatus } from '../../hosanna-api';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '../../lib/test-utils';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

describe('CheckBoxView', () => {
  let checkBox: CheckBoxView;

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
    checkBox = new CheckBoxView();
    checkBox.setState({
      width: 200,
      height: 50
    });
  });

  describe('constructor and properties', () => {
    it('creates CheckBoxView with default state', () => {
      expect(checkBox).toBeInstanceOf(CheckBoxView);
      expect(checkBox.isChecked).toBe(false);
      expect(checkBox.text).toBe('Check me');
      expect(checkBox.focusColor).toBe('blue');
      expect(checkBox.isFocused).toBe(false);
      expect(checkBox.canReceiveFocus).toBe(true);
      expect(checkBox.compositeView).toBe(false);
    });

    it('allows state properties to be modified', () => {
      checkBox.setState({
        isChecked: true,
        text: 'Custom text',
        focusColor: 'red',
        isFocused: true
      });

      expect(checkBox.isChecked).toBe(true);
      expect(checkBox.text).toBe('Custom text');
      expect(checkBox.focusColor).toBe('red');
      expect(checkBox.isFocused).toBe(true);
    });
  });

  describe('view structure', () => {
    it('has correct composite view flag', () => {
      expect(checkBox.compositeView).toBe(false);
    });

    it('supports label style key configuration', () => {
      checkBox.setState({
        labelStyleKey: 'custom.checkbox.label'
      });

      expect(checkBox.labelStyleKey).toBe('custom.checkbox.label');
    });
  });

  describe('measure method', () => {
    it('uses fixed dimensions when width and height are set', () => {
      checkBox.setState({ width: 150, height: 75 });
      checkBox.measure();

      expect(checkBox.calculatedWidth).toBe(150);
      expect(checkBox.calculatedHeight).toBe(75);
    });

    it('calculates dimensions from children when not fixed', () => {
      checkBox.setState({ width: 0, height: 0 });

      // Mock children with calculated dimensions
      checkBox.children = [
        {
          calculatedWidth: 100,
          calculatedHeight: 60,
          translation: [10, 5]
        } as any,
        {
          calculatedWidth: 80,
          calculatedHeight: 40,
          translation: [20, 15]
        } as any
      ];

      checkBox.measure();

      expect(checkBox.calculatedWidth).toBe(110); // max(100 + 10, 80 + 20) = max(110, 100) = 110
      expect(checkBox.calculatedHeight).toBe(65); // max(60 + 5, 40 + 15) = max(65, 55) = 65
    });

    it('handles mixed fixed and calculated dimensions', () => {
      checkBox.setState({ width: 200, height: 0 });

      checkBox.children = [
        {
          calculatedWidth: 150,
          calculatedHeight: 80,
          translation: [0, 0]
        } as any
      ];

      checkBox.measure();

      expect(checkBox.calculatedWidth).toBe(200); // Fixed width
      expect(checkBox.calculatedHeight).toBe(80); // Calculated from child
    });

    it('handles zero dimensions gracefully', () => {
      checkBox.setState({ width: 0, height: 0 });
      checkBox.children = [];

      checkBox.measure();

      expect(checkBox.calculatedWidth).toBe(0);
      expect(checkBox.calculatedHeight).toBe(0);
    });
  });

  describe('view status management', () => {
    it('updates view status and logs information', () => {
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

      checkBox.updateViewStatus(ViewStatus.Focused);

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('received viewStatus ='),
        ViewStatus.Focused
      );

      consoleSpy.mockRestore();
    });

    it('calls parent updateViewStatus', () => {
      // Test that the method doesn't throw and updates the view status
      expect(() => {
        checkBox.updateViewStatus(ViewStatus.Selected);
      }).not.toThrow();

      // The method should complete without error
      // Note: We can't test the internal state directly due to access restrictions
    });
  });

  describe('key event handling', () => {
    it('toggles checkbox state on OK key press', () => {
      const mockHandler = vi.fn();
      checkBox.setState({ onCheckChange: mockHandler });

      const mockEvent = {
        key: Key.Ok,
        isKeyPress: true,
        preventDefault: false
      };

      checkBox.onInputEvent(mockEvent as any);

      expect(mockHandler).toHaveBeenCalledWith({
        isChecked: true,
        view: checkBox,
        type: 'checkChange',
        preventDefault: false
      });
      expect(mockEvent.preventDefault).toBe(true);
    });

    it('ignores non-OK keys', () => {
      const mockHandler = vi.fn();
      checkBox.setState({ onCheckChange: mockHandler });

      const mockEvent = {
        key: Key.Up,
        isKeyPress: true,
        preventDefault: false
      };

      checkBox.onInputEvent(mockEvent as any);

      expect(mockHandler).not.toHaveBeenCalled();
      expect(mockEvent.preventDefault).toBe(false);
    });

    it('ignores key release events', () => {
      const mockHandler = vi.fn();
      checkBox.setState({ onCheckChange: mockHandler });

      const mockEvent = {
        key: Key.Ok,
        isKeyPress: false,
        preventDefault: false
      };

      checkBox.onInputEvent(mockEvent as any);

      expect(mockHandler).not.toHaveBeenCalled();
      expect(mockEvent.preventDefault).toBe(false);
    });

    it('handles missing onCheckChange handler gracefully', () => {
      const mockEvent = {
        key: Key.Ok,
        isKeyPress: true,
        preventDefault: false
      };

      // Should not throw when handler is undefined
      expect(() => {
        checkBox.onInputEvent(mockEvent as any);
      }).not.toThrow();

      expect(mockEvent.preventDefault).toBe(true);
    });
  });

  describe('audio guide', () => {
    it('returns configured audio guide item', () => {
      const audioGuide = { text: 'Custom guide', priority: 5, flushPrevious: false };
      checkBox.setState({ audioGuideItem: audioGuide });

      const result = checkBox.getAudioGuideItem();

      expect(result).toBeDefined();
    });

    it('generates default audio guide when none configured', () => {
      const result = checkBox.getAudioGuideItem();

      expect(result).toBeDefined();
      expect(typeof result.text).toBe('string');
      expect(result.text).toContain('Checkbox: Check me, checked: no');
    });

    it('includes checkbox state in audio guide', () => {
      checkBox.setState({ isChecked: true, text: 'Test checkbox' });

      const result = checkBox.getAudioGuideItem();

      expect(result.text).toContain('checked: yes');
      expect(result.text).toContain('Test checkbox');
    });
  });

  describe('view generation', () => {
    it('has correct view structure configuration', () => {
      // Test that the view structure is configured correctly without creating actual views
      expect(checkBox.compositeView).toBe(false);
      // defaultStyleKey is protected, so we can't test it directly
    });

    it('supports text configuration', () => {
      checkBox.setState({ text: 'Custom label text' });
      expect(checkBox.text).toBe('Custom label text');
    });

    it('supports label style key configuration', () => {
      checkBox.setState({ labelStyleKey: 'custom.checkbox.label' });
      expect(checkBox.labelStyleKey).toBe('custom.checkbox.label');
    });

    it('updates view status correctly', () => {
      // Test that the method doesn't throw and updates the view status
      expect(() => {
        checkBox.updateViewStatus(ViewStatus.Focused);
      }).not.toThrow();

      expect(() => {
        checkBox.updateViewStatus(ViewStatus.Selected);
      }).not.toThrow();
    });
  });

  describe('edge cases', () => {
    it('handles empty text', () => {
      checkBox.setState({ text: '' });

      expect(checkBox.text).toBe('');
    });

    it('handles undefined onCheckChange handler', () => {
      expect(checkBox.onCheckChange).toBeUndefined();

      // Should not throw when accessing undefined handler
      expect(() => {
        checkBox.setState({ onCheckChange: undefined });
      }).not.toThrow();
    });

    it('handles zero dimensions in measurement', () => {
      checkBox.setState({ width: 0, height: 0 });
      checkBox.children = [];

      checkBox.measure();

      expect(checkBox.calculatedWidth).toBe(0);
      expect(checkBox.calculatedHeight).toBe(0);
    });

    it('handles children without translations', () => {
      checkBox.setState({ width: 0, height: 0 });
      checkBox.children = [
        {
          calculatedWidth: 100,
          calculatedHeight: 60
          // No translation property
        } as any
      ];

      checkBox.measure();

      expect(checkBox.calculatedWidth).toBe(100);
      expect(checkBox.calculatedHeight).toBe(60);
    });

    it('handles missing label style key', () => {
      checkBox.setState({ labelStyleKey: undefined });

      expect(checkBox.labelStyleKey).toBeUndefined();
    });
  });
});
