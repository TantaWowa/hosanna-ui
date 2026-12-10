// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CoreRegistryRigViewStruct, CoreRegistryRig } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreRegistryRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CoreRegistryRigState } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreRegistryRig-generated-struct';
export { CoreRegistryRigViewStruct, CoreRegistryRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { probeRegistryService, renderProbeRows } from './core-system-probes';
import { CoreSystemRigLayout } from './CoreSystemRigLayout';

@view('CoreRegistryRig')
export class CoreRegistryRigView extends BaseExampleScreenView<CoreRegistryRigState> {
  @state output = 'Run the registry probe to verify sectioned read, write, and delete.';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CoreSystemRigLayout({
      title: 'Core Registry Rig',
      summary: 'Exercises the deviceRegistry service, backed by roRegistry and roRegistrySection on SceneGraph-compatible targets.',
      output: this.output,
      runLabel: 'Run Registry Probe',
      onRun: () => this.output = renderProbeRows(probeRegistryService()),
      onClear: () => this.output = 'Cleared.',
    })];
  }
}
