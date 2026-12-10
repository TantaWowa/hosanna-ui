/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WebRoFileSystem } from './WebRoFilesystem';
import { IHosannaFileSystem } from '@hs-src/hosanna-bridge-core/api';
import jest from 'jest-mock';

describe('WebRoFileSystem', () => {
  let fileSystem: jest.Mocked<IHosannaFileSystem>;
  let webRoFileSystem: WebRoFileSystem;

  beforeEach(() => {
      fileSystem = {
        readFile: jest.fn(),
        writeFile: jest.fn(),
        readBytes: jest.fn(),
        writeBytes: jest.fn(),
        getContentType: jest.fn(),
        deleteFile: jest.fn(),
        fileExists: jest.fn(),
        renameFile: jest.fn(),
        getAllFileNames: jest.fn(),
        getFileSize: jest.fn(),
        clear: jest.fn(),
      } as unknown as jest.Mocked<IHosannaFileSystem>;

    webRoFileSystem = new WebRoFileSystem();
    webRoFileSystem['fileSystem'] = fileSystem;
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('File Operations', () => {
    it('should copy a file', () => {
      fileSystem.readFile.mockReturnValue('file content');
      fileSystem.writeFile.mockReturnValue(true);

      const result = webRoFileSystem.CopyFile('fromPath', 'toPath');
      expect(result).toBe(true);
      expect(fileSystem.writeFile).toHaveBeenCalledWith(
        'toPath',
        'file content'
      );
    });

    it('should report a rejected destination write', () => {
      fileSystem.readFile.mockReturnValue('file content');
      fileSystem.writeFile.mockReturnValue(false);

      expect(webRoFileSystem.CopyFile('fromPath', 'toPath')).toBe(false);
    });

    it('should report a rejected binary destination write', () => {
      fileSystem.readFile.mockReturnValue(null);
      vi.mocked(fileSystem.readBytes as NonNullable<IHosannaFileSystem['readBytes']>).mockReturnValue(new Uint8Array([1, 2, 3]));
      vi.mocked(fileSystem.getContentType as NonNullable<IHosannaFileSystem['getContentType']>).mockReturnValue('image/jpeg');
      vi.mocked(fileSystem.writeBytes as NonNullable<IHosannaFileSystem['writeBytes']>).mockReturnValue(false);

      expect(webRoFileSystem.CopyFile('fromPath', 'toPath')).toBe(false);
      expect(fileSystem.writeBytes).toHaveBeenCalledWith('toPath', new Uint8Array([1, 2, 3]), 'image/jpeg');
    });

    it('should not copy a file if source does not exist', () => {
      fileSystem.readFile.mockReturnValue(null);
      const result = webRoFileSystem.CopyFile('fromPath', 'toPath');
      expect(result).toBe(false);
      expect(fileSystem.writeFile).not.toHaveBeenCalled();
    });

    it('should delete a file', () => {
      fileSystem.deleteFile.mockReturnValue(true);
      const result = webRoFileSystem.Delete('path');
      expect(result).toBe(true);
      expect(fileSystem.deleteFile).toHaveBeenCalledWith('path');
    });

    it('should check if a file exists', () => {
      fileSystem.fileExists.mockReturnValue(true);
      const result = webRoFileSystem.Exists('path');
      expect(result).toBe(true);
      expect(fileSystem.fileExists).toHaveBeenCalledWith('path');
    });

    it('should rename a file', () => {
      fileSystem.renameFile.mockReturnValue(true);
      const result = webRoFileSystem.Rename('fromPath', 'toPath');
      expect(result).toBe(true);
      expect(fileSystem.renameFile).toHaveBeenCalledWith('fromPath', 'toPath');
    });

    it('should create a directory', () => {
      const result = webRoFileSystem.CreateDirectory('newDir/');
      expect(result).toBe(true);
    });
  });

  describe('Directory Operations', () => {
    it('should find files matching regex', () => {
      fileSystem.getAllFileNames.mockReturnValue([
        'dir/file1.txt',
        'dir/file2.txt',
        'dir/anotherfile.txt',
      ]);
      const result = webRoFileSystem.Find('dir/', '^file.*');
      expect(result).toEqual(['file1.txt', 'file2.txt']);
    });

    it('should match files with shell-like pattern', () => {
      fileSystem.getAllFileNames.mockReturnValue([
        'dir/file1.txt',
        'dir/file2.txt',
        'dir/anotherfile.txt',
      ]);
      const result = webRoFileSystem.Match('dir/', 'file*.txt');
      expect(result).toEqual(['file1.txt', 'file2.txt']);
    });

    it('should find files recursively matching regex', () => {
      fileSystem.getAllFileNames.mockReturnValue([
        'dir/file1.txt',
        'dir/subdir/file2.txt',
        'dir/anotherfile.txt',
      ]);
      const result = webRoFileSystem.FindRecurse('dir/', '^file.*');
      expect(result).toEqual(['file1.txt', 'subdir/file2.txt']);
    });

    it('should get directory listing', () => {
      fileSystem.getAllFileNames.mockReturnValue([
        'dir/file1.txt',
        'dir/file2.txt',
        'dir/subdir/file3.txt',
      ]);
      const result = webRoFileSystem.GetDirectoryListing('dir/');
      expect(result).toEqual(['file1.txt', 'file2.txt', 'subdir']);
    });

    it('should not treat an exact file path as a directory listing', () => {
      fileSystem.getAllFileNames.mockReturnValue([
        'tmp:/hs-image-cache/image-cacher-rig/coast.jpg',
        'tmp:/hs-image-cache/image-cacher-rig/field.jpg',
      ]);
      fileSystem.fileExists.mockImplementation((path) => path === 'tmp:/hs-image-cache/image-cacher-rig/coast.jpg');

      expect(webRoFileSystem.GetDirectoryListing('tmp:/hs-image-cache/image-cacher-rig/')).toEqual(['coast.jpg', 'field.jpg']);
      expect(webRoFileSystem.GetDirectoryListing('tmp:/hs-image-cache/image-cacher-rig/coast.jpg')).toEqual([]);
      expect(webRoFileSystem.FindRecurse('tmp:/hs-image-cache/image-cacher-rig/coast.jpg', '.*')).toEqual([]);
      expect(webRoFileSystem.Stat('tmp:/hs-image-cache/image-cacher-rig/coast.jpg')).toMatchObject({ type: 'file' });
    });

    it('should derive directory existence and stat from flat stored file paths', () => {
      fileSystem.getAllFileNames.mockReturnValue([
        'tmp:/hs-image-cache/image-cacher-rig/coast.jpg',
      ]);
      fileSystem.fileExists.mockImplementation((path) => path === 'tmp:/hs-image-cache/image-cacher-rig/coast.jpg');

      expect(webRoFileSystem.Exists('tmp:/hs-image-cache/image-cacher-rig')).toBe(true);
      expect(webRoFileSystem.Stat('tmp:/hs-image-cache/image-cacher-rig')).toMatchObject({ type: 'directory' });
      expect(webRoFileSystem.Exists('tmp:/hs-image-cache/image-cacher-rig/coast.jpg')).toBe(true);
    });
  });

  describe('Volume Operations', () => {
    it('should get volume info', () => {
      const result = webRoFileSystem.GetVolumeInfo('ext1:/');
      expect(result).toEqual({
        blocksize: 4096,
        blocks: 100000,
        'free-blocks': 50000,
        usedblocks: 50000,
        label: 'ExternalVolume',
        mounttime: expect.any(Number),
      });
    });

    it('should get volume list', () => {
      const result = webRoFileSystem.GetVolumeList();
      expect(result).toEqual(['cachefs:', 'common:', 'pkg:', 'tmp:']);
    });

    it('should get file statistics', () => {
      fileSystem.getAllFileNames.mockReturnValue(['path/to/file']);
      fileSystem.fileExists.mockImplementation((path) => path === 'path/to/file');
      vi.mocked(fileSystem.getFileSize as NonNullable<IHosannaFileSystem['getFileSize']>).mockReturnValue(12);
      const result = webRoFileSystem.Stat('path/to/file');
      expect(result).toEqual({
        size: 12,
        permissions: 'rw',
        type: 'file',
      });
    });
  });

  describe('Message Port Operations', () => {
    it('should set and get message port', () => {
      const port = {
        /* mock port object */
      } as any;
      webRoFileSystem.SetMessagePort(port);
      const result = webRoFileSystem.GetMessagePort();
      expect(result).toBe(port);
    });
  });
});
