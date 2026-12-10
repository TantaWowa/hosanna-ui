import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';
import {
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
} from './FileTypes';

export class FileManager {
  /**
   * Extract a local ZIP into a new directory.
   * Uses Hosanna paths (pkg:/, tmp:/, cachefs:/, common:/); destination must be
   * writable and absent. Supports stored/deflated ZIPs up to 64 MiB compressed /
   * 128 MiB expanded. No CRC scans. Rejects unsafe paths and malformed streams.
   * Returns success:false on failure/unsupported platforms; no partial destination.
   * Download remote archives first using the existing HTTP/download APIs.
   */
  extractZip(args: FileRenameArgs, taskId?: string): HsPromise<FileResult> {
    return this.dispatch<FileResult>('File.ExtractZip', args, taskId);
  }

  exists(args: FilePathArgs, taskId?: string): HsPromise<FileExistsResult> {
    return this.dispatch<FileExistsResult>('File.Exists', args, taskId);
  }

  stat(args: FilePathArgs, taskId?: string): HsPromise<FileStatResult> {
    return this.dispatch<FileStatResult>('File.Stat', args, taskId);
  }

  statMany(args: FilePathsArgs, taskId?: string): HsPromise<FileStatManyResult> {
    return this.dispatch<FileStatManyResult>('File.StatMany', args, taskId);
  }

  list(args: FileListArgs, taskId?: string): HsPromise<FileListResult> {
    return this.dispatch<FileListResult>('File.List', args, taskId);
  }

  findRecurse(args: FileListArgs, taskId?: string): HsPromise<FileListResult> {
    return this.dispatch<FileListResult>('File.FindRecurse', args, taskId);
  }

  readFile(args: FileReadArgs, taskId?: string): HsPromise<FileReadResult> {
    return this.dispatch<FileReadResult>('File.ReadFile', args, taskId);
  }

  getFileContentBytes(args: FileReadArgs, taskId?: string): HsPromise<FileReadResult> {
    return this.dispatch<FileReadResult>('File.GetFileContentBytes', args, taskId);
  }

  rename(args: FileRenameArgs, taskId?: string): HsPromise<FileResult> {
    return this.dispatch<FileResult>('File.Rename', args, taskId);
  }

  deleteFile(args: FilePathArgs, taskId?: string): HsPromise<FileResult> {
    return this.dispatch<FileResult>('File.DeleteFile', args, taskId);
  }

  deleteDirectory(args: FileDeleteDirectoryArgs, taskId?: string): HsPromise<FileResult> {
    return this.dispatch<FileResult>('File.DeleteDirectory', args, taskId);
  }

  clearDirectory(args: FilePathArgs, taskId?: string): HsPromise<FileResult> {
    return this.dispatch<FileResult>('File.ClearDirectory', args, taskId);
  }

  private dispatch<T>(command: string, args: unknown, taskId?: string): HsPromise<T> {
    const asyncCommand = new AsyncCommand();
    if (taskId) {
      asyncCommand.taskId = taskId;
    }
    asyncCommand.dispatch(command, args);
    return asyncCommand.promise as HsPromise<T>;
  }
}
