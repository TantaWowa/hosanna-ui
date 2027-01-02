// hs:exclude-from-platform roku
import type { AppLifecycleState } from '@hs-src/hosanna-bridge-lib/system-services';

export const DEVICE_CAPABILITY_IDS = [
  'touch',
  'mouse',
  'keyboard',
  'hardwareKeyboard',
  'remote',
  'gamepad',
  'wifi',
  'ethernet',
  'screenReader',
  'captions',
  'reducedMotion',
  'memoryPressure',
  'deepLinks',
  'hdr',
  'hdmi',
] as const;

export type DeviceCapabilityId = typeof DEVICE_CAPABILITY_IDS[number];

export type DeviceCapabilityGroup =
  | 'Hardware'
  | 'Input'
  | 'Connectivity'
  | 'Services'
  | 'Accessibility'
  | 'System'
  | 'Output';

export interface DeviceCapabilityDefinition {
  id: DeviceCapabilityId;
  label: string;
  description: string;
  group: DeviceCapabilityGroup;
  keywords: readonly string[];
  control: 'toggle';
}

export interface DeviceCapabilityStatus {
  /** Whether the emulated device class implements the capability. */
  supported: boolean;
  /** Whether that implementation is currently usable. */
  available: boolean;
}

export type WebDeviceEmulationConnectionType = 'wifi' | 'ethernet' | 'none' | 'unknown';
export type WebDeviceMemoryLevel = 'Normal' | 'Low' | 'Critical' | 'Unknown';
export type WebDeviceCaptionsMode = 'Off' | 'On' | 'Instant replay';

export interface WebDeviceEmulationIdentity {
  manufacturer?: string;
  model: string;
  displayName: string;
  modelType: string;
  osVersion: string;
  locale: string;
  countryCode: string;
  timeZone: string;
  clockFormat: '12hr' | '24hr';
}

export interface WebDeviceEmulationNetworkState {
  connected: boolean;
  linkStatus: boolean;
  internetReachable: boolean;
  connectionType: WebDeviceEmulationConnectionType;
  ipAddrs?: Record<string, string>;
  externalIp?: string;
}

export interface WebDeviceEmulationLifecycleState {
  state: AppLifecycleState;
}

export interface WebDeviceEmulationAccessibilityState {
  screenReaderEnabled: boolean;
  captionsMode: WebDeviceCaptionsMode;
  reducedMotion: boolean;
}

export interface WebDeviceEmulationMemoryState {
  level: WebDeviceMemoryLevel;
  usagePercent?: number;
}

export interface WebDeviceEmulationOutputState {
  hdr: boolean;
  hdmiConnected: boolean;
}

export interface WebDeviceEmulationRuntime {
  network: WebDeviceEmulationNetworkState;
  lifecycle: WebDeviceEmulationLifecycleState;
  accessibility: WebDeviceEmulationAccessibilityState;
  memory: WebDeviceEmulationMemoryState;
  output: WebDeviceEmulationOutputState;
}

export interface WebDeviceEmulationSnapshot {
  revision: number;
  presetId?: string;
  profileId: string;
  identity: WebDeviceEmulationIdentity;
  capabilities: Record<DeviceCapabilityId, DeviceCapabilityStatus>;
  runtime: WebDeviceEmulationRuntime;
}

export interface WebDeviceEmulationProfileMatch {
  presetIds?: readonly string[];
  os?: readonly string[];
  formFactors?: readonly string[];
  previewGroups?: readonly string[];
}

export interface WebDeviceEmulationProfile {
  id: string;
  label: string;
  description: string;
  match: WebDeviceEmulationProfileMatch;
  identity: WebDeviceEmulationIdentity;
  supported: Partial<Record<DeviceCapabilityId, boolean>>;
  runtime: WebDeviceEmulationRuntime;
}

export type WebDeviceCapabilityPatch = Partial<Record<
  DeviceCapabilityId,
  boolean | Partial<Pick<DeviceCapabilityStatus, 'available'>>
>>;

export interface WebDeviceEmulationPatch {
  identity?: Partial<WebDeviceEmulationIdentity>;
  capabilities?: WebDeviceCapabilityPatch;
  runtime?: {
    network?: Partial<WebDeviceEmulationNetworkState>;
    lifecycle?: Partial<WebDeviceEmulationLifecycleState>;
    accessibility?: Partial<WebDeviceEmulationAccessibilityState>;
    memory?: Partial<WebDeviceEmulationMemoryState>;
    output?: Partial<WebDeviceEmulationOutputState>;
  };
}

export type WebDeviceEmulationTrigger =
  | { type: 'memoryPressure'; level: 'Low' | 'Critical' }
  | { type: 'input'; parameters: Record<string, string> }
  | { type: 'deepLink'; url: string; mediaType: string; contentId: string };

export interface WebDeviceEmulationChange {
  reason: 'profile' | 'patch' | 'reset';
  /** Dot-separated paths requested by the mutation, or `*` for a full reset. */
  changedPaths: readonly string[];
  previous: WebDeviceEmulationSnapshot;
  snapshot: WebDeviceEmulationSnapshot;
}

export type WebDeviceEmulationListener = (change: WebDeviceEmulationChange) => void;
export type WebDeviceEmulationTriggerListener = (
  trigger: WebDeviceEmulationTrigger,
  snapshot: WebDeviceEmulationSnapshot,
) => void;
