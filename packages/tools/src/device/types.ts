export type DeviceType = 'roku';

export type DeviceSource = 'discovered' | 'devices-file' | 'env' | 'explicit';

export type LineTransform = (line: string) => string | Promise<string>;

export interface Device {
  type: DeviceType;
  id: string;
  ip?: string;
  name: string;
  source: DeviceSource;
  online?: boolean;
  isDefault?: boolean;
  isPreferred?: boolean;
  password?: string;
  raw?: unknown;
}

export interface DeviceDiscoveryOptions {
  cwd: string;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
}

export interface DeviceRunOptions {
  cwd: string;
  type: DeviceType;
  device?: string;
  resolvedDevice?: Device;
  noBuild?: boolean;
  noLogs?: boolean;
  buildCmd?: string;
  appId?: string;
  appPackage?: string;
  sourceRoot?: string;
  sourceMapRoot?: string;
  files?: string[];
  logs?: boolean;
  logOutput?: boolean;
  applySourceMapToPaths?: boolean;
  deployTimeoutMs?: number;
  logConnectTimeoutMs?: number;
  installerPassword?: string;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
}

export interface DeviceRunResult {
  device: Device;
}

export interface LogStreamHandle {
  stop(): void;
  onLine?(transform: LineTransform): void;
}

export interface DeviceDriver {
  readonly types: readonly DeviceType[];
  discover(opts: DeviceDiscoveryOptions): Promise<Device[]>;
  build?(device: Device, opts: DeviceRunOptions): Promise<void>;
  deploy(device: Device, opts: DeviceRunOptions): Promise<void>;
  launch(device: Device, opts: DeviceRunOptions): Promise<void>;
  inspect?(device: Device, opts: DeviceRunOptions): Promise<void>;
  terminate?(device: Device, opts: DeviceRunOptions): Promise<void>;
  streamLogs?(device: Device, opts: DeviceRunOptions): LogStreamHandle;
}

export interface ResolveDeviceOptions {
  type: DeviceType;
  cwd: string;
  device?: string;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  isTTY?: boolean;
}
