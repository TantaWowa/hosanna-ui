// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { RectangleViewStruct, Rectangle } from '@hs-generated/hosanna-ui/views/primitives/Rectangle-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { RectangleState } from '@hs-generated/hosanna-ui/views/primitives/Rectangle-generated-struct';
export { RectangleViewStruct, Rectangle };

import { applyEffectStyle } from '../../lib/EffectStyle';
import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';


/**
 * RectangleView is a primitive view for displaying a colored rectangle.
 *
 * @remarks
 * - Supports setting a background color.
 * - Integrates with the native renderer for efficient rectangle rendering.
 * - Does not receive focus by default.
 *
 * @example
 * ```typescript
 * Rectangle({
 *   color: '#777777',
 *   width: 1920,
 *   height: 1080,
 * })
 * ```
 */
@view('Rectangle')
export class RectangleView<T extends RectangleState = RectangleState, R extends ISGNRectangle = ISGNRectangle> extends BaseView<T, R> {
  canReceiveFocus = false;
  compositeView = false
  @state color = '#000000';
  @state effectStyleKey?: string;

  override render(changes: Partial<T>): void {
    super.render(changes);
    if (this.renderer) applyEffectStyle(this.renderer, this.effectStyleKey ? this.appConfig : undefined, this.effectStyleKey);
  }

  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number): void {
    super.layoutAt(x, y, parentWidth, parentHeight);
    if (this.renderer && this.effectStyleKey) applyEffectStyle(this.renderer, this.appConfig, this.effectStyleKey);
  }

  protected override onReleaseRenderer(renderer: R): void {
    applyEffectStyle(renderer, undefined, undefined);
  }

  /**
   * Creates the native renderer for the rectangle view.
   * @returns The rectangle renderer instance.
   */
  protected override createRenderer(): R {
    return this.reserveRenderer('Rectangle') as R;
  }
}
