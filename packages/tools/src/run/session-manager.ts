import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { RunPlatform, RunPlatformInput, RunSession, RunSessionLiveness, RunTargetKind } from './types.js';
import { canonicalizeRunPlatform } from './types.js';

export interface RecordRunSessionOptions {
  sessionDir?: string;
  cwd: string;
  appName: string;
  platform: RunPlatformInput;
  target: RunTargetKind;
  pid: number;
  liveness?: RunSessionLiveness;
  deviceId?: string;
  deviceName?: string;
  ports?: RunSession['ports'];
  url?: string;
}

export interface FindMatchingRunSessionOptions {
  sessionDir?: string;
  cwd: string;
  appName: string;
  platform: RunPlatformInput;
  target: RunTargetKind;
  deviceId?: string;
}

export interface FindWebRunSessionByPortOptions {
  sessionDir?: string;
  cwd: string;
  vitePort: number;
}

export function getDefaultRunSessionDir(homeDir = os.homedir()): string {
  return path.join(homeDir, '.hosanna-tools', 'sessions');
}

export function recordRunSession(options: RecordRunSessionOptions): RunSession {
  const sessionDir = options.sessionDir ?? getDefaultRunSessionDir();
  fs.mkdirSync(sessionDir, { recursive: true });
  const platform = canonicalizeRunPlatform(options.platform);
  if (!platform) throw new Error(`Unsupported run-session platform: ${String(options.platform)}`);
  const session: RunSession = {
    id: createSessionId(options.cwd, options.appName, platform, options.target, options.deviceId),
    cwd: path.resolve(options.cwd),
    appName: options.appName,
    platform,
    target: options.target,
    pid: options.pid,
    liveness: options.liveness ?? 'process',
    deviceId: options.deviceId,
    deviceName: options.deviceName,
    ports: options.ports ?? {},
    url: options.url,
    startedAt: new Date().toISOString(),
  };
  fs.writeFileSync(sessionPath(sessionDir, session.id), JSON.stringify(session, null, 2) + '\n', 'utf8');
  return session;
}

export function findMatchingRunSession(options: FindMatchingRunSessionOptions): RunSession | undefined {
  const sessionDir = options.sessionDir ?? getDefaultRunSessionDir();
  const cwd = path.resolve(options.cwd);
  const platform = canonicalizeRunPlatform(options.platform);
  if (!platform) return undefined;

  for (const session of readLiveSessions(sessionDir)) {
    if (
      path.resolve(session.cwd) === cwd &&
      session.appName === options.appName &&
      session.platform === platform &&
      session.target === options.target &&
      (options.deviceId === undefined || session.deviceId === options.deviceId)
    ) {
      return session;
    }
  }

  return undefined;
}

export function findWebRunSessionByPort(options: FindWebRunSessionByPortOptions): RunSession | undefined {
  const sessionDir = options.sessionDir ?? getDefaultRunSessionDir();
  const cwd = path.resolve(options.cwd);
  return readLiveSessions(sessionDir).find(session =>
    session.target === 'web' &&
    path.resolve(session.cwd) === cwd &&
    session.ports.vite === options.vitePort
  );
}

function createSessionId(cwd: string, appName: string, platform: RunPlatform, target: RunTargetKind, deviceId?: string): string {
  const hash = crypto.createHash('sha1').update(path.resolve(cwd)).digest('hex').slice(0, 10);
  const device = deviceId ? `-${sanitize(deviceId)}` : '';
  return `${sanitize(appName)}-${platform}-${target}${device}-${hash}`;
}

function sanitize(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '') || 'app';
}

function sessionPath(sessionDir: string, id: string): string {
  return path.join(sessionDir, `${id}.json`);
}

function readSession(filePath: string): RunSession | undefined {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as RunSession & { platform?: unknown };
    if (!parsed || typeof parsed !== 'object' || typeof parsed.pid !== 'number') return undefined;
    if (!parsed.cwd || !parsed.appName || !parsed.platform || !parsed.target) return undefined;
    const platform = canonicalizeRunPlatform(parsed.platform);
    if (!platform) return undefined;
    return { ...parsed, platform } as RunSession;
  } catch {
    return undefined;
  }
}

function readLiveSessions(sessionDir: string): RunSession[] {
  if (!fs.existsSync(sessionDir)) return [];
  const sessions: RunSession[] = [];
  for (const fileName of fs.readdirSync(sessionDir)) {
    if (!fileName.endsWith('.json')) continue;
    const filePath = path.join(sessionDir, fileName);
    const session = readSession(filePath);
    if (!session || ((session.liveness ?? 'process') === 'process' && !isPidLive(session.pid))) {
      fs.rmSync(filePath, { force: true });
      continue;
    }
    sessions.push(session);
  }
  return sessions;
}

function isPidLive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
