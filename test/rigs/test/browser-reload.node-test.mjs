import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { createServer } from 'vite';

test('propagates screen edits to a full reload through the browser app entry', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hosanna-reload-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const framework = resolve(import.meta.dirname, '../../../src');
  const source = join(root, 'src');
  const globals = '/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts';
  const screen = '/src-generated/runtime/solid/Counter.ts';
  mkdirSync(join(source, 'app'), { recursive: true });
  mkdirSync(join(root, 'src-generated/runtime/solid'), { recursive: true });
  symlinkSync(join(framework, 'hosanna-bridge-targets'), join(source, 'hosanna-bridge-targets'), 'junction');
  writeFileSync(join(source, 'index.ts'), `import '${globals}'; import '/src/app/index.ts';`);
  writeFileSync(join(source, 'app/index.ts'), `import '${screen}';`);
  writeFileSync(join(root, screen), 'export const Counter = () => 0;');

  const server = await createServer({
    root, configFile: false, logLevel: 'silent',
    resolve: { preserveSymlinks: true, alias: { '@hs-src': framework } },
    server: { watch: null, preTransformRequests: false },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const client = server.environments.client;
  for (const url of ['/src/index.ts', globals, '/src/app/index.ts', screen]) {
    await client.transformRequest(url);
  }
  const app = await client.moduleGraph.getModuleByUrl('/src/app/index.ts');
  assert.ok([...app.importers].some(mod => mod.url === globals), 'nested index modules remain available to classMap');
  const send = t.mock.method(client.hot, 'send');
  const counter = await client.moduleGraph.getModuleByUrl(screen);
  await client.reloadModule(counter);
  assert.deepEqual(send.mock.calls.map(call => call.arguments[0].type), ['full-reload']);
});
