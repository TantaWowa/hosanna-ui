import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  needsRokuRtlTransform,
  shapeArabicCursive,
  shapeRokuMultiStyleText,
  shapeRokuRtlText,
  shapeRokuWrappedRtlText,
} from './RokuRtlTextShaper';
import { ReadingDirection } from '../locale';
import { LabelView } from '../../views/primitives/Label';
import { SimpleLabelView } from '../../views/primitives/SimpleLabel';
import { MultiStyleLabelView } from '../../views/primitives/MultiStyleLabel';
import { applyDataMap } from '../FragmentUtils';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

describe('RokuRtlTextShaper', () => {
  afterEach(() => {
    (globalThis as Record<string, unknown>).__ROKU__ = false;
    vi.restoreAllMocks();
  });

  it('fast-paths pure Latin and ASCII text unchanged', () => {
    expect(needsRokuRtlTransform('Demo+ 2026: Welcome!')).toBe(false);
    expect(shapeRokuRtlText('Demo+ 2026: Welcome!', ReadingDirection.LeftToRight)).toBe('Demo+ 2026: Welcome!');
    expect(shapeRokuRtlText('Inicio — Español 12:30', ReadingDirection.LeftToRight)).toBe('Inicio — Español 12:30');
    expect(shapeRokuRtlText('')).toBe('');
  });

  it('strips invisible BiDi control characters so Roku never draws tofu boxes', () => {
    const raw = '\u200F\u202Bمرحبا\u202C\u200E\uFEFF';
    const shaped = shapeRokuRtlText(raw, ReadingDirection.RightToLeft);
    expect(shaped).not.toMatch(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/);
    expect(shaped).toBe(shapeRokuRtlText('مرحبا', ReadingDirection.RightToLeft));
  });

  it('shapes Arabic cursive letters into Presentation Forms-B while keeping isolated letters at base Unicode', () => {
    // مرحبا = م (init FEE3) + ر (final FEAE, right-joining) + ح (init FEA3) + ب (med FE92) + ا (final FE8E)
    const logicalShaped = shapeArabicCursive('مرحبا');
    expect(logicalShaped).toBe('\uFEE3\uFEAE\uFEA3\uFE92\uFE8E');

    // Isolated letters stay at base Unicode (compatible with Tajawal cmap, zero tofu)
    expect(shapeArabicCursive('ا')).toBe('\u0627');
    expect(shapeArabicCursive('أب')).toBe('\u0623\u0628'); // Alef-Hamza does not join left, so Beh is isolated base U+0628
  });

  it('applies Lam-Alef ligatures in both isolated and final forms', () => {
    // لا -> isolated U+FEFB
    expect(shapeArabicCursive('لا')).toBe('\uFEFB');
    // بلا -> ب (init FE91) + لا (final FEFC)
    expect(shapeArabicCursive('بلا')).toBe('\uFE91\uFEFC');
    // لأ -> isolated U+FEF7, بلإ -> FE91 + FEFA, بلآ -> FE91 + FEF6
    expect(shapeArabicCursive('لأ')).toBe('\uFEF7');
    expect(shapeArabicCursive('بلإ')).toBe('\uFE91\uFEFA');
    expect(shapeArabicCursive('بلآ')).toBe('\uFE91\uFEF6');
  });

  it('preserves joining across Arabic diacritics and keeps marks attached to their base after RTL reversal', () => {
    // بَ + ا -> ب (init FE91) + fatha (064E) + ا (final FE8E)
    const shaped = shapeArabicCursive('\u0628\u064E\u0627');
    expect(shaped).toBe('\uFE91\u064E\uFE8E');
    // Visual RTL reversal keeps fatha attached after its base FE91
    const visual = shapeRokuRtlText('\u0628\u064E\u0627', ReadingDirection.RightToLeft);
    expect(visual).toBe('\uFE8E\uFE91\u064E');
  });

  it('reorders pure Arabic, pure Hebrew, and mixed BiDi with Latin/digits visually', () => {
    // Pure Arabic visual RTL
    expect(shapeRokuRtlText('مرحبا', ReadingDirection.RightToLeft)).toBe('\uFE8E\uFE92\uFEA3\uFEAE\uFEE3');

    // Pure Hebrew visual RTL
    expect(shapeRokuRtlText('שלום', ReadingDirection.RightToLeft)).toBe('םולש');

    // Mixed Arabic + Latin brand + digits in RTL paragraph:
    // "Demo+ 2026" is one contiguous LTR run to the left of the RTL Arabic word.
    expect(shapeRokuRtlText('مرحبا Demo+ 2026', ReadingDirection.RightToLeft)).toBe(
      'Demo+ 2026 \uFE8E\uFE92\uFEA3\uFEAE\uFEE3',
    );

    // Mixed Hebrew + Latin brand + time in RTL paragraph
    expect(shapeRokuRtlText('שלום Demo+ 12:30', ReadingDirection.RightToLeft)).toBe(
      'Demo+ 12:30 םולש',
    );

    // Embedded Arabic inside LTR paragraph keeps outer LTR order
    expect(shapeRokuRtlText('Demo+ مرحبا 2026', ReadingDirection.LeftToRight)).toBe(
      'Demo+ 2026 \uFE8E\uFE92\uFEA3\uFEAE\uFEE3',
    );
  });

  it('keeps numbers with the preceding Hebrew run in an LTR paragraph', () => {
    expect(shapeRokuRtlText('abc שלום 123 xyz', ReadingDirection.LeftToRight)).toBe('abc 123 םולש xyz');
  });

  it('keeps a style spanning line breaks on each rendered line', () => {
    expect(shapeRokuMultiStyleText('<b>שלום\n\nעולם</b>')).toBe('<b>םולש</b>\n\n<b>םלוע</b>');
  });

  it('mirrors paired brackets in RTL runs', () => {
    expect(shapeRokuRtlText('(שלום)', ReadingDirection.RightToLeft)).toBe('(םולש)');
    expect(shapeRokuRtlText('שלום (2026)', ReadingDirection.RightToLeft)).toBe('(2026) םולש');
  });

  it('wraps multiline RTL paragraphs in logical order before per-line visual reversal', () => {
    // Each char measures 10px; maxWidth = 60px (fits 6 chars per line)
    const wrapped = shapeRokuWrappedRtlText(
      'שלום עולם טוב',
      60,
      line => line.length * 10,
      ReadingDirection.RightToLeft,
    );
    // Logical line 1 = "שלום" (4 chars, "שלום עולם" is 9 chars > 6), line 2 = "עולם", line 3 = "טוב"
    expect(wrapped).toBe('םולש\nםלוע\nבוט');
  });

  it('preserves UTF-16 surrogate pairs (e.g. emoji) without splitting them in RTL runs', () => {
    const visual = shapeRokuRtlText('שלום 😊 עולם', ReadingDirection.RightToLeft);
    expect(visual).toBe('םלוע 😊 םולש');
  });

  it('shapes MultiStyleLabel markup without corrupting style tags, XML entities, or consecutive LTR spans', () => {
    const markup = '<bold>שלום</bold> <accent>Demo+</accent>';
    const visual = shapeRokuMultiStyleText(markup, ReadingDirection.RightToLeft);
    expect(visual).toBe('<accent>Demo+</accent> <bold>םולש</bold>');

    // Consecutive LTR spans in an RTL paragraph stay left-to-right relative to each other
    const consecutiveLtr = '<bold>שלום</bold> <brand>Demo+</brand> <year>2026</year>';
    expect(shapeRokuMultiStyleText(consecutiveLtr, ReadingDirection.RightToLeft)).toBe(
      '<brand>Demo+</brand> <year>2026</year> <bold>םולש</bold>',
    );

    // Unset readingDirection on LTR-leading mixed markup preserves LTR paragraph order
    const ltrLeading = '<brand>Demo+</brand> <heb>שלום</heb>';
    expect(shapeRokuMultiStyleText(ltrLeading)).toBe('<brand>Demo+</brand> <heb>םולש</heb>');
  });

  it('wires LabelView, SimpleLabelView, MultiStyleLabelView, and FragmentUtils only when __ROKU__ is true', () => {
    const prevAppConfig = AppUtils.resolve('appConfig', false);
    const mockAppConfig = {
      getReadingDirection: () => ReadingDirection.RightToLeft,
      get: () => undefined,
    };
    AppUtils.register('appConfig', mockAppConfig);

    try {
      // LabelView: non-Roku leaves text untouched; Roku shapes renderer payload without mutating view.text
      const label = Object.create(LabelView.prototype) as LabelView & {
        state: Record<string, unknown>;
        renderer: { update: ReturnType<typeof vi.fn> };
        appConfig: typeof mockAppConfig;
        _hid: string;
      };
      label.state = { width: 0, wrap: false, text: 'שלום' };
      label._hid = 'lbl-1';
      label.appConfig = mockAppConfig as never;
      label.renderer = { div: {}, update: vi.fn() } as never;

      (globalThis as Record<string, unknown>).__ROKU__ = false;
      label.render({ text: 'שלום' });
      expect(label.renderer.update).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'שלום' }));

      (globalThis as Record<string, unknown>).__ROKU__ = true;
      const stateLike = { text: 'שלום' };
      label.render(stateLike);
      expect(label.renderer.update).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'םולש' }));
      expect(stateLike.text).toBe('שלום'); // must not mutate caller state object
      expect(label.text).toBe('שלום'); // logical text preserved for AudioGuide

      // SimpleLabelView on Roku
      const simple = Object.create(SimpleLabelView.prototype) as SimpleLabelView & {
        state: Record<string, unknown>;
        renderer: { update: ReturnType<typeof vi.fn> };
        appConfig: typeof mockAppConfig;
        _hid: string;
      };
      simple.state = { text: 'שלום' };
      simple._hid = 'slbl-1';
      simple.appConfig = mockAppConfig as never;
      simple.renderer = { div: {}, update: vi.fn() } as never;
      simple.render({ text: 'שלום' });
      expect(simple.renderer.update).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'םולש' }));

      // MultiStyleLabelView on Roku
      const multi = Object.create(MultiStyleLabelView.prototype) as MultiStyleLabelView & {
        state: Record<string, unknown>;
        renderer: { update: ReturnType<typeof vi.fn> };
        appConfig: typeof mockAppConfig;
        _hid: string;
      };
      multi.state = { width: 0, wrap: false, text: '<b1>שלום</b1>' };
      multi._hid = 'mlbl-1';
      multi.appConfig = mockAppConfig as never;
      multi.renderer = { div: {}, update: vi.fn() } as never;
      multi.render({ text: '<b1>שלום</b1>' });
      expect(multi.renderer.update).toHaveBeenLastCalledWith(expect.objectContaining({ text: '<b1>םולש</b1>' }));

      // FragmentUtils applyDataMap on Roku
      const setField = vi.fn();
      const child = { subtype: () => 'Label', setField };
      applyDataMap(
        {
          dataMapViewsById: { title: child as never },
          dataMap: {
            view: {},
            data: { title: { text: 'title' } },
            fn: {},
          },
        } as never,
        { title: 'שלום Demo+' },
      );
      expect(setField).toHaveBeenCalledWith('text', 'Demo+ םולש');
    } finally {
      AppUtils.register('appConfig', prevAppConfig);
    }
  });
});
