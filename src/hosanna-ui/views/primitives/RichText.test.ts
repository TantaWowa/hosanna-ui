import { describe, expect, it, beforeEach, vi } from 'vitest';
import { prepareUITestEnv } from '../../lib/test-utils';
import { RichText, richTextBlockToPlainText, toRokuMultiStyleLabelPayload } from './RichText';
import { parseMultiStyleFragments } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGMultiStyleLabel';

describe('Roku MultiStyleLabel conversion', () => {
  it('escapes user text while wrapping styled runs in style tags', () => {
    const block = {
      kind: 'paragraph' as const,
      runs: [
        { text: 'Hello ', style: 'body' as const },
        { text: 'Roku', style: 'bold' as const },
        { text: ' and ', style: 'body' as const },
        { text: 'native', style: 'italic' as const },
        { text: ' <labels>', style: 'body' as const },
      ],
    };

    const payload = toRokuMultiStyleLabelPayload(block, {
      default: { fontUri: 'pkg:/fonts/body.ttf', fontSize: 15, color: '#111111ff' },
      body: { fontUri: 'pkg:/fonts/body.ttf', fontSize: 15, color: '#111111ff' },
      bold: { fontUri: 'pkg:/fonts/body-bold.ttf', fontSize: 15, color: '#111111ff' },
      italic: { fontUri: 'pkg:/fonts/body-italic.ttf', fontSize: 15, color: '#111111ff' },
      boldItalic: { fontUri: 'pkg:/fonts/body-bold-italic.ttf', fontSize: 15, color: '#111111ff' },
      code: { fontUri: 'pkg:/fonts/mono.ttf', fontSize: 13, color: '#222222ff' },
    });

    expect(payload.text).toBe('Hello <bold>Roku</bold> and <italic>native</italic> &lt;labels&gt;');
    expect(payload.drawingStyles.bold).toMatchObject({ fontUri: 'pkg:/fonts/body-bold.ttf' });
    expect(payload.drawingStyles.default).toMatchObject({ fontUri: 'pkg:/fonts/body.ttf' });
  });
});

describe('Web MultiStyleLabel fragment parsing', () => {
  it('treats generated style tags as styles and escaped user markup as text', () => {
    expect(parseMultiStyleFragments('A <bold>B</bold> &lt;tag&gt;', { default: {}, bold: {} })).toEqual([
      { text: 'A ', style: 'default' },
      { text: 'B', style: 'bold' },
      { text: ' &lt;tag&gt;', style: 'default' },
    ]);
  });
});

describe('RichText component API', () => {
  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {},
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'instancePool') {
            return {
              get: (_name: string, ctor: new () => unknown) => new ctor(),
              release: vi.fn(),
              getClassDefaults: vi.fn(() => ({})),
            };
          }
          return undefined;
        }),
      },
    });
  });

  it('creates one RichText view struct for a parsed text block', () => {
    const blocks = [{
      kind: 'paragraph' as const,
      runs: [
        { text: 'Paragraph with ', style: 'body' as const },
        { text: 'bold', style: 'bold' as const },
        { text: ' text.', style: 'body' as const },
      ],
    }];
    const view = RichText({ blocks, width: 320, baseFontKey: 'pkg:/fonts/body.ttf, 15' });

    expect(view.__viewClassName).toBe('RichTextView');
    expect(view.state.blocks).toEqual(blocks);
    expect(view.state.width).toBe(320);
    expect(view.state.baseFontKey).toBe('pkg:/fonts/body.ttf, 15');
  });
});
