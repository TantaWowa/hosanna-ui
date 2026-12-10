// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { MultiStyleLabelViewStruct, MultiStyleLabel } from '@hs-generated/hosanna-ui/views/primitives/MultiStyleLabel-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { MultiStyleLabelState } from '@hs-generated/hosanna-ui/views/primitives/MultiStyleLabel-generated-struct';
export { MultiStyleLabelViewStruct, MultiStyleLabel };

import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGNMultiStyleLabel } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '../../lib/decorators';
import { MeasurementUtils } from '../../lib/MeasurementUtils';
import { IAudioGuideItem } from '../../hosanna-api';
import { needsRokuRtlTransform, shapeRokuMultiStyleText } from '../../lib/text/RokuRtlTextShaper';
import { LabelView } from './Label';

@view('MultiStyleLabel')
export class MultiStyleLabelView<T extends MultiStyleLabelState = MultiStyleLabelState, R extends ISGNMultiStyleLabel = ISGNMultiStyleLabel> extends LabelView<T, R> {
  @state drawingStyles: Record<string, unknown> = {};
  @state plainText = '';

  @inject('measurementUtils', { eager: true }) private richTextMeasurementUtils!: MeasurementUtils;

  protected override createRenderer(): R {
    return this.reserveRenderer('MultiStyleLabel') as R;
  }

  protected override formatTextForRenderer(text: string): string {
    if (!__ROKU__) {
      return text;
    }
    if (!needsRokuRtlTransform(text)) {
      return text;
    }
    return shapeRokuMultiStyleText(text, this.appConfig?.getReadingDirection?.());
  }

  override render(changes: Partial<T>): void {
    super.render(changes);
  }

  override measure(): void {
    let w = this.width;
    let h = this.height;
    if (w === 0 || h === 0) {
      const size = this.richTextMeasurementUtils.getTextSize({
        text: this.plainText || stripRokuMultiStyleMarkup(this.text),
        fontKey: this.fontKey,
        fontStyleKey: this.fontStyleKey,
        wrap: this.wrap,
        maxLines: this.maxLines,
        numLines: this.numLines,
        size: [w, h],
        lineSpacing: this.lineSpacing,
        monospacedDigits: this.monospacedDigits,
      });
      if (w === 0) w = size.width;
      if (h === 0) h = size.height;
    }
    this.calculatedWidth = w;
    this.calculatedHeight = h;
    this.isLayoutDirty = false;
  }

  override getAudioGuideItem(): IAudioGuideItem {
    return this.configureAudioGuideItem(this.audioGuideItem || this.plainText || stripRokuMultiStyleMarkup(this.text));
  }
}

function stripRokuMultiStyleMarkup(markup: string): string {
  return String(markup || '')
    .replace(/<\/?[A-Za-z][A-Za-z0-9_-]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
