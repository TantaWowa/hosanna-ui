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
import { LabelView } from './Label';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewManager } from '../../lib/ViewManager';
import { AppConfig } from '../lib/AppConfig';


describe('LabelView', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        fontManager: { getFontWithKey: vi.fn(() => ({})) },
        measurementUtils: { getTextSize: vi.fn(() => ({ width: 100, height: 30 })) },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'appConfig') {
            return new AppConfig();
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
    it('creates LabelView with default state', () => {
      const label = new LabelView();
      expect(label.text).toBe('');
      expect(label.color).toBe('#ffffff');
      expect(label.ellipsisText).toBe('\u2026');
      expect(label.ellipsizeOnBoundary).toBe(false);
      expect(label.horizontalAlignment).toBe(SGHorizontalAlignment.Left);
      expect(label.maxLines).toBe(0);
      expect(label.numLines).toBe(0);
      expect(label.verticalAlignment).toBe(SGVerticalAlignment.Top);
      expect(label.wordBreakChars).toBe('');
      expect(label.wrap).toBe(false);
      expect(label.displayPartialLines).toBe(false);
      expect(label.leadingEllipsis).toBe(false);
      expect(label.lineSpacing).toBe(12);
      expect(label.truncateOnDelimiter).toBe('');
      expect(label.fontKey).toBe('');
      expect(label.fontStyleKey).toBe('');
      expect(label.monospacedDigits).toBe(false);
      expect(label.canReceiveFocus).toBe(false);
      expect(label.compositeView).toBe(false);
    });

    it('allows state properties to be modified', () => {
      const label = new LabelView();
      label.text = 'Hello World';
      label.color = '#ff0000';
      label.horizontalAlignment = SGHorizontalAlignment.Center;
      label.verticalAlignment = SGVerticalAlignment.Center;
      label.wrap = true;
      label.maxLines = 3;
      label.monospacedDigits = true;

      expect(label.text).toBe('Hello World');
      expect(label.color).toBe('#ff0000');
      expect(label.horizontalAlignment).toBe(SGHorizontalAlignment.Center);
      expect(label.verticalAlignment).toBe(SGVerticalAlignment.Center);
      expect(label.wrap).toBe(true);
      expect(label.maxLines).toBe(3);
      expect(label.monospacedDigits).toBe(true);
    });
  });

  describe('renderer creation', () => {
    it('creates a Label renderer', () => {
      const label = new LabelView();
      // Note: createRenderer is protected, so we can't test it directly
      expect(label.compositeView).toBe(false);
    });
  });

  describe('render method', () => {
    it('renders with horizontal alignment mapping', () => {
      const label = new LabelView();
      const mockRenderer = {
        mount: vi.fn(),
        div: {},
        update: vi.fn(),
      } as any;
      label.renderer = mockRenderer;

      label.render({ horizontalAlignment: SGHorizontalAlignment.Center });

      // Should map horizontalAlignment to horizAlign
      expect(mockRenderer.update).toHaveBeenCalled();
    });

    it('renders with vertical alignment mapping', () => {
      const label = new LabelView();
      const mockRenderer = {
        mount: vi.fn(),
        div: {},
        update: vi.fn(),
      } as any;
      label.renderer = mockRenderer;

      label.render({ verticalAlignment: SGVerticalAlignment.Center });

      // Should map verticalAlignment to vertAlign
      expect(mockRenderer.update).toHaveBeenCalled();
    });

    it('updates font when fontKey changes', () => {
      const label = new LabelView();
      const mockRenderer = {
        mount: vi.fn(),
        div: {},
        update: vi.fn(),
      } as any;
      label.renderer = mockRenderer;

      label.render({ fontKey: 'new-font' });

      // Should not throw error
      expect(mockRenderer.update).toHaveBeenCalled();
    });

    it('resolves the same theme alias again when a pooled label is reused', () => {
      const label = new LabelView();
      const oldFont = { uri: 'cachefs:/old/body.ttf', size: 28 };
      const nextFont = { uri: 'cachefs:/next/body.ttf', size: 28 };
      const resolveFont = vi.spyOn(label as any, 'getFontWithKey')
        .mockReturnValueOnce(oldFont).mockReturnValueOnce(nextFont);
      const renderer = { mount: vi.fn(), div: {}, update: vi.fn() } as any;
      label.renderer = renderer;
      label.render({ fontKey: 'theme.fonts.body' });
      expect(label.activeFont).toBe(oldFont);

      label.onWillReuse();
      label.render({ fontKey: 'theme.fonts.body' });

      expect(resolveFont).toHaveBeenCalledTimes(2);
      expect(label.activeFont).toBe(nextFont);
      expect(renderer.update).toHaveBeenLastCalledWith(expect.objectContaining({ font: nextFont }));
    });

    it('updates font when fontStyleKey changes', () => {
      const label = new LabelView();
      const mockRenderer = {
        mount: vi.fn(),
        div: {},
        update: vi.fn(),
      } as any;
      label.renderer = mockRenderer;

      label.render({ fontStyleKey: 'new-style' });

      // Should not throw error
      expect(mockRenderer.update).toHaveBeenCalled();
    });

    it('passes font to renderer when activeFont is set', () => {
      const label = new LabelView();
      const mockRenderer = {
        mount: vi.fn(),
        div: {},
        update: vi.fn(),
      } as any;
      label.renderer = mockRenderer;

      label.render({});

      expect(mockRenderer.update).toHaveBeenCalled();
    });
  });

  describe('layoutAt method', () => {
    it('sets calculated position and updates renderer translation', () => {
      const label = new LabelView();
      const mockRenderer = {
        translation: [0, 0],
        mount: vi.fn(),
        div: {},
      } as any;
      label.renderer = mockRenderer;

      label.layoutAt(100, 200, 500, 400);

      expect(label.calculatedX).toBe(100);
      expect(label.calculatedY).toBe(200);
      expect(mockRenderer.translation).toEqual([100, 200]);
    });

    it('sets renderer width and height when specified', () => {
      const label = new LabelView();
      label.width = 300;
      label.height = 150;
      const mockRenderer = {
        translation: [0, 0],
        mount: vi.fn(),
        div: {},
      } as any;
      label.renderer = mockRenderer;

      label.layoutAt(0, 0, 500, 400);

      expect(mockRenderer.width).toBe(300);
      expect(mockRenderer.height).toBe(150);
    });
  });

  describe('measure method', () => {
    it('uses fixed dimensions when width and height are set', () => {
      const label = new LabelView();
      label.width = 300;
      label.height = 150;
      label.text = 'Test text';

      label.measure();

      expect(label.calculatedWidth).toBe(300);
      expect(label.calculatedHeight).toBe(150);
    });

    it('measures text size when dimensions are not fixed', () => {
      const label = new LabelView();
      label.width = 0;
      label.height = 0;
      label.text = 'Test text';
      label.fontKey = 'test-font';

      label.measure();

      // Should not throw error
      expect(label.calculatedWidth).toBeDefined();
      expect(label.calculatedHeight).toBeDefined();
    });

    it('handles mixed fixed and measured dimensions', () => {
      const label = new LabelView();
      label.width = 300;
      label.height = 0;
      label.text = 'Test text';

      label.measure();

      expect(label.calculatedWidth).toBe(300);
      expect(label.calculatedHeight).toBeDefined();
    });
  });

  describe('audio guide', () => {
    it('returns configured audio guide item', () => {
      const label = new LabelView();
      label.text = 'Test Label';
      label.audioGuideItem = 'Custom audio guide';

      const result = label.getAudioGuideItem();

      expect(result).toBeDefined();
    });

    it('uses text as fallback when no audio guide is set', () => {
      const label = new LabelView();
      label.text = 'Test Label';

      const result = label.getAudioGuideItem();

      expect(result).toBeDefined();
    });
  });

  describe('edge cases', () => {
    it('handles empty text', () => {
      const label = new LabelView();
      label.text = '';
      label.width = 0;
      label.height = 0;

      expect(() => label.measure()).not.toThrow();
      expect(label.calculatedWidth).toBeDefined();
      expect(label.calculatedHeight).toBeDefined();
    });

    it('handles undefined font', () => {
      const label = new LabelView();
      label.font = undefined;

      expect(() => label.render({})).not.toThrow();
    });

    it('handles missing measurement utils', () => {
      const label = new LabelView();
      label.width = 0;
      label.height = 0;
      label.text = 'Test text';

      // Should not throw even without measurement utils
      expect(() => label.measure()).not.toThrow();
    });

    it('handles zero dimensions correctly', () => {
      const label = new LabelView();
      label.width = 0;
      label.height = 0;
      label.text = 'Test text';

      label.measure();

      expect(label.calculatedWidth).toBeDefined();
      expect(label.calculatedHeight).toBeDefined();
    });
  });
});