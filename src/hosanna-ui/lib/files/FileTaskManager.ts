import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import {
  createDefaultFileTaskDependencies,
  FileDeleteDirectoryArgs,
  FileExistsResult,
  FileListArgs,
  FileListResult,
  FilePathArgs,
  FilePathsArgs,
  FileReadArgs,
  FileReadResult,
  FileRenameArgs,
  FileResult,
  FileStatManyResult,
  FileStatResult,
  FileTaskDependencies,
} from './FileTypes';

const DEFAULT_READ_MAX_BYTES = 256 * 1024;

export class FileTaskManager {
  constructor(private dependencies: FileTaskDependencies = createDefaultFileTaskDependencies()) {}

  extractZip(args: FileRenameArgs): HsPromise<FileResult> {
    if (!args.fromPath || !args.toPath) {
      return HsPromise.resolve<FileResult>({ path: args.toPath, success: false, error: 'Source and destination paths are required' });
    }
    if (!this.dependencies.extractZip) {
      return HsPromise.resolve<FileResult>({ path: args.toPath, success: false, error: 'ZIP extraction is unsupported on this platform' });
    }
    return new HsPromise<FileResult>(resolve => {
      try {
        this.dependencies.extractZip?.(args).then(resolve, error => resolve({ path: args.toPath, success: false, error: String(error) }));
      } catch (error) {
        resolve({ path: args.toPath, success: false, error: String(error) });
      }
    });
  }

  exists(args: FilePathArgs): FileExistsResult {
    const fs = this.dependencies.createFileSystem();
    return this.withPath(args.path, () => {
      const exists = fs.Exists(args.path) === true;
      return { path: args.path, exists, success: true as boolean };
    }, { path: args.path, exists: false, success: false as boolean });
  }

  stat(args: FilePathArgs): FileStatResult {
    const fs = this.dependencies.createFileSystem();
    return this.withPath(args.path, () => {
      const exists = fs.Exists(args.path) === true;
      return {
        path: args.path,
        exists,
        stat: exists ? fs.Stat(args.path) : undefined,
        success: true as boolean,
      };
    }, { path: args.path, exists: false, stat: undefined, success: false as boolean });
  }

  statMany(args: FilePathsArgs): FileStatManyResult {
    return {
      files: (args.paths ?? []).map((path) => this.stat({ path })),
    };
  }

  list(args: FileListArgs): FileListResult {
    const fs = this.dependencies.createFileSystem();
    return this.withPath(args.path, () => ({
      path: args.path,
      entries: this.toStringArray(fs.GetDirectoryListing(args.path)),
      success: true as boolean,
    }), { path: args.path, entries: [], success: false as boolean });
  }

  findRecurse(args: FileListArgs): FileListResult {
    const fs = this.dependencies.createFileSystem();
    const pattern = args.pattern ?? '.*';
    return this.withPath(args.path, () => ({
      path: args.path,
      entries: this.toStringArray(fs.FindRecurse(args.path, pattern)),
      success: true as boolean,
    }), { path: args.path, entries: [], success: false as boolean });
  }

  readFile(args: FileReadArgs): FileReadResult {
    const maxBytes = typeof args.maxBytes === 'number' ? Math.max(0, args.maxBytes) : DEFAULT_READ_MAX_BYTES;
    return this.withPath<FileReadResult>(args.path, () => {
      const text = this.dependencies.readAsciiFile(args.path);
      const size = text.length;
      return {
        path: args.path,
        text: size > maxBytes ? text.substring(0, maxBytes) : text,
        truncated: size > maxBytes,
        size,
        encoding: 'text' as const,
        success: true as boolean,
      };
    }, {
      path: args.path,
      truncated: false,
      size: 0,
      encoding: 'text' as const,
      success: false as boolean,
    });
  }

  getFileContentBytes(args: FileReadArgs): FileReadResult {
    const maxBytes = typeof args.maxBytes === 'number' ? Math.max(0, args.maxBytes) : DEFAULT_READ_MAX_BYTES;
    return this.withPath<FileReadResult>(args.path, () => {
      const byteArray = this.dependencies.createByteArray();
      const statResult = this.stat({ path: args.path });
      const stat = statResult.stat && typeof statResult.stat === 'object' ? statResult.stat as Record<string, unknown> : {};
      const statSize = typeof stat.size === 'number' ? stat.size : undefined;
      const knownSize = statSize !== undefined && statSize > 0 ? statSize : undefined;
      const readLength = knownSize === undefined ? maxBytes : Math.min(knownSize, maxBytes);
      const didRead = byteArray.ReadFile(args.path, 0, readLength) === true;
      if (!didRead) {
        return {
          path: args.path,
          truncated: false,
          size: 0,
          encoding: 'base64' as const,
          success: false as boolean,
          error: 'ReadFile failed',
        };
      }
      const countValue = this.getByteCount(byteArray);
      const size = knownSize ?? countValue;
      const truncated = size > maxBytes;
      return {
        path: args.path,
        base64: byteArray.ToBase64String(),
        truncated,
        size,
        encoding: 'base64' as const,
        success: true as boolean,
      };
    }, {
      path: args.path,
      truncated: false,
      size: 0,
      encoding: 'base64' as const,
      success: false as boolean,
    });
  }

  rename(args: FileRenameArgs): FileResult {
    if (!args.fromPath || args.fromPath.length === 0) {
      return { path: args.fromPath, success: false, error: 'File path is required' };
    }
    if (!args.toPath || args.toPath.length === 0) {
      return { path: args.fromPath, success: false, error: 'Destination file path is required' };
    }
    const fs = this.dependencies.createFileSystem();
    return this.withPath(args.fromPath, () => ({
      path: args.fromPath,
      success: fs.Rename(args.fromPath, args.toPath) === true,
    }), { path: args.fromPath, success: false as boolean });
  }

  deleteFile(args: FilePathArgs): FileResult {
    const fs = this.dependencies.createFileSystem();
    return this.withPath(args.path, () => ({
      path: args.path,
      success: fs.Delete(args.path) === true,
    }), { path: args.path, success: false as boolean });
  }

  deleteDirectory(args: FileDeleteDirectoryArgs): FileResult {
    const fs = this.dependencies.createFileSystem();
    return this.withPath(args.path, () => {
      let didDeleteChild = false;
      const directoryPath = this.ensureTrailingSlash(args.path);
      if (args.recursive !== false) {
        const entries = this.toStringArray(fs.FindRecurse(directoryPath, '.*'));
        for (const entry of entries) {
          const childPath = this.joinPath(directoryPath, entry);
          didDeleteChild = fs.Delete(childPath) === true || didDeleteChild;
        }
      }
      const didDeleteDirectory = fs.Delete(args.path) === true;
      return {
        path: args.path,
        success: didDeleteDirectory || didDeleteChild,
      };
    }, { path: args.path, success: false as boolean });
  }

  clearDirectory(args: FilePathArgs): FileResult {
    const fs = this.dependencies.createFileSystem();
    return this.withPath(args.path, () => {
      const directoryPath = this.ensureTrailingSlash(args.path);
      const entries = this.toStringArray(fs.FindRecurse(directoryPath, '.*'));
      for (const entry of entries) {
        fs.Delete(this.joinPath(directoryPath, entry));
      }
      fs.CreateDirectory(args.path);
      return { path: args.path, success: true as boolean };
    }, { path: args.path, success: false as boolean });
  }

  private withPath<T extends FileResult>(path: string, operation: () => T, fallback: T): T {
    if (!path || path.length === 0) {
      return { ...fallback, error: 'File path is required' };
    }
    try {
      return operation();
    } catch (error) {
      return { ...fallback, error: String(error) };
    }
  }

  private toStringArray(value: unknown): string[] {
    if (Array.isArray(value)) return value.map((item) => String(item));
    if (value && typeof value === 'object') {
      const anyValue = value as Record<string, unknown>;
      if (typeof anyValue.toArray === 'function') {
        try {
          const arrayValue = (anyValue.toArray as () => unknown)();
          if (Array.isArray(arrayValue)) return arrayValue.map((item) => String(item));
        } catch {
          return [];
        }
      }
      const countFn = typeof anyValue.Count === 'function'
        ? anyValue.Count as () => number
        : typeof anyValue.count === 'function'
          ? anyValue.count as () => number
          : undefined;
      if (countFn) {
        try {
          const count = countFn.call(value);
          const result: string[] = [];
          for (let i = 0; i < count; i++) {
            const item = (value as Record<number, unknown>)[i];
            if (item !== undefined && item !== null) result.push(String(item));
          }
          return result;
        } catch {
          return [];
        }
      }
    }
    return [];
  }

  private getByteCount(byteArray: unknown): number {
    const candidate = byteArray as Record<string, unknown>;
    const count = candidate?.Count;
    if (typeof count === 'function') {
      try {
        return count.call(byteArray) as number;
      } catch {
        return 0;
      }
    }
    return 0;
  }

  private joinPath(dirPath: string, entry: string): string {
    return dirPath.endsWith('/') ? dirPath + entry : dirPath + '/' + entry;
  }

  private ensureTrailingSlash(path: string): string {
    return path.endsWith('/') ? path : path + '/';
  }
}
