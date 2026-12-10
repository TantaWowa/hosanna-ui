// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { SimpleLabelViewStruct, SimpleLabel } from '@hs-generated/hosanna-ui/views/primitives/SimpleLabel-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { SimpleLabelState } from '@hs-generated/hosanna-ui/views/primitives/SimpleLabel-generated-struct';
export { SimpleLabelViewStruct, SimpleLabel };

import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ISGNSimpleLabel, SGSimpleLabelHorizOrigin, SGSimpleLabelVertOrigin, ISGNFont } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IFontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { IDebugErrorFieldMap, DebugErrorFieldOwner } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import { IStyle } from '../lib/AppConfig';
import { MeasurementUtils } from '../../lib/MeasurementUtils';
import { IAudioGuideItem } from '../../hosanna-api';
import { needsRokuRtlTransform, shapeRokuRtlText } from '../../lib/text/RokuRtlTextShaper';

/**
 * SimpleLabelView displays single-line text using the SceneGraph `SimpleLabel` node (`fontUri` / `fontSize`, origin anchors).
 *
 * @remarks
 * - Prefer `fontKey` / `fontStyleKey` (same pattern as {@link LabelView}) or set `fontUri` / `fontSize` directly.
 */
@view('SimpleLabel')
export class SimpleLabelView<T extends SimpleLabelState = SimpleLabelState, R extends ISGNSimpleLabel = ISGNSimpleLabel> extends BaseView<T, R> {
  @state text = '';
  @state color = '#ffffff';
  @state fontUri = '';
  @state fontSize = 0;
  @state horizOrigin = SGSimpleLabelHorizOrigin.Left;
  @state vertOrigin = SGSimpleLabelVertOrigin.Top;
  /** Theme key resolving to a font key string (same as Label). */
  @state fontStyleKey = '';
  /** Font key in `uri,size` form or system font name (same as Label). */
  @state fontKey = '';

  @inject({ eager: true }) private measurementUtils!: MeasurementUtils;
  @inject({ eager: true }) fontManager!: IFontManager;

  private activeFontKey: IStyle = '';
  private activeFont?: ISGNFont;

  canReceiveFocus = false;
  compositeView = false;

  protected override createRenderer(): R {
    return this.reserveRenderer('SimpleLabel') as R;
  }

  override onWillReuse(): void {
    super.onWillReuse();
    this.activeFontKey = '';
    this.activeFont = undefined;
  }

  override render(changes: Partial<T>): void {
    if (changes.fontStyleKey && changes.fontStyleKey !== this.activeFontKey) {
      this.activeFontKey = this.getStyle(changes.fontStyleKey);
      if (typeof this.activeFontKey === 'string') {
        this.activeFont = this.getFontWithKey(this.activeFontKey);
      }
    }
    if (changes.fontKey && changes.fontKey !== this.activeFontKey) {
      this.activeFont = this.getFontWithKey(changes.fontKey);
      this.activeFontKey = changes.fontKey;
    }
    if (this.activeFont) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const c = changes as any;
      c.fontUri = this.activeFont.uri;
      c.fontSize = this.activeFont.size;
    }
    if (__ROKU__) {
      if (typeof changes.text === 'string' && needsRokuRtlTransform(changes.text)) {
        const shaped = shapeRokuRtlText(changes.text, this.appConfig?.getReadingDirection?.());
        if (shaped !== changes.text) {
          super.render({ ...changes, text: shaped });
          return;
        }
      }
    }
    super.render(changes);
  }

  protected getFontWithKey(key: string): ISGNFont | undefined {
    const errorField: IDebugErrorFieldMap = {
      [DebugErrorFieldOwner.Hosanna]: 'fontKey',
      [DebugErrorFieldOwner.SG]: 'fontUri',
    };
    try {
      const font = this.fontManager.getFontWithKey(key);
      if (!font) {
        this.registerControlWithKnownError('Font not found!', errorField);
      } else {
        this.clearErrorByErrorField(errorField);
      }
      return font;
    } catch (e) {
      console.info('Error in font determination', e);
      this.registerControlWithErrorMessage('Unknown error in font determination', errorField);
      return undefined;
    }
  }

  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number) {
    this.calculatedX = x;
    this.calculatedY = y;

    if (this.renderer) {
      this.renderer.translation = [x, y];
      this._rendereredTranslation = [x, y];
      if (this.width) {
        this.renderer.width = this.width;
      }
      if (this.height) {
        this.renderer.height = this.height;
      }
    }
  }

  override measure() {
    let w = this.width;
    let h = this.height;
    if (w === 0 || h === 0) {
      const size = this.measurementUtils.getSimpleTextSize({
        text: this.text,
        fontUri: this.fontUri,
        fontSize: this.fontSize,
        fontKey: this.fontKey,
        fontStyleKey: this.fontStyleKey,
        horizOrigin: this.horizOrigin,
        vertOrigin: this.vertOrigin,
        size: [w, h],
      });
      if (w === 0) {
        w = size.width;
      }

      if (h === 0) {
        h = size.height;
      }
    }
    this.calculatedWidth = w;
    this.calculatedHeight = h;
    this.isLayoutDirty = false;
  }

  override getAudioGuideItem(): IAudioGuideItem {
    return this.configureAudioGuideItem(this.audioGuideItem || this.text);
  }
}
