/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach, expect, beforeAll, vi } from 'vitest';
import { WebSGLabel } from './WebSGLabel';
import { WebSGScrollingLabel } from './WebSGScrollingLabel';
import { SGFHorizontalAlignment, SGFVerticalAlignment, SGHorizontalAlignment, SGVerticalAlignment, ISGNFont } from '../../common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { addWebGlobals } from './sg-global-functions-web';
import { WebSGFont } from './WebSGFont';
import { SystemDefaultRegularFontUri, __test__ as fontService } from '../lib/WebFontService';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';

describe('WebSGLabel', () => {
  let label: WebSGLabel;

  beforeAll(() => {
    // Define a mock document with a cookie property
    global.document = {
      cookie: 'example.com/path1=cookie1; example.com/path2=cookie2; another.com/path1=cookie3',
      fonts: { add: vi.fn() },
      body: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
      },
    } as unknown as Document;
    (AppUtils.instance as any).__hs_global = {
      __hs_container: {
      },
    };
    addWebGlobals();
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          getContext: vi.fn().mockReturnValue({
            font: '',
            measureText: vi.fn().mockReturnValue({
              width: 12,
              fontBoundingBoxAscent: 34,
              fontBoundingBoxDescent: 9,
            }),
          }),
        };
      }

      const element = {
        tagName,
        style: {},
        scrollWidth: 70,
        appendChild: vi.fn(),
        replaceChildren: vi.fn(),
        remove: vi.fn(),
        setAttribute: vi.fn(),
      };
      Object.defineProperty(element, 'clientHeight', {
        get: () => 46, // Mock clientHeight value
      });
      Object.defineProperty(element, 'clientWidth', {
        get: () => 70, // Mock clientWidth value
      });
      return element;
    });

    // Mock the FontFace object
    global.FontFace = vi.fn().mockImplementation((family, source, descriptors) => ({
      family,
      source,
      descriptors,
      load: vi.fn().mockResolvedValue(this),
    }));
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  beforeEach(() => {
    (globalThis as any).SetGlobalAA({});
    _resetCachedDpiScale();
    vi.mocked(document.body.appendChild).mockClear();
    vi.mocked(document.body.removeChild).mockClear();

    label = new WebSGLabel();

    label.mount();
  });

  describe('Initialization', () => {
    it('should initialize with default values', () => {
      expect(label.color).toBe('#ffffff');
      expect(label.ellipsisText).toBe('\u2026');
      expect(label.ellipsizeOnBoundary).toBe(false);
      expect(label.font).toBeInstanceOf(WebSGFont);
      expect(label.height).toBe(0);
      expect(label.horizAlign).toBe('left');
      expect(label.isTextEllipsized).toBe(false);
      expect(label.maxLines).toBe(0);
      expect(label.numLines).toBe(0);
      expect(label.text).toBe('');
      expect(label.vertAlign).toBe('top');
      expect(label.width).toBe(0);
      expect(label.wordBreakChars).toBe('');
      expect(label.wrap).toBe(false);
      expect(label.displayPartialLines).toBe(false);
      expect(label.leadingEllipsis).toBe(false);
      expect(label.lineSpacing).toBe(12);
      expect(label.truncateOnDelimiter).toBe('');
      expect(label.monospacedDigits).toBe(false);
    });
  });

  describe('Rendering', () => {
    it.each(['Label', 'ScrollingLabel'])('scopes %s font callbacks to mounted labels with a host for errors', kind => {
      if (kind === 'ScrollingLabel') label = new WebSGScrollingLabel();
      label.mount();
      const before = fontService.fontLoadCallbacks.length;
      const font = new WebSGFont();
      font.uri = SystemDefaultRegularFontUri;
      const watch = vi.spyOn(font, 'addOnChangeCallback');
      label.font = font;
      label.render();
      expect(fontService.fontLoadCallbacks).toHaveLength(before);
      expect(watch).toHaveBeenCalledTimes(1);
      label.boundView = { registerControlWithKnownError: vi.fn() };
      label.render();
      label.render();
      expect(fontService.fontLoadCallbacks).toHaveLength(before + 1);
      label.unmount();
      expect(fontService.fontLoadCallbacks).toHaveLength(before);
      label.mount();
      label.render();
      expect(watch).toHaveBeenCalledTimes(2);
      const render = vi.spyOn(label, 'render');
      font.size = 42;
      expect(render).toHaveBeenCalledTimes(1);
      label.unmount();
      expect(fontService.fontLoadCallbacks).toHaveLength(before);
    });

    it('updates paint and transform fields without rerunning text measurement', () => {
      label.render();
      const renderSpy = vi.spyOn(label, 'render');
      const calculateNumLinesSpy = vi.spyOn(label as any, 'calculateNumLines');
      vi.mocked(document.body.appendChild).mockClear();

      label.color = '#ff00ff';
      label.opacity = 0.5;
      label.visible = false;
      label.translation = [12, 24];
      label.rotation = Math.PI / 4;
      label.scale = [1.5, 0.75];
      label.scaleRotateCenter = [8, 16];

      expect(label.div!.style.color).toBe('#ff00ff');
      expect(label.div!.style.opacity).toBe('0.5');
      expect(label.div!.style.visibility).toBe('hidden');
      expect(label.div!.style.left).toBe('12px');
      expect(label.div!.style.top).toBe('24px');
      expect(label.div!.style.transform).toBe('rotate(-45deg) scale(1.5, 0.75)');
      expect(label.div!.style.transformOrigin).toBe('8px 16px');
      expect(renderSpy).not.toHaveBeenCalled();
      expect(calculateNumLinesSpy).not.toHaveBeenCalled();
      expect(document.body.appendChild).not.toHaveBeenCalled();
    });

    it('applies transform geometry before synchronous observers read bounds', () => {
      label.width = 200;
      label.height = 50;
      label.div!.getBoundingClientRect = () => ({
        x: Number.parseFloat(label.div!.style.left) || 0,
        y: Number.parseFloat(label.div!.style.top) || 0,
        left: Number.parseFloat(label.div!.style.left) || 0,
        top: Number.parseFloat(label.div!.style.top) || 0,
        right: (Number.parseFloat(label.div!.style.left) || 0) + (Number.parseFloat(label.div!.style.width) || 0),
        bottom: (Number.parseFloat(label.div!.style.top) || 0) + (Number.parseFloat(label.div!.style.height) || 0),
        width: Number.parseFloat(label.div!.style.width) || 0,
        height: Number.parseFloat(label.div!.style.height) || 0,
        toJSON: () => ({}),
      });
      const renderSpy = vi.spyOn(label, 'render');
      let observedFieldValue: [number, number] | undefined;
      let observedBounds;

      label.observeFieldScoped('translation', () => {
        observedFieldValue = label.translation;
        observedBounds = label.boundingRect();
      });
      label.translation = [30, 40];

      expect(observedFieldValue).toEqual([30, 40]);
      expect(observedBounds).toEqual({ x: 30, y: 40, width: 200, height: 50.0001 });
      expect(renderSpy).not.toHaveBeenCalled();
    });

    it('flushes a width render before an observer reads bounds without rendering twice', () => {
      label.text = 'Width-sensitive text';
      label.width = 100;
      label.height = 50;
      label.div!.getBoundingClientRect = () => ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: Number.parseFloat(label.div!.style.width) || 0,
        bottom: Number.parseFloat(label.div!.style.height) || 0,
        width: Number.parseFloat(label.div!.style.width) || 0,
        height: Number.parseFloat(label.div!.style.height) || 0,
        toJSON: () => ({}),
      });
      const renderSpy = vi.spyOn(label, 'render');
      const calculateNumLinesSpy = vi.spyOn(label as any, 'calculateNumLines');
      let observedBounds;

      label.observeFieldScoped('width', () => {
        observedBounds = label.boundingRect();
      });
      label.width = 240;

      expect(label.width).toBe(240);
      expect(observedBounds).toEqual({ x: 0, y: 0, width: 240, height: 50.0001 });
      expect(renderSpy).toHaveBeenCalledTimes(1);
      expect(calculateNumLinesSpy).toHaveBeenCalledTimes(1);
    });

    it('flushes changed text before an observer reads local bounds without rendering twice', () => {
      label.text = 'Old text';
      const renderSpy = vi.spyOn(label, 'render');
      const calculateNumLinesSpy = vi.spyOn(label as any, 'calculateNumLines');
      let observedTextContent: string | null | undefined;
      let observedBounds;

      label.observeFieldScoped('text', () => {
        observedBounds = label.localBoundingRect();
        observedTextContent = label.div!.textContent;
      });
      label.text = 'New synchronously measured text';

      expect(label.text).toBe('New synchronously measured text');
      expect(observedTextContent).toBe('New synchronously measured text');
      expect(observedBounds).toEqual({ x: 0, y: 0, width: 70, height: 46 });
      expect(renderSpy).toHaveBeenCalledTimes(1);
      expect(calculateNumLinesSpy).toHaveBeenCalledTimes(1);
    });

    it('flushes a font render before an observer reads bounds without rendering twice', () => {
      label.text = 'Font-sensitive text';
      label.width = 200;
      label.height = 50;
      label.div!.getBoundingClientRect = () => ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: Number.parseFloat(label.div!.style.width) || 0,
        bottom: Number.parseFloat(label.div!.style.height) || 0,
        width: Number.parseFloat(label.div!.style.width) || 0,
        height: Number.parseFloat(label.div!.style.height) || 0,
        toJSON: () => ({}),
      });
      const nextFont = new WebSGFont();
      nextFont.uri = SystemDefaultRegularFontUri;
      nextFont.size = 48;
      const renderSpy = vi.spyOn(label, 'render');
      const calculateNumLinesSpy = vi.spyOn(label as any, 'calculateNumLines');
      let observedBounds;
      let observedFontStyle = '';

      label.observeFieldScoped('font', () => {
        observedBounds = label.boundingRect();
        observedFontStyle = label.div!.style.font;
      });
      label.font = nextFont;

      expect(label.font).toBe(nextFont);
      expect(observedBounds).toEqual({ x: 0, y: 0, width: 200, height: 50.0001 });
      expect(observedFontStyle).toContain('48px');
      expect(renderSpy).toHaveBeenCalledTimes(1);
      expect(calculateNumLinesSpy).toHaveBeenCalledTimes(1);
    });

    it('flushes a font render when its observer mounts the Label before reading bounds', () => {
      const unmountedLabel = new WebSGLabel();
      const nextFont = new WebSGFont();
      nextFont.uri = SystemDefaultRegularFontUri;
      nextFont.size = 48;
      const renderSpy = vi.spyOn(unmountedLabel, 'render');
      let observedBounds;
      let observedFontStyle = '';

      unmountedLabel.observeFieldScoped('font', () => {
        unmountedLabel.mount();
        observedBounds = unmountedLabel.localBoundingRect();
        observedFontStyle = unmountedLabel.div!.style.font;
      });
      unmountedLabel.font = nextFont;

      expect(unmountedLabel.font).toBe(nextFont);
      expect(observedBounds).toEqual({ x: 0, y: 0, width: 70, height: 46 });
      expect(observedFontStyle).toContain('48px');
      expect(renderSpy).toHaveBeenCalledTimes(1);
    });

    it('fully initializes a Label mounted and measured by a transform observer', () => {
      const unmountedLabel = new WebSGLabel();
      unmountedLabel.text = 'Observer-mounted label';
      unmountedLabel.width = 200;
      unmountedLabel.height = 50;
      unmountedLabel.color = '#123456';
      const renderSpy = vi.spyOn(unmountedLabel, 'render');
      let observedBounds;

      unmountedLabel.observeFieldScoped('translation', () => {
        unmountedLabel.mount();
        unmountedLabel.div!.getBoundingClientRect = () => ({
          x: Number.parseFloat(unmountedLabel.div!.style.left) || 0,
          y: Number.parseFloat(unmountedLabel.div!.style.top) || 0,
          left: Number.parseFloat(unmountedLabel.div!.style.left) || 0,
          top: Number.parseFloat(unmountedLabel.div!.style.top) || 0,
          right: 230,
          bottom: 90,
          width: Number.parseFloat(unmountedLabel.div!.style.width) || 0,
          height: Number.parseFloat(unmountedLabel.div!.style.height) || 0,
          toJSON: () => ({}),
        });
        observedBounds = unmountedLabel.boundingRect();
      });
      unmountedLabel.translation = [30, 40];

      expect(observedBounds).toEqual({
        x: 30,
        y: 40,
        width: 200,
        height: 50.0001,
      });
      expect(unmountedLabel.div!.textContent).toBe(
        'Observer-mounted label'
      );
      expect(unmountedLabel.div!.style.color).toBe('#123456');
      expect(unmountedLabel.div!.style.display).toBe('flex');
      expect(unmountedLabel.div!.style.font).toContain('34px');
      expect(renderSpy).toHaveBeenCalledTimes(1);
    });

    it('fully reinitializes a Label remounted and measured by a paint observer', () => {
      label.text = 'Observer-remounted label';
      label.width = 180;
      label.height = 44;
      label.translation = [15, 25];
      label.render();
      const renderSpy = vi.spyOn(label, 'render');
      let observedBounds;

      label.observeFieldScoped('color', () => {
        label.unmount();
        label.mount();
        label.div!.getBoundingClientRect = () => ({
          x: Number.parseFloat(label.div!.style.left) || 0,
          y: Number.parseFloat(label.div!.style.top) || 0,
          left: Number.parseFloat(label.div!.style.left) || 0,
          top: Number.parseFloat(label.div!.style.top) || 0,
          right: 195,
          bottom: 69,
          width: Number.parseFloat(label.div!.style.width) || 0,
          height: Number.parseFloat(label.div!.style.height) || 0,
          toJSON: () => ({}),
        });
        observedBounds = label.boundingRect();
      });
      label.color = '#abcdef';

      expect(observedBounds).toEqual({
        x: 15,
        y: 25,
        width: 180,
        height: 44.0001,
      });
      expect(label.div!.textContent).toBe('Observer-remounted label');
      expect(label.div!.style.color).toBe('#abcdef');
      expect(label.div!.style.display).toBe('flex');
      expect(label.div!.style.font).toContain('34px');
      expect(renderSpy).toHaveBeenCalledTimes(1);
    });

    it('notifies paint observers before applying the corresponding CSS value', () => {
      label.render();
      const observations: string[] = [];

      label.observeFieldScoped('color', () => {
        observations.push(`${label.color}:${label.div!.style.color}`);
      });
      label.color = '#00ff00';

      expect(observations).toEqual(['#00ff00:#ffffff']);
      expect(label.div!.style.color).toBe('#00ff00');
    });

    it('preserves one full render at the outer boundary of batch updates', () => {
      label.render();
      const renderSpy = vi.spyOn(label, 'render');

      label.update({
        color: '#112233',
        translation: [14, 28],
      });

      expect(renderSpy).toHaveBeenCalledTimes(1);
      expect(label.div!.style.color).toBe('#112233');
      expect(label.div!.style.left).toBe('14px');
      expect(label.div!.style.top).toBe('28px');
    });

    it('keeps Label subtypes on their existing full-render path', () => {
      class OperationalLabel extends WebSGLabel {
        renderCount = 0;

        override render(): void {
          this.renderCount++;
          super.render();
        }
      }

      const operationalLabel = new OperationalLabel();
      operationalLabel.mount();
      operationalLabel.color = '#123456';

      expect(operationalLabel.renderCount).toBe(1);
      expect(operationalLabel.div!.style.color).toBe('#123456');
    });

    it('still performs the full text layout path for text fields', () => {
      const renderSpy = vi.spyOn(label, 'render');
      const calculateNumLinesSpy = vi.spyOn(label as any, 'calculateNumLines');

      label.text = 'Text layout remains synchronous';

      expect(renderSpy).toHaveBeenCalledTimes(1);
      expect(calculateNumLinesSpy).toHaveBeenCalledTimes(1);
      expect(label.div!.textContent).toBe('Text layout remains synchronous');
    });

    it('should render text content', () => {
      label.text = 'Hello, World!';
      label.render();
      expect(label.div!.textContent).toBe('Hello, World!');
    });

    it('should apply styles correctly', () => {
      label.text = 'Styled Text';
      label.color = '#ff0000';
      label.width = 200;
      label.height = 50;
      label.horizAlign = SGHorizontalAlignment.Left;
      label.vertAlign = SGVerticalAlignment.Center;
      label.wrap = true;
      label.render();

      const style = label.div!.style;
      expect(style.color).toBe('#ff0000');
      expect(style.width).toBe('200px');
      expect(style.height).toBe('50px');
      expect(style.flexDirection).toBe('column');
      expect(style.alignItems).toBe(SGFHorizontalAlignment.Left);
      expect(style.justifyContent).toBe(SGFVerticalAlignment.Center);
      const [line] = vi.mocked(label.div!.replaceChildren).mock.lastCall as HTMLElement[];
      expect(line.textContent).toBe('Styled Text');
      expect(line.style.cssText).toContain('white-space:pre');
    });

    it('should apply leading ellipsis', () => {
      label.text = 'This is a long text that needs ellipsis';
      label.width = 50;
      label.leadingEllipsis = true;
      label.render();
      expect(label.div!.textContent?.startsWith('\u2026')).toBe(true);
    });

    it('should apply truncate on delimiter', () => {
      label.text = 'word1,word2,word3,word4';
      label.width = 50;
      label.truncateOnDelimiter = ',';
      label.render();
      expect(label.div!.textContent).toBe('word1');
    });

    it('should keep line-count and single-line ellipsis measurements in design pixels when DPI is scaled', () => {
      (globalThis as any).SetGlobalAA({ __hs_dpi_scale: 2 });
      _resetCachedDpiScale();
      label.text = 'DPI scaled text';
      label.width = 200;
      label.render();

      expect(label.div!.style.width).toBe('400px');
      expect(label.div!.style.font).toContain('68px');
      expect(label.div!.style.letterSpacing).toBe('5.03px');

      const measurementDivs = vi.mocked(document.body.appendChild).mock.calls.map(([element]) => element as HTMLDivElement);
      expect(measurementDivs).toContainEqual(expect.objectContaining({
        style: expect.objectContaining({
          width: '200px',
          letterSpacing: '2.52px',
        }),
      }));
      expect(measurementDivs.some((element) => element.style.width === '200px' && element.style.font.includes('34px'))).toBe(true);
      expect(measurementDivs.some((element) => element.style.width === 'auto' && element.style.font.includes('34px') && element.style.letterSpacing === '2.52px')).toBe(true);
      expect(measurementDivs.some((element) => element.style.font.includes('68px') || element.style.letterSpacing === '5.03px')).toBe(false);
    });

    it('should keep multiline ellipsis measurements in design pixels when DPI is scaled', () => {
      (globalThis as any).SetGlobalAA({ __hs_dpi_scale: 2 });
      _resetCachedDpiScale();
      label.text = 'DPI scaled wrapped text';
      label.width = 200;
      label.height = 50;
      label.wrap = true;
      label.render();

      expect(label.div!.style.width).toBe('400px');
      expect(label.div!.style.height).toBe('100px');
      expect(label.div!.style.fontSize).toBe('68px');
      expect(label.div!.style.rowGap).toBe('24px');
      const rows = vi.mocked(label.div!.replaceChildren).mock.lastCall as HTMLElement[];
      // The 34 px system font has a 36 px design line height. Only one
      // complete line fits in the 50 px field at either display density.
      expect(rows).toHaveLength(1);
      expect(rows[0].style.lineHeight).toBe('72px');
      expect(rows[0].textContent).toMatch(/…$/);
      expect(label.isTextEllipsized).toBe(true);
      label.wrap = false;
      expect(label.div!.style.flexDirection).toBe('row');
      expect(label.div!.style.rowGap).toBe('');
    });
  });

  describe('Font Property Changes', () => {
    it('should trigger re-render when font.uri is changed directly', () => {
      label.text = 'Test Text';
      label.render();
      const initialFontString = label.div!.style.font;

      // Create a new font and assign it to ensure callback is set
      const newFont = new WebSGFont();
      newFont.uri = SystemDefaultRegularFontUri; // Set URI so getResolvableFont doesn't create a new font
      label.font = newFont;

      const renderSpy = vi.spyOn(label, 'render').mockImplementation(() => {
        // Call the original render to maintain behavior
        WebSGLabel.prototype.render.call(label);
      });

      // Now modify the font property - this should trigger the callback which calls render
      newFont.uri = 'pkg:/fonts/custom-font.ttf';

      // Verify render was called by the callback
      expect(renderSpy).toHaveBeenCalled();

      // Verify the font was updated by the callback's render call
      // The spy already called render, so we can check the div's font string directly
      expect(label.div!.style.font).not.toBe(initialFontString);

      renderSpy.mockRestore();
    });

    it('should trigger re-render when font.size is changed directly', () => {
      label.text = 'Test Text';
      label.render();
      const initialFontString = label.div!.style.font;

      // Create a new font and assign it to ensure callback is set
      const newFont = new WebSGFont();
      newFont.uri = SystemDefaultRegularFontUri; // Set a valid URI before assigning to label
      label.font = newFont;

      const renderSpy = vi.spyOn(label, 'render').mockImplementation(() => {
        // Call the original render to maintain behavior
        WebSGLabel.prototype.render.call(label);
      });

      // Now modify the font property - this should trigger the callback which calls render
      newFont.size = 48;

      // Verify render was called by the callback
      expect(renderSpy).toHaveBeenCalled();

      // Verify the font size was updated by the callback's render call
      // The spy already called render, so we can check the div's font string directly
      const newFontString = label.div!.style.font;
      expect(newFontString).toContain('48px');
      expect(newFontString).not.toBe(initialFontString);

      renderSpy.mockRestore();
    });

    it('should trigger re-render when both font.uri and font.size are changed', () => {
      label.text = 'Test Text';
      label.render();

      // Create a new font and assign it to ensure callback is set
      const newFont = new WebSGFont();
      newFont.uri = SystemDefaultRegularFontUri; // Set a valid URI before assigning to label
      label.font = newFont;

      const renderSpy = vi.spyOn(label, 'render').mockImplementation(() => {
        // Call the original render to maintain behavior
        WebSGLabel.prototype.render.call(label);
      });

      // Change both properties
      newFont.uri = 'pkg:/fonts/custom-font.ttf';
      newFont.size = 50;

      // Verify render was called twice (once for each property change)
      expect(renderSpy).toHaveBeenCalledTimes(2);

      renderSpy.mockRestore();
    });

    it('should work the same way as reassigning the entire font object', () => {
      label.text = 'Test Text';
      label.render();

      // Method 1: Direct property modification (should trigger re-render)
      const font1 = new WebSGFont();
      font1.uri = SystemDefaultRegularFontUri; // Set a valid URI before assigning to label
      label.font = font1;

      const renderSpy1 = vi.spyOn(label, 'render').mockImplementation(() => {
        // Call the original render to maintain behavior
        WebSGLabel.prototype.render.call(label);
      });

      font1.uri = 'pkg:/fonts/font1.ttf';
      font1.size = 40;

      const directModificationRenderCount = renderSpy1.mock.calls.length;
      renderSpy1.mockRestore();

      // Reset
      const resetFont = new WebSGFont();
      resetFont.uri = SystemDefaultRegularFontUri; // Set a valid URI before assigning to label
      label.font = resetFont;
      resetFont.size = 34;
      label.render();

      // Method 2: Reassigning font object (should trigger re-render)
      const font2 = new WebSGFont();
      font2.uri = SystemDefaultRegularFontUri; // Set a valid URI before assigning to label
      label.font = font2;

      const renderSpy2 = vi.spyOn(label, 'render').mockImplementation(() => {
        // Call the original render to maintain behavior
        WebSGLabel.prototype.render.call(label);
      });

      font2.uri = 'pkg:/fonts/font1.ttf';
      font2.size = 40;
      label.font = font2; // This line triggers re-render

      const reassignmentRenderCount = renderSpy2.mock.calls.length;
      renderSpy2.mockRestore();

      // Both methods should trigger re-renders (direct modification triggers on each property change)
      expect(directModificationRenderCount).toBeGreaterThan(0);
      expect(reassignmentRenderCount).toBeGreaterThan(0);
    });

    it('should support multiple labels sharing the same font instance', () => {
      // Create a shared font instance (simulating FontManager caching)
      const sharedFont = new WebSGFont();
      sharedFont.uri = SystemDefaultRegularFontUri;
      sharedFont.size = 24;

      // Create two labels using the same font
      const label1 = new WebSGLabel();
      const label2 = new WebSGLabel();

      label1.text = 'Label 1';
      label2.text = 'Label 2';
      label1.render();
      label2.render();

      const renderSpy1 = vi.spyOn(label1, 'render').mockImplementation(() => {
        WebSGLabel.prototype.render.call(label1);
      });
      const renderSpy2 = vi.spyOn(label2, 'render').mockImplementation(() => {
        WebSGLabel.prototype.render.call(label2);
      });

      // Assign the same font to both labels
      label1.font = sharedFont;
      label2.font = sharedFont;

      // Clear spies from the font assignment
      renderSpy1.mockClear();
      renderSpy2.mockClear();

      // Modify the shared font - both labels should receive callbacks
      sharedFont.size = 30;

      // Both labels should have been notified
      expect(renderSpy1).toHaveBeenCalled();
      expect(renderSpy2).toHaveBeenCalled();

      renderSpy1.mockRestore();
      renderSpy2.mockRestore();
    });

    it('should not clear callbacks from other labels when one label reassigns its font', () => {
      // Create a shared font instance
      const sharedFont = new WebSGFont();
      sharedFont.uri = SystemDefaultRegularFontUri;
      sharedFont.size = 24;

      const label1 = new WebSGLabel();
      const label2 = new WebSGLabel();

      label1.text = 'Label 1';
      label2.text = 'Label 2';
      label1.render();
      label2.render();

      // Both labels use the shared font
      label1.font = sharedFont;
      label2.font = sharedFont;

      const renderSpy1 = vi.spyOn(label1, 'render').mockImplementation(() => {
        WebSGLabel.prototype.render.call(label1);
      });
      const renderSpy2 = vi.spyOn(label2, 'render').mockImplementation(() => {
        WebSGLabel.prototype.render.call(label2);
      });

      // Label1 reassigns its font to a new font
      const newFont = new WebSGFont();
      newFont.uri = SystemDefaultRegularFontUri;
      newFont.size = 20;
      label1.font = newFont;

      // Clear spies from the font assignment
      renderSpy1.mockClear();
      renderSpy2.mockClear();

      // Modify the shared font - label2 should still receive callbacks
      sharedFont.size = 28;

      // Label2 should still be notified (its callback wasn't cleared)
      expect(renderSpy2).toHaveBeenCalled();
      // Label1 should not be notified (it's using a different font now)
      expect(renderSpy1).not.toHaveBeenCalled();

      renderSpy1.mockRestore();
      renderSpy2.mockRestore();
    });

    it('should not trigger mount during construction when font properties are set', () => {
      const mountSpy = vi.spyOn(WebSGLabel.prototype, 'mount');

      // Create a label - constructor sets font.size = 34
      const newLabel = new WebSGLabel();

      // mount should not have been called during construction
      expect(mountSpy).not.toHaveBeenCalled();

      // Verify that div doesn't exist yet
      expect(newLabel.div).toBeUndefined();

      mountSpy.mockRestore();
    });

    it('should not trigger render when font properties change before div exists', () => {
      const label = new WebSGLabel();
      const renderSpy = vi.spyOn(label, 'render');
      const mountSpy = vi.spyOn(label, 'mount');

      // Verify div doesn't exist yet
      expect(label.div).toBeUndefined();

      // Modify font property before render/mount
      if (label.font instanceof WebSGFont) {
        label.font.size = 40;
      }

      // render should not have been called (because div doesn't exist)
      expect(renderSpy).not.toHaveBeenCalled();
      // mount should not have been called
      expect(mountSpy).not.toHaveBeenCalled();

      renderSpy.mockRestore();
      mountSpy.mockRestore();
    });

    it('should trigger re-render when modifying a cached font from FontManager', () => {
      // Simulate FontManager behavior: create font directly (simulating CreateObject)
      const cachedFont = new WebSGFont();
      cachedFont.uri = 'pkg:/assets/fonts/Poppins-Italic.ttf';
      cachedFont.size = 24;

      // Assign cached font to label
      label.font = cachedFont;
      label.text = 'Test Text';
      label.render();

      const renderSpy = vi.spyOn(label, 'render').mockImplementation(() => {
        // Call the original render to maintain behavior
        WebSGLabel.prototype.render.call(label);
      });

      // Now modify the cached font's properties (as the rig does)
      cachedFont.uri = 'pkg:/assets/fonts/Roboto-Medium.ttf';

      // Verify render was called by the callback
      expect(renderSpy).toHaveBeenCalled();

      renderSpy.mockRestore();
    });
  });

  describe('resolveFont behavior', () => {
    it('should maintain callback chain when resolveFont replaces font with empty URI', () => {
      // Create a font with empty URI (triggers font replacement in resolveFont)
      const fontWithEmptyUri = new WebSGFont();
      fontWithEmptyUri.uri = '';
      fontWithEmptyUri.size = 24;

      // Assign to label - this registers the callback
      label.font = fontWithEmptyUri;
      label.text = 'Test Text';

      // Render - this calls resolveFont() which replaces the font with a default system font
      label.render();

      const renderSpy = vi.spyOn(label, 'render').mockImplementation(() => {
        WebSGLabel.prototype.render.call(label);
      });

      // Now modify the resolved font's properties directly
      const currentFont = label.font;
      if (currentFont && typeof currentFont !== 'string' && 'uri' in currentFont) {
        (currentFont as any).uri = 'pkg:/assets/fonts/Roboto-Medium.ttf';
        (currentFont as any).size = 48;
      }

      // Verify render was called - proves callback chain was maintained
      expect(renderSpy).toHaveBeenCalled();

      renderSpy.mockRestore();
    });

    it('should not re-register callback when resolveFont returns same font object', () => {
      // Create a font with valid URI (resolveFont will return the same object)
      const fontWithValidUri = new WebSGFont();
      fontWithValidUri.uri = 'pkg:/assets/fonts/Poppins-Italic.ttf';
      fontWithValidUri.size = 24;

      label.font = fontWithValidUri;
      label.text = 'Test Text';
      label.render();

      // Spy on addOnChangeCallback to verify it's not called again
      const addCallbackSpy = vi.spyOn(fontWithValidUri, 'addOnChangeCallback');

      // Render again - resolveFont should return same font, no new callback
      label.render();

      // Callback should not be added again since font didn't change
      expect(addCallbackSpy).not.toHaveBeenCalled();

      addCallbackSpy.mockRestore();
    });

    it('should remove old callback when resolveFont replaces font object', () => {
      // Create initial font with empty URI
      const initialFont = new WebSGFont();
      initialFont.uri = '';
      initialFont.size = 24;

      label.font = initialFont;
      label.text = 'Test Text';
      label.render(); // This will replace the font via resolveFont

      // Get the resolved font
      const resolvedFont = label.font as WebSGFont;

      // Verify it's a different object
      expect(resolvedFont).not.toBe(initialFont);

      // Modify the OLD font - should NOT trigger render (callback was removed)
      const renderSpy = vi.spyOn(label, 'render');

      initialFont.uri = 'pkg:/assets/fonts/Test.ttf';
      initialFont.size = 50;

      // Render should NOT have been called for old font
      expect(renderSpy).not.toHaveBeenCalled();

      renderSpy.mockRestore();
    });

    it('should handle multiple font replacements correctly', () => {
      // First font with empty URI
      const font1 = new WebSGFont();
      font1.uri = '';
      font1.size = 20;

      label.font = font1;
      label.text = 'Test';
      label.render(); // Replaces font1

      const resolved1 = label.font as WebSGFont;

      // Second font with empty URI
      const font2 = new WebSGFont();
      font2.uri = '';
      font2.size = 30;

      label.font = font2;
      label.render(); // Replaces font2

      const resolved2 = label.font as WebSGFont;

      // All fonts should be different objects
      expect(resolved1).not.toBe(font1);
      expect(resolved2).not.toBe(font2);
      expect(resolved2).not.toBe(resolved1);

      // Only the latest resolved font should trigger render
      const renderSpy = vi.spyOn(label, 'render').mockImplementation(() => {
        WebSGLabel.prototype.render.call(label);
      });

      // Modify the latest resolved font - should trigger render
      resolved2.uri = 'pkg:/assets/fonts/Final.ttf';
      expect(renderSpy).toHaveBeenCalledTimes(1);

      renderSpy.mockClear();

      // Modify old fonts - should NOT trigger render
      font1.uri = 'pkg:/assets/fonts/Old1.ttf';
      font2.uri = 'pkg:/assets/fonts/Old2.ttf';
      resolved1.uri = 'pkg:/assets/fonts/OldResolved.ttf';

      expect(renderSpy).not.toHaveBeenCalled();

      renderSpy.mockRestore();
    });

    it('should work correctly when font changes from invalid to valid URI', () => {
      // Start with empty URI font
      const font = new WebSGFont();
      font.uri = '';
      font.size = 24;

      label.font = font;
      label.text = 'Test';
      label.render(); // Replaces font

      // Now update the label's font to one with valid URI
      const validFont = new WebSGFont();
      validFont.uri = 'pkg:/assets/fonts/Valid.ttf';
      validFont.size = 30;

      label.font = validFont;
      label.render(); // Should keep validFont since it has valid URI

      expect(label.font).toBe(validFont);

      // Modifying validFont should trigger render
      const renderSpy = vi.spyOn(label, 'render').mockImplementation(() => {
        WebSGLabel.prototype.render.call(label);
      });

      validFont.size = 40;

      expect(renderSpy).toHaveBeenCalled();

      renderSpy.mockRestore();
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty text', () => {
      label.text = '';
      label.render();
      expect(label.div!.textContent).toBe('');
    });

    it('should handle very long text without truncation', () => {
      label.text = 'a'.repeat(1000);
      label.width = 2000; // Set width large enough to avoid truncation
      label.render();
      expect(label.div!.textContent).toBe('a'.repeat(1000));
    });

    it('should handle very long text with truncation', () => {
      label.text = 'a'.repeat(1000);
      label.width = 50; // Set width small enough to cause truncation
      label.leadingEllipsis = true;
      label.render();
      expect(label.div!.textContent).toContain('\u2026');
    });

    it('should handle text with special characters', () => {
      label.text = 'Hello, World! @#$%^&*()';
      label.render();
      expect(label.div!.textContent).toBe('Hello, World! @#$%^&*()');
    });

    it('should handle text with newlines', () => {
      label.text = 'Line 1\nLine 2\nLine 3';
      label.render();
      expect(label.div!.textContent).toBe('Line 1\nLine 2\nLine 3');
    });

    it('should handle text with HTML tags', () => {
      label.text = '<div>Hello, World!</div>';
      label.render();
      expect(label.div!.textContent).toBe('<div>Hello, World!</div>');
    });

    it('should handle text with leading and trailing spaces', () => {
      label.text = '   Hello, World!   ';
      label.render();
      expect(label.div!.textContent).toBe('   Hello, World!   ');
    });
  });
});
