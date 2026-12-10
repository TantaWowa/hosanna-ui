// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DeviceSimulationCallbacksRigViewStruct, DeviceSimulationCallbacksRig } from '@hs-generated/hosanna-ui-examples/rigs/device/DeviceSimulationCallbacksRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DeviceSimulationCallbacksRigState } from '@hs-generated/hosanna-ui-examples/rigs/device/DeviceSimulationCallbacksRig-generated-struct';

export { DeviceSimulationCallbacksRigViewStruct, DeviceSimulationCallbacksRig };

import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { type IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { type PlatformCapabilities } from '@hs-src/hosanna-bridge-core/platform-capabilities';
import { injectObservable } from '@hs-src/hosanna-bridge-core/decorators';
import type { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import type {
  AppLifecycleState,
  IAppLifecycleManager,
  INetworkManager,
  NetworkStatus,
} from '@hs-src/hosanna-bridge-lib/system-services';
import type {
  HosannaMemoryPressureEvent,
  HosannaMemoryPressureListener,
  IHosannaMemoryPressureManager,
} from '@hs-src/hosanna-bridge-lib/memory-pressure';
import { SharedDeeplinkInfo } from '@hs-src/hosanna-ui/deeplinking/SharedDeeplinkInfo';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ScrollVerticalAlignment, ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import type { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export type DeviceSimulationCallbackPrefix = 'network' | 'lifecycle' | 'memory' | 'deepLink';

export const DEVICE_SIMULATION_CALLBACK_LOG_LIMIT = 18;
export const DEVICE_SIMULATION_CALLBACK_EMPTY_LOG = 'No callbacks received yet.';

export function formatDeviceSimulationCallback(
  prefix: DeviceSimulationCallbackPrefix,
  detail: string,
): string {
  return `${prefix}: ${detail}`;
}

export function appendDeviceSimulationCallback(
  lines: string[],
  prefix: DeviceSimulationCallbackPrefix,
  detail: string,
  limit: number = DEVICE_SIMULATION_CALLBACK_LOG_LIMIT,
): string[] {
  return [...lines, formatDeviceSimulationCallback(prefix, detail)].slice(-limit);
}

@view('DeviceSimulationCallbacksRig')
export class DeviceSimulationCallbacksRigView extends BaseExampleScreenView<DeviceSimulationCallbacksRigState> {
  @injectObservable() sharedDeeplinkInfo!: SharedDeeplinkInfo;

  @state summary = 'Waiting for device services.';
  @state callbackLog = DEVICE_SIMULATION_CALLBACK_EMPTY_LOG;

  private callbackLines: string[] = [];
  private unsubscribeCallbacks: Array<() => void> = [];
  private memoryPressureManager?: IHosannaMemoryPressureManager;
  private memoryPressureListener?: HosannaMemoryPressureListener;

  private networkManager?: INetworkManager;
  private appLifecycleManager?: IAppLifecycleManager;

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    this.registerEventListeners();
  }

  override onUnmount(): void {
    this.isPresented = false;
    this.unregisterEventListeners();
    super.onUnmount();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      ScrollView([
        VGroup([
          Label({ text: 'Roku Simulator Callbacks', width: 1500, height: 52,
            fontKey: '~theme.fonts.heading-40' }),
          Label({ text: 'Capability controls exercise Roku network, lifecycle, memory and deep-link callbacks.',
            width: 1500, height: 42, wrap: true, maxLines: 2,
            fontKey: '~theme.fonts.text-regular-20' }),
          Label({ id: 'deviceSimulationCallbacksSummary', text: this.summary,
            width: 1500, height: 220, wrap: true, maxLines: 12,
            fontKey: '~theme.fonts.text-regular-20' }),
          Button({ id: 'deviceSimulationCallbacksClear', text: 'Clear callback log',
            width: 320, height: 52, titleFontKey: '~theme.fonts.text-bold-20' })
            .styleKey('controls.Button.default').isInitialFocus()
            .onClick(() => this.clearCallbacks()),
          Spacer({ height: 18 }),
          Label({ id: 'deviceSimulationCallbacksLog', text: this.callbackLog,
            width: 1500, height: 500, wrap: true,
            maxLines: DEVICE_SIMULATION_CALLBACK_LOG_LIMIT, fontKey: 'Medium,18' }),
        ]).itemSpacing(10),
      ]).verticalAlignment(ScrollVerticalAlignment.Floating)
        .viewportWidth(1500).viewportHeight(900).translation([80, 72]),
    ];
  }

  protected override onObservableFieldUpdated(observableFieldName: string, field?: string): boolean {
    if (observableFieldName === 'sharedDeeplinkInfo') {
      this.appendCallback('deepLink', this.readDeeplinkDetail());
    }
    return super.onObservableFieldUpdated(observableFieldName, field);
  }

  protected registerEventListeners(): void {
    this.unregisterEventListeners();

    this.networkManager = this.resolveService<INetworkManager>('networkManager');
    this.appLifecycleManager = this.resolveService<IAppLifecycleManager>('appLifecycleManager');
    this.memoryPressureManager = this.resolveService<IHosannaMemoryPressureManager>('memoryPressureManager');

    const networkSubscription = this.networkManager?.addStatusListener(
      status => this.onNetworkStatus(status),
    );
    if (networkSubscription?.ok && networkSubscription.value) {
      this.unsubscribeCallbacks.push(networkSubscription.value);
    }

    const lifecycleSubscription = this.appLifecycleManager?.addStateListener(
      lifecycleState => this.onLifecycleState(lifecycleState),
    );
    if (lifecycleSubscription?.ok && lifecycleSubscription.value) {
      this.unsubscribeCallbacks.push(lifecycleSubscription.value);
    }

    if (this.memoryPressureManager) {
      this.memoryPressureListener = event => this.onMemoryPressure(event);
      this.memoryPressureManager.addListener(this.memoryPressureListener);
    }

    this.refreshSummary();
  }

  protected unregisterEventListeners(): void {
    for (const unsubscribe of this.unsubscribeCallbacks) {
      try {
        unsubscribe();
      } catch {
        // Diagnostic rigs should still release their remaining listeners.
      }
    }
    this.unsubscribeCallbacks = [];

    if (this.memoryPressureManager && this.memoryPressureListener) {
      try {
        this.memoryPressureManager.removeListener(this.memoryPressureListener);
      } catch {
        // Diagnostic rigs should still complete teardown when a platform listener throws.
      }
    }
    this.memoryPressureListener = undefined;
    this.memoryPressureManager = undefined;
  }

  protected resolveService<T>(key: string): T | undefined {
    try {
      const resolved = AppUtils.resolve<T>(key, false);
      if (resolved) return resolved;

      const ioc = (GetGlobalAA() as Record<string, unknown>).__hs_ioc as IoCContainer | undefined;
      return ioc?.resolve<T>(key);
    } catch {
      return undefined;
    }
  }

  private onNetworkStatus(status: NetworkStatus): void {
    this.appendCallback(
      'network',
      `connected=${status.connected} connectionType=${status.connectionType}`,
    );
  }

  private onLifecycleState(lifecycleState: AppLifecycleState): void {
    this.appendCallback('lifecycle', `state=${lifecycleState}`);
  }

  private onMemoryPressure(event: HosannaMemoryPressureEvent): void {
    const usage = event.usagePercent === undefined ? '' : ` usagePercent=${event.usagePercent}`;
    this.appendCallback(
      'memory',
      `level=${event.level} source=${event.source} scope=${event.scope}${usage} ` +
      `revision=${event.revision} simulated=${event.simulated}`,
    );
  }

  private appendCallback(prefix: DeviceSimulationCallbackPrefix, detail: string): void {
    this.callbackLines = appendDeviceSimulationCallback(this.callbackLines, prefix, detail);
    this.callbackLog = this.callbackLines.join('\n');
    this.refreshSummary();
  }

  private clearCallbacks(): void {
    this.callbackLines = [];
    this.callbackLog = DEVICE_SIMULATION_CALLBACK_EMPTY_LOG;
  }

  private refreshSummary(): void {
    const networkResult = this.networkManager?.getStatus();
    const network = networkResult?.ok && networkResult.value
      ? `${networkResult.value.connected ? 'connected' : 'offline'}/${networkResult.value.connectionType}`
      : 'unsupported';
    const lifecycleResult = this.appLifecycleManager?.getState();
    const lifecycle = lifecycleResult?.ok && lifecycleResult.value
      ? lifecycleResult.value
      : 'unsupported';
    const memory = this.memoryPressureManager?.currentLevel ?? 'unsupported';
    this.summary = [
      this.readDeviceSummary(),
      `network=${network} lifecycle=${lifecycle} memory=${memory}`,
      `deepLink=${this.readDeeplinkDetail()}`,
    ].join('\n');
  }

  private readDeviceSummary(): string {
    const device = this.resolveService<IHosannaDevice>('hosannaDevice');
    if (!device) return 'device=unsupported';

    const model = device.deviceInfo.GetModel() || 'unknown';
    const preset = device.devicePreset || 'custom';
    const capabilities = this.resolveService<PlatformCapabilities>('platformCapabilities');
    return `device=${preset} model=${model}\n` +
      `surface=${device.resolutionInfo.width}x${device.resolutionInfo.height} dpi=${device.deviceDpi || 'unknown'} ` +
      `expression=${device.expression} orientation=${device.deviceLayoutOrientation}\n` +
      `os=${capabilities?.os || 'unknown'} formFactor=${capabilities?.formFactor || 'unknown'}\n` +
      `host=${capabilities?.runtime || 'unknown'}`;
  }

  private readDeeplinkDetail(): string {
    const deeplink = this.sharedDeeplinkInfo;
    if (!deeplink) return 'unsupported';
    return `status=${deeplink.status} mediaType=${deeplink.mediaType} contentId=${deeplink.contentId || 'none'}`;
  }
}
