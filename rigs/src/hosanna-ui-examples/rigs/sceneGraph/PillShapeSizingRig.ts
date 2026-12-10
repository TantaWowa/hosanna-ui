// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PillShapeSizingRigViewStruct, PillShapeSizingRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/PillShapeSizingRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { PillShapeSizingRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/PillShapeSizingRig-generated-struct';
export { PillShapeSizingRigViewStruct, PillShapeSizingRig };

import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Shape } from '@hs-src/hosanna-ui/views/primitives/Shape';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('PillShapeSizingRig')
export class PillShapeSizingRigView extends BaseExampleScreenView<PillShapeSizingRigState> {
  @state private expanded = false;
  @state private activations = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    const height = this.expanded ? 100 : 80;
    const width = this.expanded ? 620 : 240;
    return [
      Rectangle({ width: 1920, height: 1080, color: '#101820' }),
      VGroup([
        this.label('Pill nine-patch sizing / production Shape + Button', 38),
        this.label('LEFT: previous oversized caps (numeric radius control). RIGHT: corrected pill recipe.', 24),
        this.comparison(80),
        this.comparison(100),
        this.label('One 80px patch reused at 80px, 240px and 1640px widths', 24),
        HGroup([
          Shape({ id: 'pillCircle80', width: 80, height: 80, shapeStyleKey: 'pillSizing80' }),
          Shape({ id: 'pillWide80', width: 240, height: 80, shapeStyleKey: 'pillSizing80' }),
        ]).itemSpacing(24),
        Shape({ id: 'pillTimeline80', width: 1640, height: 80, shapeStyleKey: 'pillSizing80' }),
        this.label('Select RESIZE to swap matching height recipes. Right moves focus to the second button.', 24),
        HGroup([
          Button({ id: 'pillResize', text: 'RESIZE', width, height, backgroundImageStyleKey: `pillSizing${height}` })
            .styleKey('controls.Button.rokuShadowDiagnostic')
            .isInitialFocus(true)
            .onClick(() => this.expanded = !this.expanded),
          Button({ id: 'pillActivate', text: 'ACTIVATE', width: 300, height: 100 })
            .styleKey('controls.Button.pillSizing100')
            .onClick(() => this.activations++),
        ]).itemSpacing(40),
        Label({ id: 'pillSizingStatus', text: `Size: ${width} x ${height}; Activated: ${this.activations}`, width: 1600, height: 40, color: '#FFFFFF', fontKey: 'Medium,24' }),
      ]).translation([100, 60]).itemSpacing(22),
    ];
  }

  private label(text: string, size: number): ViewStruct<ViewState> {
    return Label({ text, width: 1700, height: size + 12, color: '#FFFFFF', fontKey: `Medium,${size}` });
  }

  private comparison(height: number): ViewStruct<ViewState> {
    return HGroup([
      this.sample(`pillLegacy${height}`, `pillSizingLegacy${height}`, height, 'Previous caps'),
      this.sample(`pillFixed${height}`, `pillSizing${height}`, height, 'Corrected pill'),
    ]).itemSpacing(60);
  }

  private sample(id: string, key: string, height: number, title: string): ViewStruct<ViewState> {
    return Group([
      Shape({ id, shapeStyleKey: key, width: 720, height }),
      Label({ text: `${title} / ${height}px`, width: 720, height, horizontalAlignment: SGHorizontalAlignment.Center, verticalAlignment: SGVerticalAlignment.Center, color: '#FFFFFF', fontKey: 'Medium,24' }),
    ]).width(720).height(height);
  }
}
