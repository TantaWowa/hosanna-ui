import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IDeviceRegistry, IHosannaFileSystem } from '@hs-src/hosanna-bridge-core/api';
import { ISGROFileSystem } from '@hs-src/hosanna-bridge-core/brs-api';
import type { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import {
  IAppLifecycleManager,
  IFileTransferManager,
  INetworkManager,
  ServiceResult,
} from '@hs-src/hosanna-bridge-lib/system-services';
import { PlatformCapabilities } from '@hs-src/hosanna-bridge-lib/platform-capabilities';

export type ProbeStatus = 'pass' | 'fail' | 'unsupported';

export interface CoreSystemProbeResult {
  label: string;
  status: ProbeStatus;
  detail: string;
}

export function renderProbeRows(rows: CoreSystemProbeResult[]): string {
  return rows.map(row => `${row.status.toUpperCase()}: ${row.label} - ${row.detail}`).join('\n');
}

export function probeStorageService(): CoreSystemProbeResult[] {
  return ['tmp:/', 'cachefs:/', 'common:/'].map((volume) => probeFileVolume(volume));
}

export function probeRegistryService(): CoreSystemProbeResult[] {
  const registry = resolveOptionalService<IDeviceRegistry>('deviceRegistry');
  if (!registry) {
    return [{ label: 'Device registry', status: 'unsupported', detail: 'deviceRegistry service is not registered' }];
  }

  const section = 'core_system';
  const key = 'probe';
  const value = { value: 'registry-ok' };
  registry.write(section, key, value);
  const readValue = registry.read<{ value: string }>(section, key);
  registry.delete(section, key);
  return [{
    label: 'registry read/write/delete',
    status: readValue?.value === value.value ? 'pass' : 'fail',
    detail: readValue?.value === value.value ? 'value round-tripped' : `unexpected value ${JSON.stringify(readValue)}`,
  }];
}

export function probeNetworkService(): CoreSystemProbeResult[] {
  const manager = resolveOptionalService<INetworkManager>('networkManager');
  if (!manager) {
    return [{ label: 'Network status', status: 'unsupported', detail: 'networkManager service is not registered' }];
  }
  const status = manager.getStatus();
  return [resultToProbe('Network status', status, status.ok && status.value
    ? `${status.value.connected ? 'connected' : 'disconnected'}:${status.value.connectionType}`
    : undefined)];
}

export function probeLifecycleService(): CoreSystemProbeResult[] {
  const manager = resolveOptionalService<IAppLifecycleManager>('appLifecycleManager');
  if (!manager) {
    return [{ label: 'App lifecycle', status: 'unsupported', detail: 'appLifecycleManager service is not registered' }];
  }
  const state = manager.getState();
  const launchInfo = manager.getLaunchInfo();
  return [
    resultToProbe('Lifecycle state', state, state.ok ? state.value : undefined),
    resultToProbe('Launch info', launchInfo, launchInfo.ok ? JSON.stringify(launchInfo.value ?? {}) : undefined),
  ];
}

export function probeFileTransferService(): CoreSystemProbeResult[] {
  const manager = resolveOptionalService<IFileTransferManager>('fileTransferManager');
  if (!manager) {
    return [{ label: 'File transfer', status: 'unsupported', detail: 'fileTransferManager service is not registered' }];
  }
  const result = manager.downloadFile({
    url: 'data:text/plain,hosanna-core-system-transfer',
    path: 'tmp:/core-system-transfer.txt',
  });
  const cancelResult = manager.cancel();
  return [
    resultToProbe('download to tmp:/', result, result.ok ? result.value?.path : undefined),
    resultToProbe('cancel active transfer', cancelResult, cancelResult.ok ? 'cancelled or cleared active transfer' : undefined),
  ];
}

export function probeCapabilities(): CoreSystemProbeResult[] {
  const capabilities = resolveOptionalService<PlatformCapabilities>('platformCapabilities');
  if (!capabilities) {
    return [{ label: 'Platform capabilities', status: 'unsupported', detail: 'platformCapabilities service is not registered' }];
  }
  return [
    capabilityResult('storage.fileSystem', capabilities.storage.fileSystem),
    capabilityResult('storage.registry', capabilities.storage.registry),
    capabilityResult('storage.fileTransfer', capabilities.storage.fileTransfer),
    capabilityResult('network.status', capabilities.network.status),
    capabilityResult('appLifecycle.state', capabilities.appLifecycle.state),
  ];
}

function probeFileVolume(volume: string): CoreSystemProbeResult {
  const fileSystem = resolveOptionalService<IHosannaFileSystem>('fileSystem');
  if (!fileSystem) {
    return { label: `${volume} file lifecycle`, status: 'unsupported', detail: 'fileSystem service is not registered' };
  }

  const roFileSystem = CreateObject<ISGROFileSystem>('roFileSystem');
  const sourcePath = `${volume}core-system-source.txt`;
  const copyPath = `${volume}core-system-copy.txt`;
  const renamedPath = `${volume}core-system-renamed.txt`;
  fileSystem.writeFile(sourcePath, `source:${volume}`);
  const copied = roFileSystem.CopyFile(sourcePath, copyPath);
  const renamed = roFileSystem.Rename(copyPath, renamedPath);
  const listed = roFileSystem.GetDirectoryListing(volume);
  const deleted = roFileSystem.Delete(renamedPath);
  const cleanSource = fileSystem.deleteFile(sourcePath);
  const existsAfterDelete = roFileSystem.Exists(renamedPath);
  const hasListing = Array.isArray(listed);
  const ok = copied && renamed && deleted && cleanSource && !existsAfterDelete && hasListing;

  return {
    label: `${volume} file lifecycle`,
    status: ok ? 'pass' : 'fail',
    detail: `copy=${copied} rename=${renamed} delete=${deleted} listing=${hasListing}`,
  };
}

function resolveOptionalService<T>(key: string): T | undefined {
  const resolved = AppUtils.resolve<T>(key, false);
  if (resolved) {
    return resolved;
  }

  try {
    const ioc = (GetGlobalAA() as Record<string, unknown>).__hs_ioc as IoCContainer | undefined;
    return ioc?.resolve<T>(key);
  } catch {
    return undefined;
  }
}

function capabilityResult(label: string, supported: boolean): CoreSystemProbeResult {
  return {
    label,
    status: supported ? 'pass' : 'unsupported',
    detail: supported ? 'supported' : 'not supported',
  };
}

function resultToProbe<T>(label: string, result: ServiceResult<T>, successDetail: string | undefined): CoreSystemProbeResult {
  if (result.ok === false) {
    return {
      label,
      status: result.reason === 'unsupported' ? 'unsupported' : 'fail',
      detail: result.message ?? result.reason,
    };
  }
  return { label, status: 'pass', detail: successDetail ?? 'ok' };
}
