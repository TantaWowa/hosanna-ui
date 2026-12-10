import { create } from 'zustand';
import { WebSocketMessageEnum } from '../types';
import type { FileSystemNode } from '../types/store';
import type {
  IFileSystemMutationResponse,
  IGetFileSystemEntryResponse,
  IGetFileSystemTreeResponse,
  IReadFileSystemFileResponse,
} from '../types/websocketResponses';
import { sendMessageToServer } from '../utils/socketUtils';

type PendingMutation = { type: 'rename' | 'delete'; path: string; parentPath: string | null; newPath?: string };

interface FileSystemState {
  tree: FileSystemNode | null;
  selectedPath: string | null;
  selectedNode: FileSystemNode | null;
  preview: IReadFileSystemFileResponse | null;
  isLoadingTree: boolean;
  isLoadingEntry: boolean;
  isLoadingPreview: boolean;
  error: string | null;
  pendingMutation: PendingMutation | null;
  setTreeResponse: (response: IGetFileSystemTreeResponse) => void;
  setEntryResponse: (response: IGetFileSystemEntryResponse) => void;
  setPreviewResponse: (response: IReadFileSystemFileResponse) => void;
  setMutationResponse: (response: IFileSystemMutationResponse) => void;
  selectNode: (node: FileSystemNode) => void;
  setError: (error: string | null) => void;
  setLoadingTree: (isLoading: boolean) => void;
  setLoadingEntry: (isLoading: boolean) => void;
  setLoadingPreview: (isLoading: boolean) => void;
  setPendingMutation: (pending: PendingMutation | null) => void;
  clear: () => void;
}

function findNode(root: FileSystemNode | null, path: string | null): FileSystemNode | null {
  if (!root || !path) return null;
  if (root.path === path) return root;
  for (const child of root.children ?? []) {
    const found = findNode(child, path);
    if (found) return found;
  }
  return null;
}

function replaceNode(root: FileSystemNode, replacement: FileSystemNode): FileSystemNode {
  if (root.path === replacement.path) return replacement;
  return {
    ...root,
    children: root.children?.map((child) => replaceNode(child, replacement)),
  };
}

function removeNode(root: FileSystemNode, path: string): FileSystemNode {
  return {
    ...root,
    children: root.children
      ?.filter((child) => child.path !== path)
      .map((child) => removeNode(child, path)),
  };
}

function getParentPath(path: string): string | null {
  if (path === 'tmp:/' || path === 'pkg:/' || path === 'device:/') return null;
  const trimmed = path.endsWith('/') ? path.slice(0, -1) : path;
  const slashIndex = trimmed.lastIndexOf('/');
  if (slashIndex < 0) return null;
  return trimmed.slice(0, slashIndex + 1);
}

function mergeTree(current: FileSystemNode | null, incoming: FileSystemNode): FileSystemNode {
  if (!current) return incoming.path === 'device:/' ? incoming : {
    id: 'device:/',
    path: 'device:/',
    name: 'Device',
    kind: 'device',
    mutable: false,
    children: [incoming],
  };
  if (incoming.path === 'device:/') return incoming;
  return replaceNode(current, incoming);
}

export const useFileSystemStore = create<FileSystemState>((set, get) => ({
  tree: null,
  selectedPath: null,
  selectedNode: null,
  preview: null,
  isLoadingTree: false,
  isLoadingEntry: false,
  isLoadingPreview: false,
  error: null,
  pendingMutation: null,

  setTreeResponse: ({ root }) => {
    const tree = mergeTree(get().tree, root);
    set({
      tree,
      selectedNode: findNode(tree, get().selectedPath),
      isLoadingTree: false,
      error: null,
    });
  },
  setEntryResponse: ({ entry }) => {
    const tree = get().tree ? replaceNode(get().tree!, entry) : mergeTree(null, entry);
    set({
      tree,
      selectedPath: entry.path,
      selectedNode: entry,
      isLoadingEntry: false,
      error: null,
    });
  },
  setPreviewResponse: (preview) => set({ preview, isLoadingPreview: false, error: preview.error ?? null }),
  setMutationResponse: (response) => {
    const pending = get().pendingMutation;
    let tree = get().tree;
    let selectedPath = get().selectedPath;
    let selectedNode = get().selectedNode;

    if (response.success && tree && pending?.type === 'delete') {
      tree = removeNode(tree, response.path);
      if (selectedPath === response.path || selectedPath?.startsWith(`${response.path}/`)) {
        selectedPath = null;
        selectedNode = null;
      }
    }

    if (response.success && pending?.type === 'rename' && response.newPath) {
      selectedPath = response.newPath;
      selectedNode = null;
    }

    set({
      tree,
      selectedPath,
      selectedNode,
      preview: selectedPath ? get().preview : null,
      pendingMutation: null,
      isLoadingTree: false,
      error: response.success ? null : response.error ?? 'File-system operation failed',
    });

    const refreshRoot = pending?.parentPath ?? response.newPath ?? response.path;
    if (response.success && refreshRoot) {
      requestFileSystemTree(refreshRoot);
    }
  },
  selectNode: (node) => set({ selectedPath: node.path, selectedNode: node, preview: null, error: null }),
  setError: (error) => set({ error, isLoadingTree: false, isLoadingEntry: false, isLoadingPreview: false, pendingMutation: null }),
  setLoadingTree: (isLoading) => set({ isLoadingTree: isLoading }),
  setLoadingEntry: (isLoading) => set({ isLoadingEntry: isLoading }),
  setLoadingPreview: (isLoading) => set({ isLoadingPreview: isLoading }),
  setPendingMutation: (pending) => set({ pendingMutation: pending }),
  clear: () => set({
    tree: null,
    selectedPath: null,
    selectedNode: null,
    preview: null,
    isLoadingTree: false,
    isLoadingEntry: false,
    isLoadingPreview: false,
    error: null,
    pendingMutation: null,
  }),
}));

export function requestFileSystemTree(root?: string): void {
  useFileSystemStore.getState().setLoadingTree(true);
  sendMessageToServer(WebSocketMessageEnum.GetFileSystemTree, root ? { root, maxDepth: 1 } : { maxDepth: 1 });
}

export function requestFileSystemEntry(path: string): void {
  useFileSystemStore.getState().setLoadingEntry(true);
  sendMessageToServer(WebSocketMessageEnum.GetFileSystemEntry, { path });
}

export function requestFilePreview(path: string): void {
  useFileSystemStore.getState().setLoadingPreview(true);
  sendMessageToServer(WebSocketMessageEnum.ReadFileSystemFile, { path, maxBytes: 2 * 1024 * 1024 });
}

export function requestRenameFileSystemEntry(fromPath: string, toPath: string): void {
  useFileSystemStore.getState().setPendingMutation({ type: 'rename', path: fromPath, parentPath: getParentPath(fromPath), newPath: toPath });
  sendMessageToServer(WebSocketMessageEnum.RenameFileSystemEntry, { fromPath, toPath });
}

export function requestDeleteFileSystemEntry(path: string, recursive = false): void {
  useFileSystemStore.getState().setPendingMutation({ type: 'delete', path, parentPath: getParentPath(path) });
  sendMessageToServer(WebSocketMessageEnum.DeleteFileSystemEntry, { path, recursive });
}
