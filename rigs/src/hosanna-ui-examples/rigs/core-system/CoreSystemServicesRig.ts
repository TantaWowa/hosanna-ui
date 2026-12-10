// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CoreSystemServicesRigViewStruct, CoreSystemServicesRig } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreSystemServicesRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CoreSystemServicesRigState } from '@hs-generated/hosanna-ui-examples/rigs/core-system/CoreSystemServicesRig-generated-struct';
export { CoreSystemServicesRigViewStruct, CoreSystemServicesRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import {
  probeCapabilities,
  probeFileTransferService,
  probeLifecycleService,
  probeNetworkService,
  probeRegistryService,
  probeStorageService,
  renderProbeRows,
} from './core-system-probes';
import { CoreSystemRigLayout } from './CoreSystemRigLayout';

@view('CoreSystemServicesRig')
export class CoreSystemServicesRigView extends BaseExampleScreenView<CoreSystemServicesRigState> {
  @state output = 'Run all probes to summarize core system service conformance.';
  private hasAutoRun = false;

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    if (this.hasAutoRun || !this.shouldAutoRun()) {
      return;
    }
    this.hasAutoRun = true;
    this.runAllProbes();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CoreSystemRigLayout({
      title: 'Core System Services Rig',
      summary: 'Dashboard for file storage, file transfer, registry, network, lifecycle, and capability conformance.',
      output: this.output,
      runLabel: 'Run All Probes',
      onRun: () => this.runAllProbes(),
      onClear: () => this.output = 'Cleared.',
    })];
  }

  private runAllProbes(): void {
    this.output = renderProbeRows([
      ...probeCapabilities(),
      ...probeStorageService(),
      ...probeRegistryService(),
      ...probeNetworkService(),
      ...probeLifecycleService(),
      ...probeFileTransferService(),
    ]);
  }

  private shouldAutoRun(): boolean {
    const app = AppUtils.resolve<BaseApp>('app', false);
    const value = (app?.launchArgs as Record<string, unknown> | undefined)?.coreSystemAutoRun;
    return value === true || value === 'true' || value === '1';
  }
}
