// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CoreNetworkRigViewStruct, CoreNetworkRig } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreNetworkRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CoreNetworkRigState } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreNetworkRig-generated-struct';
export { CoreNetworkRigViewStruct, CoreNetworkRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { probeNetworkService, renderProbeRows } from './core-system-probes';
import { CoreSystemRigLayout } from './CoreSystemRigLayout';

@view('CoreNetworkRig')
export class CoreNetworkRigView extends BaseExampleScreenView<CoreNetworkRigState> {
  @state output = 'Run the network probe to read the current connectivity state.';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CoreSystemRigLayout({
      title: 'Core Network Rig',
      summary: 'Reads networkManager status using the shared connected/connectionType contract.',
      output: this.output,
      runLabel: 'Run Network Probe',
      onRun: () => this.output = renderProbeRows(probeNetworkService()),
      onClear: () => this.output = 'Cleared.',
    })];
  }
}
