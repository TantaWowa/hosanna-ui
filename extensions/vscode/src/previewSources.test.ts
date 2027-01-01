import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fetchPreviewMap, preparePreview, previewURL } from './previewSources';

function sourceMap(...sources: string[]) {
  return {
    version: 3, file: 'app.js', mappings: 'AAAA', names: [],
    sources: ['hst:/preview-runtime.js', ...sources],
    sourcesContent: ['// Generated preview code', ...sources.map((_, i) => 'text ' + i)],
    ignoreList: [0]
  };
}

const opened: Array<Awaited<ReturnType<typeof preparePreview>>> = [];
afterEach(async () => {
  for (const session of opened.splice(0)) { await session.dispose(); }
});

describe('HST preview sources', () => {
  it('preserves the launch query without permitting debug configuration substitutions', () => {
    const url = previewURL('http://127.0.0.1:39521/?id=42&key=${env:HOME}');
    expect(url.searchParams.get('id')).toBe('42');
    expect(url.searchParams.get('key')).toBe('${env:HOME}');
    expect(url.href).not.toContain('${');
  });

  it.each(['https://127.0.0.1:8123/', 'http://example.test/', 'http://127.0.0.1:8080@other.test/',
    'http://localhost:8080/', 'file:///source/Main.brs', 'http://127.0.0.1:1234/admin'])('rejects %s', value => {
    expect(() => previewURL(value)).toThrow();
  });

  it.each(['/', '/app.js.map'])('rejects a redirect at %s without following it', async redirect => {
    const visited: string[] = [];
    const server = createServer((request, response) => {
      visited.push(request.url!);
      if (request.url === redirect) {
        response.writeHead(302, { Location: '/unexpected' }).end();
      } else if (request.url === '/') {
        response.writeHead(200, { 'Content-Type': 'text/html' }).end();
      } else {
        response.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
      }
    });
    server.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') { throw new Error('Missing test port'); }
      await expect(fetchPreviewMap(previewURL('http://127.0.0.1:' + address.port))).rejects.toThrow();
      expect(visited).not.toContain('/unexpected');
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it('uses exact open file URLs with matching saved text, never a basename match', async () => {
    const file = join(process.cwd(), 'Example File.brs');
    const map = sourceMap(pathToFileURL(file).href);
    await expect(preparePreview(map, [])).rejects.toThrow(/saved/);
    await expect(preparePreview(map, [{ fileName: file, getText: () => 'stale' }])).rejects.toThrow(/saved/);
    const session = await preparePreview(map, [{ fileName: file, getText: () => 'text 0' }]);
    opened.push(session);
    expect(session.files).toEqual([{ name: map.sources[1], path: file, packaged: false }]);
  });

  it('keeps nested names, casing and decoded package filenames separate and read-only', async () => {
    const a = 'pkg:/components/Panel%20%23One/Shared.brs';
    const b = 'pkg:/components/Other/Shared.brs';
    const session = await preparePreview(sourceMap(a, b), []);
    opened.push(session);
    const [first, second] = session.files;
    expect(first.path).toBe(join(session.webRoot, 'components', 'Panel #One', 'Shared.brs'));
    expect(session.overrides[a]).toBe(first.path);
    expect(session.overrides[a.replace('pkg:/', 'pkg:///')]).toBe(first.path);
    expect(await fs.readFile(first.path, 'utf8')).toBe('text 0');
    expect(await fs.readFile(second.path, 'utf8')).toBe('text 1');
    if (process.platform !== 'win32') { expect((await fs.stat(first.path)).mode & 0o777).toBe(0o400); }
    await session.dispose();
    await expect(fs.stat(first.path)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it.each(['pkg:/../Main.brs', 'pkg:/%2E%2E/Main.brs', 'pkg:/%2Foutside/Main.brs',
    'pkg:/components%5C..%5CMain.brs', 'pkg://other/Main.brs', 'pkg:/C:/Main.brs',
    'pkg:/components/%24%7BworkspaceFolder%7D/Main.brs', 'https://example.test/Main.brs'])(
    'rejects an unsafe source %s', async source => {
      await expect(preparePreview(sourceMap(source), [])).rejects.toThrow();
    });

  it('rejects ambiguous package aliases and non-debug maps', async () => {
    await expect(preparePreview(sourceMap('pkg:/Demo.xml', 'pkg:/DEMO.xml'), [])).rejects.toThrow(/Ambiguous/);
    await expect(preparePreview({ ...sourceMap('pkg:/Demo.xml'), ignoreList: [] }, [])).rejects.toThrow(/--debug/);
  });

  it('does not remove a different directory substituted at the temporary path', async () => {
    const session = await preparePreview(sourceMap('pkg:/Demo.xml'), []);
    opened.push(session);
    const root = dirname(session.webRoot);
    await fs.rename(root, root + '-owned');
    try {
      await fs.mkdir(root);
      await session.dispose();
      expect((await fs.stat(root)).isDirectory()).toBe(true);
    } finally {
      await fs.rmdir(root);
      await fs.rename(root + '-owned', root);
    }
  });
});
