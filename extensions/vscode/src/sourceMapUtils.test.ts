import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as vscode from 'vscode';
import * as fs from 'fs/promises';
import * as fsSync from 'fs';
import * as path from 'path';
import {
  areSourceMapsLoaded,
  _createSourceNodes,
  createSourceNodes,
  loadSourceMaps,
  getOriginalPosition,
  getRokuPosition,
  setupFileWatcher,
  cancelFileWatcher,
  cleanupSourceMaps
} from './sourceMapUtils';

// Mock external dependencies
vi.mock('vscode');
vi.mock('fs/promises');
vi.mock('fs');
vi.mock('path');

// Create a mock SourceMapConsumer
const mockSourceMapConsumer = vi.fn().mockImplementation(() => ({
  sources: ['/path/to/source.ts'],
  sourceRoot: '/source/root',
  file: 'generated.brs',
  _mappings: true,
  _sourceLookupCache: new Map(),
  _absoluteSources: new Set(['/path/to/source.ts']),
  originalPositionFor: vi.fn().mockReturnValue({
    source: '/path/to/source.ts',
    line: 10,
    column: 5,
    name: 'myFunction'
  }),
  generatedPositionFor: vi.fn().mockReturnValue({
    line: 20,
    column: 15
  }),
  destroy: vi.fn(),
  filePath: '/workspace/build/file.brs'
}));

vi.mock('source-map', () => ({
  SourceMapConsumer: mockSourceMapConsumer,
  MappingItem: {}
}));

describe('sourceMapUtils', () => {
  const mockWorkspaceFolder = {
    uri: { fsPath: '/workspace' },
    name: 'test-workspace',
    index: 0
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    // Reset module state by dynamically importing and clearing
    const sourceMapUtils = await import('./sourceMapUtils');
    sourceMapUtils.cleanupSourceMaps();

    // Default mocks
    (vscode.workspace.workspaceFolders as any) = [mockWorkspaceFolder];
    (vscode.workspace.createFileSystemWatcher as any) = vi.fn().mockReturnValue({
      onDidChange: vi.fn().mockReturnThis(),
      onDidCreate: vi.fn().mockReturnThis(),
      onDidDelete: vi.fn().mockReturnThis(),
      dispose: vi.fn()
    });
    (vscode.window.showInformationMessage as any) = vi.fn();
    (vscode.window.showErrorMessage as any) = vi.fn();
    (vscode.window as any).activeTextEditor = undefined;
    (vscode.workspace.getConfiguration as any) = vi.fn().mockReturnValue({
      get: vi.fn().mockImplementation((key: string) => {
        if (key === 'defaultMapLocation' || key === 'default_map_location' || key === 'sourceMapRoot') {
          return '';
        }
        return undefined;
      })
    });
    (vscode.Uri.file as any) = vi.fn().mockImplementation((path) => ({ fsPath: path }));
    (vscode.RelativePattern as any) = vi.fn().mockImplementation((base, pattern) => ({ base, pattern }));

    (path.join as any) = vi.fn().mockImplementation((...args) => args.join('/'));
    (path.resolve as any) = vi.fn().mockImplementation((...args) => {
      const joined = args.filter(Boolean).join('/').replace(/\/+/g, '/').replace(/\/$/, '');
      return joined.startsWith('/') ? joined : `/${joined}`;
    });
    (path.isAbsolute as any) = vi.fn().mockImplementation((p) => typeof p === 'string' && p.startsWith('/'));
    (path.dirname as any) = vi.fn().mockImplementation((p) => {
      const normalized = String(p).replace(/\/+/g, '/').replace(/\/$/, '');
      if (!normalized || normalized === '/') {
        return '/';
      }
      const index = normalized.lastIndexOf('/');
      return index <= 0 ? '/' : normalized.slice(0, index);
    });
    (path.relative as any) = vi.fn().mockReturnValue('build');
    (path.basename as any) = vi.fn().mockImplementation((p) => p.split('/').pop());
    (fs.readdir as any) = vi.fn().mockResolvedValue(['file.brs.map']);
    (fs.readFile as any) = vi.fn().mockResolvedValue('{"version":3,"sources":[],"mappings":"AAAA"}');
    (fsSync.realpathSync as any) = vi.fn().mockImplementation((p) => p);

    // Reset the mock consumer for each test
    mockSourceMapConsumer.mockClear();
  });

  afterEach(() => {
    cleanupSourceMaps();
  });

  describe('areSourceMapsLoaded', () => {
    it('returns false when no source maps are loaded', () => {
      expect(areSourceMapsLoaded()).toBe(false);
    });
  });

  describe('_createSourceNodes', () => {
    it('loads source maps from the active file project when no workspace folders exist', async () => {
      (vscode.workspace.workspaceFolders as any) = undefined;
      (vscode.window as any).activeTextEditor = {
        document: {
          fileName: '/project/src/components/Button.ts',
          uri: { fsPath: '/project/src/components/Button.ts' }
        }
      };
      (fs.readdir as any).mockImplementation((dir: string) => {
        if (dir === '/project/src/components') {
          return Promise.resolve(['file.brs.map']);
        }
        return Promise.reject(new Error('ENOENT'));
      });

      await _createSourceNodes('src/components');

      expect(areSourceMapsLoaded()).toBe(true);
      expect(fs.readdir).toHaveBeenCalledWith('/project/src/components');
    });

    it('loads source maps from the configured default map location first', async () => {
      (vscode.workspace.workspaceFolders as any) = undefined;
      (vscode.workspace.getConfiguration as any) = vi.fn().mockReturnValue({
        get: vi.fn().mockImplementation((key: string) => key === 'defaultMapLocation' ? '/maps' : '')
      });
      (vscode.window as any).activeTextEditor = {
        document: {
          fileName: '/project/src/views/Button.ts',
          uri: { fsPath: '/project/src/views/Button.ts' }
        }
      };
      (fs.readdir as any).mockImplementation((dir: string) => {
        if (dir === '/maps') {
          return Promise.resolve(['file.brs.map']);
        }
        return Promise.reject(new Error('ENOENT'));
      });

      await _createSourceNodes('src/components');

      expect(areSourceMapsLoaded()).toBe(true);
      expect(fs.readdir).toHaveBeenNthCalledWith(1, '/maps');
    });
  });


  it('keeps native preview startup quiet and reports a missing map on manual reload', async () => {
    (vscode.workspace.workspaceFolders as any) = undefined;
    (fs.readdir as any).mockResolvedValue([]);
    await loadSourceMaps('src/components', { silent: true });
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
    await loadSourceMaps('src/components', { forceReload: true });
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(expect.stringMatching(/No source maps found/));
  });

  describe('getOriginalPosition', () => {
    it('throws error when source map not found', async () => {
      cleanupSourceMaps();

      await expect(getOriginalPosition('/nonexistent/file.brs', 10, 5))
        .rejects.toThrow('Source map not found for the file: /nonexistent/file.brs');
    });
  });

  describe('getRokuPosition', () => {
    it('throws error when source map not found', async () => {
      cleanupSourceMaps();

      await expect(getRokuPosition('/nonexistent/source.ts', 10, 5))
        .rejects.toThrow('Source map not found for file: /nonexistent/source.ts');
    });
  });

  describe('setupFileWatcher', () => {
    it('creates file system watcher for source map files', () => {
      const mockWatcher = {
        onDidChange: vi.fn().mockReturnThis(),
        onDidCreate: vi.fn().mockReturnThis(),
        onDidDelete: vi.fn().mockReturnThis(),
        dispose: vi.fn()
      };
      (vscode.workspace.createFileSystemWatcher as any).mockReturnValue(mockWatcher);

      setupFileWatcher('/workspace/build');

      expect(vscode.workspace.createFileSystemWatcher).toHaveBeenCalledWith(
        expect.objectContaining({ base: { fsPath: '/workspace/build' }, pattern: '**/*.brs.map' })
      );
    });
  });

  describe('cancelFileWatcher', () => {
    it('disposes the file watcher', () => {
      const mockWatcher = {
        onDidChange: vi.fn().mockReturnThis(),
        onDidCreate: vi.fn().mockReturnThis(),
        onDidDelete: vi.fn().mockReturnThis(),
        dispose: vi.fn()
      };
      (vscode.workspace.createFileSystemWatcher as any).mockReturnValue(mockWatcher);

      setupFileWatcher('/workspace/build');
      cancelFileWatcher();

      expect(mockWatcher.dispose).toHaveBeenCalled();
    });
  });

  describe('cleanupSourceMaps', () => {
    it('clears loaded source maps state', () => {
      // Reset state
      cleanupSourceMaps();
      expect(areSourceMapsLoaded()).toBe(false);
    });
  });
});
