import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { SourceMapGenerator } from 'source-map';
import { fetchPreviewMap, preparePreview, previewURL, rebindLocations } from './previewSources';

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
    expect(session.files).toMatchObject([{ name: map.sources[1], path: file, packaged: false }]);
  });

  it('accepts exact HST inventory paths only and rejects stale, dirty, external or redirected sources', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'editor #1 '));
    try {
      const workspace = join(root, 'Channel');
      await fs.mkdir(workspace);
      const names = ['main.brs', 'Scene.xml', 'App.bs', 'Panel.ts', 'Screen #2.tsx'];
      const files = names.map(name => join(workspace, name));
      const urls = files.map(file => pathToFileURL(file).href);
      const inventory = { target: { workspace }, files: new Set(urls) };
      const map = sourceMap(...urls);
      await Promise.all(files.map((file, i) => fs.writeFile(file, 'text ' + i)));
      const preview = await preparePreview(map, [], inventory);
      opened.push(preview);
      expect(preview.files.map(file => file.name)).toEqual(names);
      expect(preview.files.every(file => !file.packaged)).toBe(true);
      await expect(preparePreview(map, [], { target: { workspace }, files: new Set() })).rejects.toThrow(/Unknown/);
      await expect(preparePreview(map, [{ fileName: files[0], getText: () => 'text 0', isDirty: true }], inventory))
        .rejects.toThrow(/saved/);
      await fs.writeFile(files[0], 'different');
      await expect(preparePreview(map, [], inventory)).rejects.toThrow(/changed/);
      const external = join(root, 'main.brs');
      await fs.writeFile(external, 'text 0');
      const url = pathToFileURL(external).href;
      inventory.files.add(url);
      await expect(preparePreview(sourceMap(url), [], inventory)).rejects.toThrow(/workspace source/);
      await fs.unlink(files[0]);
      await fs.symlink(external, files[0]);
      await expect(preparePreview(map, [], inventory)).rejects.toThrow(/symbolic links/);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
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

  it('rebinds only unique, still-mapped package statements at the full original path', async () => {
    const source = 'pkg:/components/One%20Card/shared.brs';
    const other = 'pkg:/components/Other/shared.brs';
    async function prepare(content: string, files: string[]) {
      const map = new SourceMapGenerator({ file: 'app.js' });
      for (const name of ['hst:/preview-runtime.js', ...files]) {
        const lines = name === source ? [1, 2, 3, 5, 6] : [1];
        for (const line of lines) {
          map.addMapping({ source: name, original: { line, column: 0 },
            generated: { line: line + files.indexOf(name) * 10 + 20, column: 0 } });
        }
        map.setSourceContent(name, content);
      }
      const raw = JSON.parse(map.toString());
      raw.ignoreList = [raw.sources.indexOf('hst:/preview-runtime.js')];
      const preview = await preparePreview(raw, []);
      opened.push(preview);
      return { ...preview, map: raw };
    }
    const old = await prepare('changed\n  moved\nexcluded\nduplicate\nduplicate', [source, other]);
    const next = await prepare('inserted\nchanged again\n  moved\nexcluded\nduplicate\nduplicate', [source]);
    const path = old.files[0].path;
    const points = [0, 1, 2, 3, 4].map(line => ({ path, line, column: 2 }));
    points.push({ path: old.files[1].path, line: 1, column: 0 });
    expect(await rebindLocations(old.files, next.files, next.map, points)).toEqual([
      undefined, { path: next.files[0].path, line: 2, column: 2 }, undefined, undefined, undefined, undefined
    ]);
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
