import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { startDebugPreview } from './debug-session';

const servers: Server[] = [];
const code = 'sub Main(args)\n  print args.name\nend sub';
let root: string;
let workspace: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'hst editor '));
  workspace = join(root, 'Roku #1');
  mkdirSync(workspace);
});

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>(done => server.close(() => done()));
  }
  rmSync(root, { recursive: true, force: true });
});

async function start(input: string, launch = { name: 'East Bay' }, previous?: string, port = 0) {
  const result = await startDebugPreview({ input, workspace, launch, previous, port });
  if (result.server) servers.push(result.server);
  return result;
}

it('serves one immutable debug snapshot and only reuses matching input, output and launch values', async () => {
  mkdirSync(join(workspace, 'source'));
  const file = join(workspace, 'source/Main.brs');
  writeFileSync(join(workspace, 'manifest'), 'title=Channel');
  writeFileSync(file, code);
  const { identity, url, files } = await start(workspace);
  expect(files).toEqual([pathToFileURL(file).href]);
  expect(new URL(url).searchParams.get('name')).toBe('East Bay');
  expect((await (await fetch(url + '&start=yes')).text())).toContain('app.js');
  const map = await (await fetch(new URL('/app.js.map', url))).json();
  expect(map.sources).toContain(files[0]);
  expect(map.ignoreList).toHaveLength(1);
  expect(await start(workspace, undefined, identity)).toEqual({ identity });
  const changed = await start(workspace, { name: '${env:HOME}' }, identity);
  expect(changed.identity).not.toBe(identity);
  expect(changed.url).not.toContain('${');
  writeFileSync(join(workspace, 'asset.txt'), 'new');
  expect((await start(workspace, undefined, identity)).identity).not.toBe(identity);
  writeFileSync(file, code.replace('name', 'day'));
  expect((await start(workspace, undefined, identity)).identity).not.toBe(identity);
  expect(await (await fetch(new URL('/app.js.map', url))).json()).toEqual(map);
});

it('separates identical ZIPs, grants no workspace paths to ZIPs and rejects an occupied port', async () => {
  const input = join(workspace, 'a.zip');
  const second = join(workspace, 'b.zip');
  const zip = zipSync({ 'source/Main.brs': strToU8(code) });
  writeFileSync(input, zip);
  writeFileSync(second, zip);
  const { identity, files } = await start(input);
  expect(files).toEqual([]);
  expect((await start(second, undefined, identity)).identity).not.toBe(identity);
  const busy = createServer((_, res) => res.end('unrelated server'));
  servers.push(busy);
  busy.listen(0, '127.0.0.1');
  await once(busy, 'listening');
  const address = busy.address();
  if (!address || typeof address === 'string') throw Error('Expected loopback address');
  await expect(start(input, undefined, undefined, address.port)).rejects.toMatchObject({ code: 'EADDRINUSE' });
  expect(await (await fetch('http://127.0.0.1:' + address.port)).text()).toBe('unrelated server');
});

it('validates the target before building and preserves original diagnostics', async () => {
  const target = join(workspace, 'Launch Case.brs');
  writeFileSync(target, code);
  expect((await start(target)).files).toEqual([pathToFileURL(target).href]);
  const outside = join(root, 'main.brs');
  writeFileSync(outside, code);
  await expect(start(outside)).rejects.toThrow(/workspace/);
  symlinkSync(root, join(workspace, 'link'), 'dir');
  await expect(start(join(workspace, 'link/main.brs'))).rejects.toThrow(/workspace/);
  writeFileSync(target, 'sub Main()\n  x = )\nend sub');
  await expect(start(target)).rejects.toThrow(/Launch%20Case.brs:2:/);
  const js = join(workspace, 'main.js');
  writeFileSync(js, 'throw Error()');
  await expect(start(js)).rejects.toThrow(/BrightScript/);
});
