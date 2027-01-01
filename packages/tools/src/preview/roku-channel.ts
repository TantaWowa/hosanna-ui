import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RokuDeploy } from 'roku-deploy/dist/RokuDeploy';
import { LogLevel } from 'roku-deploy/dist/Logger';
import { createInstalledRokuLaunchUrls, runInstalledRokuLaunch } from '../run/installed-roku-launch';
import type { ChannelSnapshot } from './channel';
import { PreviewInputError } from './input';

// The caller owns the exclusive lease throughout install, launch and capture.
// No target discovery, workspace credentials or browser-controlled device API.
export async function launchRokuChannel(
  channel: ChannelSnapshot,
  lease: { host: string; password: string; signal: AbortSignal }
) {
  const { host, password, signal } = lease;
  signal.throwIfAborted();
  if (!isIPv4(host) || !password) throw new Error('Expected a leased Roku and installer password.');
  if (!channel?.manifest) throw new PreviewInputError('Select a channel with a root manifest for Roku.');
  if (channel.containsDebugFiles)
    throw new PreviewInputError('The ZIP contains debug files. Supply a clean ZIP or select the staged channel.');

  const outDir = mkdtempSync(join(tmpdir(), 'hst-channel-'));
  try {
    const outFile = 'channel.zip';
    const path = join(outDir, outFile);
    writeFileSync(path, channel.zip(), { flag: 'wx', mode: 0o600 });
    const sha256 = createHash('sha256').update(readFileSync(path)).digest('hex');
    if (sha256 !== channel.sha256) throw new Error('Channel ZIP changed before sideload.');
    // roku-deploy otherwise reads deployment overrides from the working directory.
    const project = join(outDir, 'options.json');
    writeFileSync(project, '{}', { flag: 'wx', mode: 0o600 });
    try {
      await new RokuDeploy().publish({
        project,
        host,
        password,
        outDir,
        outFile,
        autoLaunch: false,
        deleteInstalledChannel: false,
        failOnCompileError: true,
        logLevel: LogLevel.off,
        timeout: 20_000,
      });
    } catch {
      throw new Error('Roku sideload failed. Check device access and channel compilation.');
    }
    signal.throwIfAborted();
    const urls = createInstalledRokuLaunchUrls({ deviceIp: host, appId: 'dev' });
    urls.launchUrl += channel.search;
    await runInstalledRokuLaunch(urls, (url, init) =>
      fetch(url, { ...init, redirect: 'error', signal: AbortSignal.any([signal, init.signal]) })
    );
    return sha256;
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}
