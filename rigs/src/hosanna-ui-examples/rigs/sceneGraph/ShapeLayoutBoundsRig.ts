// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ShapeLayoutBoundsRigViewStruct, ShapeLayoutBoundsRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/ShapeLayoutBoundsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ShapeLayoutBoundsRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/ShapeLayoutBoundsRig-generated-struct';
export { ShapeLayoutBoundsRigViewStruct, ShapeLayoutBoundsRig };

import { ISGNPoster, SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button, ButtonView, ButtonBackgroundImage } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ImageView } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Shape, ShapeView } from '@hs-src/hosanna-ui/views/primitives/Shape';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('ShapeLayoutBoundsRig')
export class ShapeLayoutBoundsRigView extends BaseExampleScreenView<ShapeLayoutBoundsRigState> {
  @state private expanded = false;
  @state private moved = false;
  @state private report = 'Waiting for layout';
  @state private activations = 0;
  private reportTimer: ReturnType<typeof setInterval> | undefined;

  override onAppear(): void {
    super.onAppear();
    this.reportTimer = setInterval(() => this.updateReport(), 200);
  }

  override onDisappear(): void {
    if (this.reportTimer !== undefined) clearInterval(this.reportTimer);
    this.reportTimer = undefined;
    super.onDisappear();
  }

  private updateReport(): void {
    const button = this.getSubView<ButtonView>('shapeLayoutProbe');
    const shape = button?.getSubView<ImageView>('backgroundImage');
    const positioned = this.getSubView<ShapeView>('shapeLayoutPositioned');
    const row = this.getSubView('shapeLayoutRow');
    if (!button || !shape?.renderer || !positioned?.renderer || !row?.renderer) return;
    const renderer = shape.renderer as ISGNPoster;
    const positionedRenderer = positioned.renderer as ISGNPoster;
    let width = renderer.width;
    let height = renderer.height;
    if (typeof width !== 'number' || typeof height !== 'number') {
      this.report = 'FAIL | missing shape dimensions';
      return;
    }
    let x = renderer.translation[0];
    let y = renderer.translation[1];
    let positionedX = positionedRenderer.translation[0];
    let positionedY = positionedRenderer.translation[1];
    const patch = this.appConfig.get<ButtonBackgroundImage>(`theme.buttonBackgrounds.${button.backgroundImageStyleKey}`);
    if (!patch) return;
    width -= patch.sizeOffset[0];
    height -= patch.sizeOffset[1];
    x -= patch.translationOffset[0];
    y -= patch.translationOffset[1];
    if (__ROKU__) {
      positionedX += 8;
      positionedY += 4;
    }
    const expectedWidth = this.expanded ? 320 : 182;
    const expectedHeight = this.expanded ? 96 : 64;
    const pass = width === expectedWidth && height === expectedHeight && x === 0 && y === 0
      && positionedX === 48 && positionedY === 0
      && row.renderer.translation[0] === (this.moved ? 240 : 120)
      && row.renderer.translation[1] === (this.moved ? 340 : 270);
    this.report = `${pass ? 'PASS' : 'FAIL'} | ${expectedWidth}x${expectedHeight} | ${button.isFocused ? 'focused' : 'normal'} | ${this.moved ? 'moved' : 'origin'} | activated ${this.activations}`;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.expanded ? 320 : 182;
    const height = this.expanded ? 96 : 64;
    return [
      Rectangle({ width: 1920, height: 1080, color: '#CCD6E0' }),
      Label({ text: 'Shape layout bounds', width: 1600, height: 64, color: '#10243A', fontKey: 'LargeBold,44' }).translation([120, 90]),
      Label({ text: 'Focus changes fill only. The surface and text must stay inside the same logical bounds.', width: 1640, height: 48, color: '#32465A', fontKey: 'Medium,26' }).translation([120, 170]),
      HGroup([
        Button({ id: 'shapeLayoutAnchor', text: 'Anchor', width: 182, height: 64, styleKey: 'controls.Button.shapeLayoutBounds' }).isInitialFocus(),
        Button({ id: 'shapeLayoutProbe', text: 'Probe', width, height, styleKey: 'controls.Button.shapeLayoutBounds' }).onClick(() => { this.activations++; }),
        Button({ id: 'shapeLayoutResize', text: 'Resize', width: 182, height: 64, styleKey: 'controls.Button.shapeLayoutBounds' }).onClick(() => { this.expanded = !this.expanded; }),
        Button({ id: 'shapeLayoutMove', text: 'Move', width: 182, height: 64, styleKey: 'controls.Button.shapeLayoutBounds' }).onClick(() => { this.moved = !this.moved; }),
      ]).id('shapeLayoutRow').translation(this.moved ? [240, 340] : [120, 270]).itemSpacing(24),
      Label({ text: 'Group-assigned position: the shadow must stay behind the labelled surface after redraw.', width: 1640, height: 48, color: '#32465A', fontKey: 'Medium,26' }).translation([120, 480]),
      Group([
        HGroup([
          Rectangle({ width: 48, height: 64, color: '#10243A' }),
          Shape({ id: 'shapeLayoutPositioned', width, height, shapeStyleKey: this.expanded ? 'shapeLayoutFocused' : 'shapeLayoutNormal' }).translation([700, 900]),
        ]),
        Label({ text: 'Parent layout', width, height, horizontalAlignment: SGHorizontalAlignment.Center, verticalAlignment: SGVerticalAlignment.Center, color: '#10243A', fontKey: 'Medium,28' }).translation([48, 0]),
      ]).translation([120, 560]),
      Label({ id: 'shapeLayoutReport', text: this.report, width: 1640, height: 64, color: '#10243A', fontKey: 'MediumBold,30' }).translation([120, 740]),
      Label({ text: 'Journey: inspect initial normal Probe, focus/activate it, resize and move, then restore. Shadows extend outside the surface.', width: 1640, height: 90, wrap: true, maxLines: 2, color: '#32465A', fontKey: 'Medium,24' }).translation([120, 850]),
    ];
  }
}
