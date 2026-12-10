import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const DEFAULT_VIDEO_CAPTURE_TIMEOUT_SECONDS = 180;

export type VideoCapturePlatform = 'roku' | 'web';
export type VideoCaptureSource = 'avfoundation' | 'macos-screen' | 'macos-window';
export type VideoCaptureStopReason = 'requested' | 'timeout' | 'signal' | 'shutdown' | 'process-exit' | 'start-failed';
export type VideoCaptureState = 'recording' | 'stopping' | 'completed' | 'failed';

export interface VideoCaptureRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StartVideoCaptureOptions {
  platform: VideoCapturePlatform;
  source?: VideoCaptureSource;
  cwd?: string;
  outputPath?: string;
  timeoutSeconds?: number;
  /** AVFoundation video device name or index. Auto-selects the only non-screen input. */
  videoDevice?: string;
  /** Optional AVFoundation audio device name or index. */
  audioDevice?: string;
  frameRate?: number;
  videoBitrate?: string;
  /** macOS display number used by screencapture. Defaults to 1. */
  display?: number;
  /** macOS CoreGraphics window ID used by screencapture. */
  windowId?: number;
  /** Resolve a macOS window by application name when windowId is omitted. */
  application?: string;
  /** Optional substring used when resolving a window within application. */
  windowTitle?: string;
  rect?: VideoCaptureRect;
  showCursor?: boolean;
  showClicks?: boolean;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
}

export interface VideoCaptureMarker {
  name: string;
  atMs: number;
  createdAt: string;
  details?: Record<string, unknown>;
}

export interface ResolvedVideoCapturePlan {
  platform: VideoCapturePlatform;
  source: VideoCaptureSource;
  cwd: string;
  outputPath: string;
  manifestPath: string;
  timeoutSeconds: number;
  command: string;
  args: string[];
  readyPattern?: RegExp;
  readyDelayMs?: number;
  videoDevice?: string;
  audioDevice?: string;
  windowId?: number;
  env: NodeJS.ProcessEnv;
}

export interface VideoCaptureStatus {
  id: string;
  state: VideoCaptureState;
  platform: VideoCapturePlatform;
  source: VideoCaptureSource;
  outputPath: string;
  manifestPath: string;
  timeoutSeconds: number;
  startedAt: string;
  elapsedMs: number;
  pid?: number;
  videoDevice?: string;
  audioDevice?: string;
  windowId?: number;
  markers: VideoCaptureMarker[];
  stopReason?: VideoCaptureStopReason;
  error?: string;
}

export interface VideoCaptureResult extends VideoCaptureStatus {
  state: 'completed' | 'failed';
  finishedAt: string;
  durationMs: number;
  exitCode: number | null;
  exitSignal: NodeJS.Signals | null;
  bytesWritten: number;
}

export interface AvFoundationDeviceList {
  video: Array<{ index: string; name: string }>;
  audio: Array<{ index: string; name: string }>;
}

export interface VideoCaptureDependencies {
  spawnProcess?: typeof spawn;
  listAvFoundationDevices?: (cwd: string, env: NodeJS.ProcessEnv) => Promise<AvFoundationDeviceList>;
  resolveMacWindowId?: (application: string, windowTitle: string | undefined, cwd: string, env: NodeJS.ProcessEnv) => Promise<number>;
  now?: () => number;
}

const MAX_CAPTURE_LOG_CHARS = 32_000;
const START_TIMEOUT_MS = 10_000;
const STOP_GRACE_MS = 5_000;

export class VideoCaptureSession {
  readonly id = randomUUID();
  readonly completed: Promise<VideoCaptureResult>;
  private readonly startedAtMs: number;
  private readonly markers: VideoCaptureMarker[] = [];
  private readonly now: () => number;
  private readonly child: ChildProcessWithoutNullStreams;
  private resolveCompleted!: (result: VideoCaptureResult) => void;
  private state: VideoCaptureState = 'recording';
  private stopReason?: VideoCaptureStopReason;
  private error?: string;
  private logTail = '';
  private timeout?: NodeJS.Timeout;
  private forceStopTimeout?: NodeJS.Timeout;
  private result?: VideoCaptureResult;
  private finalizing?: Promise<void>;

  private constructor(
    readonly plan: ResolvedVideoCapturePlan,
    child: ChildProcessWithoutNullStreams,
    now: () => number,
  ) {
    this.child = child;
    this.now = now;
    this.startedAtMs = now();
    this.completed = new Promise(resolve => {
      this.resolveCompleted = resolve;
    });
  }

  static async start(
    plan: ResolvedVideoCapturePlan,
    dependencies: VideoCaptureDependencies = {},
  ): Promise<VideoCaptureSession> {
    await fs.promises.mkdir(path.dirname(plan.outputPath), { recursive: true });
    await fs.promises.rm(plan.outputPath, { force: true });
    const spawnProcess = dependencies.spawnProcess ?? spawn;
    const child = spawnProcess(plan.command, plan.args, {
      cwd: plan.cwd,
      env: plan.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    }) as ChildProcessWithoutNullStreams;
    const session = new VideoCaptureSession(plan, child, dependencies.now ?? Date.now);
    session.observeProcess();
    try {
      await session.waitUntilReady();
    } catch (error) {
      session.error = error instanceof Error ? error.message : String(error);
      await session.stop('start-failed');
      throw error;
    }
    session.timeout = setTimeout(() => {
      void session.stop('timeout');
    }, plan.timeoutSeconds * 1_000);
    return session;
  }

  status(): VideoCaptureStatus {
    return {
      id: this.id,
      state: this.state,
      platform: this.plan.platform,
      source: this.plan.source,
      outputPath: this.plan.outputPath,
      manifestPath: this.plan.manifestPath,
      timeoutSeconds: this.plan.timeoutSeconds,
      startedAt: new Date(this.startedAtMs).toISOString(),
      elapsedMs: this.result?.durationMs ?? Math.max(0, this.now() - this.startedAtMs),
      pid: this.child.pid,
      videoDevice: this.plan.videoDevice,
      audioDevice: this.plan.audioDevice,
      windowId: this.plan.windowId,
      markers: [...this.markers],
      stopReason: this.stopReason,
      error: this.error,
    };
  }

  addMarker(name: string, details?: Record<string, unknown>): VideoCaptureMarker {
    if (this.state !== 'recording') {
      throw new Error(`Cannot add a marker while capture ${this.id} is ${this.state}.`);
    }
    const createdAtMs = this.now();
    const marker: VideoCaptureMarker = {
      name: name.trim(),
      atMs: Math.max(0, createdAtMs - this.startedAtMs),
      createdAt: new Date(createdAtMs).toISOString(),
      ...(details ? { details } : {}),
    };
    if (!marker.name) throw new Error('Video capture marker name must not be empty.');
    this.markers.push(marker);
    return marker;
  }

  async stop(reason: VideoCaptureStopReason = 'requested'): Promise<VideoCaptureResult> {
    if (this.result) return this.result;
    if (this.state === 'stopping') return this.completed;
    this.state = 'stopping';
    this.stopReason = reason;
    if (this.timeout) clearTimeout(this.timeout);
    if (this.child.exitCode === null && this.child.signalCode === null) {
      this.child.kill('SIGINT');
      this.forceStopTimeout = setTimeout(() => {
        if (this.child.exitCode === null && this.child.signalCode === null) {
          this.child.kill('SIGKILL');
        }
      }, STOP_GRACE_MS);
    } else {
      await this.finalize(this.child.exitCode, this.child.signalCode);
    }
    return this.completed;
  }

  private observeProcess(): void {
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    const append = (chunk: string | Buffer): void => {
      this.logTail = `${this.logTail}${String(chunk)}`.slice(-MAX_CAPTURE_LOG_CHARS);
    };
    this.child.stdout.on('data', append);
    this.child.stderr.on('data', append);
    this.child.once('error', error => {
      this.error = `Unable to run ${this.plan.command}: ${error.message}`;
      void this.finalize(null, null);
    });
    this.child.once('exit', (code, signal) => {
      if (!this.stopReason) this.stopReason = 'process-exit';
      void this.finalize(code, signal);
    });
  }

  private async waitUntilReady(): Promise<void> {
    if (!this.plan.readyPattern) {
      await waitForDelayOrExit(this.child, this.plan.readyDelayMs ?? 400, () => this.logTail);
      return;
    }
    await waitForOutputOrExit(this.child, this.plan.readyPattern, START_TIMEOUT_MS, () => this.logTail);
  }

  private async finalize(code: number | null, signal: NodeJS.Signals | null): Promise<void> {
    if (this.result) return;
    if (this.finalizing) return this.finalizing;
    this.finalizing = this.performFinalize(code, signal);
    return this.finalizing;
  }

  private async performFinalize(code: number | null, signal: NodeJS.Signals | null): Promise<void> {
    if (this.timeout) clearTimeout(this.timeout);
    if (this.forceStopTimeout) clearTimeout(this.forceStopTimeout);
    const finishedAtMs = this.now();
    let bytesWritten = 0;
    try {
      bytesWritten = (await fs.promises.stat(this.plan.outputPath)).size;
    } catch {
      // The failure is reported in the manifest below.
    }
    const expectedSignal = this.stopReason !== undefined && this.stopReason !== 'process-exit';
    if (!this.error && bytesWritten === 0) {
      this.error = `Capture produced no video at ${this.plan.outputPath}.`;
    }
    if (!this.error && code !== 0 && !expectedSignal) {
      this.error = `${this.plan.command} exited with code ${String(code)}${this.logTail ? `: ${lastUsefulLine(this.logTail)}` : '.'}`;
    }
    this.state = this.error ? 'failed' : 'completed';
    const result: VideoCaptureResult = {
      ...this.status(),
      state: this.state,
      finishedAt: new Date(finishedAtMs).toISOString(),
      durationMs: Math.max(0, finishedAtMs - this.startedAtMs),
      exitCode: code,
      exitSignal: signal,
      bytesWritten,
    };
    this.result = result;
    try {
      await fs.promises.writeFile(this.plan.manifestPath, `${JSON.stringify(result, null, 2)}\n`);
    } catch (error) {
      result.state = 'failed';
      result.error = `Unable to write capture manifest ${this.plan.manifestPath}: ${String(error)}`;
      this.state = 'failed';
    }
    this.resolveCompleted(result);
  }
}

export class VideoCaptureManager {
  private readonly sessions = new Map<string, VideoCaptureSession>();
  private activeSessionId?: string;

  constructor(private readonly dependencies: VideoCaptureDependencies = {}) {}

  async start(options: StartVideoCaptureOptions): Promise<VideoCaptureSession> {
    const active = this.active();
    if (active && ['recording', 'stopping'].includes(active.status().state)) {
      throw new Error(`Video capture ${active.id} is already active. Stop it before starting another capture.`);
    }
    const plan = await resolveVideoCapturePlan(options, this.dependencies);
    const session = await VideoCaptureSession.start(plan, this.dependencies);
    this.sessions.set(session.id, session);
    this.activeSessionId = session.id;
    void session.completed.then(() => {
      if (this.activeSessionId === session.id) this.activeSessionId = undefined;
      this.pruneCompletedSessions();
    });
    return session;
  }

  active(): VideoCaptureSession | undefined {
    return this.activeSessionId ? this.sessions.get(this.activeSessionId) : undefined;
  }

  get(sessionId?: string): VideoCaptureSession | undefined {
    return sessionId ? this.sessions.get(sessionId) : this.active();
  }

  list(): VideoCaptureStatus[] {
    return [...this.sessions.values()].map(session => session.status());
  }

  async stop(sessionId?: string, reason: VideoCaptureStopReason = 'requested'): Promise<VideoCaptureResult> {
    const session = this.get(sessionId);
    if (!session) throw new Error(sessionId ? `Unknown video capture session ${sessionId}.` : 'No video capture is active.');
    return session.stop(reason);
  }

  async stopAll(reason: VideoCaptureStopReason = 'shutdown'): Promise<VideoCaptureResult[]> {
    const active = [...this.sessions.values()].filter(session => ['recording', 'stopping'].includes(session.status().state));
    return Promise.all(active.map(session => session.stop(reason)));
  }

  private pruneCompletedSessions(): void {
    const completed = [...this.sessions.values()].filter(session => !['recording', 'stopping'].includes(session.status().state));
    for (const session of completed.slice(0, Math.max(0, completed.length - 20))) {
      this.sessions.delete(session.id);
    }
  }
}

export const videoCaptureManager = new VideoCaptureManager();

export async function startVideoCapture(
  options: StartVideoCaptureOptions,
  dependencies: VideoCaptureDependencies = {},
): Promise<VideoCaptureSession> {
  const plan = await resolveVideoCapturePlan(options, dependencies);
  return VideoCaptureSession.start(plan, dependencies);
}

export async function resolveVideoCapturePlan(
  options: StartVideoCaptureOptions,
  dependencies: VideoCaptureDependencies = {},
): Promise<ResolvedVideoCapturePlan> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const timeoutSeconds = resolveTimeoutSeconds(options.timeoutSeconds);
  const source = resolveVideoCaptureSource(options);
  assertSourcePlatform(source, options.platform);
  const outputPath = path.resolve(cwd, options.outputPath ?? defaultCaptureOutputPath(options.platform, source));
  const manifestPath = `${outputPath}.capture.json`;
  const env = { ...process.env, ...options.env } as NodeJS.ProcessEnv;

  if (source === 'avfoundation') {
    const videoDevice = options.videoDevice ?? await selectAvFoundationVideoDevice(
      cwd,
      env,
      dependencies.listAvFoundationDevices ?? listAvFoundationDevices,
    );
    const input = options.audioDevice ? `${videoDevice}:${options.audioDevice}` : videoDevice;
    return {
      platform: options.platform,
      source,
      cwd,
      outputPath,
      manifestPath,
      timeoutSeconds,
      command: 'ffmpeg',
      args: [
        '-hide_banner', '-y',
        '-f', 'avfoundation',
        '-framerate', String(resolvePositiveInteger(options.frameRate, 30, 'frameRate')),
        '-i', input,
        '-c:v', 'h264_videotoolbox',
        '-b:v', options.videoBitrate ?? '12M',
        '-pix_fmt', 'yuv420p',
        ...(options.audioDevice ? ['-c:a', 'aac'] : ['-an']),
        outputPath,
      ],
      readyPattern: /Output #0|Press \[q\] to stop/i,
      videoDevice,
      audioDevice: options.audioDevice,
      env,
    };
  }

  const windowId = source === 'macos-window'
    ? await resolveWindowId(options, cwd, env, dependencies)
    : undefined;
  const rect = options.rect;
  return {
    platform: options.platform,
    source,
    cwd,
    outputPath,
    manifestPath,
    timeoutSeconds,
    command: 'screencapture',
    args: [
      '-v', '-x', `-V${timeoutSeconds}`,
      ...(source === 'macos-window' ? [`-l${windowId}`] : [`-D${resolvePositiveInteger(options.display, 1, 'display')}`]),
      ...(rect ? [`-R${rect.x},${rect.y},${rect.width},${rect.height}`] : []),
      ...(options.showCursor ? ['-C'] : []),
      ...(options.showClicks ? ['-k'] : []),
      outputPath,
    ],
    readyDelayMs: 500,
    windowId,
    env,
  };
}

export function resolveVideoCaptureSource(options: StartVideoCaptureOptions): VideoCaptureSource {
  if (options.source) return options.source;
  if (options.windowId || options.application) return 'macos-window';
  if (options.platform === 'web' || options.display || options.rect) return 'macos-screen';
  return 'avfoundation';
}

export function parseAvFoundationDevices(output: string): AvFoundationDeviceList {
  const devices: AvFoundationDeviceList = { video: [], audio: [] };
  let section: keyof AvFoundationDeviceList | undefined;
  for (const line of output.split(/\r?\n/)) {
    if (/AVFoundation video devices:/i.test(line)) {
      section = 'video';
      continue;
    }
    if (/AVFoundation audio devices:/i.test(line)) {
      section = 'audio';
      continue;
    }
    const match = line.match(/\[(\d+)\]\s+(.+)$/);
    if (section && match) devices[section].push({ index: match[1], name: match[2].trim() });
  }
  return devices;
}

export async function listAvFoundationDevices(cwd: string, env: NodeJS.ProcessEnv): Promise<AvFoundationDeviceList> {
  const output = await new Promise<string>((resolve, reject) => {
    execFile('ffmpeg', ['-hide_banner', '-f', 'avfoundation', '-list_devices', 'true', '-i', ''], {
      cwd,
      env,
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      const combined = `${stdout ?? ''}\n${stderr ?? ''}`;
      if (!combined.includes('AVFoundation video devices:')) {
        reject(new Error(
          error && 'code' in error && error.code === 'ENOENT'
            ? 'ffmpeg is required for AVFoundation capture but was not found on PATH.'
            : `Unable to list AVFoundation capture devices with ffmpeg: ${lastUsefulLine(combined) || String(error)}`,
        ));
        return;
      }
      resolve(combined);
    });
  });
  return parseAvFoundationDevices(output);
}

export async function resolveMacWindowId(
  application: string,
  windowTitle: string | undefined,
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<number> {
  const script = [
    'on run argv',
    'set appName to item 1 of argv',
    'set titleFilter to item 2 of argv',
    'tell application "System Events"',
    'if not (exists process appName) then error "Application is not running: " & appName',
    'tell process appName',
    'repeat with candidateWindow in windows',
    'set candidateTitle to ""',
    'try',
    'set candidateTitle to name of candidateWindow as text',
    'end try',
    'if titleFilter is "" or candidateTitle contains titleFilter then',
    'try',
    'return value of attribute "AXWindowNumber" of candidateWindow as text',
    'end try',
    'end if',
    'end repeat',
    'end tell',
    'end tell',
    'error "No matching capturable window found"',
    'end run',
  ].join('\n');
  const stdout = await new Promise<string>((resolve, reject) => {
    execFile('osascript', ['-e', script, application, windowTitle ?? ''], {
      cwd,
      env,
      encoding: 'utf8',
    }, (error, result, stderr) => {
      if (error) {
        reject(new Error(
          `Unable to resolve a ${application} window${windowTitle ? ` containing ${JSON.stringify(windowTitle)}` : ''}. ` +
          `Grant Accessibility permission to the terminal/agent, or pass windowId directly. ${lastUsefulLine(stderr)}`,
        ));
        return;
      }
      resolve(result);
    });
  });
  const windowId = Number(stdout.trim());
  if (!Number.isInteger(windowId) || windowId <= 0) {
    throw new Error(`macOS returned an invalid window ID for ${application}: ${JSON.stringify(stdout.trim())}.`);
  }
  return windowId;
}

export function defaultCaptureOutputPath(platform: VideoCapturePlatform, source: VideoCaptureSource, now = new Date()): string {
  const timestamp = now.toISOString().replace(/[:.]/g, '-');
  const extension = source === 'macos-screen' || source === 'macos-window' ? 'mov' : 'mp4';
  return path.join('recordings', `${platform}-${timestamp}.${extension}`);
}

function resolveTimeoutSeconds(value: number | undefined): number {
  const resolved = value ?? DEFAULT_VIDEO_CAPTURE_TIMEOUT_SECONDS;
  if (!Number.isInteger(resolved) || resolved <= 0) {
    throw new Error('Video capture timeoutSeconds must be a positive integer.');
  }
  return resolved;
}

function resolvePositiveInteger(value: number | undefined, fallback: number, name: string): number {
  const resolved = value ?? fallback;
  if (!Number.isInteger(resolved) || resolved <= 0) {
    throw new Error(`Video capture ${name} must be a positive integer.`);
  }
  return resolved;
}

function assertSourcePlatform(source: VideoCaptureSource, platform: VideoCapturePlatform): void {
  if (platform !== 'roku' && platform !== 'web') throw new Error('Capture supports only Roku or its web simulator.');
  if (!['avfoundation', 'macos-screen', 'macos-window'].includes(source)) throw new Error('Unsupported capture source.');
  if ((source === 'macos-screen' || source === 'macos-window') && process.platform !== 'darwin') {
    throw new Error(`${source} capture requires macOS.`);
  }
  if (source === 'avfoundation' && process.platform !== 'darwin') {
    throw new Error('AVFoundation capture requires macOS.');
  }
}

async function selectAvFoundationVideoDevice(
  cwd: string,
  env: NodeJS.ProcessEnv,
  listDevices: (cwd: string, env: NodeJS.ProcessEnv) => Promise<AvFoundationDeviceList>,
): Promise<string> {
  const devices = await listDevices(cwd, env);
  const external = devices.video.filter(device => !/^Capture screen\b/i.test(device.name));
  if (external.length === 1) return external[0].index;
  const likelyCaptureCards = external.filter(device => /capture|usb video|hdmi/i.test(device.name));
  if (likelyCaptureCards.length === 1) return likelyCaptureCards[0].index;
  if (external.length === 0) {
    throw new Error('No external AVFoundation video input was found. Pass videoDevice or use macos-screen/macos-window capture.');
  }
  throw new Error(
    `Multiple AVFoundation video inputs are available: ${external.map(device => `${device.name} (${device.index})`).join(', ')}. Pass videoDevice explicitly.`,
  );
}

async function resolveWindowId(
  options: StartVideoCaptureOptions,
  cwd: string,
  env: NodeJS.ProcessEnv,
  dependencies: VideoCaptureDependencies,
): Promise<number> {
  if (options.windowId !== undefined) return resolvePositiveInteger(options.windowId, 0, 'windowId');
  if (!options.application?.trim()) {
    throw new Error('macos-window capture requires windowId or application.');
  }
  return (dependencies.resolveMacWindowId ?? resolveMacWindowId)(
    options.application.trim(),
    options.windowTitle?.trim() || undefined,
    cwd,
    env,
  );
}

function waitForOutputOrExit(
  child: ChildProcessWithoutNullStreams,
  pattern: RegExp,
  timeoutMs: number,
  output: () => string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = (): void => {
      clearTimeout(timeout);
      child.stdout.off('data', onData);
      child.stderr.off('data', onData);
      child.off('exit', onExit);
      child.off('error', onError);
    };
    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onData = (): void => {
      if (pattern.test(output())) finish();
    };
    const onExit = (code: number | null): void => finish(new Error(
      `Capture process exited before recording started (code ${String(code)}): ${lastUsefulLine(output())}`,
    ));
    const onError = (error: Error): void => finish(error);
    const timeout = setTimeout(() => finish(new Error(
      `Timed out after ${timeoutMs}ms waiting for ${child.spawnfile} to start recording: ${lastUsefulLine(output())}`,
    )), timeoutMs);
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', onExit);
    child.once('error', onError);
    onData();
  });
}

function waitForDelayOrExit(
  child: ChildProcessWithoutNullStreams,
  delayMs: number,
  output: () => string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const onExit = (code: number | null): void => {
      clearTimeout(timeout);
      reject(new Error(`Capture process exited before recording started (code ${String(code)}): ${lastUsefulLine(output())}`));
    };
    const onError = (error: Error): void => {
      clearTimeout(timeout);
      reject(error);
    };
    const timeout = setTimeout(() => {
      child.off('exit', onExit);
      child.off('error', onError);
      resolve();
    }, delayMs);
    child.once('exit', onExit);
    child.once('error', onError);
  });
}

function lastUsefulLine(output: string): string {
  return output.split(/\r?\n/).map(line => line.trim()).filter(Boolean).at(-1) ?? '';
}
