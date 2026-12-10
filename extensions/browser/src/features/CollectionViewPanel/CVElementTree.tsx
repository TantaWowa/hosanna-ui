import { useState, type Dispatch, type FC, type SetStateAction } from 'react';
import { useCollectionViewsStore } from '../../store/collectionViews-store';
import { useElementPropertiesStore } from '../../store/elementProperties-store';
import type { FragmentElement, ViewElement } from '../../types/store';
import { cn } from '../../utils';
import { highlightMatch } from '../../utils/highlightMatch';
import type { CollectionViewItem, CollectionViewRowType, CollectionViewRowCellType } from '../../types/store';
import { sendMessageToServer } from '../../utils/socketUtils';
import { WebSocketMessageEnum } from '../../types';
import { highlightElementById, stopHighlighting } from '../../utils/highlighter';
import { useSettingsStore } from '../../store/settings-store';
import { useDebuggerHiddenStore } from '../../store/debugger-hidden-store';
import ContextMenu from '../../components/NodeTree/ContextMenu';
import {
  getDebuggerTreeNodeId,
  shouldOmitDebuggerTreeChild,
} from '../../utils/debuggerHiddenTree';

/** Sends GetCollectionViewDetails and sets loading so the properties panel shows loading state until the response arrives. */
function sendCvDetailsRequest(payload: { _hid: string; path: string; isFullObject: boolean; fragmentId?: string }) {
  useElementPropertiesStore.getState().setLoading(true);
  sendMessageToServer(WebSocketMessageEnum.GetCollectionViewDetails, payload);
}

interface TreeNode {
  id?: string;
  _hid?: string;
  label?: string;
  type?: string;
  dataMap?: Record<string, Record<string, unknown>>;
  children?: TreeNode[];
  isCompositeView?: boolean;
  styleKey?: string;
  view?: TreeNode;
  dataMapViewsById?: TreeNode[];

}

type CVElementTreeProps = {
  searchQuery?: string;
  collapsedNodes: Set<string>;
  setCollapsedNodes: Dispatch<SetStateAction<Set<string>>>;
};

const CVElementTree: FC<CVElementTreeProps> = ({ searchQuery = '', collapsedNodes, setCollapsedNodes }) => {
  const collectionViews = useCollectionViewsStore((state) => state.collectionViews);

  if (!collectionViews) {
    return null;
  }

  return (
    <>
      {collectionViews.length === 0 && <div className="text-center text-gray-400">No collection views found</div>}
      <div>
        {collectionViews.map((collectionView) => (
          <CollectionViewNode
            key={collectionView._hid ?? collectionView.id}
            data={collectionView}
            searchQuery={searchQuery}
            collapsedNodes={collapsedNodes}
            setCollapsedNodes={setCollapsedNodes}
          />
        ))}
      </div>
    </>
  );
};

export default CVElementTree;

function CollectionViewNode({
  data,
  searchQuery,
  collapsedNodes,
  setCollapsedNodes,
  pathAncestorIds = [],
}: {
  data: CollectionViewItem;
  searchQuery: string;
  collapsedNodes: Set<string>;
  setCollapsedNodes: Dispatch<SetStateAction<Set<string>>>;
  pathAncestorIds?: string[];
}) {

  const selectedElement = useCollectionViewsStore((state) => state.selectedElement);
  const setSelectedElement = useCollectionViewsStore((state) => state.setSelectedElement);
  const setSelectedHid = useCollectionViewsStore((state) => state.setSelectedHid);
  const autoHideGeneratedIds = useSettingsStore((state) => state.autoHideGeneratedIds);
  const highlightSelectedElement = useSettingsStore((state) => state.highlightSelectedElement);
  const [contextMenuOpen, setContextMenuOpen] = useState<{ x: number; y: number } | null>(null);

  const hiddenRootIds = useDebuggerHiddenStore((s) => s.hiddenRootIds);
  const isDebuggerHiddenRoot = useDebuggerHiddenStore((s) => s.isHiddenRoot);
  const displayRows = (data.rows ?? []).filter(
    (_row) => !shouldOmitDebuggerTreeChild(pathAncestorIds, data, hiddenRootIds)
  );
  const cvNodeId = getDebuggerTreeNodeId(data);
  const subtreeHiddenBadge = cvNodeId && isDebuggerHiddenRoot(cvNodeId);
  const hasTimeHeaderRow = data.timeHeaderRow != null;

  const hasChildren = displayRows.length > 0 || hasTimeHeaderRow;
  const nodeKey = data._hid ?? "";
  const isExpanded = hasChildren ? !collapsedNodes.has(nodeKey) : false;
  const isSelected = selectedElement?._hid === data._hid;

  const isShowId = (id: string) => {
    if (!autoHideGeneratedIds) return true;
    const isGeneratedId = /-\d+(?:-\d+)*$/.test(id);
    return !isGeneratedId;
  };

  const isGeneratedId = (id: string) => {
    return /-\d+(?:-\d+)*$/.test(id);
  };

  const handleMouseEnter = () => {
    const _hid = data?._hid;
    if (!_hid) return;
    if (
      pathAncestorIds.some((id) => id.length > 0 && hiddenRootIds.includes(id))
    ) {
      return;
    }
    highlightElementById(_hid, 'CV', 100, { force: true });
  };

  const handleMouseLeave = () => {
    stopHighlighting({ force: true });
  };

  const toggleNode = (next: boolean) => {
    if (!nodeKey) return;
    setCollapsedNodes((prev) => {
      const nextSet = new Set(prev);
      if (next) {
        nextSet.delete(nodeKey);
      } else {
        nextSet.add(nodeKey);
      }
      return nextSet;
    });
  };

  const requestDetails = (hid: string) => {
    sendCvDetailsRequest({ _hid: hid, path: '', isFullObject: true });
  };

  const handleSelect = () => {
    if (!hasChildren) {
      setSelectedElement(data as CollectionViewItem);
      setSelectedHid(data._hid ?? null);
      if (data._hid) {
        requestDetails(data._hid);
        if (highlightSelectedElement) {
          sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
          sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: data._hid, id: data.id ?? data._hid, type: 'CV' });
        }
      }
      return;
    }

    if (isExpanded && isSelected) {
      toggleNode(false);
    } else if (isExpanded && !isSelected) {
      setSelectedElement(data as CollectionViewItem);
      setSelectedHid(data._hid ?? null);
      if (data._hid) {
        requestDetails(data._hid);
        if (highlightSelectedElement) {
          sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
          sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: data._hid, id: data.id ?? data._hid, type: 'CV' });
        }
      }
    } else if (!isExpanded && !isSelected) {
      if (data._hid && highlightSelectedElement) {
        sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
        sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: data._hid, id: data.id ?? data._hid, type: 'CV' });
      }
      setSelectedElement(data as CollectionViewItem);
      setSelectedHid(data._hid ?? null);
      if (data._hid) requestDetails(data._hid);
      toggleNode(true);
    } else if (!isExpanded && isSelected) {
      if (data._hid && highlightSelectedElement) {
        sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
        sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: data._hid, id: data.id ?? data._hid, type: 'CV' });
      }
      toggleNode(true);
    }
  };

  return (
    <div
      id={`tree-node-${data._hid || data.id}`}
      className={cn('tree-node')}
      onClick={(e) => {
        e.stopPropagation();
        handleSelect();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenuOpen({ x: e.clientX, y: e.clientY });
      }}
      style={{
        cursor: hasChildren ? 'pointer' : 'default',
        borderRadius: 4,
        padding: '2px 0',
        scrollMarginTop: '200px',
      }}
    >
      <span
        className={cn(
          "tree-node-label",
          isSelected && "bg-cyan-600",
          isSelected && data?.isCompositeView && "border-1 border-cyan-600"
        )}
        style={{
          display: "inline-block",
          minWidth: "100%",
        }}
        onMouseEnter={() => {
          handleMouseEnter();
        }}
        onMouseLeave={() => {
          handleMouseLeave();
        }}
      >
        {hasChildren && (
          <span className="text-cyan-500">{isExpanded ? "▼" : "▶"}</span>
        )}
        {subtreeHiddenBadge && (
          <span className="text-amber-400/90 text-xs font-medium ml-1 px-1 rounded bg-amber-900/40">
            hidden
          </span>
        )}
        {` `}
        <span className="px-3">
          {highlightMatch(data.label, searchQuery)}
        </span>
        {data.epgInfo && (
          <span className="text-purple-400 text-xs font-medium ml-1 px-1 rounded bg-purple-900/40">
            EPG
          </span>
        )}
        {isShowId(data.id) && (
          <span
            className={cn(
              isGeneratedId(data.id)
                ? "text-gray-500 text-sm"
                : "text-gray-400 font-bold",
              "ml-1",
              isSelected && "text-gray-600"
            )}
          >
            {highlightMatch(data.id, searchQuery)}
          </span>
        )}
      </span>

      {hasChildren && isExpanded && (
        <div className={cn(
          "ml-4 pl-2 border-l border-gray-600",
          isSelected && "border-l-2 border-l-cyan-400"
        )}>
          {hasTimeHeaderRow && (
            <CollectionViewRow
              row={data.timeHeaderRow!}
              key={data.timeHeaderRow!._hid || 'time-header'}
              searchQuery={searchQuery}
              collapsedNodes={collapsedNodes}
              setCollapsedNodes={setCollapsedNodes}
              pathAncestorIds={[...pathAncestorIds, getDebuggerTreeNodeId(data)]}
            />
          )}
          {displayRows.map((row: CollectionViewRowType) => (
            <CollectionViewRow
              row={row}
              key={row._hid || row.id}
              searchQuery={searchQuery}
              collapsedNodes={collapsedNodes}
              setCollapsedNodes={setCollapsedNodes}
              pathAncestorIds={[...pathAncestorIds, getDebuggerTreeNodeId(data)]}
            />
          ))}
        </div>
      )}
      {contextMenuOpen !== null && (
        <ContextMenu
          onSelect={handleSelect}
          x={contextMenuOpen.x}
          y={contextMenuOpen.y}
          elementHid={data._hid ?? null}
          elementId={data.id ?? ''}
          onClose={() => setContextMenuOpen(null)}
        />
      )}
    </div>
  );
}

function CollectionViewRow({
  row,
  searchQuery,
  collapsedNodes,
  setCollapsedNodes,
  pathAncestorIds = [],
}: {
  row: CollectionViewRowType;
  searchQuery: string;
  collapsedNodes: Set<string>;
  setCollapsedNodes: Dispatch<SetStateAction<Set<string>>>;
  pathAncestorIds?: string[];
}) {
  const hiddenRootIds = useDebuggerHiddenStore((s) => s.hiddenRootIds);
  const isDebuggerHiddenRoot = useDebuggerHiddenStore((s) => s.isHiddenRoot);
  const displayCells = (row.cells ?? []).filter(
    (_cell) => !shouldOmitDebuggerTreeChild(pathAncestorIds, row, hiddenRootIds)
  );
  const displayHosannaViews = (row.hosannaViews ?? []).filter(
    (_hv) => !shouldOmitDebuggerTreeChild(pathAncestorIds, row, hiddenRootIds)
  );
  const rowNodeId = getDebuggerTreeNodeId(row);
  const subtreeHiddenBadge = rowNodeId && isDebuggerHiddenRoot(rowNodeId);
  const hasHeader = row.header != null;
  const hasChildren = displayCells.length > 0 || displayHosannaViews.length > 0 || hasHeader;
  const nodeKey = row._hid ?? "";
  const isExpanded = hasChildren ? !collapsedNodes.has(nodeKey) : false;
  const selectedElement = useCollectionViewsStore((state) => state.selectedElement);
  const setSelectedElement = useCollectionViewsStore((state) => state.setSelectedElement);
  const setSelectedId = useCollectionViewsStore((state) => state.setSelectedId);
  const setSelectedHid = useCollectionViewsStore((state) => state.setSelectedHid);
  const highlightSelectedElement = useSettingsStore((state) => state.highlightSelectedElement);
  const [contextMenuOpen, setContextMenuOpen] = useState<{ x: number; y: number } | null>(null);

  // More precise selection logic: use _hid as primary (id can duplicate)
  const isSelected = selectedElement?._hid === row._hid;

  const handleMouseEnter = () => {
    const _hid = row?._hid;
    if (!_hid) return;
    if (
      pathAncestorIds.some((id) => id.length > 0 && hiddenRootIds.includes(id))
    ) {
      return;
    }
    highlightElementById(_hid, 'CV', 100, { force: true });
  };

  const handleMouseLeave = () => {
    stopHighlighting({ force: true });
  };

  const toggleNode = (next: boolean) => {
    if (!nodeKey) return;
    setCollapsedNodes((prev) => {
      const nextSet = new Set(prev);
      if (next) {
        nextSet.delete(nodeKey);
      } else {
        nextSet.add(nodeKey);
      }
      return nextSet;
    });
  };

  const rowPathDown = [...pathAncestorIds, getDebuggerTreeNodeId(row)];

  const requestRowDetails = (hid: string) => {
    sendCvDetailsRequest({ _hid: hid, path: '', isFullObject: true });
  };

  const handleSelectRow = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();

    if (!hasChildren) {
      setSelectedElement(row);
      setSelectedId(row._hid ?? null);
      setSelectedHid(row._hid ?? null);
      if (row._hid) {
        requestRowDetails(row._hid);
        if (highlightSelectedElement) {
          sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
          sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: row._hid, id: row.id ?? row._hid, type: 'CV' });
        }
      }
      return;
    }

    if (isExpanded && isSelected) {
      toggleNode(false);
    } else if (isExpanded && !isSelected) {
      setSelectedElement(row);
      setSelectedId(row._hid ?? null);
      setSelectedHid(row._hid ?? null);
      if (row._hid) {
        requestRowDetails(row._hid);
        if (highlightSelectedElement) {
          sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
          sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: row._hid, id: row.id ?? row._hid, type: 'CV' });
        }
      }
    } else if (!isExpanded && !isSelected) {
      if (row._hid && highlightSelectedElement) {
        sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
        sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: row._hid, id: row.id ?? row._hid, type: 'CV' });
      }
      setSelectedElement(row);
      setSelectedId(row._hid ?? null);
      setSelectedHid(row._hid ?? null);
      if (row._hid) requestRowDetails(row._hid);
      toggleNode(true);
    } else if (!isExpanded && isSelected) {
      if (row._hid && highlightSelectedElement) {
        sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
        sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: row._hid, id: row.id ?? row._hid, type: 'CV' });
      }
      toggleNode(true);
    }
  };

  return (
    <div
      key={row._hid ?? row.id}
      id={`tree-node-${row._hid ?? ''}`}
      className={cn('tree-node')}
      style={{
        borderRadius: 4,
        padding: '2px 0',
        scrollMarginTop: '200px',
      }}
      onClick={handleSelectRow}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenuOpen({ x: e.clientX, y: e.clientY });
      }}
    >
      <span
        className={cn(
          "tree-node-label",
          isSelected && 'bg-cyan-600'
        )}
        style={{
          display: "inline-block",
          minWidth: "100%",
        }}
        onMouseEnter={() => {
          handleMouseEnter();
        }}
        onMouseLeave={() => {
          handleMouseLeave();
        }}
      >
        {hasChildren && <span className="text-cyan-500">{isExpanded ? '▼' : '▶'}</span>}
        {subtreeHiddenBadge && (
          <span className="text-amber-400/90 text-xs font-medium ml-1 px-1 rounded bg-amber-900/40">
            hidden
          </span>
        )}
        <span className="ml-2 px-2 text-gray-300 text-md">{highlightMatch(row?.label, searchQuery)}</span>
        {row.isTimeHeader && (
          <span className="text-teal-400 text-xs font-medium ml-1 px-1 rounded bg-teal-900/40">
            time
          </span>
        )}
      </span>
      {hasChildren && isExpanded && (
        <div className={cn(
          "ml-4 pl-2 border-l border-gray-600",
          isSelected && "border-l-2 border-l-cyan-400"
        )}>
          {hasHeader && (
            <FragmentNode
              key={row.header!._hid ?? row.header!.id ?? 'header'}
              node={row.header! as TreeNode}
              searchQuery={searchQuery}
              isFragmentChild={false}
              collapsedNodes={collapsedNodes}
              setCollapsedNodes={setCollapsedNodes}
              pathAncestorIds={rowPathDown}
            />
          )}
          {displayCells.map((cell: CollectionViewRowCellType, cellIndex: number) => (
            <CollectionViewRowCell
              cell={cell}
              key={cell._hid ?? `cell-${cellIndex}`}
              searchQuery={searchQuery}
              collapsedNodes={collapsedNodes}
              setCollapsedNodes={setCollapsedNodes}
              pathAncestorIds={rowPathDown}
            />
          ))}
          {displayHosannaViews.map((node, index) => (
            <FragmentNode
              key={node._hid ?? node.id ?? `hosanna-${index}`}
              node={node as TreeNode}
              searchQuery={searchQuery}
              isFragmentChild={false}
              collapsedNodes={collapsedNodes}
              setCollapsedNodes={setCollapsedNodes}
              pathAncestorIds={rowPathDown}
            />
          ))}
        </div>
      )}
      {contextMenuOpen !== null && (
        <ContextMenu
          onSelect={() => {
            setSelectedElement(row);
            setSelectedId(row._hid ?? null);
            setSelectedHid(row._hid ?? null);
            if (row._hid) requestRowDetails(row._hid);
          }}
          x={contextMenuOpen.x}
          y={contextMenuOpen.y}
          elementHid={row._hid ?? null}
          elementId={row.id ?? ''}
          onClose={() => setContextMenuOpen(null)}
        />
      )}
    </div>
  );
}

function CollectionViewRowCell({
  cell,
  searchQuery,
  collapsedNodes,
  setCollapsedNodes,
  pathAncestorIds = [],
}: {
  cell: CollectionViewRowCellType;
  searchQuery: string;
  collapsedNodes: Set<string>;
  setCollapsedNodes: Dispatch<SetStateAction<Set<string>>>;
  pathAncestorIds?: string[];
}) {

  const selectedElement = useCollectionViewsStore((state) => state.selectedElement);
  const setSelectedElement = useCollectionViewsStore((state) => state.setSelectedElement);
  const setSelectedId = useCollectionViewsStore((state) => state.setSelectedId);
  const setSelectedHid = useCollectionViewsStore((state) => state.setSelectedHid);

  const highlightSelectedElement = useSettingsStore((state) => state.highlightSelectedElement);
  const [contextMenuOpen, setContextMenuOpen] = useState<{ x: number; y: number } | null>(null);
  const hiddenRootIds = useDebuggerHiddenStore((s) => s.hiddenRootIds);
  const isDebuggerHiddenRoot = useDebuggerHiddenStore((s) => s.isHiddenRoot);
  // Use _hid as primary (id can duplicate)
  const isSelected = selectedElement?._hid === cell?._hid;
  const hasChildren = cell.children && cell.children.length > 0;
  const nodeKey = cell._hid ?? "";
  const isExpanded = hasChildren ? !collapsedNodes.has(nodeKey) : false;

  const handleMouseEnter = () => {
    const _hid = cell?._hid;
    if (!_hid) return;
    if (
      pathAncestorIds.some((id) => id.length > 0 && hiddenRootIds.includes(id))
    ) {
      return;
    }
    highlightElementById(_hid, 'CV', 100, { force: true });
  };

  const handleMouseLeave = () => {
    stopHighlighting({ force: true });
  };

  const toggleNode = (next: boolean) => {
    if (!nodeKey) return;
    setCollapsedNodes((prev) => {
      const nextSet = new Set(prev);
      if (next) {
        nextSet.delete(nodeKey);
      } else {
        nextSet.add(nodeKey);
      }
      return nextSet;
    });
  };

  const cellNodeId = getDebuggerTreeNodeId(cell);
  const subtreeHiddenBadge = cellNodeId && isDebuggerHiddenRoot(cellNodeId);
  const cellPathDown = [...pathAncestorIds, getDebuggerTreeNodeId(cell)];

  const requestCellDetails = (hid: string) => {
    sendCvDetailsRequest({ _hid: hid, path: '', isFullObject: true });
  };

  const handleSelectCell = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();

    if (!hasChildren) {
      setSelectedElement(cell);
      setSelectedId(cell._hid ?? null);
      setSelectedHid(cell._hid ?? null);
      if (cell._hid) {
        requestCellDetails(cell._hid);
        if (highlightSelectedElement) {
          sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
          sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: cell._hid, id: cell.id ?? cell._hid, type: 'CV' });
        }
      }
      return;
    }

    if (isExpanded && isSelected) {
      toggleNode(false);
    } else if (isExpanded && !isSelected) {
      setSelectedElement(cell);
      setSelectedId(cell._hid ?? null);
      setSelectedHid(cell._hid ?? null);
      if (cell._hid) {
        requestCellDetails(cell._hid);
        if (highlightSelectedElement) {
          sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
          sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: cell._hid, id: cell.id ?? cell._hid, type: 'CV' });
        }
      }
    } else if (!isExpanded && !isSelected) {
      setSelectedElement(cell);
      setSelectedId(cell._hid ?? null); //tree navigation
      setSelectedHid(cell._hid ?? null);
      if (cell._hid) {
        requestCellDetails(cell._hid);
        if (highlightSelectedElement) {
          sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
          sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: cell._hid, id: cell.id ?? cell._hid, type: 'CV' });
        }
      }
      toggleNode(true);
    } else if (!isExpanded && isSelected) {
      if (cell._hid && highlightSelectedElement) {
        sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
        sendMessageToServer(WebSocketMessageEnum.SelectItem, { _hid: cell._hid, id: cell.id ?? cell._hid, type: 'CV' });
      }
      toggleNode(true);
    }
  };

  // Get the fragment root's hid for child disambiguation
  // The fragment root is typically the first child with an hid (e.g., fragment_0, fragment_1, etc.)
  const fragmentRootHid = cell.children?.[0]?._hid;

  return (
    <div
      id={`tree-node-${cell?._hid ?? ''}`}
      className={cn('tree-node')}
      style={{
        borderRadius: 4,
        padding: '2px 0',
        scrollMarginTop: '200px',
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenuOpen({ x: e.clientX, y: e.clientY });
      }}
    >
      <span
        className={cn(
          "tree-node-label",
          isSelected && 'bg-cyan-600'
        )}
        style={{
          display: "inline-block",
          minWidth: "100%",
        }}
        onClick={handleSelectCell}
        onMouseEnter={() => {
          handleMouseEnter();
        }}
        onMouseLeave={() => {
          handleMouseLeave();
        }}
      >
        {hasChildren && (
          <span className="text-cyan-500">{isExpanded ? '▼' : '▶'}</span>
        )}
        {subtreeHiddenBadge && (
          <span className="text-amber-400/90 text-xs font-medium ml-1 px-1 rounded bg-amber-900/40">
            hidden
          </span>
        )}
        {` `}
        <span className="px-3">
          {highlightMatch(cell?.label ?? cell?.constructor, searchQuery)}
        </span>
      </span>
      {isExpanded && hasChildren && (
        <div className={cn(
          "ml-4 pl-2 border-l border-gray-600",
          isSelected && "border-l-2 border-l-cyan-400"
        )}>
          {cell.children?.map((child, index) => (
            <FragmentNode
              key={child.id ?? index}
              node={child}
              searchQuery={searchQuery}
              isFragmentChild={false}
              parentFragmentHid={fragmentRootHid}
              collapsedNodes={collapsedNodes}
              setCollapsedNodes={setCollapsedNodes}
              pathAncestorIds={cellPathDown}
            />
          ))}
        </div>
      )}
      {contextMenuOpen !== null && (
        <ContextMenu
          onSelect={() => {
            setSelectedElement(cell);
            setSelectedId(cell._hid ?? null);
            setSelectedHid(cell._hid ?? null);
            if (cell._hid) requestCellDetails(cell._hid);
          }}
          x={contextMenuOpen.x}
          y={contextMenuOpen.y}
          elementHid={cell._hid ?? null}
          elementId={cell.id ?? ''}
          onClose={() => setContextMenuOpen(null)}
        />
      )}
    </div>
  );
}

interface FragmentNodeProps {
  node: TreeNode;
  searchQuery: string;
  isFragmentChild?: boolean;
  parentFragmentHid?: string;
  collapsedNodes?: Set<string>;
  setCollapsedNodes?: Dispatch<SetStateAction<Set<string>>>;
  pathAncestorIds?: string[];
}

const FragmentNode = ({ node, searchQuery, isFragmentChild = false, parentFragmentHid, collapsedNodes = new Set(), setCollapsedNodes = () => {}, pathAncestorIds = [] }: FragmentNodeProps) => {
  const selectedElement = useCollectionViewsStore((state) => state.selectedElement);
  const setSelectedElement = useCollectionViewsStore((state) => state.setSelectedElement);
  const setSelectedId = useCollectionViewsStore((state) => state.setSelectedId);
  const setSelectedHid = useCollectionViewsStore((state) => state.setSelectedHid);
  const highlightSelectedElement = useSettingsStore((state) => state.highlightSelectedElement);
  const [contextMenuOpen, setContextMenuOpen] = useState<{ x: number; y: number } | null>(null);
  const hiddenRootIds = useDebuggerHiddenStore((s) => s.hiddenRootIds);
  const isDebuggerHiddenRoot = useDebuggerHiddenStore((s) => s.isHiddenRoot);

  const selectedParentHid = (selectedElement as { parentFragmentHid?: string })?.parentFragmentHid;
  const isSelected =
    selectedElement?._hid === node._hid &&
    (!isFragmentChild || selectedParentHid == null || selectedParentHid === parentFragmentHid);

  const validChildrenRaw = node.children?.filter(child => child != null) || [];
  const validChildren = validChildrenRaw.filter(
    (_child) => !shouldOmitDebuggerTreeChild(pathAncestorIds, node, hiddenRootIds)
  );
  const hasChildren = validChildren.length > 0;
  const fragmentNodeId = getDebuggerTreeNodeId(node);
  const subtreeHiddenBadge = fragmentNodeId && isDebuggerHiddenRoot(fragmentNodeId);
  const fragmentPathDown = [...pathAncestorIds, getDebuggerTreeNodeId(node)];

  // Determine the fragment ID for this node and its children
  // If this node has a fragment-like hid (e.g., fragment_0), use it as the fragmentId
  // Otherwise, use the parent's fragmentId
  const isFragmentRoot = node._hid?.startsWith('fragment_');
  const currentFragmentHid = isFragmentRoot ? node._hid : parentFragmentHid;

  const uniqueTreeNodeId = isFragmentChild && parentFragmentHid
    ? `${parentFragmentHid}-${node._hid ?? ''}`
    : (node._hid ?? '');

  const nodeKey = (uniqueTreeNodeId || node.id) ?? '';
  const isExpanded = hasChildren ? !collapsedNodes.has(nodeKey) : false;

  const toggleNode = (next: boolean) => {
    if (!nodeKey) return;
    setCollapsedNodes((prev) => {
      const nextSet = new Set(prev);
      if (next) {
        nextSet.delete(nodeKey);
      } else {
        nextSet.add(nodeKey);
      }
      return nextSet;
    });
  };

  const handleMouseEnter = () => {
    const _hid = node?._hid;
    const blockedHidden = pathAncestorIds.some((id) => id.length > 0 && hiddenRootIds.includes(id));
    if (!_hid) return;
    if (blockedHidden) {
      return;
    }

    if (isFragmentChild && currentFragmentHid) {
      highlightElementById(_hid, 'CV', 100, {
        fragmentId: currentFragmentHid,
        highlightCell: true,
        force: true,
      });
    } else {
      highlightElementById(_hid, 'CV', 100, { force: true });
    }
  };

  const handleMouseLeave = () => {
    stopHighlighting({ force: true });
  };

  const handleSelectFragment = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();

    if (hasChildren) {
      if (isExpanded && isSelected) {
        toggleNode(false);
      } else if (isExpanded && !isSelected) {
        setSelectedElement({ ...node, isFragmentChild, parentFragmentHid: currentFragmentHid } as FragmentElement | ViewElement);
        setSelectedId(uniqueTreeNodeId || null);
        setSelectedHid(node._hid ?? null);
        if (node._hid) {
          sendCvDetailsRequest({
            _hid: node._hid,
            path: '',
            isFullObject: true,
            ...(isFragmentChild && currentFragmentHid ? { fragmentId: currentFragmentHid } : {}),
          });
          if (highlightSelectedElement) {
            sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
            const payload = {
              _hid: node._hid,
              id: node.id ?? node._hid,
              type: 'CV' as const,
              ...(isFragmentChild && currentFragmentHid ? { fragmentId: currentFragmentHid, highlightCell: true } : {}),
            };
            sendMessageToServer(WebSocketMessageEnum.SelectItem, payload);
          }
        }
      } else if (!isExpanded && !isSelected) {
        setSelectedElement({ ...node, isFragmentChild, parentFragmentHid: currentFragmentHid } as FragmentElement | ViewElement);
        setSelectedId(uniqueTreeNodeId || null);
        setSelectedHid(node._hid ?? null);
        if (node._hid) {
          sendCvDetailsRequest({
            _hid: node._hid,
            path: '',
            isFullObject: true,
            ...(isFragmentChild && currentFragmentHid ? { fragmentId: currentFragmentHid } : {}),
          });
          if (highlightSelectedElement) {
            sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
            const payload = {
              _hid: node._hid,
              id: node.id ?? node._hid,
              type: 'CV' as const,
              ...(isFragmentChild && currentFragmentHid ? { fragmentId: currentFragmentHid, highlightCell: true } : {}),
            };
            sendMessageToServer(WebSocketMessageEnum.SelectItem, payload);
          }
        }
        toggleNode(true);
      } else if (!isExpanded && isSelected) {
        toggleNode(true);
      }
    } else {
      const elementWithMeta = {
        ...node,
        isFragmentChild,
        parentFragmentHid: currentFragmentHid,
      };

      setSelectedElement(elementWithMeta as FragmentElement | ViewElement);
      setSelectedId(uniqueTreeNodeId || null);
      setSelectedHid(node._hid ?? null);
      if (node._hid) {
        sendCvDetailsRequest({
          _hid: node._hid,
          path: '',
          isFullObject: true,
          ...(isFragmentChild && currentFragmentHid ? { fragmentId: currentFragmentHid } : {}),
        });
        if (highlightSelectedElement) {
          sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
          const payload = {
            _hid: node._hid,
            id: node.id ?? node._hid,
            type: 'CV' as const,
            ...(isFragmentChild && currentFragmentHid ? { fragmentId: currentFragmentHid, highlightCell: true } : {}),
          };
          sendMessageToServer(WebSocketMessageEnum.SelectItem, payload);
        }
      }
    }
  };

  const handleContextMenuSelect = () => {
    const elementWithMeta = { ...node, isFragmentChild, parentFragmentHid: currentFragmentHid };
    setSelectedElement(elementWithMeta as FragmentElement | ViewElement);
    setSelectedId(uniqueTreeNodeId || null);
    setSelectedHid(node._hid ?? null);
    if (node._hid) {
      sendCvDetailsRequest({
        _hid: node._hid,
        path: '',
        isFullObject: true,
        ...(isFragmentChild && currentFragmentHid ? { fragmentId: currentFragmentHid } : {}),
      });
    }
  };

  return (
    <div
      id={`tree-node-${uniqueTreeNodeId}`}
      className={cn('tree-node')}
      style={{
        borderRadius: 4,
        padding: '2px 0',
        scrollMarginTop: '200px',
        cursor: hasChildren ? 'pointer' : 'default',
      }}
      onClick={handleSelectFragment}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenuOpen({ x: e.clientX, y: e.clientY });
      }}
    >
      <span
        className={cn(
          "tree-node-label",
          isSelected && 'bg-cyan-600'
        )}
        style={{
          display: "inline-block",
          minWidth: "100%",
        }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        {hasChildren && <span className="text-cyan-500">{isExpanded ? '▼' : '▶'}</span>}
        {subtreeHiddenBadge && (
          <span className="text-amber-400/90 text-xs font-medium ml-1 px-1 rounded bg-amber-900/40">
            hidden
          </span>
        )}
        {` `}
        <span className="px-3">
          {highlightMatch(node.label ?? node.id ?? node._hid ?? '', searchQuery)}
        </span>
        {node.id && (
          <span
            className={cn(
              "text-gray-400 font-bold ml-1",
              isSelected && "text-gray-600"
            )}
          >
            {highlightMatch(node.id, searchQuery)}
          </span>
        )}
      </span>
      {hasChildren && isExpanded && (
        <div className={cn(
          "ml-4 pl-2 border-l border-gray-600",
          isSelected && "border-l-2 border-l-cyan-400"
        )}>
          {validChildren.map((child, index) => (
            <FragmentNode
              key={child.id ?? index}
              node={child}
              searchQuery={searchQuery}
              isFragmentChild={true}
              parentFragmentHid={currentFragmentHid}
              collapsedNodes={collapsedNodes}
              setCollapsedNodes={setCollapsedNodes}
              pathAncestorIds={fragmentPathDown}
            />
          ))}
        </div>
      )}
      {contextMenuOpen !== null && (
        <ContextMenu
          onSelect={handleContextMenuSelect}
          x={contextMenuOpen.x}
          y={contextMenuOpen.y}
          elementHid={node._hid ?? null}
          elementId={node.id ?? ''}
          onClose={() => setContextMenuOpen(null)}
        />
      )}
    </div>
  );
};
