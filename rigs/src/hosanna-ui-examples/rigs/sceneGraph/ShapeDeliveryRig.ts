// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ShapeDeliveryRigViewStruct, ShapeDeliveryRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/ShapeDeliveryRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ShapeDeliveryRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/ShapeDeliveryRig-generated-struct';
export { ShapeDeliveryRigViewStruct, ShapeDeliveryRig };

import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Shape } from '@hs-src/hosanna-ui/views/primitives/Shape';
import { BaseExampleScreenView } from '../BaseExampleScreen';

type DeliveryMode = 'runtime' | 'embedded' | 'bundled';

interface DeliveryPanel {
  mode: DeliveryMode;
  shapeStyleKey: string;
  fontKey: string;
  description: string;
}

const PANELS: DeliveryPanel[] = [
  {
    mode: 'runtime',
    shapeStyleKey: 'shapeDeliveryRuntime',
    fontKey: '~theme.fonts.shape-delivery-legacy',
    description: 'Rendered by the runtime JIT',
  },
  {
    mode: 'embedded',
    shapeStyleKey: 'shapeDeliveryEmbedded',
    fontKey: '~theme.fonts.shape-delivery-embedded',
    description: 'Precompiled into the app package',
  },
  {
    mode: 'bundled',
    shapeStyleKey: 'shapeDeliveryBundled',
    fontKey: '~theme.fonts.shape-delivery-bundled',
    description: 'Downloaded before app launch',
  },
];

@view('ShapeDeliveryRig')
export class ShapeDeliveryRigView extends BaseExampleScreenView<ShapeDeliveryRigState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Build-Time Theme Asset Compilation',
          width: 1500,
          color: '#FFFFFF',
          fontKey: '~theme.fonts.heading-48',
        }),
        Label({
          text: 'The panels use identical shape geometry. Only the delivery contract changes.',
          width: 1500,
          color: '#B8C7D9',
          fontKey: '~theme.fonts.text-regular-24',
        }),
        HGroup(PANELS.map(panel => this.deliveryPanel(panel))).itemSpacing(34),
      ]).translation([90, 70]).itemSpacing(28),
    ];
  }

  private deliveryPanel(panel: DeliveryPanel): ViewStruct<ViewState> {
    const uri = this.appConfig.get<string>(`theme.compiledShapes.${panel.shapeStyleKey}.uri`);
    return VGroup([
      Group([
        Shape({
          width: 420,
          height: 220,
          shapeStyleKey: panel.shapeStyleKey,
        }),
        Label({
          text: panel.mode.toUpperCase(),
          width: 420,
          height: 220,
          color: '#FFFFFF',
          fontKey: panel.fontKey,
          horizontalAlignment: SGHorizontalAlignment.Center,
          verticalAlignment: SGVerticalAlignment.Center,
        }),
      ]).width(420).height(220),
      Label({
        text: panel.description,
        width: 420,
        height: 42,
        color: '#E2EAF4',
        fontKey: '~theme.fonts.text-bold-20',
      }),
      Label({
        text: uri || '(runtime: no compiled URI)',
        width: 420,
        height: 110,
        wrap: true,
        maxLines: 4,
        color: '#91A9C4',
        fontKey: '~theme.fonts.text-regular-16',
      }),
    ]).width(420).height(420).itemSpacing(16);
  }
}
