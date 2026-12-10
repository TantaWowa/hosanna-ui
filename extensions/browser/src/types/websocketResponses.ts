import { WebSocketMessageEnum } from './index';
import type { ShortTreeNodeType } from './index';
import type { FileSystemNode } from './store';

// =============================================================================
// Envelope - base structure of received WebSocket message
// =============================================================================

export interface IWebSocketMessageEnvelope {
  command: WebSocketMessageEnum;
  /** JSON string - parse to get typed payload */
  message: string;
  minExtensionVersion?: string;
}

// =============================================================================
// Per-command parsed message interfaces (JSON.parse(parsedData.message))
// =============================================================================

export interface IGetHsViewsResponse {
  data?: ShortTreeNodeType[];
}

export interface IGetHsViewByHidResponse {
  data?: Record<string, unknown>;
  isFullObject?: boolean;
  [key: string]: unknown;
}

export interface IGetSGViewsResponse {
  data?: ShortTreeNodeType[];
  errorsData?: unknown[];
  [key: string]: unknown;
}

export interface IGetSGViewByIdResponse {
  data?: Record<string, unknown>;
  isFullObject?: boolean;
  errorsData?: unknown[];
  [key: string]: unknown;
}

export interface IFindSGNodeResponse {
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface IGetCollectionViewResponse {
  data?: unknown[];
  [key: string]: unknown;
}

export interface IGetCollectionViewDetailsResponse {
  data?: Record<string, unknown>;
  isFullObject?: boolean;
  id?: string;
  _id?: string;
  _hid?: string;
  [key: string]: unknown;
}

export interface IGetCollectionViewDetailsByIndexResponse {
  [key: string]: unknown;
}

export interface IGetIOCResponse {
  [key: string]: unknown;
}

export interface IGetIoCDetailsResponse {
  data?: Record<string, unknown>;
  isFullObject?: boolean;
  [key: string]: unknown;
}

export interface ISelectItemResponse {
  _hid?: string;
  id?: string;
}

export interface IHighlightItemSelectResponse {
  _hid?: string;
  id?: string;
}

export interface IHighlightElementByHidResponse {
  _hid?: string;
}

export interface IGetRegistryResponse {
  [key: string]: unknown;
}

export interface IRegistryUpdateResponse {
  key: string;
  value: unknown;
}

export interface IRemoveRegistryResponse {
  key: string;
}

export interface IGetTextToSpeechResponse {
  [key: string]: unknown;
}

export interface IGetFragmentResponse {
  fragmentCounts?: unknown;
  fragments?: unknown[];
  error?: unknown;
}

/** Instance pool in-use row (matches hosanna-ui IPoolInstanceDebugInfo wire shape). */
export interface IPoolInstanceDebugInfo {
  key: string;
  id?: string;
  _hid?: string;
  className: string;
  viewPhase?: string;
  hasParent?: boolean;
  hasViewOwner?: boolean;
  hasRenderer?: boolean;
  rendererParentId?: string;
  parentHid?: string;
  parentClassName?: string;
  parentViewId?: string;
  isDangling?: boolean;
  danglingReason?: string;
  /** Pooled `ViewStruct` — not in the HS tree; use pool snapshot instead of GetHsViewByHid. */
  isViewStruct?: boolean;
}

/** Node pool in-use row (matches hosanna-ui INodePoolDebugInfo wire shape). */
export interface INodePoolDebugInfo {
  key: string;
  id: string;
  /** Debugger tree key — prefer for SG tab selection (matches `ShortTreeNodeType._hid`). */
  _hid?: string;
  subtype: string;
  parentId?: string;
  /** SG subtype of parent (e.g. Group) — matches hosanna-ui `INodePoolDebugInfo.parentSubtype`. */
  parentSubtype?: string;
  parentIsHolder?: boolean;
  visible?: boolean;
  translation?: number[];
  isDangling?: boolean;
  danglingReason?: string;
}

/** Checked-out fragment row (matches ViewFragmentProvider.getDanglingFragmentsForDebug). */
export interface IFragmentDanglingRow {
  /** Root SG node id (fragment root view). */
  id: string;
  styleKey: string;
  parentId?: string;
  parentSubtype?: string;
  /** True while parent is the off-screen fragment holder. */
  parentIsHolder?: boolean;
  /** Debugger tree key — prefer for SG tab selection. */
  _hid?: string;
  isDangling?: boolean;
  danglingReason?: string;
  /** Legacy field from older runtimes */
  reason?: string;
}

export interface IGetInstancePoolResponse {
  properties?: Array<{ key: string; value: string }>;
  instancePool?: {
    counts: Record<string, { free: number; total: number }>;
    inUseSnapshot: Record<string, IPoolInstanceDebugInfo[]>;
    danglingInstances: IPoolInstanceDebugInfo[];
  };
  nodePool?: {
    counts: {
      total: number;
      availableNodesById: Record<string, number>;
      createdNodesById: Record<string, number>;
    };
    inUseSnapshot?: Record<string, INodePoolDebugInfo[]>;
    danglingNodes?: INodePoolDebugInfo[];
  };
  fragmentDangling?: IFragmentDanglingRow[];
}

export interface IGetDeviceInfoResponse {
  capturedAt: number;
  platform: string;
  hosanna: Record<string, unknown>;
  launch: Record<string, unknown>;
  preset?: Record<string, unknown>;
  native: Record<string, unknown>;
  app: Record<string, unknown>;
  playback: Record<string, unknown>;
  unavailable: Record<string, string>;
}

export interface IGetFragmentChildMappedPropertiesResponse {
  [key: string]: unknown;
}

export interface IGetFocusedViewResponse {
  _hid?: string;
  id?: string;
}

export interface IErrorResponse {
  message?: string;
  msg?: string;
  text?: string;
  level?: string;
  data?: unknown;
}

export interface ISendLogsResponse {
  message?: string;
  msg?: string;
  text?: string;
  [key: string]: unknown;
}

export interface IGetFileSystemTreeResponse {
  root: FileSystemNode;
}

export interface IGetFileSystemEntryResponse {
  entry: FileSystemNode;
}

export interface IReadFileSystemFileResponse {
  path: string;
  text?: string;
  base64?: string;
  truncated: boolean;
  size: number;
  encoding: 'text' | 'base64';
  mimeType?: string;
  error?: string;
}

export interface IFileSystemMutationResponse {
  path: string;
  success: boolean;
  error?: string;
  newPath?: string;
}
