import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { checkedPath, insideProject, PreviewInputError } from './input';
import {
  compileRecordingRules,
  createPreviewServiceRouter,
  createSessionServiceState,
  loadPreviewFixtures,
  loadRedactedRecording,
  resetSessionServiceState,
  validateDevEndpoint,
  type LoadedPreviewServiceConfig,
  type PreviewServiceRequest,
  type PreviewServiceResult,
  type PreviewServiceRouter,
  type SessionServiceHistoryEntry,
  type SessionServiceState,
} from './services';

export interface PreviewOsVersion {
  major: string;
  minor: string;
  revision: string;
  build: string;
}

export interface PreviewResolution {
  width: number;
  height: number;
  name: 'SD' | 'HD' | 'FHD';
}

export interface PreviewDevicePreset {
  id: string;
  model: string;
  modelDisplayName: string;
  modelType: 'STB' | 'TV';
  osVersion: PreviewOsVersion;
  version: string;
  graphicsPlatform: 'opengl';
  displayMode: string;
  videoMode: string;
  displayAspectRatio: '16x9' | '4x3';
  resolution: PreviewResolution;
  features: string[];
  countryCode: string;
  locale: string;
  connectionType: string;
  internetReachable: boolean;
  linkStatus: boolean;
  audioGuideEnabled: boolean;
  channelClientId: string;
  rida: string;
  ridaTrackingDisabled: boolean;
}

export interface PreviewPresetDefinition {
  name: string;
  device?: Partial<PreviewDevicePreset> | string;
  registry?: Record<string, Record<string, string>>;
  fixtures?: string;
  recordings?: string[];
  devEndpoints?: string[];
}

export interface PreviewSessionOptions {
  fixtures?: string;
  recordings?: string[];
  devEndpoints?: string[];
  preset?: string;
  sessionId?: string;
  reuseSession?: boolean;
  stateDir?: string;
  resetSession?: boolean;
  resources?: string;
}

export interface PreviewSessionSnapshot {
  sessionId: string;
  preset: string;
  reused: boolean;
  device: PreviewDevicePreset;
  registry: Record<string, Record<string, string>>;
  spaceAvailable: number;
  serviceHistory: SessionServiceHistoryEntry[];
}

export type PreviewRegistryOperation =
  | { op: 'read'; section: string; key: string }
  | { op: 'readMulti'; section: string; keys: string[] }
  | { op: 'write'; section: string; key: string; value: string }
  | { op: 'writeMulti'; section: string; values: Record<string, string> }
  | { op: 'delete'; section: string; key?: string }
  | { op: 'getSectionList' }
  | { op: 'getKeyList'; section: string }
  | { op: 'getSpaceAvailable' }
  | { op: 'flush' };

const SESSION_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;
const MAX_REQUEST_BYTES = 1024 * 1024;
const REGISTRY_BUDGET_BYTES = 32 * 1024;

export const BUILTIN_DEVICE_PRESETS: Readonly<Record<string, PreviewDevicePreset>> = {
  ultra: {
    id: 'ultra',
    model: '4850X',
    modelDisplayName: 'Ultra',
    modelType: 'STB',
    osVersion: { major: '16', minor: '0', revision: '4', build: '00000' },
    version: '489.04E00000A',
    graphicsPlatform: 'opengl',
    displayMode: '1080p',
    videoMode: '1080p',
    displayAspectRatio: '16x9',
    resolution: { width: 1920, height: 1080, name: 'FHD' },
    features: ['simulation_engine'],
    countryCode: 'US',
    locale: 'en_US',
    connectionType: 'WiredConnection',
    internetReachable: true,
    linkStatus: true,
    audioGuideEnabled: false,
    channelClientId: 'hst-sim-ultra',
    rida: '00000000-0000-4000-8000-000000004850',
    ridaTrackingDisabled: true,
  },
  'streaming-stick': {
    id: 'streaming-stick',
    model: '3820X',
    modelDisplayName: 'Streaming Stick 4K',
    modelType: 'STB',
    osVersion: { major: '16', minor: '0', revision: '4', build: '00000' },
    version: '489.04E00000A',
    graphicsPlatform: 'opengl',
    displayMode: '1080p',
    videoMode: '1080p',
    displayAspectRatio: '16x9',
    resolution: { width: 1920, height: 1080, name: 'FHD' },
    features: ['simulation_engine'],
    countryCode: 'US',
    locale: 'en_US',
    connectionType: 'WiFiConnection',
    internetReachable: true,
    linkStatus: true,
    audioGuideEnabled: false,
    channelClientId: 'hst-sim-stick',
    rida: '00000000-0000-4000-8000-000000003820',
    ridaTrackingDisabled: true,
  },
  'express-hd': {
    id: 'express-hd',
    model: '3960X',
    modelDisplayName: 'Express',
    modelType: 'STB',
    osVersion: { major: '15', minor: '1', revision: '0', build: '00000' },
    version: '489.04E00000A',
    graphicsPlatform: 'opengl',
    displayMode: '720p',
    videoMode: '720p',
    displayAspectRatio: '16x9',
    resolution: { width: 1280, height: 720, name: 'HD' },
    features: ['simulation_engine'],
    countryCode: 'US',
    locale: 'en_US',
    connectionType: 'WiFiConnection',
    internetReachable: true,
    linkStatus: true,
    audioGuideEnabled: false,
    channelClientId: 'hst-sim-express',
    rida: '00000000-0000-4000-8000-000000003960',
    ridaTrackingDisabled: true,
  },
  'sd-tv': {
    id: 'sd-tv',
    model: '7000X',
    modelDisplayName: 'Roku TV',
    modelType: 'TV',
    osVersion: { major: '15', minor: '1', revision: '0', build: '00000' },
    version: '489.04E00000A',
    graphicsPlatform: 'opengl',
    displayMode: '480p',
    videoMode: '480p',
    displayAspectRatio: '4x3',
    resolution: { width: 720, height: 480, name: 'SD' },
    features: ['simulation_engine'],
    countryCode: 'US',
    locale: 'en_US',
    connectionType: 'WiFiConnection',
    internetReachable: true,
    linkStatus: true,
    audioGuideEnabled: false,
    channelClientId: 'hst-sim-sdtv',
    rida: '00000000-0000-4000-8000-000000007000',
    ridaTrackingDisabled: true,
  },
};

function cloneDevice(device: PreviewDevicePreset): PreviewDevicePreset {
  return {
    ...device,
    osVersion: { ...device.osVersion },
    resolution: { ...device.resolution },
    features: [...device.features],
  };
}

function cloneRegistryData(data: Record<string, Record<string, string>>): Record<string, Record<string, string>> {
  const copy: Record<string, Record<string, string>> = {};
  for (const [section, entries] of Object.entries(data)) {
    copy[section] = { ...entries };
  }
  return copy;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function validateSessionId(sessionId: string): string {
  const trimmed = sessionId.trim();
  if (!SESSION_ID_PATTERN.test(trimmed) || trimmed === '.' || trimmed === '..' || trimmed.includes('..')) {
    throw new PreviewInputError(
      `Invalid preview session ID "${sessionId}". Use 1-64 letters, numbers, '.', '_' or '-' without "..".`
    );
  }
  return trimmed;
}

/**
 * Isolated per-session Roku registry store with 32 KiB UTF-8 budget.
 * Never reads or writes browser localStorage or original preset files.
 */
export class PreviewRegistryStore {
  private readonly sections = new Map<string, Map<string, string>>();
  private readonly encoder = new TextEncoder();
  private used = 0;

  constructor(initial?: Record<string, Record<string, string>>) {
    if (initial) this.restore(initial);
  }

  clear(): void {
    this.sections.clear();
    this.used = 0;
  }

  read(section: string, key: string): string | null {
    return this.sections.get(section)?.get(key) ?? null;
  }

  readMulti(section: string, keys: string[]): Record<string, string> {
    const result: Record<string, string> = {};
    for (const key of keys) {
      const value = this.read(section, key);
      if (value !== null) result[key] = value;
    }
    return result;
  }

  write(section: string, key: string, value: string): boolean {
    return this.writeMulti(section, { [key]: value });
  }

  writeMulti(section: string, values: Record<string, string>): boolean {
    const entries = this.sections.get(section) ?? new Map<string, string>();
    let needed = entries.size ? 0 : this.bytes(section);
    const changes = Object.entries(values);
    for (const [key, value] of changes) {
      if (typeof value !== 'string') return false;
      const previous = entries.get(key);
      needed += this.bytes(value) + (previous === undefined ? this.bytes(key) : -this.bytes(previous));
    }
    if (needed > this.getSpaceAvailable()) return false;
    for (const [key, value] of changes) entries.set(key, value);
    if (entries.size) {
      this.sections.set(section, entries);
      this.used += needed;
    }
    return true;
  }

  delete(section: string, key?: string): boolean {
    const entries = this.sections.get(section);
    if (!entries) return false;
    if (key === undefined) {
      for (const [name, value] of entries) this.used -= this.bytes(name) + this.bytes(value);
    } else {
      const value = entries.get(key);
      if (value === undefined) return false;
      this.used -= this.bytes(key) + this.bytes(value);
      entries.delete(key);
      if (entries.size) return true;
    }
    this.used -= this.bytes(section);
    return this.sections.delete(section);
  }

  getSectionList(): string[] {
    return Array.from(this.sections.keys());
  }

  getKeyList(section: string): string[] {
    return Array.from(this.sections.get(section)?.keys() ?? []);
  }

  getSpaceAvailable(): number {
    return REGISTRY_BUDGET_BYTES - this.used;
  }

  snapshot(): Record<string, Record<string, string>> {
    const out: Record<string, Record<string, string>> = {};
    for (const [section, entries] of this.sections) {
      out[section] = Object.fromEntries(entries);
    }
    return out;
  }

  restore(data: Record<string, Record<string, string>>): void {
    this.clear();
    for (const [section, entries] of Object.entries(data)) {
      if (!isPlainRecord(entries)) {
        throw new PreviewInputError(`Registry preset section "${section}" must be an object of string values.`);
      }
      const normalized: Record<string, string> = {};
      for (const [k, v] of Object.entries(entries)) {
        if (typeof v !== 'string') {
          throw new PreviewInputError(`Registry preset value "${section}.${k}" must be a string.`);
        }
        normalized[k] = v;
      }
      if (!this.writeMulti(section, normalized)) {
        throw new PreviewInputError(`Registry preset exceeds 32 KiB Roku budget at section "${section}".`);
      }
    }
  }

  private bytes(value: string): number {
    return this.encoder.encode(value).length;
  }
}

function mergeDevicePreset(base: PreviewDevicePreset, patch?: Partial<PreviewDevicePreset>): PreviewDevicePreset {
  const next = cloneDevice(base);
  if (!patch) return next;
  if (patch.id !== undefined) next.id = String(patch.id);
  if (patch.model !== undefined) next.model = String(patch.model);
  if (patch.modelDisplayName !== undefined) next.modelDisplayName = String(patch.modelDisplayName);
  if (patch.modelType === 'STB' || patch.modelType === 'TV') next.modelType = patch.modelType;
  if (patch.osVersion) {
    next.osVersion = {
      major: String(patch.osVersion.major ?? next.osVersion.major),
      minor: String(patch.osVersion.minor ?? next.osVersion.minor),
      revision: String(patch.osVersion.revision ?? next.osVersion.revision),
      build: String(patch.osVersion.build ?? next.osVersion.build),
    };
  }
  if (patch.version !== undefined) next.version = String(patch.version);
  if (patch.displayMode !== undefined) next.displayMode = String(patch.displayMode);
  if (patch.videoMode !== undefined) next.videoMode = String(patch.videoMode);
  if (patch.displayAspectRatio === '16x9' || patch.displayAspectRatio === '4x3') {
    next.displayAspectRatio = patch.displayAspectRatio;
  }
  if (patch.resolution) {
    const width = Number(patch.resolution.width);
    const height = Number(patch.resolution.height);
    if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
      throw new PreviewInputError('Device preset resolution width and height must be positive integers.');
    }
    const name = patch.resolution.name ?? (height >= 1080 ? 'FHD' : height >= 720 ? 'HD' : 'SD');
    next.resolution = { width, height, name };
  }
  if (Array.isArray(patch.features)) next.features = patch.features.map(String);
  if (patch.countryCode !== undefined) next.countryCode = String(patch.countryCode);
  if (patch.locale !== undefined) next.locale = String(patch.locale);
  if (patch.connectionType !== undefined) next.connectionType = String(patch.connectionType);
  if (patch.internetReachable !== undefined) next.internetReachable = Boolean(patch.internetReachable);
  if (patch.linkStatus !== undefined) next.linkStatus = Boolean(patch.linkStatus);
  if (patch.audioGuideEnabled !== undefined) next.audioGuideEnabled = Boolean(patch.audioGuideEnabled);
  if (patch.channelClientId !== undefined) next.channelClientId = String(patch.channelClientId);
  if (patch.rida !== undefined) next.rida = String(patch.rida);
  if (patch.ridaTrackingDisabled !== undefined) next.ridaTrackingDisabled = Boolean(patch.ridaTrackingDisabled);
  return next;
}

export interface ResolvedPreviewPreset {
  name: string;
  device: PreviewDevicePreset;
  registry: Record<string, Record<string, string>>;
  serviceConfig?: LoadedPreviewServiceConfig;
}

export function resolvePreviewPreset(presetArg?: string): ResolvedPreviewPreset {
  if (!presetArg) {
    return {
      name: 'ultra',
      device: cloneDevice(BUILTIN_DEVICE_PRESETS.ultra),
      registry: {},
    };
  }
  const lower = presetArg.toLowerCase();
  if (Object.hasOwn(BUILTIN_DEVICE_PRESETS, lower)) {
    return {
      name: lower,
      device: cloneDevice(BUILTIN_DEVICE_PRESETS[lower]),
      registry: {},
    };
  }

  const hashIndex = presetArg.indexOf('#');
  const filePart = hashIndex >= 0 ? presetArg.slice(0, hashIndex) : presetArg;
  const selectedName = hashIndex >= 0 ? presetArg.slice(hashIndex + 1) : undefined;
  const fullPath = resolve(filePart);
  const stat = lstatSync(fullPath, { throwIfNoEntry: false });
  if (!stat || !stat.isFile()) {
    const builtins = Object.keys(BUILTIN_DEVICE_PRESETS).join(', ');
    throw new PreviewInputError(
      `Unknown preview preset "${presetArg}". Use a built-in preset (${builtins}) or a JSON preset file.`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(fullPath, 'utf8'));
  } catch {
    throw new PreviewInputError(`Invalid JSON in preview preset file: ${fullPath}`);
  }
  if (!isPlainRecord(parsed)) {
    throw new PreviewInputError(`Preview preset file must contain a JSON object: ${fullPath}`);
  }

  let def: PreviewPresetDefinition;
  if (isPlainRecord(parsed.presets)) {
    const catalog = parsed.presets as Record<string, PreviewPresetDefinition>;
    const names = Object.keys(catalog);
    const chosen = selectedName ?? (names.length === 1 ? names[0] : undefined);
    if (!chosen || !Object.hasOwn(catalog, chosen)) {
      throw new PreviewInputError(
        `Select a preset from ${fullPath} with "${filePart}#<name>". Available: ${names.join(', ')}`
      );
    }
    def = { ...catalog[chosen], name: catalog[chosen].name || chosen };
  } else {
    if (selectedName && parsed.name && String(parsed.name) !== selectedName) {
      throw new PreviewInputError(`Preset "${selectedName}" not found in ${fullPath}.`);
    }
    def = parsed as unknown as PreviewPresetDefinition;
  }

  const baseDir = dirname(fullPath);
  let device: PreviewDevicePreset;
  if (typeof def.device === 'string') {
    const key = def.device.toLowerCase();
    if (!Object.hasOwn(BUILTIN_DEVICE_PRESETS, key)) {
      throw new PreviewInputError(`Unknown base device preset "${def.device}" in ${fullPath}.`);
    }
    device = cloneDevice(BUILTIN_DEVICE_PRESETS[key]);
  } else if (isPlainRecord(def.device)) {
    const baseKey = typeof def.device.id === 'string' && Object.hasOwn(BUILTIN_DEVICE_PRESETS, def.device.id.toLowerCase())
      ? def.device.id.toLowerCase()
      : 'ultra';
    device = mergeDevicePreset(BUILTIN_DEVICE_PRESETS[baseKey], def.device as Partial<PreviewDevicePreset>);
  } else {
    device = cloneDevice(BUILTIN_DEVICE_PRESETS.ultra);
  }

  const registry: Record<string, Record<string, string>> = {};
  if (def.registry !== undefined) {
    if (!isPlainRecord(def.registry)) {
      throw new PreviewInputError(`Preset "registry" must be an object in ${fullPath}.`);
    }
    const validator = new PreviewRegistryStore();
    validator.restore(def.registry as Record<string, Record<string, string>>);
    Object.assign(registry, validator.snapshot());
  }

  let serviceConfig: LoadedPreviewServiceConfig | undefined;
  if (def.fixtures || def.recordings?.length || def.devEndpoints?.length) {
    const loaded: LoadedPreviewServiceConfig = { rules: [], devEndpoints: [] };
    if (def.fixtures) {
      const target = resolve(baseDir, def.fixtures);
      checkedPath(baseDir, target);
      const fromFixtures = loadPreviewFixtures(target);
      loaded.rules.push(...fromFixtures.rules);
      loaded.devEndpoints.push(...fromFixtures.devEndpoints);
    }
    if (def.recordings) {
      for (const rec of def.recordings) {
        const target = resolve(baseDir, rec);
        checkedPath(baseDir, target);
        const recording = loadRedactedRecording(target);
        loaded.rules.push(...compileRecordingRules(recording, target));
      }
    }
    if (def.devEndpoints) {
      for (const ep of def.devEndpoints) {
        loaded.devEndpoints.push(validateDevEndpoint(ep));
      }
    }
    serviceConfig = loaded;
  }

  return {
    name: String(def.name || selectedName || device.id),
    device,
    registry,
    serviceConfig,
  };
}

interface PersistedSessionState {
  version: 1;
  sessionId: string;
  preset: string;
  device: PreviewDevicePreset;
  registry: Record<string, Record<string, string>>;
}

export class PreviewSession {
  readonly sessionId: string;
  readonly presetName: string;
  readonly reuseEnabled: boolean;
  readonly router: PreviewServiceRouter;
  private readonly initialDevice: PreviewDevicePreset;
  private readonly initialRegistry: Record<string, Record<string, string>>;
  private readonly stateFile?: string;
  private readonly serviceState: SessionServiceState;
  private deviceState: PreviewDevicePreset;
  readonly registry: PreviewRegistryStore;
  private _reused = false;

  constructor(options: PreviewSessionOptions = {}) {
    if ((options.reuseSession || options.resetSession) && !options.sessionId) {
      throw new PreviewInputError('Explicit --session <id> is required when using --reuse-session or --reset-session.');
    }
    if (options.reuseSession && !options.stateDir) {
      throw new PreviewInputError('Explicit --state-dir <path> is required when using --reuse-session.');
    }
    this.sessionId = options.sessionId ? validateSessionId(options.sessionId) : randomUUID();
    const resolvedPreset = resolvePreviewPreset(options.preset);
    this.presetName = resolvedPreset.name;
    this.initialDevice = cloneDevice(resolvedPreset.device);
    this.initialRegistry = cloneRegistryData(resolvedPreset.registry);
    this.reuseEnabled = Boolean(options.reuseSession);
    this.serviceState = createSessionServiceState();

    this.router = createPreviewServiceRouter({
      fixtures: options.fixtures,
      recordings: options.recordings,
      devEndpoints: options.devEndpoints,
      resources: options.resources,
      extraConfig: resolvedPreset.serviceConfig,
    });

    if (options.stateDir) {
      const stateRoot = resolve(options.stateDir);
      const targetFile = join(stateRoot, `${this.sessionId}.session.json`);
      insideProject(stateRoot, targetFile);
      this.stateFile = targetFile;
    }

    this.deviceState = cloneDevice(this.initialDevice);
    this.registry = new PreviewRegistryStore(this.initialRegistry);

    if (options.resetSession && this.stateFile && existsSync(this.stateFile)) {
      rmSync(this.stateFile, { force: true });
    }

    if (this.reuseEnabled && this.stateFile && !options.resetSession && existsSync(this.stateFile)) {
      this.loadPersisted();
    }
  }

  get reused(): boolean {
    return this._reused;
  }

  get device(): PreviewDevicePreset {
    return cloneDevice(this.deviceState);
  }

  getSnapshot(): PreviewSessionSnapshot {
    return {
      sessionId: this.sessionId,
      preset: this.presetName,
      reused: this._reused,
      device: this.device,
      registry: this.registry.snapshot(),
      spaceAvailable: this.registry.getSpaceAvailable(),
      serviceHistory: this.serviceState.history.map(item => ({ ...item })),
    };
  }

  updateDevice(patch: Partial<PreviewDevicePreset>): PreviewDevicePreset {
    this.deviceState = mergeDevicePreset(this.deviceState, patch);
    this.persistIfEnabled();
    return this.device;
  }

  applyRegistryOperation(op: PreviewRegistryOperation): unknown {
    let result: unknown;
    switch (op.op) {
      case 'read':
        return this.registry.read(op.section, op.key);
      case 'readMulti':
        return this.registry.readMulti(op.section, op.keys);
      case 'write':
        result = this.registry.write(op.section, op.key, op.value);
        if (result) this.persistIfEnabled();
        return result;
      case 'writeMulti':
        result = this.registry.writeMulti(op.section, op.values);
        if (result) this.persistIfEnabled();
        return result;
      case 'delete':
        result = this.registry.delete(op.section, op.key);
        if (result) this.persistIfEnabled();
        return result;
      case 'getSectionList':
        return this.registry.getSectionList();
      case 'getKeyList':
        return this.registry.getKeyList(op.section);
      case 'getSpaceAvailable':
        return this.registry.getSpaceAvailable();
      case 'flush':
        this.persistIfEnabled();
        return true;
      default:
        throw new PreviewInputError('Unsupported registry operation.');
    }
  }

  dispatchServiceRequest(request: PreviewServiceRequest, signal?: AbortSignal): Promise<PreviewServiceResult> {
    return this.router.dispatch(request, this.serviceState, this.presetName, signal);
  }

  reset(): PreviewSessionSnapshot {
    this.deviceState = cloneDevice(this.initialDevice);
    this.registry.restore(this.initialRegistry);
    resetSessionServiceState(this.serviceState);
    this._reused = false;
    if (this.stateFile && existsSync(this.stateFile)) {
      rmSync(this.stateFile, { force: true });
    }
    return this.getSnapshot();
  }

  private loadPersisted(): void {
    if (!this.stateFile) return;
    const raw = JSON.parse(readFileSync(this.stateFile, 'utf8')) as PersistedSessionState;
    if (raw.version !== 1 || raw.sessionId !== this.sessionId) {
      throw new PreviewInputError(`Corrupt or mismatched persisted session file: ${this.stateFile}`);
    }
    this.deviceState = mergeDevicePreset(this.initialDevice, raw.device);
    this.registry.restore(raw.registry ?? {});
    this._reused = true;
  }

  private persistIfEnabled(): void {
    if (!this.reuseEnabled || !this.stateFile) return;
    mkdirSync(dirname(this.stateFile), { recursive: true });
    const payload: PersistedSessionState = {
      version: 1,
      sessionId: this.sessionId,
      preset: this.presetName,
      device: this.deviceState,
      registry: this.registry.snapshot(),
    };
    writeFileSync(this.stateFile, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  }
}

export function hasPreviewSessionOptions(options?: PreviewSessionOptions): boolean {
  if (!options) return false;
  return Boolean(
    options.fixtures ||
      options.recordings?.length ||
      options.devEndpoints?.length ||
      options.preset ||
      options.sessionId ||
      options.reuseSession ||
      options.stateDir ||
      options.resetSession
  );
}

export function previewSessionOptionsFromEnv(env: NodeJS.ProcessEnv = process.env): PreviewSessionOptions | undefined {
  const split = (value?: string) =>
    value
      ? value
          .split(',')
          .map(item => item.trim())
          .filter(Boolean)
      : undefined;
  const options: PreviewSessionOptions = {
    fixtures: env.HOSANNA_PREVIEW_FIXTURES?.trim() || undefined,
    recordings: split(env.HOSANNA_PREVIEW_RECORDINGS),
    devEndpoints: split(env.HOSANNA_PREVIEW_DEV_ENDPOINTS),
    preset: env.HOSANNA_PREVIEW_PRESET?.trim() || undefined,
    sessionId: env.HOSANNA_PREVIEW_SESSION?.trim() || undefined,
    reuseSession: env.HOSANNA_PREVIEW_REUSE_SESSION === 'true' || env.HOSANNA_PREVIEW_REUSE_SESSION === '1',
    stateDir: env.HOSANNA_PREVIEW_STATE_DIR?.trim() || undefined,
    resetSession: env.HOSANNA_PREVIEW_RESET_SESSION === 'true' || env.HOSANNA_PREVIEW_RESET_SESSION === '1',
  };
  return hasPreviewSessionOptions(options) ? options : undefined;
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_REQUEST_BYTES) {
        req.destroy();
        rejectBody(new PreviewInputError('Preview request body exceeded 1 MiB limit.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(text));
      } catch {
        rejectBody(new PreviewInputError('Expected valid JSON request body.'));
      }
    });
    req.on('error', rejectBody);
  });
}

function writeJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.writableEnded) return;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  res.end(JSON.stringify(payload));
}

export async function handlePreviewSessionHttp(
  req: IncomingMessage,
  res: ServerResponse,
  session: PreviewSession,
  previewId: string | undefined,
  subPath: string
): Promise<void> {
  const host = req.headers.host;
  const origin = host ? 'http://' + host : undefined;
  const secFetchSite = req.headers['sec-fetch-site'] as string | undefined;
  if (
    (req.headers.origin && req.headers.origin !== origin) ||
    (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') ||
    req.headers['x-hst-session'] !== session.sessionId ||
    (previewId && req.headers['x-preview'] !== previewId)
  ) {
    writeJson(res, 403, { error: 'Forbidden preview session request.' });
    return;
  }

  const route = subPath.split('?')[0];
  try {
    if (route === '/__hst/session' && req.method === 'GET') {
      writeJson(res, 200, session.getSnapshot());
      return;
    }
    if (route === '/__hst/session/reset' && req.method === 'POST') {
      writeJson(res, 200, session.reset());
      return;
    }
    if (route === '/__hst/session/device' && req.method === 'POST') {
      const patch = (await readJsonBody(req)) as Partial<PreviewDevicePreset>;
      writeJson(res, 200, { device: session.updateDevice(patch) });
      return;
    }
    if (route === '/__hst/session/registry' && req.method === 'POST') {
      const op = (await readJsonBody(req)) as PreviewRegistryOperation;
      const result = session.applyRegistryOperation(op);
      writeJson(res, 200, {
        result,
        spaceAvailable: session.registry.getSpaceAvailable(),
      });
      return;
    }
    if (route === '/__hst/service/request' && req.method === 'POST') {
      const body = (await readJsonBody(req)) as PreviewServiceRequest;
      const controller = new AbortController();
      const abortOnDisconnect = () => {
        if (!res.writableEnded) controller.abort();
      };
      req.once('aborted', abortOnDisconnect);
      res.once('close', abortOnDisconnect);
      try {
        const result = await session.dispatchServiceRequest(body, controller.signal);
        if (controller.signal.aborted || res.writableEnded) return;
        writeJson(res, 200, result);
      } finally {
        req.removeListener('aborted', abortOnDisconnect);
        res.removeListener('close', abortOnDisconnect);
      }
      return;
    }
    writeJson(res, 404, { error: 'Unknown preview session route.' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Preview session request failed.';
    writeJson(res, error instanceof PreviewInputError ? 400 : 500, { error: message });
  }
}
