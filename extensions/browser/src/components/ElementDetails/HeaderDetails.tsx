import { useRef, type FC } from "react";
import { NavTab, type RegistryTreeNode } from "../../types/store";
import type { ShortTreeNodeType } from "../../types";
import type { CollectionViewRowCellType, FragmentElement } from "../../types/store";
import { buildParentChain } from "./utils/buildParentChain";
import { getDisplayParentId } from "./utils/idDisplayUtils";
import { buildCollectionViewHierarchy, findCollectionViewElementById, findParentRowForCell, findParentCellForFragment } from "./utils/collectionViewUtils";
import { useNavStore } from "../../store/nav-store";
import { useElementPropertiesStore } from "../../store/elementProperties-store";
import { useHosannaStore } from "../../store/hosanna-store";
import { useSGNodeStore } from "../../store/sgnode-store";
import { useCollectionViewsStore } from "../../store/collectionViews-store";
import { useRegistryStore } from "../../store/registry-store";
import FocusedElement from "./FocusedView";
import HierarchyBreadcrumbs from "./HierarchyBreadcrumbs";
import HSViewProperties from "./HSViewProperties";
import SGNodeProperties from "./SGNodeProperties";
import { findNodeByField } from "../../utils";
import { HOSANNA_TO_SG_TYPE_MAPPING } from "./constants";

type HeaderDetailsProps = {
  selectedId: string | null;
  element?: Record<string, unknown> | null;
  type: NavTab;
  setBreadcrumbs: (breadcrumbs: string[]) => void;
};

const HeaderDetails: FC<HeaderDetailsProps> = ({
  selectedId,
  element,
  type,
  setBreadcrumbs,
}) => {
  const headerRef = useRef<HTMLDivElement>(null);
  const setActiveTab = useNavStore((state) => state.setActiveTab);
  const fullObjDetails = useElementPropertiesStore((state) => state.fullObjDetails);
  const sgObjDetails = useElementPropertiesStore((state) => state.sgObjDetails);
  const hosannaTree = useHosannaStore((state) => state.tree);

  const isHsTab = type === NavTab.Hosanna;
  const isSgTab = type === NavTab.SGNode;
  const isCvTab = type === NavTab.CollectionView;
  const isRegistryTab = type === NavTab.Registry;
  const isIoCTab = type === NavTab.IoC;

  const getNavigateButtonLabel = (): string => {
    if (isHsTab && fullObjDetails) {
      const cacheKey = typeof fullObjDetails._cacheKey === "string" ? fullObjDetails._cacheKey : null;
      const sgType = cacheKey
        ? (HOSANNA_TO_SG_TYPE_MAPPING[cacheKey] || HOSANNA_TO_SG_TYPE_MAPPING[cacheKey.replace(/View$/, "")] || `WebSG${cacheKey.replace(/View$/, "")}`)
        : null;
      return sgType || "Navigate to SG";
    }
    if (isSgTab && sgObjDetails) {
      const boundView = (sgObjDetails as { boundView?: { _cacheKey?: string; _hid?: string } })?.boundView;
      let hosannaCacheKey = typeof boundView?._cacheKey === "string" ? boundView._cacheKey : null;
      if (!hosannaCacheKey && boundView) {
        const hsHid = boundView._hid;
        if (hsHid && hosannaTree) {
          const node = findNodeByField(hosannaTree, "_hid", hsHid);
          hosannaCacheKey = node?.label ?? null;
        }
      }
      if (sgObjDetails?.id === "mainScene" || sgObjDetails?._hid === "mainScene") return "Root";
      return hosannaCacheKey || "Navigate to HS";
    }
    return isHsTab ? "Navigate to SG" : "Navigate to HS";
  };

  const handleNavigate = () => {
    const fullObjDetails = useElementPropertiesStore.getState().fullObjDetails;
    const sgObjDetails = useElementPropertiesStore.getState().sgObjDetails;
    const setHosannaSelectedId = useHosannaStore.getState().setSelectedId;
    const setHosannaSelectedHid = useHosannaStore.getState().setSelectedHid;
    const setSGSelectedId = useSGNodeStore.getState().setSelectedId;
    const setSGSelectedHid = useSGNodeStore.getState().setSelectedHid;
    const setRequestScrollToSelection = useNavStore.getState().setRequestScrollToSelection;

    if (isHsTab) {
      // Navigate from HS to SG: use renderer's _id or _hid (from app serialization), else current HS node _hid
      const hid: string | undefined =
        typeof fullObjDetails?._hid === 'string' ? fullObjDetails._hid
          : typeof selectedId === 'string' ? selectedId
            : undefined;
      const rendererObj = fullObjDetails?._renderer as { _id?: unknown; _hid?: unknown } | undefined;
      const rendererId: string | undefined =
        rendererObj && typeof rendererObj._id === 'string' ? rendererObj._id
          : rendererObj && typeof rendererObj._hid === 'string' ? rendererObj._hid
            : undefined;
      const sgNodeId = rendererId || hid;

      if (sgNodeId && typeof sgNodeId === 'string') {
        setSGSelectedId(sgNodeId);
        setSGSelectedHid(sgNodeId);
        setActiveTab(NavTab.SGNode);
        setRequestScrollToSelection('sg');
      }
    }
    if (isSgTab) {
      // Navigate from SG to HS
      const boundView = (sgObjDetails as { boundView?: { id?: string; _hid?: string } })?.boundView;
      let hsHid = boundView?._hid ?? null;
      
      // Special case: mainScene (WebSGScene) doesn't have a real boundView in the tree
      // When navigating from mainScene, we should select mainScene directly
      if (sgObjDetails?.id === 'mainScene' || sgObjDetails?._hid === 'mainScene') {
        hsHid = 'mainScene';
      } else if (hsHid === 'rootView') {
        // Special case: rootView is not a real element in the tree, it refers to mainScene
        // When navigating to rootView, we should select mainScene instead
        hsHid = 'mainScene';
      }

      if (hsHid) {
        setHosannaSelectedId(hsHid);
        setHosannaSelectedHid(hsHid);
      setActiveTab(NavTab.Hosanna);
      }
    }
  };

  return (
    <div
      ref={headerRef}
      data-header-details
      className="sticky top-0 z-10 bg-gray-800 px-4 pt-3 md:px-6 md:pt-4 pb-2 md:pb-3 border-b border-gray-700 shadow-md"
    >
      <div className="flex flex-wrap justify-end items-center mb-3 md:mb-4 gap-2">
        {selectedId &&
          !isCvTab &&
          !isRegistryTab &&
          !isIoCTab &&
          element?.type !== "cell" &&
          element?.type !== "fragment" &&
          (isHsTab ||
            (isSgTab &&
              Boolean(
                (sgObjDetails as { boundView?: { _hid?: string } })?.boundView?._hid
              ))) && (
          <button
            className="flex items-center text-cyan-400 hover:text-cyan-300 cursor-pointer text-sm font-medium gap-1"
            onClick={handleNavigate}
            title={`Navigate to ${getNavigateButtonLabel()}`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-4 h-4"
            >
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
            {getNavigateButtonLabel()}
          </button>
        )}
        {(selectedId && element?.type === "cell") || (selectedId && element?.type === "fragment") ? (
          <ParentRowNavigationButton selectedId={selectedId} element={element} />
        ) : null}
      </div>
      <div className="gap-3 md:gap-4 text-sm text-gray-200">
        {!isIoCTab && selectedId && (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <ElementParent selectedId={selectedId} type={type} element={element} />
          </div>
        )}
        {isHsTab && selectedId && (
          <div className="py-0.5">
            <HSViewProperties />
          </div>
        )}
        {isSgTab && selectedId && (
          <div className="py-0.5">
            <SGNodeProperties />
          </div>
        )}
        {!isRegistryTab && !isIoCTab && <FocusedElement />}
        <HierarchyBreadcrumbs selectedId={selectedId} type={type} />
      </div>
      {element?.type === "row" && (
        <div className="flex flex-col md:flex-row gap-2 md:gap-3 py-2 md:py-3">
          <button
            className="border border-cyan-500/60 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 font-medium px-3 py-1.5 rounded-md transition-all duration-200 text-sm cursor-pointer"
            onClick={() => setBreadcrumbs(["content"])}
          >
            Row Content
          </button>
          <button
            className="border border-green-500/60 bg-green-500/10 hover:bg-green-500/20 text-green-200 font-medium px-3 py-1.5 rounded-md transition-all duration-200 text-sm cursor-pointer"
            onClick={() => setBreadcrumbs(["content", "settings"])}
          >
            Row Settings
          </button>
        </div>
      )}
    </div>
  );
};

const ElementParent: FC<{ selectedId: string | null; type: NavTab; element?: Record<string, unknown> | null }> = ({
  selectedId,
  type
}) => {
  const objDetails = useElementPropertiesStore((state) => state.objDetails);
  const sgObjDetails = useElementPropertiesStore((state) => state.sgObjDetails);
  const sgTree = useSGNodeStore((state) => state.tree);
  const clearObjDetails = useElementPropertiesStore((state) => state.clearObjDetails);
  const setHosannaSelectedId = useHosannaStore((state) => state.setSelectedId);
  const setHosannaSelectedHid = useHosannaStore((state) => state.setSelectedHid);
  const HosannaTree = useHosannaStore((state) => state.tree);
  const setSGSelectedId = useSGNodeStore((state) => state.setSelectedId);
  const setSGSelectedHid = useSGNodeStore((state) => state.setSelectedHid);

  // For Hosanna, find parent from tree structure instead of element data
  let parentId: string | null = null;
  let parentDisplayId: string | null = null;
  if (type === NavTab.Registry && selectedId) {
    // For Registry, find parent in registry tree
    const { registryTree } = useRegistryStore.getState();
    if (registryTree) {
      const findParent = (node: RegistryTreeNode, targetId: string): RegistryTreeNode | null => {
        if (node.children && Array.isArray(node.children)) {
          for (const child of node.children) {
            if (child.id === targetId) {
              return node;
            }
            const parent = findParent(child, targetId);
            if (parent) return parent;
          }
        }
        return null;
      };
      const parentNode = findParent(registryTree, selectedId);
      if (parentNode) {
        parentId = parentNode.id; // Use actual node ID for navigation
        parentDisplayId = parentNode.key; // Use key for display
      }
    }
  } else if (type === NavTab.Hosanna && selectedId && HosannaTree) {
    const currentNode = findNodeByField(HosannaTree, '_hid', selectedId);
    if (currentNode) {
      const parentChain = buildParentChain(HosannaTree, currentNode);
      const parentNode = parentChain[parentChain.length - 2]; // Second to last element is the parent
      if (parentNode?._hid) {
        parentId = parentNode._hid;
      }
    }
  } else if (type === NavTab.CollectionView) {
    // For CollectionView, find parent element directly
    const { collectionViews, selectedElement } = useCollectionViewsStore.getState();
    if (selectedElement && collectionViews) {
      // For fragments, find parent cell
      if (selectedElement.type === 'fragment') {
        const parentCell = findParentCellForFragment(selectedElement as FragmentElement, collectionViews);
        if (parentCell) {
          parentId = parentCell._hid ?? null;
        }
      }
      // For view elements (Poster, Label) that are children of fragments, use hierarchy
      else if (selectedElement.type === 'view' || (!['collectionView', 'row', 'cell', 'fragment'].includes(selectedElement.type || ''))) {
        const hierarchy = buildCollectionViewHierarchy(selectedElement, collectionViews);
        if (hierarchy.length >= 2) {
          const parentElement = hierarchy[hierarchy.length - 2];
          parentId = parentElement.id;
        }
      }
      // For regular elements, use hierarchy
      else {
        const hierarchy = buildCollectionViewHierarchy(selectedElement, collectionViews);
        if (hierarchy.length >= 2) {
          const parentElement = hierarchy[hierarchy.length - 2];
          parentId = parentElement.id;
        }
      }
    }
  } else if (type === NavTab.SGNode) {
    const parentObj = sgObjDetails?.parent as {
      id?: string;
      _id?: string;
      _hid?: string;
    };
    parentId =
      parentObj?._hid ??
      (sgObjDetails as { parentHid?: string })?.parentHid ??
      (sgObjDetails as { parentId?: string })?.parentId ??
      parentObj?.id ??
      parentObj?._id ??
      null;

    if (!parentId && sgTree && selectedId) {
      const findParentId = (
        node: ShortTreeNodeType,
        targetId: string,
        parent: ShortTreeNodeType | null = null
      ): string | null => {
        if (!node) return null;
        if (node._hid === targetId) {
          return parent?._hid ?? null;
        }
        if (Array.isArray(node.children)) {
          for (const child of node.children) {
            const found = findParentId(child, targetId, node);
            if (found) return found;
          }
        }
        return null;
      };
      parentId = findParentId(sgTree, selectedId);
    }
  } else {
    const parentObj = objDetails?.parent as {
      id?: string;
      _id?: string;
      _hid?: string;
    };
    parentId = parentObj?.id || parentObj?._id || null;
  }

  if (!selectedId) return null;

  const handleNavigate = () => {
    clearObjDetails();

    if (type === NavTab.Hosanna) {
      if (selectedId) {
        const currentNode = HosannaTree ? findNodeByField(HosannaTree, '_hid', selectedId) : null;

        if (currentNode) {
          const parentChain = buildParentChain(HosannaTree, currentNode);
          const parentNode = parentChain[parentChain.length - 2]; // Second to last element is the parent

          if (parentNode) {
            setHosannaSelectedId(parentNode._hid || parentNode.id);
            setHosannaSelectedHid(parentNode._hid || null);
          }
        }
      }
    }
    if (type === NavTab.SGNode) {
      const sgParentHid = parentId ?? (sgObjDetails as { parentHid?: string })?.parentHid ?? null;
      if (sgParentHid) {
        setSGSelectedId(sgParentHid);
        setSGSelectedHid(sgParentHid);
      }
    }
    if (type === NavTab.Registry) {
      if (parentId) {
        const { setSelectedId } = useRegistryStore.getState();
        setSelectedId(parentId);
        // Find parent node to set its key
        const { registryTree } = useRegistryStore.getState();
        const findNode = (node: RegistryTreeNode): RegistryTreeNode | null => {
          if (node.id === parentId) return node;
          if (node.children && Array.isArray(node.children)) {
            for (const child of node.children) {
              const found = findNode(child);
              if (found) return found;
            }
          }
          return null;
        };
        const parentNode = registryTree ? findNode(registryTree) : null;
        if (parentNode) {
          const { setSelectedKey } = useRegistryStore.getState();
          setSelectedKey(parentNode.key);
        }
      }
    }
    if (type === NavTab.CollectionView) {
      if (parentId) {
        const { collectionViews, setSelectedElement } = useCollectionViewsStore.getState();
        const element = findCollectionViewElementById(parentId, collectionViews);
        if (element) {
          setSelectedElement(element);
        }
      }
    }
  };

  return (
    <>
      <span className="text-gray-400 font-semibold shrink-0">Parent:</span>{" "}
      <button
        className="text-blue-400 underline cursor-pointer hover:text-blue-300 disabled:text-gray-500 disabled:cursor-not-allowed"
        onClick={handleNavigate}
        disabled={!parentId}
      >
        {parentId ? (type === NavTab.Registry ? parentDisplayId : getDisplayParentId(parentId, type)) || parentId : "None"}
      </button>
    </>
  );
};

const ParentRowNavigationButton: FC<{ selectedId: string | null; element?: Record<string, unknown> | null }> = ({
  selectedId,
  element
}) => {
  const { collectionViews, setSelectedElement } = useCollectionViewsStore.getState();
  const clearObjDetails = useElementPropertiesStore((state) => state.clearObjDetails);

  if (!element || (!selectedId)) {
    return null;
  }

  let parentRow = null;

  if (element.type === 'cell') {
    // For cells, find parent row directly
    parentRow = findParentRowForCell(element as CollectionViewRowCellType, collectionViews);
  } else if (element.type === 'fragment') {
    // For fragments, find parent cell first, then parent row
    const parentCell = findParentCellForFragment(element as unknown as FragmentElement, collectionViews);
    if (parentCell) {
      parentRow = findParentRowForCell(parentCell, collectionViews);
    }
  }

  if (!parentRow) {
    return null;
  }

  const handleNavigateToParentRow = () => {
    clearObjDetails();
    setSelectedElement(parentRow);
  };

  return (
    <button
      className="flex items-center text-blue-400 hover:text-blue-300 cursor-pointer text-sm font-medium gap-1"
      onClick={handleNavigateToParentRow}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-4 h-4"
      >
        <path d="M5 12h14M12 5l7 7-7 7" />
      </svg>
      Parent Row: {parentRow.constructor || 'HorizontalRow'}
    </button>
  );
};

export default HeaderDetails;
