import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { FileManager } from '@hs-src/hosanna-ui/lib/files/FileManager';
import { FileListResult, FileReadResult, FileResult, FileStatResult } from '@hs-src/hosanna-ui/lib/files/FileTypes';

export type DebugFileSystemNodeKind = 'device' | 'volume' | 'directory' | 'file' | 'unknown';

export interface DebugFileSystemNode {
  id: string;
  path: string;
  name: string;
  kind: DebugFileSystemNodeKind;
  children?: DebugFileSystemNode[];
  stat?: Record<string, unknown>;
  mutable: boolean;
}

export interface DebugFileSystemTreeResult {
  root: DebugFileSystemNode;
}

export interface DebugFileSystemEntryResult {
  entry: DebugFileSystemNode;
}

export interface DebugFileSystemPreviewResult {
  path: string;
  text?: string;
  base64?: string;
  truncated: boolean;
  size: number;
  encoding: 'text' | 'base64';
  mimeType?: string;
  error?: string;
}

export interface DebugFileSystemMutationResult {
  path: string;
  success: boolean;
  error?: string;
  newPath?: string;
}

const DEVICE_ROOT_PATH = 'device:/';
const VOLUMES = ['tmp:/', 'pkg:/'];
const DEFAULT_PREVIEW_MAX_BYTES = 256 * 1024;

export class DebugFileSystemUtil {
  constructor(private readonly fileManager: FileManager = new FileManager()) {}

  getTree(args: { root?: string; maxDepth?: number } = {}): HsPromise<DebugFileSystemTreeResult> {
    const maxDepth = typeof args.maxDepth === 'number' ? Math.max(0, args.maxDepth) : 1;
    if (args.root) {
      const forcedKind = VOLUMES.includes(args.root) ? 'volume' : undefined;
      return this.buildNode(args.root, forcedKind, 0, maxDepth).then((root) => ({ root }));
    }

    return HsPromise.all(VOLUMES.map((volume) => this.buildNode(volume, 'volume', 0, maxDepth))).then((children): DebugFileSystemTreeResult => ({
      root: {
        id: DEVICE_ROOT_PATH,
        path: DEVICE_ROOT_PATH,
        name: 'Device',
        kind: 'device',
        mutable: false,
        children,
      },
    }));
  }

  getEntry(args: { path: string }): HsPromise<DebugFileSystemEntryResult> {
    const path = this.normalizePath(args.path);
    const kind = path === DEVICE_ROOT_PATH ? 'device' : VOLUMES.includes(path) ? 'volume' : undefined;
    return this.buildNode(path, kind, 0, 0).then((entry) => ({ entry }));
  }

  readFile(args: { path: string; maxBytes?: number }): HsPromise<DebugFileSystemPreviewResult> {
    const path = this.normalizePath(args.path);
    const maxBytes = typeof args.maxBytes === 'number' ? Math.max(0, args.maxBytes) : DEFAULT_PREVIEW_MAX_BYTES;
    if (this.shouldReadAsBytes(path)) {
      return this.fileManager.getFileContentBytes({ path, maxBytes }).then(
        (result) => this.toPreviewResult(path, result, this.getMimeType(path)),
        (error) => ({
          path,
          truncated: false,
          size: 0,
          encoding: 'base64' as const,
          mimeType: this.getMimeType(path),
          error: String(error),
        })
      );
    }

    return this.fileManager.readFile({ path, maxBytes }).then(
      (result) => result.success
        ? this.toPreviewResult(path, result, 'text/plain')
        : this.fileManager.getFileContentBytes({ path, maxBytes }).then((bytes) => this.toPreviewResult(path, bytes, this.getMimeType(path))),
      () => this.fileManager.getFileContentBytes({ path, maxBytes }).then(
        (bytes) => this.toPreviewResult(path, bytes, this.getMimeType(path)),
        (error) => ({
          path,
          truncated: false,
          size: 0,
          encoding: 'text' as const,
          error: String(error),
        })
      )
    );
  }

  renameEntry(args: { fromPath: string; toPath: string }): HsPromise<DebugFileSystemMutationResult> {
    const fromPath = this.normalizePath(args.fromPath);
    const toPath = this.normalizePath(args.toPath);
    if (!this.isMutablePath(fromPath) || !this.isMutablePath(toPath)) {
      return HsPromise.resolve<DebugFileSystemMutationResult>({ path: fromPath, newPath: toPath, success: false, error: 'Only tmp:/ paths can be renamed' });
    }

    return this.fileManager.rename({ fromPath, toPath }).then(
      (result) => this.toMutationResult(result, toPath, 'Rename failed'),
      (error) => ({ path: fromPath, newPath: toPath, success: false, error: String(error) })
    );
  }

  deleteEntry(args: { path: string; recursive?: boolean }): HsPromise<DebugFileSystemMutationResult> {
    const path = this.normalizePath(args.path);
    if (!this.isMutablePath(path)) {
      return HsPromise.resolve<DebugFileSystemMutationResult>({ path, success: false, error: 'Only tmp:/ paths can be deleted' });
    }
    if (path === 'tmp:/') {
      return HsPromise.resolve<DebugFileSystemMutationResult>({ path, success: false, error: 'Deleting tmp:/ root is not allowed' });
    }

    const deletePromise = args.recursive
      ? this.fileManager.deleteDirectory({ path, recursive: true })
      : this.fileManager.deleteFile({ path });
    return deletePromise.then(
      (result) => this.toMutationResult(result, undefined, 'Delete failed'),
      (error) => ({ path, success: false, error: String(error) })
    );
  }

  private buildNode(
    path: string,
    forcedKind?: DebugFileSystemNodeKind,
    depth = 0,
    maxDepth = 0
  ): HsPromise<DebugFileSystemNode> {
    const normalizedPath = this.normalizePath(path);

    return this.stat(normalizedPath).then((statResult) => {
      const stat = this.normalizeStat(statResult);
      return this.detectKind(normalizedPath, stat, forcedKind).then((kind) => {
        const node: DebugFileSystemNode = {
          id: normalizedPath,
          path: normalizedPath,
          name: this.getName(normalizedPath, kind),
          kind,
          mutable: this.isMutablePath(normalizedPath),
          ...(stat ? { stat } : {}),
        };

        if ((kind === 'volume' || kind === 'directory') && depth < maxDepth) {
          return this.listChildren(normalizedPath).then((entries) => (
            HsPromise.all(entries.map((entry) => this.buildNode(
              this.resolveChildPath(normalizedPath, entry),
              undefined,
              depth + 1,
              maxDepth
            )))
          )).then((children) => {
            node.children = children.sort((a, b) => {
              if (a.kind !== b.kind) {
                if (a.kind === 'directory' || a.kind === 'volume') return -1;
                if (b.kind === 'directory' || b.kind === 'volume') return 1;
              }
              if (a.name < b.name) return -1;
              if (a.name > b.name) return 1;
              return 0;
            });
            return node;
          });
        }

        return HsPromise.resolve(node);
      });
    });
  }

  private stat(path: string): HsPromise<FileStatResult> {
    return this.fileManager.stat({ path }).catch(() => ({
      path,
      exists: false,
      success: false,
    }));
  }

  private detectKind(
    path: string,
    stat?: Record<string, unknown>,
    forcedKind?: DebugFileSystemNodeKind
  ): HsPromise<DebugFileSystemNodeKind> {
    if (forcedKind) return HsPromise.resolve<DebugFileSystemNodeKind>(forcedKind);

    const statType = typeof stat?.type === 'string' ? stat.type.toLowerCase() : '';
    if (statType === 'directory' || statType === 'dir') return HsPromise.resolve<DebugFileSystemNodeKind>('directory');

    return this.listChildren(path).then((entries): DebugFileSystemNodeKind => {
      if (entries.length > 0) return 'directory';
      if (statType === 'file') return 'file';
      if (this.looksLikeFilePath(path)) return 'file';
      return stat ? 'file' : 'unknown';
    });
  }

  private listChildren(path: string): HsPromise<string[]> {
    const basePath = this.ensureTrailingSlash(path);

    return this.list(basePath).then((direct) => {
      const directEntries = this.normalizeChildEntries(basePath, direct.entries);
      if (directEntries.length > 0) return directEntries;

      return this.list(path).then((alternate) => {
        const alternateEntries = this.normalizeChildEntries(basePath, alternate.entries);
        if (alternateEntries.length > 0) return alternateEntries;

        return this.findRecurse(basePath).then((recursive) => {
          const recursiveEntries = this.normalizeChildEntries(basePath, recursive.entries);
          if (recursiveEntries.length > 0) return recursiveEntries;
          if (basePath === 'pkg:/') {
            return this.findRecurse('pkg:/assets/').then((assetsRecursive) => (
              assetsRecursive.entries.length > 0 ? ['assets'] : []
            ));
          }
          return recursiveEntries;
        });
      });
    });
  }

  private list(path: string): HsPromise<FileListResult> {
    return this.fileManager.list({ path }).catch(() => ({ path, entries: [], success: false }));
  }

  private findRecurse(path: string): HsPromise<FileListResult> {
    return this.fileManager.findRecurse({ path, pattern: '.*' }).catch(() => ({ path, entries: [], success: false }));
  }

  private normalizeStat(result?: FileStatResult): Record<string, unknown> | undefined {
    const stat = result?.stat;
    return stat && typeof stat === 'object' ? stat as Record<string, unknown> : undefined;
  }

  private toMutationResult(result: FileResult, newPath: string | undefined, fallbackError: string): DebugFileSystemMutationResult {
    return {
      path: result.path,
      success: result.success,
      ...(newPath ? { newPath } : {}),
      ...(result.success ? {} : { error: result.error ?? fallbackError }),
    };
  }

  private toPreviewResult(path: string, result: FileReadResult, mimeType?: string): DebugFileSystemPreviewResult {
    return {
      path,
      text: result.text,
      base64: result.base64,
      truncated: result.truncated,
      size: result.size,
      encoding: result.encoding,
      ...(mimeType ? { mimeType } : {}),
      ...(result.error ? { error: result.error } : {}),
    };
  }

  private shouldReadAsBytes(path: string): boolean {
    const mimeType = this.getMimeType(path);
    return (
      mimeType.startsWith('image/') ||
      mimeType.startsWith('audio/') ||
      mimeType.startsWith('video/') ||
      mimeType.startsWith('font/') ||
      mimeType === 'application/font-woff' ||
      mimeType === 'application/vnd.ms-fontobject'
    );
  }

  private getMimeType(path: string): string {
    const lower = path.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.svg')) return 'image/svg+xml';
    if (lower.endsWith('.wav')) return 'audio/wav';
    if (lower.endsWith('.mp3')) return 'audio/mpeg';
    if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
    if (lower.endsWith('.webm')) return 'video/webm';
    if (lower.endsWith('.ttf')) return 'font/ttf';
    if (lower.endsWith('.otf')) return 'font/otf';
    if (lower.endsWith('.woff')) return 'font/woff';
    if (lower.endsWith('.woff2')) return 'font/woff2';
    if (lower.endsWith('.eot')) return 'application/vnd.ms-fontobject';
    if (lower.endsWith('.json')) return 'application/json';
    if (lower.endsWith('.xml')) return 'application/xml';
    if (lower.endsWith('.txt') || lower.endsWith('.brs') || lower.endsWith('.bs')) return 'text/plain';
    return 'application/octet-stream';
  }

  private looksLikeFilePath(path: string): boolean {
    if (path.endsWith('/')) return false;
    const name = this.getName(path, 'unknown');
    const dotIndex = name.lastIndexOf('.');
    return dotIndex > 0 && dotIndex < name.length - 1;
  }

  private isMutablePath(path: string): boolean {
    return path === 'tmp:/' || path.startsWith('tmp:/');
  }

  private normalizePath(path: string): string {
    if (path === 'tmp:' || path === 'pkg:') return `${path}/`;
    return path;
  }

  private getName(path: string, kind: DebugFileSystemNodeKind): string {
    if (kind === 'device') return 'Device';
    if (path === 'tmp:/') return 'tmp:/';
    if (path === 'pkg:/') return 'pkg:/';
    const trimmed = path.endsWith('/') ? path.slice(0, -1) : path;
    const slashIndex = trimmed.lastIndexOf('/');
    return slashIndex >= 0 ? trimmed.slice(slashIndex + 1) : trimmed;
  }

  private joinPath(dirPath: string, entry: string): string {
    return dirPath.endsWith('/') ? dirPath + entry : dirPath + '/' + entry;
  }

  private resolveChildPath(parentPath: string, entry: string): string {
    if (entry.indexOf(':/') >= 0) return this.normalizePath(entry);
    return this.joinPath(this.ensureTrailingSlash(parentPath), entry);
  }

  private ensureTrailingSlash(path: string): string {
    return path.endsWith('/') ? path : path + '/';
  }

  private normalizeChildEntries(basePath: string, entries: string[]): string[] {
    const seen: Record<string, boolean> = {};
    const result: string[] = [];
    for (const rawEntry of entries ?? []) {
      let entry = rawEntry;
      if (!entry) continue;
      if (entry.startsWith(basePath)) {
        entry = entry.substring(basePath.length);
      }
      while (entry.startsWith('/')) {
        entry = entry.substring(1);
      }
      if (!entry) continue;
      const firstSegment = entry.split('/')[0];
      if (!firstSegment || seen[firstSegment]) continue;
      seen[firstSegment] = true;
      result.push(firstSegment);
    }
    return result;
  }
}
