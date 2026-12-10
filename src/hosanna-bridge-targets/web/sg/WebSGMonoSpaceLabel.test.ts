/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach, expect, beforeAll, vi } from 'vitest';
import { WebSGMonoSpaceLabel } from './WebSGMonoSpaceLabel';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { addWebGlobals } from './sg-global-functions-web';
import { WebSGFont } from './WebSGFont';

describe('WebSGMonoSpaceLabel', () => {
  let label: WebSGMonoSpaceLabel;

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
    label = new WebSGMonoSpaceLabel();
    label.mount();
  });

  it('should report MonoSpaceLabel subtype', () => {
    expect((label as any)._subType).toBe('MonoSpaceLabel');
  });

  it('should register with CreateObject as monospacelabel', () => {
    const node = (globalThis as any).CreateObject('roSGNode', 'MonoSpaceLabel');
    expect(node).toBeInstanceOf(WebSGMonoSpaceLabel);
  });

  it('should apply monospace font stack on render', () => {
    label.text = 'ABC  123';
    label.width = 200;
    label.render();
    const fam = label.div!.style.fontFamily;
    expect(fam).toContain('monospace');
    expect(fam).toContain('ui-monospace');
  });

  it('should prepend quoted normalized font uri in family stack when font has uri', () => {
    const f = new WebSGFont();
    f.size = 20;
    f.uri = 'pkg:/fonts/test.ttf';
    label.font = f;
    label.text = 'x';
    label.render();
    expect(label.div!.style.fontFamily).toContain("'fonts/test.ttf'");
  });

  it('should ellipsize long single-line text like WebSGLabel', () => {
    label.wrap = false;
    label.width = 50;
    label.text = 'The quick brown fox jumps over the lazy dog';
    label.render();
    expect(label.isTextEllipsized).toBe(true);
    expect(label.div!.textContent).toContain('\u2026');
  });
});
