import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { RokuDeploy } from 'roku-deploy/dist/RokuDeploy';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startDebugPreview } from './debug-session';
import { listenPreview, previewFiles } from './server';
import { launchRokuChannel } from './roku-channel';

let root: string;
const code = 'sub Main(args)\n  print args.lane\nend sub';
const manifest = 'title=Station\nui_resolutions=hd';
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const lease = { host: '192.0.2.1', password: 'test', signal: new AbortController().signal };

function write(name: string, data: string | Uint8Array) {
  const file = join(root, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
  return file;
}

function archive(extra = {}, level: 0 | 9 = 9) {
  return zipSync({ manifest: strToU8(manifest), 'source/main.brs': strToU8(code), ...extra }, { level });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'preview-channel-'));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  rmSync(root, { recursive: true, force: true });
});

it('publishes the original ZIP once and launches both targets with the same captured arguments', async () => {
  const original = archive();
  const input = write('original.zip', original);
  const args = { lane: 'East Bay + 2/3', day: '07', title: 'a=b&é', empty: '' };
  const preview = await previewFiles(input, undefined, true, args);
  const { channel } = preview;
  expect(channel.sha256).toBe(hash(original));
  expect(channel.manifest).toBe(manifest);
  expect(channel.sources).toEqual({ 'source/main.brs': 'pkg:/source/main.brs' });
  expect(channel.sourceMap).toBe(preview.routes.get('/app.js.map')[1]);
  expect(Object.isFrozen(channel)).toBe(true);
  const expected = { ...args };
  args.lane = 'other';
  const server = await listenPreview(preview, 0);
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Expected loopback address');
    const url = new URL('http://127.0.0.1:' + address.port + '/' + preview.search);
    expect(Object.fromEntries(url.searchParams)).toEqual(expected);
    for (const path of ['/', '/app.js', '/assets.zip']) {
      const response = await fetch(new URL(path, url));
      expect(response.headers.get('x-hst-channel-sha256')).toBe(hash(original));
      await response.arrayBuffer();
    }
    expect((await fetch(new URL('/channel.zip', url))).status).toBe(404);
    // Changing the selected file cannot replace a pending device launch.
    const next = archive({}, 0);
    write('original.zip', next);
    let upload: Uint8Array;
    let directory: string;
    const publish = vi.spyOn(RokuDeploy.prototype, 'publish').mockImplementation(async options => {
      directory = options.outDir;
      upload = readFileSync(join(directory, options.outFile));
      expect(JSON.parse(readFileSync(options.project, 'utf8'))).toEqual({});
      return { message: 'ok', results: {} };
    });
    const request = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', request);
    expect(await launchRokuChannel(channel, lease)).toBe(hash(original));
    expect(publish).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ host: lease.host, autoLaunch: false }));
    expect(Buffer.from(upload)).toEqual(Buffer.from(original));
    expect(existsSync(directory)).toBe(false);
    expect(request.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(['/keypress/Home', '/launch/dev']);
    expect(new URL(request.mock.calls[1][0]).search).toBe(url.search);
    expect(hash(readFileSync(input))).toBe(hash(next));
    expect((await previewFiles(input)).channel.sha256).toBe(hash(next));
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

it('includes backtrace data only in the local preview of scripts with catch blocks', async () => {
  for (const file of [write('main.brs', code), write('main.js', 'export function main() {}')]) {
    expect((await previewFiles(file)).routes.get('/')[1]).not.toContain('id="brs-frames"');
  }
  const source = 'sub Main()\n try\n  throw "offline"\n catch e\n  print e.message\n end try\nend sub';
  const original = archive({ 'source/main.brs': strToU8(source) });
  const preview = await previewFiles(write('original.zip', original));
  expect(preview.routes.get('/')[1]).toContain('id="brs-frames"');
  expect(preview.channel.sha256).toBe(hash(original));
  expect(Object.keys(unzipSync(preview.routes.get('/assets.zip')[1] as Uint8Array))).toEqual(['manifest']);
});

it('keeps launch timing out of the package and the app arguments', async () => {
  const input = write('timing.zip', archive({ manifest: strToU8(manifest + '\nsplash_min_time=1000') }));
  const args = { timing: 'user' };
  const fast = await previewFiles(input, undefined, true, args);
  const native = await previewFiles(input, undefined, true, args, 'native');
  expect(fast.timing).toBe('fast');
  expect(native.timing).toBe('native');
  expect(native.channel.sha256).toBe(fast.channel.sha256);
  expect(native.search).toBe('?timing=user');
  expect(native.routes.get('/assets.zip')).toEqual(fast.routes.get('/assets.zip'));
  for (const file of [write('main.brs', code), write('main.js', 'export function main() {}')]) {
    expect((await previewFiles(file, undefined, false, args, 'native')).timing).toBe('fast');
  }
});

it('includes ZIP byte identity in debug reuse even when decompressed contents are identical', async () => {
  const input = write('original.zip', archive());
  const request = { workspace: root, input, launch: {} };
  const first = await startDebugPreview(request);
  first.server.close();
  write('original.zip', archive({}, 0));
  const next = await startDebugPreview({ ...request, previous: first.identity });
  next.server?.close();
  expect(next.identity).not.toBe(first.identity);
});

it.each(['staged', 'rokudeploy.json', 'bsconfig.json'])(
  'builds one deterministic %s package without local maps',
  async kind => {
    const bs = kind === 'bsconfig.json';
    const src = write(bs ? 'source/main.bs' : 'source/main.brs', code);
    write('manifest', manifest);
    write('images/focus.png', 'first');
    write('source/main.brs.map', 'private');
    write('source/original.tsx', 'private');
    write('media/segment.ts', 'segment');
    write('.env', 'private');
    write('build.sh', 'private');
    if (kind !== 'staged') write(kind, '{"files":["manifest","source/**/*","images/**/*","media/**/*"]}');
    const input = kind === 'staged' ? root : join(root, kind);
    const { channel } = await previewFiles(input, undefined, true);
    const bytes = channel.zip();
    const files = unzipSync(bytes);
    expect(hash(bytes)).toBe(channel.sha256);
    expect(channel.paths).toEqual(Object.keys(files));
    expect(channel.assets).toEqual(['images/focus.png', 'media/segment.ts']);
    expect(channel.sources['source/main.brs']).toBe(pathToFileURL(src).href);
    expect(channel.sourceMap).toContain(pathToFileURL(src).href);
    expect(strFromU8(files['source/main.brs'])).not.toContain('sourceMappingURL');
    expect(channel.paths.join(' ')).not.toMatch(/\.map|\.tsx|\.env|\.sh|\.bs\b/);
    expect(strFromU8(files['images/focus.png'])).toBe('first');
    bytes.fill(0);
    expect(hash(channel.zip())).toBe(channel.sha256);
    expect((await previewFiles(input)).channel.sha256).toBe(channel.sha256);
    write('images/focus.png', 'second');
    const changed = (await previewFiles(input)).channel;
    expect(changed.sha256).not.toBe(channel.sha256);
    expect(strFromU8(unzipSync(changed.zip())['images/focus.png'])).toBe('second');
    expect(strFromU8(unzipSync(channel.zip())['images/focus.png'])).toBe('first');
  }
);

it('keeps the input untouched when a supplied ZIP has debug sources and cannot go to the device', async () => {
  const original = archive({ 'source/main.brs.map': strToU8('private') });
  const input = write('debug.zip', original);
  const { channel } = await previewFiles(input);
  const publish = vi.spyOn(RokuDeploy.prototype, 'publish').mockRejectedValue(Error('unexpected'));
  await expect(launchRokuChannel(channel, lease)).rejects.toThrow(/debug/i);
  expect(publish).not.toHaveBeenCalled();
  expect(hash(readFileSync(input))).toBe(hash(original));
  expect(hash(channel.zip())).toBe(hash(original));
});

it('cleans up failed installs and never retries by launching stale output', async () => {
  const { channel } = await previewFiles(write('original.zip', archive()));
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  const publish = vi.spyOn(RokuDeploy.prototype, 'publish').mockRejectedValue(Error('sensitive details'));
  await expect(launchRokuChannel(channel, lease)).rejects.toThrow(/^Roku sideload failed/);
  expect(existsSync(publish.mock.calls[0][0].outDir)).toBe(false);
  await expect(launchRokuChannel(channel, { ...lease, signal: AbortSignal.abort() })).rejects.toThrow();
  expect(publish).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
});

it('keeps BrighterScript diagnostics, emitted maps and offline responses out of the deployed archive', async () => {
  write('bsconfig.json', '{}');
  write('manifest', manifest);
  const src = write('source/main.bs', code);
  const unused = write('components/Unused.bs', 'sub unused()\nend sub');
  const resources = write('responses.zip', zipSync({ 'https/test.invalid/value': strToU8('offline') }));
  const { channel, routes } = await previewFiles(root, resources);
  expect(channel.diagnostics).toContainEqual(expect.stringContaining(pathToFileURL(unused).href + ':1:1 BS1013'));
  expect(JSON.parse(channel.maps['source/main.brs.map']).version).toBe(3);
  expect(channel.sources['source/main.brs']).toBe(pathToFileURL(src).href);
  expect(Object.keys(unzipSync(routes.get('/assets.zip')[1] as Uint8Array))).toContain('https://test.invalid/value');
  expect(channel.paths).toEqual(['components/Unused.brs', 'manifest', 'source/bslib.brs', 'source/main.brs']);
  for (const bytes of Object.values(unzipSync(channel.zip()))) {
    expect(strFromU8(bytes)).not.toMatch(/BS1013|test\.invalid|sourceMappingURL|file:\/\//);
  }
});

it('rejects missing manifests and changed bytes before device access', async () => {
  const publish = vi.spyOn(RokuDeploy.prototype, 'publish').mockRejectedValue(Error('unexpected'));
  const incomplete = (await previewFiles(write('script.zip', zipSync({ 'source/main.brs': strToU8(code) })))).channel;
  await expect(launchRokuChannel(incomplete, lease)).rejects.toThrow(/manifest/);
  const original = (await previewFiles(write('original.zip', archive()))).channel;
  await expect(launchRokuChannel({ ...original, zip: () => archive({}, 0) }, lease)).rejects.toThrow(/changed/);
  expect(publish).not.toHaveBeenCalled();
});

it.each(['manifest', 'rokudeploy.json'])('keeps a response ZIP inside %s out of package inputs', async selection => {
  write('manifest', manifest);
  write('source/main.brs', code);
  write('rokudeploy.json', '{"files":["manifest","source/**/*",{"src":"offline.zip","dest":"data/other.zip"}]}');
  const responses = write('offline.zip', zipSync({ 'https/test.invalid/value': strToU8('offline') }));
  const { channel, routes } = await previewFiles(join(root, selection), responses);
  expect(channel.paths).toEqual(['manifest', 'source/main.brs']);
  expect(Object.keys(unzipSync(routes.get('/assets.zip')[1] as Uint8Array)).sort()).toEqual([
    'https://test.invalid/value',
    'manifest',
  ]);
});

it('omits local map directives from staged output without editing the script or a supplied ZIP', async () => {
  write('manifest', manifest);
  const text = code + "\n'//# sourceMappingURL=file:///private/main.brs.map";
  const source = write('source/main.brs', text);
  const { channel } = await previewFiles(root);
  expect(strFromU8(unzipSync(channel.zip())['source/main.brs'])).toBe(code);
  expect(readFileSync(source, 'utf8')).toBe(text);
  const zip = archive({ 'source/main.brs': strToU8(text) });
  const original = (await previewFiles(write('original.zip', zip))).channel;
  expect(original.sha256).toBe(hash(zip));
  expect(original.containsDebugFiles).toBe(true);
});
