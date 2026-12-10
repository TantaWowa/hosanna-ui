import { ISGROByteArray, ISGROFileSystem } from '@hs-src/hosanna-bridge-core/brs-api';
import type { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

export interface FilePathArgs {
  path: string;
}

export interface FilePathsArgs {
  paths: string[];
}

export interface FileListArgs {
  path: string;
  pattern?: string;
}

export interface FileDeleteDirectoryArgs extends FilePathArgs {
  recursive?: boolean;
}

export interface FileRenameArgs {
  fromPath: string;
  toPath: string;
}

export interface FileReadArgs extends FilePathArgs {
  maxBytes?: number;
}

export interface FileResult {
  path: string;
  success: boolean;
  error?: string;
}

export interface FileExistsResult extends FileResult {
  exists: boolean;
}

export interface FileStatResult extends FileExistsResult {
  stat?: unknown;
}

export interface FileStatManyResult {
  files: FileStatResult[];
}

export interface FileListResult extends FileResult {
  entries: string[];
}

export interface FileReadResult extends FileResult {
  text?: string;
  base64?: string;
  truncated: boolean;
  size: number;
  encoding: 'text' | 'base64';
  mimeType?: string;
}

export interface FileTaskDependencies {
  extractZip?: (args: FileRenameArgs) => HsPromise<FileResult>;
  // function-typed properties (not method signatures): implementations are
  // closures, so call sites must emit .call on Roku (HS-1135)
  createFileSystem: () => ISGROFileSystem;
  createByteArray: () => ISGROByteArray;
  readAsciiFile: (path: string) => string;
}

export function createDefaultFileTaskDependencies(): FileTaskDependencies {
  return {
    createFileSystem: () => CreateObject<ISGROFileSystem>('roFileSystem'),
    createByteArray: () => CreateObject<ISGROByteArray>('roByteArray'),
    readAsciiFile: (path: string) => ReadAsciiFile(path),
  };
}
