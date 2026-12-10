/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach, expect, beforeAll, vi } from 'vitest';
import { WebSGSimpleLabel } from './WebSGSimpleLabel';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { addWebGlobals } from './sg-global-functions-web';
import { SGSimpleLabelHorizOrigin, SGSimpleLabelVertOrigin } from '../../common/sg-api';

describe('WebSGSimpleLabel', () => {
  let label: WebSGSimpleLabel;

  beforeAll(() => {
    global.document = {
      cookie: '',
      body: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
      },
      fonts: {
        add: vi.fn(),
      },
    } as unknown as Document;
    (AppUtils.instance as any).__hs_global = {
      __hs_container: {},
    };
    addWebGlobals();
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          getContext: vi.fn().mockReturnValue({
            font: '',
            measureText: vi.fn().mockReturnValue({
              fontBoundingBoxAscent: 34,
              fontBoundingBoxDescent: 9,
            }),
          }),
        };
      }

      const element = {
        tagName,
        style: {} as CSSStyleDeclaration,
        appendChild: vi.fn(),
        remove: vi.fn(),
        setAttribute: vi.fn(),
      };
      Object.defineProperty(element, 'clientHeight', {
        get: () => 46,
      });
      Object.defineProperty(element, 'clientWidth', {
        get: () => 70,
      });
      return element;
    });

    global.FontFace = vi.fn().mockImplementation((family, source, descriptors) => {
      const face = {
        family,
        source,
        descriptors,
        load: vi.fn(),
      };
      face.load.mockResolvedValue(face);
      return face;
    });
    vi.mock('../../../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  beforeEach(() => {
    label = new WebSGSimpleLabel();
    label.mount();
  });

  it('should report SimpleLabel subtype', () => {
    expect((label as any)._subType).toBe('SimpleLabel');
  });

  it('should register with CreateObject as simplelabel', () => {
    const node = (globalThis as any).CreateObject('roSGNode', 'SimpleLabel');
    expect(node).toBeInstanceOf(WebSGSimpleLabel);
  });

  it('should apply horizOrigin and vertOrigin to flex layer', () => {
    label.horizOrigin = SGSimpleLabelHorizOrigin.Right;
    label.vertOrigin = SGSimpleLabelVertOrigin.Bottom;
    label.text = 'x';
    label.render();
    const layer = (label as any)._textLayer as HTMLDivElement;
    expect(layer.style.justifyContent).toBe('flex-end');
    expect(layer.style.alignItems).toBe('flex-end');
  });

  it('should use fontUri and fontSize for CSS font', () => {
    label.fontUri = 'pkg:/fonts/test.ttf';
    label.fontSize = 20;
    label.text = 'Hi';
    label.render();
    const layer = (label as any)._textLayer as HTMLDivElement;
    expect(layer.style.font).toContain('20px');
    expect(layer.style.font).toContain("'fonts/test.ttf'");
  });

  it('should ellipsize when width is constrained', () => {
    label.width = 40;
    label.text = 'The quick brown fox jumps over the lazy dog';
    label.render();
    const layer = (label as any)._textLayer as HTMLDivElement;
    expect(layer.style.textOverflow).toBe('ellipsis');
    expect(layer.style.overflow).toBe('hidden');
  });
});
