/* eslint-disable @typescript-eslint/no-explicit-any */
 
import { IHosannaFileSystem } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGROFileSystem } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoMessagePort } from './WebRoMessagePort';
import { getCurrentWebFileSystem } from '../device/WebFileSystem';

export class WebRoFileSystem
  extends WebBrsComponent
  implements ISGROFileSystem
{
  @inject() protected fileSystem!: IHosannaFileSystem;
  private supportedVolumeList: string[] = [
    'cachefs:',
    'common:',
    'pkg:',
    'tmp:',
  ];
  port: WebRoMessagePort | null = null;

  constructor() {
    super('roFileSystem');
  }

  private getFileName(path: string): string {
    const parts = path.split('/');
    return parts[parts.length - 1];
  }

  private ensureTrailingSlash(path: string): string {
    if (path.endsWith('/')) return path;
    return path + '/';
  }

  private isVolumePath(path: string): boolean {
    return this.supportedVolumeList.includes(path) || this.supportedVolumeList.includes(path.replace(/\/$/, ''));
  }

  private hasDirectoryChildren(path: string): boolean {
    const prefix = this.ensureTrailingSlash(path);
    return this.activeFileSystem().getAllFileNames().some((filePath) => filePath.startsWith(prefix) && filePath.length > prefix.length);
  }

  private isDirectory(path: string): boolean {
    if (this.isVolumePath(path)) return true;
    if (this.activeFileSystem().fileExists(path)) return false;
    return this.hasDirectoryChildren(path);
  }

  private getDirectoryEntries(dirPath: string): string[] {
    if (!this.isDirectory(dirPath)) return [];
    const prefix = this.ensureTrailingSlash(dirPath);
    const seen: Record<string, boolean> = {};
    const entries: string[] = [];
    for (const path of this.activeFileSystem().getAllFileNames()) {
      if (!path.startsWith(prefix) || path.length <= prefix.length) continue;
      const relativePath = path.slice(prefix.length);
      const firstSegment = relativePath.split('/')[0];
      if (!firstSegment || seen[firstSegment]) continue;
      seen[firstSegment] = true;
      entries.push(firstSegment);
    }
    return entries;
  }

  private getDirectFileEntries(dirPath: string): string[] {
    if (!this.isDirectory(dirPath)) return [];
    const prefix = this.ensureTrailingSlash(dirPath);
    return this.activeFileSystem()
      .getAllFileNames()
      .filter((path) => path.startsWith(prefix))
      .map((path) => path.slice(prefix.length))
      .filter((relativePath) => relativePath.length > 0 && relativePath.indexOf('/') < 0);
  }

  CopyFile(fromPath: string, toPath: string): boolean {
    const fileSystem = this.activeFileSystem();
    const srcFile = fileSystem.readFile(fromPath);
    if (srcFile !== null) {
      return fileSystem.writeFile(toPath, srcFile);
    }

    const sourceBytes = fileSystem.readBytes?.(fromPath);
    if (!sourceBytes) return false;
    return fileSystem.writeBytes?.(toPath, sourceBytes, fileSystem.getContentType?.(fromPath)) === true;
  }

  CreateDirectory(path: string): boolean {
    // Mock implementation
    return true;
  }

  Delete(path: string): boolean {
    return this.activeFileSystem().deleteFile(path);
  }

  Exists(path: string): boolean {
    return this.activeFileSystem().fileExists(path) || this.isDirectory(path);
  }

  Find(dirPath: string, regEx: string): string[] {
    const regExp = new RegExp(regEx);
    return this.getDirectFileEntries(dirPath).filter((fileName) => regExp.test(fileName));
  }

  FindRecurse(dirPath: string, regEx: string): string[] {
    if (!this.isDirectory(dirPath)) return [];
    const regExp = new RegExp(regEx);
    const prefix = this.ensureTrailingSlash(dirPath);
    return this.activeFileSystem()
      .getAllFileNames()
      .filter(
        (path) =>
          path.startsWith(prefix) && path.length > prefix.length && regExp.test(this.getFileName(path))
      )
      .map((path) => path.slice(prefix.length));
  }

  GetDirectoryListing(dirPath: string): any {
    return this.getDirectoryEntries(dirPath);
  }

  GetVolumeInfo(path: string): any {
    if (this.supportedVolumeList.includes(path)) {
      return {};
    }

    // Mock data for demonstration purposes
    return {
      blocksize: 4096,
      blocks: 100000,
      'free-blocks': 50000,
      usedblocks: 50000,
      label: 'ExternalVolume',
      mounttime: Date.now(),
    };
  }

  GetVolumeList(): any {
    return this.supportedVolumeList;
  }

  Match(path: string, pattern: string): string[] {
    const escapeRegExp = (str: string) =>
      str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const convertPatternToRegEx = (pattern: string) => {
      // Escape the entire pattern first
      const escapedPattern = escapeRegExp(pattern);
      // Replace escaped '*' and '?' with their regex equivalents
      const regexStr = escapedPattern
        .replace(/\\\*/g, '.*') // Convert '*' to '.*'
        .replace(/\\\?/g, '.'); // Convert '?' to '.'
      return `^${regexStr}$`;
    };

    const regExp = convertPatternToRegEx(pattern);
    return this.Find(path, regExp);
  }

  Rename(fromPath: string, toPath: string): boolean {
    return this.activeFileSystem().renameFile(fromPath, toPath);
  }

  Stat(path: string): any {
    if (this.isDirectory(path)) {
      return {
        size: 0,
        permissions: 'rw',
        type: 'directory',
      };
    }
    if (!this.activeFileSystem().fileExists(path)) {
      return undefined;
    }
    return {
      size: this.activeFileSystem().getFileSize?.(path) ?? 0,
      permissions: 'rw',
      type: 'file',
    };
  }

  SetMessagePort(port: WebRoMessagePort) {
    this.port = port;
  }

  private activeFileSystem(): IHosannaFileSystem {
    return getCurrentWebFileSystem() || this.fileSystem;
  }

  GetMessagePort() {
    return this.port;
  }
}
