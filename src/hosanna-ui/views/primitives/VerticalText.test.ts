import { beforeAll, describe, expect, it } from 'vitest';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '../../lib/test-utils';
import { InstancePool } from '../../lib/InstancePool';
import { ViewState, ViewStruct } from '../lib/view-api';
import {
  layoutVerticalText,
  segmentVerticalTextGraphemes,
  VerticalTextColumnFlow,
  VerticalTextView,
} from './VerticalText';

class TestableVerticalTextView extends VerticalTextView {
  getChildViewsForTest(): ViewStruct<ViewState>[] {
    return this.getViews();
  }
}

describe('segmentVerticalTextGraphemes', () => {
  it('keeps surrogate pairs and combining marks intact', () => {
    expect(segmentVerticalTextGraphemes('A😀e\u0301は\u3099')).toEqual(['A', '😀', 'e\u0301', 'は\u3099']);
  });

  it('keeps ZWJ emoji, skin tones, keycaps, and flags intact', () => {
    expect(segmentVerticalTextGraphemes('👩🏽‍💻1️⃣🇯🇵🇬🇧')).toEqual(['👩🏽‍💻', '1️⃣', '🇯🇵', '🇬🇧']);
  });

  it('keeps Arabic combining marks and Hangul Jamo composition intact', () => {
    expect(segmentVerticalTextGraphemes('نَ한')).toEqual(['نَ', '한']);
  });

  it('keeps every supported grapheme-extension range boundary attached', () => {
    const extensionCodePoints = [
      0x0300, 0x036f,
      0x0610, 0x061a,
      0x064b, 0x065f,
      0x0670,
      0x06d6, 0x06ed,
      0x1ab0, 0x1aff,
      0x1dc0, 0x1dff,
      0x20d0, 0x20ff,
      0x3099, 0x309a,
      0xfe00, 0xfe0f,
      0xfe20, 0xfe2f,
      0x1f3fb, 0x1f3ff,
      0xe0020, 0xe007f,
      0xe0100, 0xe01ef,
    ];

    for (const codePoint of extensionCodePoints) {
      const grapheme = `A${String.fromCodePoint(codePoint)}`;
      expect(segmentVerticalTextGraphemes(grapheme)).toEqual([grapheme]);
    }
  });

  it('treats CRLF as one hard column break', () => {
    expect(segmentVerticalTextGraphemes('A\r\nB')).toEqual(['A', '\r\n', 'B']);
  });
});

describe('layoutVerticalText', () => {
  it('flows top-to-bottom into right-to-left columns by default', () => {
    const layout = layoutVerticalText({
      text: 'ABCDE',
      cellSize: [10, 20],
      glyphSpacing: 1,
      columnSpacing: 2,
      maxGlyphsPerColumn: 3,
    });

    expect(layout.columnCount).toBe(2);
    expect(layout.contentWidth).toBe(22);
    expect(layout.contentHeight).toBe(62);
    expect(layout.glyphs.map(({ glyph, x, y }) => ({ glyph, x, y }))).toEqual([
      { glyph: 'A', x: 12, y: 0 },
      { glyph: 'B', x: 12, y: 21 },
      { glyph: 'C', x: 12, y: 42 },
      { glyph: 'D', x: 0, y: 0 },
      { glyph: 'E', x: 0, y: 21 },
    ]);
  });

  it('supports left-to-right columns, hard breaks, and aligned content', () => {
    const layout = layoutVerticalText({
      text: '猫\nCAT',
      cellSize: [20, 20],
      columnSpacing: 4,
      width: 100,
      height: 100,
      columnFlow: VerticalTextColumnFlow.LeftToRight,
      horizontalAlignment: SGHorizontalAlignment.Center,
      verticalAlignment: SGVerticalAlignment.Bottom,
    });

    expect(layout.contentWidth).toBe(44);
    expect(layout.contentHeight).toBe(60);
    expect(layout.glyphs[0]).toMatchObject({ glyph: '猫', column: 0, row: 0, x: 28, y: 40 });
    expect(layout.glyphs[1]).toMatchObject({ glyph: 'C', column: 1, row: 0, x: 52, y: 40 });
  });

  it('derives the row limit from an explicit height', () => {
    const layout = layoutVerticalText({
      text: 'ABCD',
      cellSize: [10, 20],
      glyphSpacing: 5,
      height: 45,
    });

    expect(layout.columnCount).toBe(2);
    expect(layout.glyphs.map((glyph) => glyph.row)).toEqual([0, 1, 0, 1]);
  });

  it('returns a zero content extent for empty text', () => {
    expect(layoutVerticalText({ text: '', cellSize: [10, 20] })).toMatchObject({
      glyphs: [],
      columnCount: 0,
      contentWidth: 0,
      contentHeight: 0,
    });
  });
});

describe('VerticalTextView', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        instancePool: new InstancePool(),
      },
    });
  });

  it('measures from deterministic cell metrics unless an explicit size wins', () => {
    const view = new VerticalTextView();
    view.text = 'ABCD';
    view.cellSize = [10, 20];
    view.maxGlyphsPerColumn = 2;
    view.columnSpacing = 4;
    view.measure();
    expect([view.calculatedWidth, view.calculatedHeight]).toEqual([24, 40]);

    view.width = 120;
    view.height = 80;
    view.measure();
    expect([view.calculatedWidth, view.calculatedHeight]).toEqual([120, 80]);
  });

  it('uses stable positional IDs and forwards font/style/color to Label children', () => {
    const view = new TestableVerticalTextView();
    view.text = '猫A';
    view.cellSize = [32, 40];
    view.fontKey = 'theme.fonts.hero';
    view.fontStyleKey = 'theme.verticalHeroFont';
    view.color = '#123456';

    const first = view.getChildViewsForTest();
    expect(first.map((child) => child.state.id)).toEqual(['verticalTextGlyph_0', 'verticalTextGlyph_1']);
    expect(first[0].state).toMatchObject({
      text: '猫',
      width: 32,
      height: 40,
      fontKey: 'theme.fonts.hero',
      fontStyleKey: 'theme.verticalHeroFont',
      color: '#123456',
      horizontalAlignment: SGHorizontalAlignment.Center,
      verticalAlignment: SGVerticalAlignment.Center,
    });

    view.text = '犬B';
    const second = view.getChildViewsForTest();
    expect(second.map((child) => child.state.id)).toEqual(['verticalTextGlyph_0', 'verticalTextGlyph_1']);
    expect(second.map((child) => child.state)).toMatchObject([{ text: '犬' }, { text: 'B' }]);
  });

  it('announces the original unsegmented text as one accessibility item', () => {
    const view = new VerticalTextView();
    view.text = '猫と本';
    expect(view.getAudioGuideItem().text).toBe('猫と本');
  });
});
