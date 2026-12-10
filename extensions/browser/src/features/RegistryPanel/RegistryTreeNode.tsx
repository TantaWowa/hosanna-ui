import { useRef, useState } from "react";
import type { RegistryTreeNode } from "../../types/store";
import { highlightMatch } from "../../utils/highlightMatch";
import { cn } from "../../utils";

interface RegistryTreeNodeProps {
  nodeTree: RegistryTreeNode | null;
  selectedId: string | null;
  setSelectedId: (id: string, key: string) => void;
  searchQuery: string;
}

function RegistryTreeNodeComponent({
  nodeTree,
  selectedId,
  setSelectedId,
  searchQuery,
}: RegistryTreeNodeProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const [expanded, setExpanded] = useState<boolean>(true);

  if (!nodeTree) return null;

  const hasChildren = nodeTree.children && nodeTree.children.length > 0;
  const isSelected = selectedId === nodeTree.id;

  const handleSelectElement = () => {
    if (!nodeTree) return;
    setSelectedId(nodeTree.id, nodeTree.key);
  };

  const handleSelect = () => {
    if (expanded && isSelected) {
      setExpanded(false);
    } else if (expanded && !isSelected) {
      handleSelectElement();
    } else if (!expanded && !isSelected) {
      handleSelectElement();
      setExpanded(true);
    } else if (!expanded && isSelected) {
      setExpanded(true);
    }
  };

  return (
    <div
      ref={containerRef}
      id={`registry-node-${nodeTree.id}`}
      className={cn("registry-node")}
      onClick={(e) => {
        e.stopPropagation();
        handleSelect();
      }}
      style={{
        cursor: hasChildren ? "pointer" : "default",
        borderRadius: 4,
        padding: "2px 0",
        scrollMarginTop: "200px",
      }}
    >
      <span
        className={cn(
          "registry-node-label",
          isSelected && "bg-cyan-600",
        )}
        style={{
          display: "inline-block",
          minWidth: "100%",
        }}
      >
        {hasChildren && (
          <span className=" text-cyan-500">{expanded ? "▼" : "▶"}</span>
        )}
        {` `}
        <span className="px-3">
          {highlightMatch(nodeTree.label, searchQuery)}
        </span>
      </span>

      {hasChildren && expanded && (
        <div
          className={cn(
            "ml-4 pl-2 border-l border-gray-600",
            isSelected && "border-l-2 border-l-cyan-400"
          )}
        >
          {nodeTree.children.map((child: RegistryTreeNode, i: number) => (
            <RegistryTreeNodeComponent
              nodeTree={child}
              key={i + child.label}
              selectedId={selectedId}
              setSelectedId={setSelectedId}
              searchQuery={searchQuery}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default RegistryTreeNodeComponent;
