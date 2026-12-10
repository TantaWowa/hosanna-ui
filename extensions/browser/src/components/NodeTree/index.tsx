import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { WebSocketMessageEnum, type ShortTreeNodeType } from "../../types";
import { highlightMatch } from "../../utils/highlightMatch";
import { useErrorsStore } from "../../store/errors-store";
import { cn, findNodeByField } from "../../utils";
import { sendMessageToServer } from "../../utils/socketUtils";
import { useNavStore } from "../../store/nav-store";
import { NavTab } from "../../types/store";
import { useSGNodeStore } from "../../store/sgnode-store";
import { useHosannaStore } from "../../store/hosanna-store";
import { useSettingsStore } from "../../store/settings-store";
import {
  highlightElementById,
  stopHighlighting,
} from "../../utils/highlighter";
import ContextMenu from "./ContextMenu";
import { useDebuggerHiddenStore } from "../../store/debugger-hidden-store";
import {
  filterShortTreeChildrenForDebugger,
  getDebuggerTreeNodeId,
} from "../../utils/debuggerHiddenTree";

interface TreeNodeProps {
  nodeTree: ShortTreeNodeType | null;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  searchQuery: string;
  collapsedNodes: Set<string>;
  setCollapsedNodes: Dispatch<SetStateAction<Set<string>>>;
  /** SG only: path from root (e.g. "0-2-1") for unique selection when id is duplicated */
  nodePath?: string;
  /** Ancestor debugger ids from root to parent of this node (exclusive of this node). */
  pathAncestorIds?: string[];
}

function TreeNode({
  nodeTree,
  selectedId,
  setSelectedId,
  searchQuery,
  collapsedNodes,
  setCollapsedNodes,
  nodePath,
  pathAncestorIds = [],
}: TreeNodeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const activeTab = useNavStore((state) => state.activeTab);

  const setSGSelectedId = useSGNodeStore((state) => state.setSelectedId);
  const setSGSelectedHid = useSGNodeStore((state) => state.setSelectedHid);
  const HosannaTree = useHosannaStore((state) => state.tree);
  const setHosannaSelectedId = useHosannaStore((state) => state.setSelectedId);
  const setHosannaSelectedHid = useHosannaStore(
    (state) => state.setSelectedHid
  );

  const autoHideGeneratedIds = useSettingsStore(
    (state) => state.autoHideGeneratedIds
  );
  const highlightSelectedElement = useSettingsStore(
    (state) => state.highlightSelectedElement
  );

  const errors = useErrorsStore((state) => state.errors);

  const hiddenRootIds = useDebuggerHiddenStore((s) => s.hiddenRootIds);
  const isDebuggerHiddenRoot = useDebuggerHiddenStore((s) => s.isHiddenRoot);

  const [contextMenuOpen, setContextMenuOpen] = useState<{
    x: number;
    y: number;
  } | null>(null);

  if (!nodeTree) return null;

  const hasSearchQuery = searchQuery.trim().length > 0;
  const nodeMatchesSearch = hasSearchQuery && (() => {
    const q = searchQuery.trim().toLowerCase();
    const label = (nodeTree.label ?? '').toLowerCase();
    const id = (nodeTree.id ?? '').toLowerCase();
    const hid = (nodeTree._hid ?? '').toLowerCase();
    return label.includes(q) || id.includes(q) || hid.includes(q);
  })();
  const dimNode = hasSearchQuery && !nodeMatchesSearch;

  const hasError =
    activeTab === NavTab.SGNode
      ? errors.some(
          (error) =>
            error._hid === nodeTree?._hid ||
            (error.renderer_hid != null && error.renderer_hid === nodeTree?._hid)
        )
      : errors.some((error) => error._hid === nodeTree?._hid);
  const displayChildren = filterShortTreeChildrenForDebugger(
    nodeTree,
    pathAncestorIds,
    hiddenRootIds
  );
  const hasChildren = displayChildren.length > 0;
  const isHosannaTab = activeTab === NavTab.Hosanna;

  const thisNodeDebuggerId = getDebuggerTreeNodeId(nodeTree);
  const subtreeHiddenBadge =
    thisNodeDebuggerId && isDebuggerHiddenRoot(thisNodeDebuggerId);

  // SG: _hid is unique; id mirrors _hid in serialized tree; fallback to path when both missing
  const sgNodeKey =
    nodeTree?._hid ?? nodeTree?.id ?? (nodePath ? `path:${nodePath}` : null);
  const isSelected = selectedId === sgNodeKey;

  const handleSelectElement = () => {
    if (!nodeTree) return;

    if (isHosannaTab) {
      if (!nodeTree?._hid) return;
      setSelectedId(nodeTree._hid);
      setHosannaSelectedHid(nodeTree._hid);
      setSGSelectedId(nodeTree._hid);

      if (highlightSelectedElement) {
        sendMessageToServer(WebSocketMessageEnum.SelectItem, {
          _hid: nodeTree._hid,
          id: nodeTree.id ?? nodeTree._hid,
          type: 'HS',
        });
      }
    } else if (activeTab === NavTab.SGNode) {
      const sgKey =
        nodeTree._hid ?? nodeTree.id ?? (nodePath ? `path:${nodePath}` : null);
      if (!sgKey) return;
      setSelectedId(sgKey);
      setSGSelectedHid(nodeTree._hid ?? null);

      if (highlightSelectedElement && (nodeTree._hid ?? nodeTree.id)) {
        sendMessageToServer(WebSocketMessageEnum.SelectItem, {
          _hid: nodeTree._hid ?? nodeTree.id,
          id: nodeTree.id,
          type: 'SG',
        });
      }

      if (!HosannaTree || !nodeTree._hid) return;
      const node = findNodeByField(HosannaTree, "_hid", nodeTree._hid);
      setHosannaSelectedId(node?._hid ?? null);
    }
  };

  const isShowId = (id: string) => {
    if (!autoHideGeneratedIds) return true;

    // Check if ID ends with <-number.*> pattern (e.g., -0, -1-0-1)
    const isGeneratedId = /-\d+(?:-\d+)*$/.test(id);

    return !isGeneratedId;
  };

  const handleMouseEnter = () => {
    if (
      pathAncestorIds.some((id) => id.length > 0 && hiddenRootIds.includes(id))
    ) {
      return;
    }
    const hoverTargetId = nodeTree?._hid ?? nodeTree?.id;
    if (!hoverTargetId) return;
    // Match Instance Pool: always highlight on tree hover (ignore global toggle) so the
    // simulator/scene stays in sync while browsing the hierarchy.
    highlightElementById(hoverTargetId, isHosannaTab ? "HS" : "SG", 100, {
      force: true,
    });
  };

  const handleStopHighlighting = () => {
    stopHighlighting({ force: true });
  };

  const nodeKey =
    (activeTab === NavTab.SGNode
      ? (nodeTree?._hid ?? nodeTree?.id ?? (nodePath ? `path:${nodePath}` : null))
      : nodeTree?._hid) ?? '';
  const isExpanded = !hasChildren ? false : !collapsedNodes.has(nodeKey || "");

  const toggleNode = (nextExpanded: boolean) => {
    if (!nodeKey) return;
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      if (nextExpanded) {
        next.delete(nodeKey);
      } else {
        next.add(nodeKey);
      }
      return next;
    });
  };

  const handleSelect = () => {
    if (hasChildren) {
      if (isExpanded && isSelected) {
        toggleNode(false);
      } else if (isExpanded && !isSelected) {
        handleSelectElement();
      } else if (!isExpanded && !isSelected) {
        handleSelectElement();
        toggleNode(true);
      } else if (!isExpanded && isSelected) {
        toggleNode(true);
      }
    } else {
      handleSelectElement();
    }
  };

  return (
    <div
      ref={containerRef}
      id={`tree-node-${(activeTab === NavTab.SGNode ? sgNodeKey : nodeTree?._hid) ?? ''}`}
      className={cn("tree-node")}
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
        cursor: hasChildren ? "pointer" : "default",
        borderRadius: 4,
        padding: "2px 0",
        scrollMarginTop: errors.length > 0 ? "300px" : "200px", // Add 200px margin when scrolling to this element
        scrollMarginBottom: errors.length > 0 ? "200px" : "100px",
      }}
    >
      <span
        className={cn(
          "tree-node-label transition-colors rounded-sm",
          !isSelected && "hover:bg-gray-700/55",
          isSelected && "bg-cyan-600",
          isSelected && hasError && "bg-red-800/70",
          isSelected && nodeTree?.isCompositeView && "border-1 border-cyan-600",
          isSelected && "hover:bg-cyan-500/90",
          dimNode && "opacity-30"
        )}
        style={{
          display: "inline-flex",
          alignItems: "baseline",
          minWidth: "100%",
        }}
        onMouseEnter={() => {
          handleMouseEnter();
        }}
        onMouseLeave={() => {
          handleStopHighlighting();
        }}
      >
        {hasChildren && (
          <span className=" text-cyan-500">{isExpanded ? "▼" : "▶"}</span>
        )}
        {hasError && <span className="text-red-500 font-black pl-2">!!!</span>}
        {subtreeHiddenBadge && (
          <span className="text-amber-400/90 text-xs font-medium ml-1 px-1 rounded bg-amber-900/40">
            hidden
          </span>
        )}
        {` `}
        <span className="px-3">
          {highlightMatch(nodeTree.label, searchQuery)}
        </span>
        {nodeTree?.id && isShowId(nodeTree.id) && (
          <span className="text-cyan-300/90 font-mono ml-2">
            {highlightMatch(nodeTree.id, searchQuery)}
          </span>
        )}
        {activeTab === NavTab.SGNode && nodeTree?._hid && nodeTree._hid !== nodeTree?.id && (
          <span className="text-cyan-300/70 font-mono ml-2">
            {highlightMatch(nodeTree._hid, searchQuery)}
          </span>
        )}
        {hasError && <span className="text-red-500 font-black ml-2">!!!</span>}
      </span>

      {hasChildren && isExpanded && (
        <div
          className={cn(
            "ml-4 pl-2 border-l border-gray-600",
            isSelected && "border-l-2 border-l-cyan-400"
          )}
        >
          {displayChildren.map((child, i) => {
              const childPath = nodePath ? `${nodePath}-${i}` : `${i}`;
              const childKey =
                activeTab === NavTab.SGNode
                  ? `path:${childPath}`
                  : child._hid;
              return (
                <TreeNode
                  key={childKey ?? `${i}-${child.label}`}
                  nodeTree={child}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  searchQuery={searchQuery}
                  collapsedNodes={collapsedNodes}
                  setCollapsedNodes={setCollapsedNodes}
                  nodePath={activeTab === NavTab.SGNode ? childPath : undefined}
                  pathAncestorIds={[
                    ...pathAncestorIds,
                    getDebuggerTreeNodeId(nodeTree),
                  ]}
                />
              );
            })}
        </div>
      )}

      {contextMenuOpen !== null && (
        <ContextMenu
          onSelect={handleSelect}
          x={contextMenuOpen.x}
          y={contextMenuOpen.y}
          elementHid={nodeTree?._hid ?? null}
          elementId={nodeTree?.id ?? ""}
          onClose={() => {
            setContextMenuOpen(null);
          }}
        />
      )}
    </div>
  );
}

export default TreeNode;
