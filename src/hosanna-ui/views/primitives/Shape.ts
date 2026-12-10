// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { ShapeViewStruct, Shape } from '@hs-generated/hosanna-ui/views/primitives/Shape-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { ShapeState } from '@hs-generated/hosanna-ui/views/primitives/Shape-generated-struct';
export { ShapeViewStruct, Shape };

import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ISGNPoster, ISGNShape } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { getCompiledShapeKey } from '@hs-src/hosanna-ui/lib/shapes/ShapeLoader';
import { CompiledShapeRoku } from '@hs-src/hosanna-ui/lib/shapes/ShapeTypes';

/**
 * ShapeView is a primitive visual surface for rounded-rectangle style drawing.
 *
 * Shape appearance is style-only: shapeStyleKey refers to a theme.shapes entry
 * compiled into theme.compiledShapes by loadShapes(). Roku renders the
 * pre-generated nine-patch through a Poster; other platforms render an
 * hs_shape node which resolves the style itself.
 */
@view('Shape')
export class ShapeView<
  T extends ShapeState = ShapeState,
  R extends ISGNShape | ISGNPoster = ISGNShape | ISGNPoster
> extends BaseView<T, R> {
  canReceiveFocus = false;
  compositeView = false;

  @state shapeStyleKey?: string;

  protected override createRenderer(): R {
    if (__ROKU__) {
      return this.reserveRenderer('Poster') as R;
    }
    return this.reserveRenderer('hs_shape') as R;
  }

  protected override onReleaseRenderer(renderer: R): void {
    if (__ROKU__) {
      (renderer as ISGNPoster).uri = '';
    }
  }

  render(changes: Partial<T>): void {
    super.render(changes);
    if (!this.renderer) {
      return;
    }

    if (__ROKU__) {
      this.renderRokuCompiledShape();
      return;
    }

    (this.renderer as ISGNShape).shapeStyleKey = this.shapeStyleKey;
  }

  override applyLayoutStateToNativeRenderer(state: Partial<T>): void {
    super.applyLayoutStateToNativeRenderer(state);
    if (__ROKU__) {
      this.renderRokuCompiledShape();
    }
  }

  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number): void {
    super.layoutAt(x, y, parentWidth, parentHeight);
    if (__ROKU__) {
      this.renderRokuCompiledShape();
    }
  }

  private renderRokuCompiledShape(): void {
    if (!this.renderer) {
      return;
    }
    const shapeStyleKey = this.shapeStyleKey;
    if (!shapeStyleKey) {
      return;
    }
    const compiled = this.appConfig.get<CompiledShapeRoku>(getCompiledShapeKey(shapeStyleKey));
    if (!compiled || typeof compiled.uri !== 'string') {
      console.warn(`[ShapeView] No compiled shape for '${shapeStyleKey}' - was loadShapes() run?`);
      return;
    }
    const renderer = this.renderer as ISGNPoster;
    const width = (this.calculatedWidth || this.width) + compiled.sizeOffset[0];
    const height = (this.calculatedHeight || this.height) + compiled.sizeOffset[1];
    renderer.width = width;
    renderer.height = height;
    renderer.loadWidth = width;
    renderer.loadHeight = height;
    renderer.loadDisplayMode = 'scaleToFill';
    renderer.loadSync = compiled.uri.startsWith('pkg:/') || compiled.uri.startsWith('cachefs:/');
    renderer.translation = [this._rendereredTranslation[0] + compiled.translationOffset[0], this._rendereredTranslation[1] + compiled.translationOffset[1]];
    if (renderer.uri !== compiled.uri) {
      renderer.uri = compiled.uri;
    }
  }
}
