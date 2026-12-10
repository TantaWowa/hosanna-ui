# VerticalText

`VerticalText` is an opt-in composed Hosanna control for hero treatments, mastheads, and other short display copy. It renders one ordinary `Label` per grapheme cluster, so existing font resolution, color, style, pooling, accessibility, and platform rendering behavior remain shared with `Label`. Ordinary labels and applications that do not instantiate the control have no additional runtime work.

```ts
import {
  VerticalText,
  VerticalTextColumnFlow,
} from '@hs-src/hosanna-ui/views/primitives/VerticalText';

VerticalText({
  id: 'heroVerticalTitle',
  text: '猫と本',
  width: 160,
  height: 420,
  cellSize: [64, 72],
  glyphSpacing: 4,
  columnSpacing: 12,
  maxGlyphsPerColumn: 5,
  columnFlow: VerticalTextColumnFlow.RightToLeft,
  fontStyleKey: 'theme.hero.verticalTitle',
  color: '#24322c',
});
```

`cellSize`, spacing, and `maxGlyphsPerColumn` are explicit deterministic layout inputs. When `maxGlyphsPerColumn` is zero, a non-zero control height determines how many cells fit; with no height, text stays in one column except at hard line breaks. `horizontalAlignment` and `verticalAlignment` place the complete text block inside an explicit width and height.

The segmenter is shared TypeScript/BrightScript-safe code rather than `Intl.Segmenter`. It keeps surrogate pairs, common combining and variation marks, emoji modifiers, ZWJ emoji sequences, keycaps, paired regional indicators, Arabic/Japanese combining marks, and Hangul composition sequences together. Stable positional child IDs allow the normal BaseView reconciliation and instance pools to reuse labels when text changes.

## Scope and UAX #50 limitation

The control implements vertical flow and column order; it is not a full Unicode UAX #50 shaping engine. It does not rotate individual punctuation or Latin glyphs, synthesize vertical alternates, apply `text-orientation`, or replace the shaping performed by the selected font and platform renderer. Choose a font with suitable vertical glyphs for the target script and use the control for short display text. Long-form Japanese vertical typography, ruby annotations, kinsoku line breaking, and script-specific punctuation substitution remain outside this control's scope.

The audio guide exposes the original text as one item rather than announcing each visual glyph child.
