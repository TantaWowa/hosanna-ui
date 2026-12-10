// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CoreFileTransferRigViewStruct, CoreFileTransferRig } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreFileTransferRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CoreFileTransferRigState } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreFileTransferRig-generated-struct';
export { CoreFileTransferRigViewStruct, CoreFileTransferRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { probeFileTransferService, renderProbeRows } from './core-system-probes';
import { CoreSystemRigLayout } from './CoreSystemRigLayout';

@view('CoreFileTransferRig')
export class CoreFileTransferRigView extends BaseExampleScreenView<CoreFileTransferRigState> {
  @state output = 'Run the file transfer probe to start a SceneGraph roUrlTransfer-backed download and cancellation path.';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CoreSystemRigLayout({
      title: 'Core File Transfer Rig',
      summary: 'Uses fileTransferManager, which delegates to roUrlTransfer with a message port and tmp:/ destination path.',
      output: this.output,
      runLabel: 'Run Transfer Probe',
      onRun: () => this.output = renderProbeRows(probeFileTransferService()),
      onClear: () => this.output = 'Cleared.',
    })];
  }
}
