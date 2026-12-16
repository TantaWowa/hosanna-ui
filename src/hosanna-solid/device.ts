import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { ISGROAppInfo, ISGROAppMemoryMonitor, ISGRODeviceInfo, ISGROHdmiStatus } from '@hs-src/hosanna-bridge-core/brs-api';
import { hsInvoke, type Props, type Read } from '@hs-src/hosanna-solid/properties';
import { createMemo } from '@hs-src/hosanna-solid/solid';

// Only public, read-only device APIs. Do not expose advertising IDs or client identifiers.
export function getDeviceInfo() {
  const info = CreateObject<ISGRODeviceInfo>('roDeviceInfo');
  return {
    model: info.GetModel(), modelDisplayName: info.GetModelDisplayName(), modelType: info.GetModelType(),
    osVersion: info.GetOSVersion(), graphicsPlatform: info.GetGraphicsPlatform(), videoMode: info.GetVideoMode(),
    timezone: info.GetTimeZone(), currentLocale: info.GetCurrentLocale(), userCountryCode: info.GetUserCountryCode(),
    isRidaDisabled: info.IsRIDADisabled(), getRandomUUID: () => info.GetRandomUUID(),
  };
}

export function getAppInfo() {
  const info = CreateObject<ISGROAppInfo>('roAppInfo');
  const version = info.GetValue('major_version') + '.' + info.GetValue('minor_version') + '.' + info.GetValue('build_version');
  return {
    id: info.GetID(), title: info.GetTitle(), subtitle: info.GetValue('subtitle'), version,
    isDev: info.IsDev(), getManifestValue: (key: string) => info.GetValue(key),
  };
}

interface Monitor extends ISGROAppMemoryMonitor {
  GetChannelAvailableMemory(): number;
  GetChannelMemoryLimit(): unknown;
}
export function getAppMemoryMonitor() {
  const monitor = CreateObject<Monitor>('roAppMemoryMonitor');
  return {
    getMemoryLimitPercent: () => monitor.GetMemoryLimitPercent(),
    getChannelAvailableMemory: () => monitor.GetChannelAvailableMemory(),
    getChannelMemoryLimit: () => monitor.GetChannelMemoryLimit(),
  };
}

export function getHdmiStatus() {
  const hdmi = CreateObject<ISGROHdmiStatus>('roHdmiStatus');
  if (!hdmi) throw new Error('No HDMI connection on this Roku');
  return { isConnected: () => hdmi.IsConnected(), getHdcpVersion: () => hdmi.GetHdcpVersion(),
    isHdcpActive: (version: string) => hdmi.IsHdcpActive(version) };
}

export function scaleForDeviceResolution(read: Read<number[]>) {
  const scale = CreateObject<ISGRODeviceInfo>('roDeviceInfo').GetUIResolution().width / 1920;
  return createMemo(() => {
    const values: number[] = read();
    return values.map(value => Math.round(value * scale));
  });
}

export function cecActiveSourceStateToString(value: number | string | undefined) {
  return value?.toString() ?? 'Unknown';
}

export function whenFontReady(node: ISGNNode | undefined, _options?: Props) {
  return !!node;
}

const loggers: { handlers: unknown[] } = { handlers: [] };
export function hsLogger(method: string, payload: unknown): unknown {
  const handlers: unknown[] = loggers.handlers;
  if (method === 'registerLogHandler') {
    handlers.push(payload);
    return undefined;
  }
  if (method === 'unregisterLogHandler') {
    const index = handlers.indexOf(payload);
    if (index !== -1) handlers.splice(index, 1);
    return undefined;
  }
  if (method === 'getLogger') return { info: (read: Read) => hsLogger('info', read) };
  const text = typeof payload === 'function' ? hsInvoke(payload, []) : payload;
  console.info(text);
  for (let i = 0; i < handlers.length; i++) hsInvoke(handlers[i], [method, text]);
  return undefined;
}

// A missing JS service stays a visible, named limitation. Don't emulate a successful side effect.
export function hsUnavailable(name: string) {
  throw new Error('Unsupported on the BrightScript adapter: ' + name);
}
