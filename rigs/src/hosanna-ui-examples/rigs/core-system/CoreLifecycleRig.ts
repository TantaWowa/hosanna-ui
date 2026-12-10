// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CoreLifecycleRigViewStruct, CoreLifecycleRig } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreLifecycleRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CoreLifecycleRigState } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreLifecycleRig-generated-struct';
export { CoreLifecycleRigViewStruct, CoreLifecycleRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { probeLifecycleService, renderProbeRows } from './core-system-probes';
import { CoreSystemRigLayout } from './CoreSystemRigLayout';

@view('CoreLifecycleRig')
export class CoreLifecycleRigView extends BaseExampleScreenView<CoreLifecycleRigState> {
  @state output = 'Run the lifecycle probe to read app state and launch metadata.';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CoreSystemRigLayout({
      title: 'Core Lifecycle Rig',
      summary: 'Reads appLifecycleManager state plus launch URL/restored launch payload when the platform provides them.',
      output: this.output,
      runLabel: 'Run Lifecycle Probe',
      onRun: () => this.output = renderProbeRows(probeLifecycleService()),
      onClear: () => this.output = 'Cleared.',
    })];
  }
}
