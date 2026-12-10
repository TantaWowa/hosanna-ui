// hs:exclude-from-platform roku
import { describe, expect, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { DebugFileSystemUtil } from './DebugFileSystemUtil';
import { FileManager } from '@hs-src/hosanna-ui/lib/files/FileManager';
import { FileListResult, FileReadResult, FileResult, FileStatResult } from '@hs-src/hosanna-ui/lib/files/FileTypes';

class FakeFileManager {
  files: Record<string, string> = {
    'tmp:/a.json': '{"ok":true}',
    'tmp:/image.jpg': 'jpg-bytes',
    'tmp:/sound.mp3': 'mp3-bytes',
    'tmp:/font.ttf': 'font-bytes',
    'tmp:/nested/b.txt': 'hello',
    'pkg:/assets/app.json': '{}',
  };

  directories = new Set(['tmp:/', 'tmp:/nested/', 'pkg:/', 'pkg:/assets/']);

  stat(args: { path: string }) {
    const path = args.path;
    if (path in this.files) {
      return HsPromise.resolve<FileStatResult>({
        path,
        exists: true,
        success: true,
        stat: { size: this.files[path].length, type: 'file', mtime: 123 },
      });
    }
    if (this.directories.has(path.endsWith('/') ? path : path + '/')) {
      return HsPromise.resolve<FileStatResult>({ path, exists: true, success: true, stat: { type: 'directory' } });
    }
    return HsPromise.resolve<FileStatResult>({ path, exists: false, success: true, stat: undefined });
  }

  list(args: { path: string }) {
    return HsPromise.resolve<FileListResult>({ path: args.path, entries: this.listDirect(args.path), success: true });
  }

  findRecurse(args: { path: string }) {
    return HsPromise.resolve<FileListResult>({
      path: args.path,
      entries: Object.keys(this.files)
        .filter((path) => path.startsWith(args.path))
        .map((path) => path.slice(args.path.length)),
      success: true,
    });
  }

  readFile(args: { path: string; maxBytes?: number }) {
    if (!(args.path in this.files)) {
      return HsPromise.resolve<FileReadResult>({
        path: args.path,
        truncated: false,
        size: 0,
        encoding: 'text',
        success: false,
        error: `missing ${args.path}`,
      });
    }
    const text = this.files[args.path];
    const maxBytes = args.maxBytes ?? 256 * 1024;
    return HsPromise.resolve<FileReadResult>({
      path: args.path,
      text: text.length > maxBytes ? text.substring(0, maxBytes) : text,
      truncated: text.length > maxBytes,
      size: text.length,
      encoding: 'text',
      success: true,
    });
  }

  getFileContentBytes(args: { path: string; maxBytes?: number }) {
    if (!(args.path in this.files)) {
      return HsPromise.resolve<FileReadResult>({
        path: args.path,
        truncated: false,
        size: 0,
        encoding: 'base64',
        success: false,
        error: `missing ${args.path}`,
      });
    }
    const text = this.files[args.path];
    const maxBytes = args.maxBytes ?? 256 * 1024;
    return HsPromise.resolve<FileReadResult>({
      path: args.path,
      base64: Buffer.from(text).toString('base64'),
      truncated: text.length > maxBytes,
      size: text.length,
      encoding: 'base64',
      success: true,
    });
  }

  rename(args: { fromPath: string; toPath: string }) {
    if (!(args.fromPath in this.files)) {
      return HsPromise.resolve<FileResult>({ path: args.fromPath, success: false, error: 'Rename failed' });
    }
    this.files[args.toPath] = this.files[args.fromPath];
    delete this.files[args.fromPath];
    return HsPromise.resolve<FileResult>({ path: args.fromPath, success: true });
  }

  deleteFile(args: { path: string }) {
    if (args.path in this.files) {
      delete this.files[args.path];
      return HsPromise.resolve<FileResult>({ path: args.path, success: true });
    }
    return HsPromise.resolve<FileResult>({ path: args.path, success: false, error: 'Delete failed' });
  }

  deleteDirectory(args: { path: string }) {
    const dir = args.path.endsWith('/') ? args.path : args.path + '/';
    let didDelete = false;
    for (const key of Object.keys(this.files)) {
      if (key.startsWith(dir)) {
        delete this.files[key];
        didDelete = true;
      }
    }
    return HsPromise.resolve<FileResult>({ path: args.path, success: didDelete, ...(didDelete ? {} : { error: 'Delete failed' }) });
  }

  private listDirect(dirPath: string): string[] {
    const names = new Set<string>();
    for (const file of Object.keys(this.files)) {
      if (!file.startsWith(dirPath)) continue;
      const rel = file.slice(dirPath.length);
      const firstPart = rel.split('/')[0];
      if (firstPart) names.add(firstPart);
    }
    return [...names];
  }
}

function createHarness() {
  const fileManager = new FakeFileManager();
  const util = new DebugFileSystemUtil(fileManager as unknown as FileManager);
  return { fileManager, util };
}

describe('DebugFileSystemUtil', () => {
  it('builds device tree with tmp and pkg volumes', async () => {
    const { util } = createHarness();
    const tree = (await util.getTree({ maxDepth: 1 })).root;

    expect(tree.kind).toBe('device');
    expect(tree.children?.map((child) => child.path)).toEqual(['tmp:/', 'pkg:/']);
    expect(tree.children?.[0].children?.map((child) => child.path)).toContain('tmp:/a.json');
    expect(tree.children?.[0].mutable).toBe(true);
    expect(tree.children?.[1].mutable).toBe(false);
  });

  it('treats paths with directory listings as directories even when stat says file', async () => {
    const { fileManager, util } = createHarness();
    const statSpy = vi.spyOn(fileManager, 'stat').mockImplementation((args: { path: string }) => (
      args.path === 'tmp:/nested'
        ? HsPromise.resolve<FileStatResult>({
          path: args.path,
          exists: true,
          success: true,
          stat: { type: 'file', size: 100 },
        })
        : FakeFileManager.prototype.stat.call(fileManager, args)
    ));

    const entry = (await util.getTree({ root: 'tmp:/nested', maxDepth: 1 })).root;

    expect(entry.kind).toBe('directory');
    expect(entry.children?.map((child) => child.path)).toEqual(['tmp:/nested/b.txt']);
    statSpy.mockRestore();
  });

  it('treats extension-looking leaves as files when stat is sparse and no children exist', async () => {
    const { fileManager, util } = createHarness();
    vi.spyOn(fileManager, 'stat').mockReturnValue(HsPromise.resolve<FileStatResult>({
      path: 'tmp:/missing-stat.jpg',
      exists: false,
      success: true,
      stat: undefined,
    }));
    vi.spyOn(fileManager, 'list').mockReturnValue(HsPromise.resolve<FileListResult>({
      path: 'tmp:/missing-stat.jpg',
      entries: [],
      success: true,
    }));
    vi.spyOn(fileManager, 'findRecurse').mockReturnValue(HsPromise.resolve<FileListResult>({
      path: 'tmp:/missing-stat.jpg',
      entries: [],
      success: true,
    }));

    const entry = (await util.getEntry({ path: 'tmp:/missing-stat.jpg' })).entry;

    expect(entry.kind).toBe('file');
  });

  it('falls back to recursive listings and normalizes immediate children', async () => {
    const { fileManager, util } = createHarness();
    vi.spyOn(fileManager, 'list').mockReturnValue(HsPromise.resolve<FileListResult>({ path: 'tmp:/', entries: [], success: true }));
    vi.spyOn(fileManager, 'findRecurse').mockReturnValue(HsPromise.resolve<FileListResult>({
      path: 'tmp:/',
      entries: ['nested/b.txt', 'nested/deeper/c.txt', 'a.json'],
      success: true,
    }));

    const entry = (await util.getTree({ root: 'tmp:/', maxDepth: 1 })).root;

    expect(entry.children?.map((child) => child.path).sort()).toEqual(['tmp:/a.json', 'tmp:/nested']);
  });

  it('normalizes full child paths from direct listings', async () => {
    const { fileManager, util } = createHarness();
    vi.spyOn(fileManager, 'list').mockImplementation((args: { path: string }) => HsPromise.resolve<FileListResult>({
      path: args.path,
      entries: args.path === 'tmp:/' ? ['tmp:/nested', 'tmp:/a.json'] : [],
      success: true,
    }));

    const entry = (await util.getTree({ root: 'tmp:/', maxDepth: 1 })).root;

    expect(entry.children?.map((child) => child.path)).toEqual(['tmp:/nested', 'tmp:/a.json']);
  });

  it('reads and truncates previews through FileManager', async () => {
    const { util } = createHarness();
    const preview = await util.readFile({ path: 'tmp:/a.json', maxBytes: 4 });

    expect(preview).toMatchObject({ path: 'tmp:/a.json', text: '{"ok', truncated: true, size: 11 });
  });

  it('returns image previews as base64 bytes', async () => {
    const { util } = createHarness();
    const preview = await util.readFile({ path: 'tmp:/image.jpg' });

    expect(preview).toMatchObject({
      path: 'tmp:/image.jpg',
      base64: Buffer.from('jpg-bytes').toString('base64'),
      encoding: 'base64',
      mimeType: 'image/jpeg',
    });
  });

  it('returns media and font previews as base64 bytes', async () => {
    const { util } = createHarness();

    expect(await util.readFile({ path: 'tmp:/sound.mp3' })).toMatchObject({
      path: 'tmp:/sound.mp3',
      base64: Buffer.from('mp3-bytes').toString('base64'),
      encoding: 'base64',
      mimeType: 'audio/mpeg',
    });
    expect(await util.readFile({ path: 'tmp:/font.ttf' })).toMatchObject({
      path: 'tmp:/font.ttf',
      base64: Buffer.from('font-bytes').toString('base64'),
      encoding: 'base64',
      mimeType: 'font/ttf',
    });
  });

  it('returns preview errors without throwing', async () => {
    const { util } = createHarness();

    expect((await util.readFile({ path: 'tmp:/missing.txt' })).error).toContain('missing');
  });

  it('renames and deletes only tmp entries', async () => {
    const { fileManager, util } = createHarness();

    expect((await util.renameEntry({ fromPath: 'tmp:/a.json', toPath: 'tmp:/renamed.json' })).success).toBe(true);
    expect(fileManager.files['tmp:/renamed.json']).toBe('{"ok":true}');
    expect((await util.renameEntry({ fromPath: 'pkg:/assets/app.json', toPath: 'pkg:/assets/x.json' })).success).toBe(false);

    expect((await util.deleteEntry({ path: 'tmp:/renamed.json' })).success).toBe(true);
    expect(fileManager.files['tmp:/renamed.json']).toBeUndefined();
    expect((await util.deleteEntry({ path: 'pkg:/assets/app.json' })).success).toBe(false);
  });

  it('uses recursive delete for directories', async () => {
    const { fileManager, util } = createHarness();
    const deleteSpy = vi.spyOn(fileManager, 'deleteDirectory');

    expect((await util.deleteEntry({ path: 'tmp:/nested', recursive: true })).success).toBe(true);
    expect(fileManager.files['tmp:/nested/b.txt']).toBeUndefined();
    expect(deleteSpy).toHaveBeenCalledWith({ path: 'tmp:/nested', recursive: true });
  });
});
