import { useCallback, useEffect, useMemo, useState, type Dispatch, type FC, type SetStateAction } from 'react';
import { toast } from 'react-hot-toast';
import ResizableColumns from '../components/shared/ResizableColumns';
import {
  requestDeleteFileSystemEntry,
  requestFilePreview,
  requestFileSystemEntry,
  requestFileSystemTree,
  requestRenameFileSystemEntry,
  useFileSystemStore,
} from '../store/file-system-store';
import { useConnectionStore } from '../store/connection-store';
import type { FileSystemNode } from '../types/store';
import { cn } from '../utils';
import { highlightMatch } from '../utils/highlightMatch';

function formatStatValue(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function isDirectoryLike(node: FileSystemNode): boolean {
  return node.kind === 'device' || node.kind === 'volume' || node.kind === 'directory';
}

function canPreviewNode(node: FileSystemNode | null): boolean {
  if (!node) return false;
  return node.kind === 'file' || node.kind === 'unknown';
}

function isImagePreview(mimeType?: string): boolean {
  return typeof mimeType === 'string' && mimeType.startsWith('image/');
}

function isAudioPreview(mimeType?: string): boolean {
  return typeof mimeType === 'string' && mimeType.startsWith('audio/');
}

function isVideoPreview(mimeType?: string): boolean {
  return typeof mimeType === 'string' && mimeType.startsWith('video/');
}

function isFontPreview(mimeType?: string): boolean {
  return typeof mimeType === 'string' && (mimeType.startsWith('font/') || mimeType === 'application/font-woff' || mimeType === 'application/vnd.ms-fontobject');
}

function previewDataUrl(preview: { mimeType?: string; base64?: string }): string {
  return `data:${preview.mimeType ?? 'application/octet-stream'};base64,${preview.base64 ?? ''}`;
}

const FontPreview: FC<{ name: string; dataUrl: string; truncated: boolean }> = ({ name, dataUrl, truncated }) => {
  const fontFamily = useMemo(() => `hs-file-preview-${Math.random().toString(36).slice(2)}`, [dataUrl]);

  if (truncated) {
    return (
      <div className="rounded-md border border-yellow-600/40 bg-yellow-950/30 px-3 py-2 text-sm text-yellow-100">
        Font preview needs the complete file. The received payload was truncated.
      </div>
    );
  }

  return (
    <div className="rounded-md border border-gray-800 bg-gray-900 p-3">
      <style>{`@font-face { font-family: "${fontFamily}"; src: url("${dataUrl}"); }`}</style>
      <div className="mb-2 font-mono text-xs text-gray-500">{name}</div>
      <div style={{ fontFamily }} className="text-3xl leading-tight text-gray-100">
        The quick brown fox jumps over 1234567890.
      </div>
      <div style={{ fontFamily }} className="mt-3 text-lg leading-tight text-gray-300">
        ABCDEFGHIJKLMNOPQRSTUVWXYZ<br />
        abcdefghijklmnopqrstuvwxyz
      </div>
    </div>
  );
};

function includesQuery(node: FileSystemNode, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (node.name.toLowerCase().includes(q) || node.path.toLowerCase().includes(q)) return true;
  return (node.children ?? []).some((child) => includesQuery(child, query));
}

const FileSystemTreeNode: FC<{
  node: FileSystemNode;
  selectedPath: string | null;
  searchQuery: string;
  collapsedNodes: Set<string>;
  setCollapsedNodes: Dispatch<SetStateAction<Set<string>>>;
  onSelect: (node: FileSystemNode) => void;
}> = ({ node, selectedPath, searchQuery, collapsedNodes, setCollapsedNodes, onSelect }) => {
  const hasChildren = (node.children?.length ?? 0) > 0;
  const canExpand = isDirectoryLike(node);
  const isSelected = selectedPath === node.path;
  const isExpanded = canExpand && node.children !== undefined && !collapsedNodes.has(node.path);

  if (!includesQuery(node, searchQuery)) return null;

  const toggleNode = (nextExpanded: boolean) => {
    if (!canExpand) return;
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      if (nextExpanded) {
        next.delete(node.path);
      } else {
        next.add(node.path);
      }
      return next;
    });
    if (nextExpanded && node.kind !== 'device') requestFileSystemTree(node.path);
  };

  const handleSelect = () => {
    if (canExpand) {
      if (isExpanded && isSelected) {
        toggleNode(false);
      } else if (isExpanded && !isSelected) {
        onSelect(node);
      } else if (!isExpanded && !isSelected) {
        onSelect(node);
        toggleNode(true);
      } else if (!isExpanded && isSelected) {
        toggleNode(true);
      }
    } else {
      onSelect(node);
    }
  };

  return (
    <div
      id={`file-system-node-${node.path}`}
      className={cn('file-system-node')}
      onClick={(e) => {
        e.stopPropagation();
        handleSelect();
      }}
      style={{
        cursor: canExpand ? 'pointer' : 'default',
        borderRadius: 4,
        padding: '2px 0',
        scrollMarginTop: '200px',
      }}
    >
      <span
        className={cn('file-system-node-label', isSelected && 'bg-cyan-600')}
        style={{ display: 'inline-block', minWidth: '100%' }}
      >
        {canExpand && (
          <span className="text-cyan-500">{isExpanded ? '▼' : '▶'}</span>
        )}
        {' '}
        <span className="px-3 font-mono" title={node.path}>
          <span className="text-gray-500">{canPreviewNode(node) ? '[F]' : '[D]'}</span>{' '}
          {highlightMatch(node.name, searchQuery)}
        </span>
        <span className="pl-2 text-[10px] uppercase tracking-wide text-gray-500">{node.kind}</span>
      </span>
      {isExpanded && hasChildren ? (
        <div className={cn('ml-4 pl-2 border-l border-gray-600', isSelected && 'border-l-2 border-l-cyan-400')}>
          {node.children!.map((child) => (
            <FileSystemTreeNode
              key={child.path}
              node={child}
              selectedPath={selectedPath}
              searchQuery={searchQuery}
              collapsedNodes={collapsedNodes}
              setCollapsedNodes={setCollapsedNodes}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
};

const PropertiesPanel: FC<{ node: FileSystemNode | null }> = ({ node }) => {
  const preview = useFileSystemStore((state) => state.preview);
  const isLoadingPreview = useFileSystemStore((state) => state.isLoadingPreview);
  const pendingMutation = useFileSystemStore((state) => state.pendingMutation);
  const [renameValue, setRenameValue] = useState('');

  useEffect(() => {
    setRenameValue(node?.path ?? '');
  }, [node?.path]);

  const stat = node?.stat ?? {};
  const canMutate = !!node?.mutable && node.path !== 'tmp:/' && node.kind !== 'device';
  const canPreview = canPreviewNode(node);

  const handleRename = () => {
    if (!node || !canMutate || !renameValue.trim() || renameValue === node.path) return;
    requestRenameFileSystemEntry(node.path, renameValue.trim());
  };

  const handleDelete = () => {
    if (!node || !canMutate) return;
    const recursive = node.kind === 'directory';
    if (recursive && !window.confirm(`Delete ${node.path} and its contents?`)) return;
    if (!recursive && !window.confirm(`Delete ${node.path}?`)) return;
    requestDeleteFileSystemEntry(node.path, recursive);
  };

  if (!node) {
    return <div className="p-4 text-sm text-gray-400">Select a file or directory.</div>;
  }

  const rows = [
    ['path', node.path],
    ['kind', node.kind],
    ['mutable', node.mutable],
    ['size', stat.size],
    ['date', stat.mtime ?? stat.modified ?? stat.created],
    ['permissions', stat.permissions],
  ].filter(([, value]) => value !== undefined);

  return (
    <div className="h-full min-h-0 overflow-auto bg-gray-700">
      <div className="border-b border-gray-800 p-4">
        <div className="text-sm font-semibold text-gray-100 truncate">{node.name}</div>
        <div className="mt-1 font-mono text-xs text-gray-400 break-all">{node.path}</div>
      </div>

      <section className="border-b border-gray-800 p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Properties</div>
        <div className="divide-y divide-gray-800 rounded-md border border-gray-800 overflow-hidden">
          {rows.map(([key, value]) => (
            <div key={String(key)} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2 px-3 py-2 text-sm">
              <span className="text-gray-400">{String(key)}</span>
              <pre className="min-w-0 whitespace-pre-wrap break-words font-mono text-xs text-gray-100">{formatStatValue(value)}</pre>
            </div>
          ))}
        </div>
      </section>

      <section className="border-b border-gray-800 p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Actions</div>
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              disabled={!canMutate || !!pendingMutation}
              className="min-w-0 flex-1 rounded-md border border-gray-600 bg-gray-800 px-2 py-1.5 font-mono text-xs text-gray-100 disabled:text-gray-500"
            />
            <button
              type="button"
              onClick={handleRename}
              disabled={!canMutate || !!pendingMutation || renameValue === node.path}
              className="rounded-md border border-gray-600 bg-gray-800 px-3 py-1.5 text-sm text-gray-100 disabled:opacity-50"
            >
              Rename
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleDelete}
              disabled={!canMutate || !!pendingMutation}
              className="rounded-md border border-red-700 bg-red-950/40 px-3 py-1.5 text-sm text-red-100 disabled:opacity-50"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => canPreview && requestFilePreview(node.path)}
              disabled={!canPreview || isLoadingPreview}
              className="rounded-md border border-gray-600 bg-gray-800 px-3 py-1.5 text-sm text-gray-100 disabled:opacity-50"
            >
              {isLoadingPreview ? 'Loading Preview...' : 'Preview'}
            </button>
          </div>
          {!node.mutable ? <div className="text-xs text-gray-500">pkg:/ entries are read-only.</div> : null}
        </div>
      </section>

      <section className="p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Preview</div>
        {preview?.error ? (
          <div className="rounded-md border border-red-500/40 bg-red-950/40 px-3 py-2 text-sm text-red-200">{preview.error}</div>
        ) : preview?.base64 !== undefined && isImagePreview(preview.mimeType) ? (
          <div className="max-h-[40vh] overflow-auto rounded-md border border-gray-800 bg-gray-900 p-3">
            <img
              src={previewDataUrl(preview)}
              alt={node.name}
              className="max-h-[36vh] max-w-full object-contain"
            />
            {preview.truncated ? <div className="mt-2 text-xs text-yellow-300">Preview truncated.</div> : null}
          </div>
        ) : preview?.base64 !== undefined && isAudioPreview(preview.mimeType) ? (
          <div className="rounded-md border border-gray-800 bg-gray-900 p-3">
            <audio src={previewDataUrl(preview)} controls className="w-full" />
            {preview.truncated ? <div className="mt-2 text-xs text-yellow-300">Preview truncated. Playback may fail.</div> : null}
          </div>
        ) : preview?.base64 !== undefined && isVideoPreview(preview.mimeType) ? (
          <div className="max-h-[40vh] overflow-auto rounded-md border border-gray-800 bg-gray-900 p-3">
            <video src={previewDataUrl(preview)} controls className="max-h-[36vh] w-full bg-black" />
            {preview.truncated ? <div className="mt-2 text-xs text-yellow-300">Preview truncated. Playback may fail.</div> : null}
          </div>
        ) : preview?.base64 !== undefined && isFontPreview(preview.mimeType) ? (
          <FontPreview name={node.name} dataUrl={previewDataUrl(preview)} truncated={preview.truncated} />
        ) : preview?.base64 !== undefined ? (
          <div className="rounded-md border border-gray-800 bg-gray-900 px-3 py-2 text-sm text-gray-300">
            Binary content received ({preview.size} bytes). Inline preview is available for images, audio, video, fonts, and text.
            {preview.truncated ? ' Preview truncated.' : ''}
          </div>
        ) : preview?.text !== undefined ? (
          <pre className="max-h-[40vh] overflow-auto rounded-md border border-gray-800 bg-gray-900 p-3 text-xs leading-5 text-gray-100 whitespace-pre-wrap break-words">
            {preview.text}
            {preview.truncated ? '\n\n[truncated]' : ''}
          </pre>
        ) : (
          <div className="text-sm text-gray-500">{canPreview ? 'No preview loaded.' : 'Preview is available for files only.'}</div>
        )}
      </section>
    </div>
  );
};

const FileSystemPage: FC = () => {
  const proxyConnected = useConnectionStore((state) => state.proxyConnected);
  const tree = useFileSystemStore((state) => state.tree);
  const selectedPath = useFileSystemStore((state) => state.selectedPath);
  const selectedNode = useFileSystemStore((state) => state.selectedNode);
  const isLoadingTree = useFileSystemStore((state) => state.isLoadingTree);
  const error = useFileSystemStore((state) => state.error);
  const selectNode = useFileSystemStore((state) => state.selectNode);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (proxyConnected && !tree) requestFileSystemTree();
  }, [proxyConnected, tree]);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  const handleSelect = useCallback((node: FileSystemNode) => {
    selectNode(node);
    requestFileSystemEntry(node.path);
    if (canPreviewNode(node)) requestFilePreview(node.path);
  }, [selectNode]);
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(new Set());

  const left = useMemo(() => (
    <div className="h-full min-h-0 overflow-auto border-r border-gray-800 bg-gray-700">
      <div className="sticky top-0 z-10 border-b border-gray-800 bg-gray-700 p-4 shadow-md">
        <div className="flex gap-2">
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search files..."
            className="min-w-0 flex-1 rounded-md border border-gray-600 bg-gray-800 px-3 py-2 text-sm text-gray-100 placeholder:text-gray-500"
          />
          <button
            type="button"
            onClick={() => requestFileSystemTree()}
            className="rounded-md border border-gray-600 bg-gray-800 px-3 py-2 text-sm text-gray-100"
          >
            {isLoadingTree ? 'Loading...' : 'Reload'}
          </button>
        </div>
      </div>
      <div className="p-3">
        {tree ? (
          <FileSystemTreeNode
            node={tree}
            selectedPath={selectedPath}
            searchQuery={searchQuery}
            collapsedNodes={collapsedNodes}
            setCollapsedNodes={setCollapsedNodes}
            onSelect={handleSelect}
          />
        ) : (
          <div className="p-2 text-sm text-gray-400">{isLoadingTree ? 'Loading file system...' : 'No file system loaded.'}</div>
        )}
      </div>
    </div>
  ), [collapsedNodes, handleSelect, isLoadingTree, searchQuery, selectedPath, tree]);

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 bg-gray-700 text-gray-100">
      <ResizableColumns left={left} right={<PropertiesPanel node={selectedNode} />} />
    </div>
  );
};

export default FileSystemPage;
