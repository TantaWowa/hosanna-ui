// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CoreStorageRigViewStruct, CoreStorageRig } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreStorageRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CoreStorageRigState } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreStorageRig-generated-struct';
export { CoreStorageRigViewStruct, CoreStorageRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { probeStorageService, renderProbeRows } from './core-system-probes';
import { CoreSystemRigLayout } from './CoreSystemRigLayout';

@view('CoreStorageRig')
export class CoreStorageRigView extends BaseExampleScreenView<CoreStorageRigState> {
  @state output = 'Run the storage probe to exercise tmp:/, cachefs:/, and common:/ file lifecycles.';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CoreSystemRigLayout({
      title: 'Core Storage Rig',
      summary: 'Writes seed files through the registered filesystem and verifies SceneGraph roFileSystem copy, rename, list, and delete behavior.',
      output: this.output,
      runLabel: 'Run Storage Probe',
      onRun: () => this.output = renderProbeRows(probeStorageService()),
      onClear: () => this.output = 'Cleared.',
    })];
  }
}
