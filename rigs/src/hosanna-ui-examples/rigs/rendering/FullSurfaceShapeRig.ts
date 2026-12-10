// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FullSurfaceShapeRigViewStruct, FullSurfaceShapeRig } from '@hs-generated/hosanna-ui-examples/rigs/rendering/FullSurfaceShapeRig-generated-struct';

export { FullSurfaceShapeRigViewStruct, FullSurfaceShapeRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Shape } from '@hs-src/hosanna-ui/views/primitives/Shape';
import { SafeAreaPresentation } from '@hs-src/hosanna-ui/views/screens/SafeAreaScreen';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('FullSurfaceShapeRig')
export class FullSurfaceShapeRigView extends BaseExampleScreenView<ViewState> {
  protected override showUniversalBackButton = false;
  protected override safeAreaPresentation = SafeAreaPresentation.FullBleed;

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();
    const margin = 64;
    const controlSize = 180;

    return [
      Group([
        Shape({
          id: 'fullSurfaceShape',
          width,
          height,
          shapeStyleKey: 'shapeDeliveryRuntime',
        }),
        Shape({
          id: 'nearFullSurfaceShape',
          width: width - margin * 2,
          height: height - margin * 2,
          shapeStyleKey: 'glassCard',
        }).translation([margin, margin]),
        Label({
          id: 'fullSurfaceShapeTitle',
          text: `${width} × ${height} SHAPE`,
          width: width - margin * 4,
          height: 96,
          color: '#0F2740FF',
          wrap: true,
          fontKey: '~theme.fonts.heading-32',
        }).translation([margin * 2, margin * 2]),
        Label({
          id: 'fullSurfaceShapeContract',
          text: 'Fill · stroke · asymmetric corners · outer shadow · inset shadow',
          width: width - margin * 4,
          height: 64,
          color: '#173B63FF',
          wrap: true,
          fontKey: '~theme.fonts.text-regular-16',
        }).translation([margin * 2, margin * 2 + (108)]),
        Shape({
          id: 'smallShapeControl',
          width: controlSize,
          height: controlSize,
          shapeStyleKey: 'asymmetricBadge',
        }).translation([
          width - margin * 2 - controlSize,
          height - margin * 2 - controlSize,
        ]),
      ]).id('fullSurfaceShapeRoot').width(width).height(height),
    ];
  }
}
