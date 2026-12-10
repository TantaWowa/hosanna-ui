// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { RokuAssetRenderingRigViewStruct, RokuAssetRenderingRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/RokuAssetRenderingRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { RokuAssetRenderingRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/RokuAssetRenderingRig-generated-struct';
export { RokuAssetRenderingRigViewStruct, RokuAssetRenderingRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { FragmentView } from '@hs-src/hosanna-ui/views/controls/FragmentView';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/** Reproduces transparent borders, blurred bundled shapes, and bitmap icon masks. */
@view('RokuAssetRenderingRig')
export class RokuAssetRenderingRigView extends BaseExampleScreenView<RokuAssetRenderingRigState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      FragmentView({
        id: 'rokuAssetRenderingProof',
        fragmentStyleKey: 'rokuAssetRendering.proof',
        width: 1920,
        height: 1080,
        itemContent: {
          iconMaskSize: [96, 96],
          arrowSize: 56,
          embeddedArrowPosition: [300, 300],
          bundledArrowPosition: [1160, 300],
        },
      }),
    ];
  }
}
