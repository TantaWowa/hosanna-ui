import { beforeEach, describe, expect, it } from 'vitest';
import { FileTaskManager } from './FileTaskManager';
import { FileTaskDependencies } from './FileTypes';

class FakeRoFileSystem {
  files: Record<string, string> = {};
  statSizes: Record<string, number> = {};

  CreateDirectory(): boolean {
    return true;
  }

  Delete(path: string): boolean {
    if (path in this.files) {
      delete this.files[path];
      return true;
    }
    const prefix = path.endsWith('/') ? path : path + '/';
    let didDelete = false;
    for (const filePath of Object.keys(this.files)) {
      if (filePath.startsWith(prefix)) {
        delete this.files[filePath];
        didDelete = true;
      }
    }
    return didDelete;
  }

  Exists(path: string): boolean {
    return path in this.files;
  }

  FindRecurse(dirPath: string, regEx: string): string[] {
    const regex = new RegExp(regEx);
    return Object.keys(this.files)
      .filter((path) => path.startsWith(dirPath))
      .map((path) => path.substring(dirPath.length))
      .filter((path) => regex.test(path));
  }

  GetDirectoryListing(dirPath: string): string[] {
    return Object.keys(this.files)
      .filter((path) => path.startsWith(dirPath))
      .map((path) => path.substring(dirPath.length))
      .filter((path) => path.indexOf('/') < 0);
  }

  Rename(fromPath: string, toPath: string): boolean {
    if (!(fromPath in this.files)) return false;
    this.files[toPath] = this.files[fromPath];
    delete this.files[fromPath];
    return true;
  }

  Stat(path: string): unknown {
    return { size: this.statSizes[path] ?? this.files[path]?.length ?? 0 };
  }
}

class FakeRoByteArray {
  private data = '';

  constructor(private readonly fs: FakeRoFileSystem) {}

  ReadFile(path: string, start = 0, length = -1): boolean {
    if (!(path in this.fs.files)) return false;
    this.data = this.fs.files[path].slice(start, length > 0 ? start + length : undefined);
    return true;
  }

  ToBase64String(): string {
    return Buffer.from(this.data).toString('base64');
  }

  Count(): number {
    return this.data.length;
  }
}

describe('FileTaskManager', () => {
  let fs: FakeRoFileSystem;
  let manager: FileTaskManager;

  beforeEach(() => {
    fs = new FakeRoFileSystem();
    fs.files = {
      'tmp:/bundle/a.json': '{}',
      'tmp:/bundle/image.png': 'png',
      'tmp:/bundle/nested/font.ttf': 'font',
    };
    manager = new FileTaskManager({
      createFileSystem: () => fs,
      createByteArray: () => new FakeRoByteArray(fs),
      readAsciiFile: (path: string) => {
        if (!(path in fs.files)) throw new Error(`missing ${path}`);
        return fs.files[path];
      },
    } as unknown as FileTaskDependencies);
  });

  it('checks exists and stat for files', () => {
    expect(manager.exists({ path: 'tmp:/bundle/a.json' })).toMatchObject({ exists: true, success: true });
    expect(manager.stat({ path: 'tmp:/bundle/missing.json' })).toMatchObject({ exists: false, success: true });
  });

  it('stats many paths in one command', () => {
    const result = manager.statMany({ paths: ['tmp:/bundle/a.json', 'tmp:/bundle/missing.json'] });

    expect(result.files.map((file) => file.exists)).toEqual([true, false]);
  });

  it('lists direct and recursive directory contents', () => {
    expect(manager.list({ path: 'tmp:/bundle/' }).entries).toEqual(['a.json', 'image.png']);
    expect(manager.findRecurse({ path: 'tmp:/bundle/', pattern: '.*\\.ttf$' }).entries).toEqual(['nested/font.ttf']);
  });

  it('reads and renames files', () => {
    expect(manager.readFile({ path: 'tmp:/bundle/a.json', maxBytes: 1 })).toMatchObject({
      text: '{',
      truncated: true,
      size: 2,
      success: true,
    });

    expect(manager.rename({ fromPath: 'tmp:/bundle/a.json', toPath: 'tmp:/bundle/b.json' }).success).toBe(true);
    expect(fs.Exists('tmp:/bundle/a.json')).toBe(false);
    expect(fs.Exists('tmp:/bundle/b.json')).toBe(true);
  });

  it('reads file content bytes as base64', () => {
    expect(manager.getFileContentBytes({ path: 'tmp:/bundle/image.png' })).toMatchObject({
      path: 'tmp:/bundle/image.png',
      base64: Buffer.from('png').toString('base64'),
      truncated: false,
      size: 3,
      encoding: 'base64',
      success: true,
    });
  });

  it('treats stat size zero as unknown when reading bytes', () => {
    fs.statSizes['tmp:/bundle/image.png'] = 0;

    expect(manager.getFileContentBytes({ path: 'tmp:/bundle/image.png', maxBytes: 10 })).toMatchObject({
      path: 'tmp:/bundle/image.png',
      base64: Buffer.from('png').toString('base64'),
      truncated: false,
      size: 3,
      encoding: 'base64',
      success: true,
    });
  });

  it('deletes files and directories', () => {
    expect(manager.deleteFile({ path: 'tmp:/bundle/a.json' }).success).toBe(true);
    expect(fs.Exists('tmp:/bundle/a.json')).toBe(false);

    expect(manager.deleteDirectory({ path: 'tmp:/bundle' }).success).toBe(true);
    expect(fs.Exists('tmp:/bundle/image.png')).toBe(false);
    expect(fs.Exists('tmp:/bundle/nested/font.ttf')).toBe(false);
  });

  it('clears directory children while leaving the directory usable', () => {
    expect(manager.clearDirectory({ path: 'tmp:/bundle' }).success).toBe(true);
    expect(manager.findRecurse({ path: 'tmp:/bundle/', pattern: '.*' }).entries).toEqual([]);
  });
});
