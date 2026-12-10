export const DEFAULT_IMAGE_CACHE_BASE_DIR = 'tmp:/hs-image-cache';
export const DEFAULT_IMAGE_CACHE_PRELOAD_RADIUS = 1;

export type ImageCacheState = 'idle' | 'pending' | 'ready' | 'failed';

export interface ImageCachePathArgs<TItem = unknown> {
  scope: string;
  item: TItem;
  urlPath: string;
  idPath?: string;
  baseDir?: string;
}

export interface ImageCachePreloadWindow {
  behind?: number;
  ahead?: number;
}

export interface ImageCacherConfigureArgs<TItem = unknown> {
  scope: string;
  items: TItem[];
  urlPath: string;
  idPath?: string;
  baseDir?: string;
  preloadAhead?: number;
  preloadBehind?: number;
  preloadRadius?: number;
  wrapAroundPreload?: boolean;
  taskId?: string;
}

export interface ImageCacheEntry<TItem = unknown> {
  id: string;
  scope: string;
  item: TItem;
  sourceUrl: string;
  storagePath: string;
  uri: string;
  state: ImageCacheState;
  error?: string;
}

export interface ImageCacheIndexResult<TItem = unknown> {
  index: number;
  current?: ImageCacheEntry<TItem>;
  requested: ImageCacheEntry<TItem>[];
  ready: ImageCacheEntry<TItem>[];
  pending: ImageCacheEntry<TItem>[];
  failed: ImageCacheEntry<TItem>[];
}
