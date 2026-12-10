import type { RunPlatform, RunTargetInput } from '../run/types.js';
import type { VideoCaptureRect, VideoCaptureSource } from '../capture/video-capture.js';

export type HosannaTestTargetKind = 'web' | 'device' | 'sim';

export interface HosannaTestTargetContext {
  platform: RunPlatform;
  target: HosannaTestTargetKind;
  appConfig?: string;
}

export interface HosannaTestTargetSelector {
  platform?: RunPlatform | readonly RunPlatform[];
  target?: HosannaTestTargetKind | readonly HosannaTestTargetKind[];
  appConfig?: string | readonly string[];
}

export type HosannaTestBuildConfigPrimitive = string | number | boolean | null;
export type HosannaTestBuildConfigValue =
  | HosannaTestBuildConfigPrimitive
  | readonly HosannaTestBuildConfigValue[]
  | { readonly [key: string]: HosannaTestBuildConfigValue };
export type HosannaTestBuildConfigOverlay = { readonly [key: string]: HosannaTestBuildConfigValue };
export type HosannaTestBuildConfigFactory = (
  target: HosannaTestTargetContext,
) => HosannaTestBuildConfigOverlay;

export type HosannaTestPurchaseOutcome = 'success' | 'cancelled' | 'failed';

export type HosannaTestCapability =
  | 'remote'
  | 'touch'
  | 'text'
  | 'deepLink'
  | 'screenshot'
  | 'registry'
  | 'logs';

export interface HosannaTestCapabilities {
  remote: boolean;
  touch: boolean;
  text: boolean;
  deepLink: boolean;
  screenshot: boolean;
  registry: boolean;
  logs: boolean;
}

export interface HosannaTestStatus {
  testRunId: string;
  appId: string;
  platform: string;
  appConfig?: string;
  phase: 'booting' | 'root-mounted' | 'ready';
  currentScreenId?: string;
  capabilities: HosannaTestCapabilities;
}

export interface HosannaTestSessionDescriptor {
  version: 1;
  testRunId: string;
  appId: string;
  /** Debug-proxy registry id when transport fallback differs from the app's identity. */
  debuggerAppId?: string;
  appName: string;
  platform: RunPlatform;
  target: 'web' | 'device' | 'sim';
  appConfig?: string;
  managementHost: string;
  managementPort: number;
  extensionPort: number;
  webAppPort?: number;
  deviceAppPort?: number;
  vitePort?: number;
  url?: string;
  browserCdpEndpoint?: string;
  browserLogPath?: string;
  /** Path relative to the run artifact directory. */
  videoPath?: string;
  videoMimeType?: 'video/webm' | 'video/mp4' | 'video/quicktime';
  rokuLogPath?: string;
  rokuIp?: string;
  rokuChannelId?: string;
  nativeLaunchArgs?: Record<string, string>;
  testDebugHost?: string;
  capabilities: HosannaTestCapabilities;
  startedAt: number;
}

export interface HosannaTestRuntimeExit {
  code: number | null;
  signal: NodeJS.Signals | null;
}

export interface HosannaTestRelaunchOptions {
  deepLink?: Record<string, string>;
}

export interface HosannaTestRuntime {
  descriptor: HosannaTestSessionDescriptor;
  exit: Promise<HosannaTestRuntimeExit>;
  relaunch(options?: HosannaTestRelaunchOptions): Promise<void>;
  stop(): Promise<void>;
}

export interface SecretReference {
  readonly kind: 'environment-secret';
  readonly environmentVariable: string;
}

export type SecretDefinitions = Record<string, SecretReference>;

export interface ResolvedSecret {
  readonly label: string;
  reveal(): string;
  toString(): string;
  toJSON(): string;
}

export type ResolvedSecrets<T extends SecretDefinitions> = {
  readonly [K in keyof T]: ResolvedSecret;
};

export interface HosannaTestPreconditionContext<
  TSecrets extends SecretDefinitions = SecretDefinitions,
  TServices extends Record<string, unknown> = Record<string, unknown>,
> {
  hs: import('./client.js').HosannaTestClient<TSecrets, TServices>;
  secrets: ResolvedSecrets<TSecrets>;
  services: TServices;
}

export type HosannaTestPrecondition<
  TSecrets extends SecretDefinitions = SecretDefinitions,
  TServices extends Record<string, unknown> = Record<string, unknown>,
> = (context: HosannaTestPreconditionContext<TSecrets, TServices>) => Promise<void> | void;

export interface HosannaTestConfig<
  TSecrets extends SecretDefinitions = SecretDefinitions,
  TServices extends Record<string, unknown> = Record<string, unknown>,
> {
  cwd: string;
  appName: string;
  platform?: RunPlatform;
  target?: RunTargetInput;
  environment?: string;
  appConfig?: string;
  /**
   * Non-secret, test-only values merged last into the resolved build config.
   * A factory may return different overlays for Roku devices and the browser
   * emulator. Production launches reject it.
   */
  buildConfig?: HosannaTestBuildConfigOverlay | HosannaTestBuildConfigFactory;
  device?: string;
  headless?: boolean;
  /**
   * Per-stage lifecycle timeout, including browser navigation through load.
   * Defaults to 60 seconds; a positive HS_TEST_TIMEOUT_MS overrides this value.
   * Separate from Vitest test/hook timeouts and individual assertion waits.
   */
  timeoutMs?: number;
  /**
   * App lifecycle phases that allow the test session to start and relaunch to
   * complete. Defaults to `['ready']`. Include an earlier phase only for a
   * deterministic startup state whose UI is intentionally terminal, such as a
   * blocking initialization dialog; test assertions must still wait for that
   * specific UI.
   */
  startupReadyPhases?: readonly HosannaTestStatus['phase'][];
  artifactDirectory?: string;
  report?: {
    /** Title shown in the generated JSON and HTML reports. */
    title?: string;
  };
  /** Record the complete owned run. Browser targets use Playwright WebM; Roku devices use HST capture. */
  video?: boolean | {
    /** Defaults to true when the object form is supplied. */
    enabled?: boolean;
    /** Browser-only recording size. Defaults to the browser viewport (1920x1080). */
    size?: {
      width: number;
      height: number;
    };
    /** Standalone capture source for Roku devices. Defaults from the platform. */
    source?: VideoCaptureSource;
    /** Defaults to 180 seconds for Roku capture. */
    timeoutSeconds?: number;
    videoDevice?: string;
    audioDevice?: string;
    frameRate?: number;
    videoBitrate?: string;
    display?: number;
    windowId?: number;
    application?: string;
    windowTitle?: string;
    rect?: VideoCaptureRect;
    showCursor?: boolean;
    showClicks?: boolean;
  };
  screenshot?: {
    /** Wait for the command-plane hierarchy and focus to settle before capture. Defaults to true. */
    waitForStable?: boolean;
    /** Maximum time spent waiting for a stable frame. Defaults to 10 seconds. */
    timeoutMs?: number;
    /** Required unchanged hierarchy/focus duration. Defaults to 300ms. */
    stableMs?: number;
    /** Extra host/device render-settle time after command-plane stability. */
    settleMs?: number;
    /** Minimum spacing between screenshots from the same test client. */
    minIntervalMs?: number;
  };
  defaultPrecondition?: string;
  preconditions?: Record<string, HosannaTestPrecondition<TSecrets, TServices>>;
  secrets?: TSecrets;
  services?: TServices;
  ports?: {
    vite?: number;
    webApp?: number;
    deviceApp?: number;
    extension?: number;
    management?: number;
    browser?: number;
  };
  roku?: {
    ip?: string;
    channelId?: string;
    hscProject?: string;
    developerPasswordEnvironmentVariable?: string;
  };
}

export interface HosannaControlState {
  id?: string;
  testId?: string;
  _hid?: string;
  name?: string;
  visible?: boolean;
  enabled?: boolean;
  canReceiveFocus?: boolean;
  isFocused?: boolean;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  state?: Record<string, unknown>;
  children?: HosannaControlState[];
  [key: string]: unknown;
}

export type HosannaImageLoadStatus = 'none' | 'loading' | 'ready' | 'failed' | string;

export interface HosannaImageState {
  id?: string;
  testId?: string;
  uri: string;
  loadStatus: HosannaImageLoadStatus;
  visible?: boolean;
  width: number;
  height: number;
  loadWidth: number;
  loadHeight: number;
  bitmapWidth?: number;
  bitmapHeight?: number;
}

export interface HosannaImageAssertionOptions {
  uri?: string | RegExp;
  width?: number;
  height?: number;
  loadWidth?: number;
  loadHeight?: number;
  minWidth?: number;
  minHeight?: number;
  minLoadWidth?: number;
  minLoadHeight?: number;
  /** Decoded bitmap dimensions are required by default; set false only for runtimes that cannot expose them. */
  requireBitmapSize?: boolean;
}

export interface HosannaCollectionCell {
  index: number;
  rowIndex?: number;
  cellTitle?: string;
  cellContentId?: string;
  item?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface HosannaCollectionRow {
  index: number;
  dataSourceRowId?: string;
  dataSourceRowType?: string;
  dataSourceSettingsKey?: string;
  dataSourceItemCount: number;
  rowLabel?: string;
  cells: HosannaCollectionCell[];
  [key: string]: unknown;
}

export interface HosannaCollectionState {
  id?: string;
  _hid?: string;
  focusedRowIndex: number;
  focusedItemIndex: number;
  totalRowCount: number;
  serializedRowCount: number;
  rowsTruncatedInPayload: boolean;
  rows: HosannaCollectionRow[];
  [key: string]: unknown;
}

export interface HosannaWaitOptions {
  timeoutMs?: number;
  intervalMs?: number;
  stableMs?: number;
  description?: string;
}

export interface HosannaProofRecord {
  version: 1;
  testRunId: string;
  testName: string;
  name: string;
  description?: string;
  platform: RunPlatform;
  target: HosannaTestTargetKind;
  appConfig?: string;
  capturedAt: number;
  screenshotPath: string;
  screen?: string;
  focus?: HosannaControlState;
  controls?: Record<string, HosannaControlState | { error: string }>;
  images?: Record<string, HosannaImageState | { error: string }>;
  hierarchyPath?: string;
  logsPath?: string;
}
