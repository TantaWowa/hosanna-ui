import { fork } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { userInfo } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { previewURL } from './previewSources';

export interface PreviewTarget {
  input: string;
  workspace: string;
  launch: Record<string, string>;
}

// Pick the same Explorer item the user would debug. HST validates the
// selected directory, including ambiguous project roots and symbolic links.
export function previewInputForEditor(file: string, workspace: string) {
  const script = /\.brs$/i.test(file);
  if (!script && !/\.xml$/i.test(file)) { return; }
  const path = relative(workspace, file);
  if (isAbsolute(path) || path === '..' || path.startsWith('..' + sep)) { return; }
  const folders = path.split(sep).slice(0, -1);
  while (folders.length) {
    const name = folders.pop();
    if (name === 'components' || (script && name === 'source')) {
      const root = join(workspace, ...folders);
      if (lstatSync(join(root, 'manifest'), { throwIfNoEntry: false })?.isFile() &&
        lstatSync(join(root, 'source'), { throwIfNoEntry: false })?.isDirectory()) { return root; }
    }
  }
  return script ? file : undefined;
}

// Use a user-selected installation or the npm hst on PATH. In particular,
// never run npx, an executable in the channel, a shell or a package script.
export function findPreviewWorker(configured: string, development?: string) {
  const roots = configured ? [configured] : development ? [development] : [];
  if (!configured) {
    for (const dir of (process.env.PATH ?? '').split(delimiter)) {
      if (!isAbsolute(dir)) { continue; }
      const bin = join(dir, 'hst');
      if (!existsSync(bin)) { continue; }
      const cli = realpathSync(bin);
      roots.push(dirname(dirname(cli)));
      if (process.platform === 'win32') { roots.push(join(dir, 'node_modules/@tantawowa/hosanna-tools')); }
    }
  }
  for (const root of roots) {
    if (!isAbsolute(root)) { continue; }
    const worker = join(root, 'dist/preview/debug-session.js');
    if (!existsSync(worker)) { continue; }
    const metadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    if (metadata.name === '@tantawowa/hosanna-tools') { return worker; }
  }
  throw new Error('Set Hosanna UI: Preview Tools Path in User Settings to the matching built Hosanna Tools folder.');
}

interface Reply {
  identity: string;
  error?: string;
  url?: string;
  files?: string[];
}

export interface PreviewSession {
  worker: string;
  target: PreviewTarget;
  url: URL;
  identity: string;
  files: Set<string>;
  closed: Promise<void>;
  dispose(): Promise<void>;
}

export async function startPreviewSession(
  worker: string, target: PreviewTarget, signal: AbortSignal, previous?: PreviewSession
): Promise<PreviewSession> {
  signal.throwIfAborted();
  const child = fork(worker, [], {
    cwd: dirname(worker), execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', HOME: userInfo().homedir, NODE_OPTIONS: undefined }
  });
  // On an IPC-only fork Node can emit exit without close after disconnect.
  const closed = new Promise<void>(resolve => {
    child.once('exit', () => resolve());
    child.once('error', () => { if (!child.pid) { resolve(); } });
  });
  async function dispose() {
    if (child.connected) { child.disconnect(); }
    // Compilation can block the child's event loop before it sees disconnect.
    const timer = setTimeout(() => child.kill(), 1000);
    try { await closed; } finally { clearTimeout(timer); }
  }
  const cancel = () => child.kill();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const result = await new Promise<Reply>((resolve, reject) => {
      child.once('message', resolve);
      child.once('error', reject);
      child.once('exit', () => reject(signal.reason ?? new Error('The HST debug process ended before launch.')));
      child.send({ ...target, previous: previous?.identity }, error => { if (error) { reject(error); } });
    });
    signal.throwIfAborted();
    if (result.error) { throw new Error(result.error); }
    if (previous && previous.identity === result.identity && !result.url) {
      await dispose();
      return previous;
    }
    if (!result.identity || !result.url || !Array.isArray(result.files)) {
      throw new Error('Incompatible Hosanna Tools. Select the matching HST installation.');
    }
    return {
      worker, target, identity: result.identity, url: previewURL(result.url), files: new Set(result.files), closed, dispose
    };
  } catch (error) {
    await dispose();
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
