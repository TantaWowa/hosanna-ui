/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { WebRoFont } from './WebRoFont';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

// Ensure global document exists for IDE compatibility
if (typeof global.document === 'undefined') {
  global.document = {} as any;
}

describe('WebRoFont', () => {
  const family = 'Arial';
  const size = 16;
  const bold = true;
  const italic = false;
  let font: WebRoFont;

  beforeAll(() => {
    // Ensure global document exists (for IDE compatibility)
    if (typeof global.document === 'undefined') {
      global.document = {} as any;
    }

    // Mock document.createElement for canvas - use Object.defineProperty for better compatibility
    Object.defineProperty(global.document, 'createElement', {
      value: vi.fn().mockImplementation((tagName: string) => {
        if (tagName === 'canvas') {
          return {
            tagName: 'canvas',
            getContext: vi.fn().mockReturnValue({
              font: '',
              measureText: vi.fn().mockReturnValue({
                width: 100, // Mock width for text measurement
              }),
            }),
          };
        }
        return {
          tagName,
          style: {},
          appendChild: vi.fn(),
          remove: vi.fn(),
          setAttribute: vi.fn(),
        };
      }),
      writable: true,
      configurable: true
    });
  });

  beforeEach(() => {
    // Create font instance after mocks are set up
    font = new WebRoFont(family, size, bold, italic);

    // Mock the device property that gets injected
    (font as any).device = {
      // Add any device methods that might be needed
    };
  });

  it('should return correct ascent', () => {
    expect(font.GetAscent()).toBeCloseTo(size * 0.75);
  });

  it('should return correct descent', () => {
    expect(font.GetDescent()).toBeCloseTo(size * 0.25);
  });

  it('should return correct max advance', () => {
    expect(font.GetMaxAdvance()).toBe(size);
  });

  it('should return correct one line height', () => {
    expect(font.GetOneLineHeight()).toBe(size);
  });

  it('should return correct one line width', () => {
    const text = 'Hello, world!';
    const maxWidth = 200;
    const width = font.GetOneLineWidth(text, maxWidth);
    expect(width).toBeLessThanOrEqual(maxWidth);
    expect(width).toBeGreaterThan(0);
  });

  it('should return correct font string', () => {
    const fontString = font.toFontString();
    expect(fontString).toBe(" bold 16px 'Arial'");
  });
});
