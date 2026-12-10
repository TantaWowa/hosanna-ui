import type { FC } from "react";
import { NavTab, type RegistryTreeNode } from "../../types/store";
import type { ShortTreeNodeType } from "../../types";
import { useHosannaStore } from "../../store/hosanna-store";
import { useSGNodeStore } from "../../store/sgnode-store";
import { useCollectionViewsStore } from "../../store/collectionViews-store";
import { useRegistryStore } from "../../store/registry-store";
import { useElementPropertiesStore } from "../../store/elementProperties-store";
import { buildParentChain } from "./utils/buildParentChain";
import { buildCollectionViewHierarchy, findElementInCollectionViewsByHid } from "./utils/collectionViewUtils";
import { findNodeByField, findNodeByPath } from "../../utils";

type HierarchyBreadcrumbsProps = {
  selectedId: string | null;
  type: NavTab;
};

const HierarchyBreadcrumbs: FC<HierarchyBreadcrumbsProps> = ({
  selectedId,
  type,
}) => {
  const hosannaTree = useHosannaStore((state) => state.tree);
  const sgnodeTree = useSGNodeStore((state) => state.tree);
  const collectionViews = useCollectionViewsStore((state) => state.collectionViews);
  const selectedCollectionElement = useCollectionViewsStore((state) => state.selectedElement);
  const registryTree = useRegistryStore((state) => state.registryTree);
  const setHosannaSelectedId = useHosannaStore((state) => state.setSelectedId);
  const setHosannaSelectedHid = useHosannaStore((state) => state.setSelectedHid);
  const setSGSelectedId = useSGNodeStore((state) => state.setSelectedId);
  const setSGSelectedHid = useSGNodeStore((state) => state.setSelectedHid);
  const setCollectionSelectedElement = useCollectionViewsStore((state) => state.setSelectedElement);
  const setRegistrySelectedId = useRegistryStore((state) => state.setSelectedId);
  const setRegistrySelectedKey = useRegistryStore((state) => state.setSelectedKey);
  const setCollectionViewSelectedId = useCollectionViewsStore((state) => state.setSelectedId);
  const setCollectionViewSelectedHid = useCollectionViewsStore((state) => state.setSelectedHid);
  const setCvObjDetails = useElementPropertiesStore((state) => state.setCvObjDetails);

  if (!selectedId) return null;

  let parentChain: Array<{id: string; label: string; type?: string}> = [];

  if (type === NavTab.CollectionView) {
    if (selectedCollectionElement && collectionViews) {
      parentChain = buildCollectionViewHierarchy(selectedCollectionElement, collectionViews);
    }
  } else if (type === NavTab.Registry) {
    if (registryTree) {
      parentChain = buildRegistryParentChain(registryTree, selectedId);
    }
  } else {
    const tree = type === NavTab.Hosanna ? hosannaTree : sgnodeTree;
    if (!tree) return null;

    let targetNode = tree;
    if (type === NavTab.Hosanna) {
      const nodeByHid = findNodeByField(tree, '_hid', selectedId);
      if (nodeByHid) {
        targetNode = nodeByHid;
      }
    } else {
      // SG: _hid, path (path:0-2-1), or id
      const nodeByHid = findNodeByField(tree, '_hid', selectedId);
      const nodeById = findNodeByField(tree, 'id', selectedId);
      const pathMatch = selectedId?.startsWith('path:');
      const nodeByPath = pathMatch ? findNodeByPath(tree, selectedId.slice(5)) : null;
      if (nodeByHid) targetNode = nodeByHid;
      else if (nodeByPath) targetNode = nodeByPath;
      else if (nodeById) targetNode = nodeById;
    }

    parentChain = buildParentChain(tree, targetNode);
  }

  if (parentChain.length <= 1) return null;

  const handleBreadcrumbClick = (elementId: string, elementHid?: string | null) => {
    if (type === NavTab.CollectionView) {
      const hid = elementHid ?? elementId;
      const element = hid ? findElementInCollectionViewsByHid(hid, collectionViews) : null;
      if (element) {
        const elHid = (element as { _hid?: string })._hid;
        if (!elHid) return;
        setCollectionSelectedElement(element);
        setCollectionViewSelectedId(elHid);
        setCollectionViewSelectedHid(elHid);
        setCvObjDetails({ ...element, isFragmentChild: true });
      }
    } else if (type === NavTab.Registry) {
      setRegistrySelectedId(elementId);
      // Find the node to get its key
     const findNode = (node: RegistryTreeNode): RegistryTreeNode | null => {
        if (node.id === elementId) return node;
        if (node.children && Array.isArray(node.children)) {
          for (const child of node.children) {
            const found = findNode(child);
            if (found) return found;
          }
        }
        return null;
      };
      const node = registryTree ? findNode(registryTree) : null;
      if (node) {
        setRegistrySelectedKey(node.key);
      }
    } else if (type === NavTab.Hosanna) {
      const tree = hosannaTree;
      const hid = elementHid ?? elementId;
      if (tree && hid) {
        const node = findNodeByField(tree, '_hid', hid);
        if (node?._hid) {
          setHosannaSelectedId(node._hid);
          setHosannaSelectedHid(node._hid);
        }
      }
    } else {
      // SG: use _hid for selection (id can be blank or duplicated)
      setSGSelectedId(elementId);
      setSGSelectedHid(elementHid ?? null);
    }
  };

  return (
    <div className="gap-3 md:gap-4 text-sm text-gray-200 my-3">
      <div className="flex flex-wrap gap-2 min-w-0 bg-gray-700 border-b border-gray-600 rounded-lg py-3 px-3">
          {parentChain.map((node, index) => {
            const hsOrSgNode = (type === NavTab.Hosanna || type === NavTab.SGNode) ? (node as ShortTreeNodeType) : null;
            const nodeKey = hsOrSgNode ? (hsOrSgNode._hid ?? hsOrSgNode.id ?? '') : node.id;
            const clickId = hsOrSgNode ? (hsOrSgNode._hid ?? hsOrSgNode.id ?? '') : node.id;
            const clickHid = hsOrSgNode?._hid ?? null;
            return (
              <div key={nodeKey + index} className="flex items-center">
                {index > 0 && <span className="text-gray-400 pr-2">{">"}</span>}
                {index === parentChain.length - 1 ? (
                  <span
                    className="text-cyan-500 text-md font-bold"
                    title={node.label || node.id}
                  >
                    {node.label || node.id}
                  </span>
                ) : (
                  <button
                    className="text-cyan-500 text-md font-semibold hover:text-cyan-400 underline cursor-pointer"
                    onClick={() => handleBreadcrumbClick(clickId, clickHid)}
                    title={`Navigate to ${node.label || node.id}`}
                  >
                    {node.label || node.id}
                  </button>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
};

// Build parent chain for Registry elements
const buildRegistryParentChain = (registryTree: RegistryTreeNode, selectedId: string): Array<{id: string; label: string; type?: string}> => {
  const chain: Array<{id: string; label: string; type?: string}> = [];

  const findPath = (node: RegistryTreeNode, targetId: string, currentPath: RegistryTreeNode[] = []): RegistryTreeNode[] | null => {
    currentPath.push(node);

    if (node.id === targetId) {
      return currentPath;
    }

    if (node.children && Array.isArray(node.children)) {
      for (const child of node.children) {
        const result = findPath(child, targetId, [...currentPath]);
        if (result) {
          return result;
        }
      }
    }

    currentPath.pop();
    return null;
  };

  const path = findPath(registryTree, selectedId);
  if (path) {
    path.forEach(node => {
      chain.push({
        id: node.id,
        label: node.label || node.key,
        type: 'registry'
      });
    });
  }

  return chain;
};

export default HierarchyBreadcrumbs;
