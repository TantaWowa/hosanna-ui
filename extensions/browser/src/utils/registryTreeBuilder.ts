import type { RegistryNode, RegistryTreeNode } from '../types/store';

/**
 * Generates a deterministic ID based on the key.
 * This ensures that after tree rebuild, nodes with the same key will have the same ID,
 * preserving the selected node state.
 */
function generateId(key: string): string {
  return `node-${key}`;
}

/**
 * Converts a flat array of RegistryNode into a hierarchical tree-like structure
 * Builds a hierarchical tree-like structure from a flat array of RegistryNode
 */
export function buildRegistryTree(registryData: RegistryNode[]): RegistryTreeNode {
  const rootNode: RegistryTreeNode = {
    id: 'registry-root',
    key: 'Registry',
    label: 'Registry',
    value: null,
    children: [],
    isLeaf: false,
  };

  // Group data by sections (first part of the key up to the dot)
  const sectionsMap = new Map<string, RegistryNode[]>();

  registryData.forEach(node => {
    const keyParts = node.key.split('.');
    const sectionName = keyParts[0];

    if (!sectionsMap.has(sectionName)) {
      sectionsMap.set(sectionName, []);
    }
    sectionsMap.get(sectionName)!.push(node);
  });

  // Create nodes for each section
  sectionsMap.forEach((nodes, sectionName) => {
    const sectionNode: RegistryTreeNode = {
      id: generateId(sectionName),
      key: sectionName,
      label: sectionName,
      value: null,
      children: [],
      isLeaf: false,
    };

    // Add all keys of this section
    nodes.forEach(node => {
      const keyParts = node.key.split('.');
      const keyName = keyParts.slice(1).join('.') || keyParts[0]; // if there is no dot, use the full key

      const nodeChildren = createValueChildren(node.value, node.key);

      const registryNode: RegistryTreeNode = {
        id: generateId(node.key),
        key: node.key,
        label: nodeChildren.length > 0 ? keyName : `${keyName}: ${formatValue(node.value)}`,
        value: node.value,
        children: nodeChildren,
        isLeaf: nodeChildren.length === 0,
        originalNode: node,
      };

      sectionNode.children.push(registryNode);
    });

    // Sort child elements by key
    sectionNode.children.sort((a, b) => a.key.localeCompare(b.key));

    rootNode.children.push(sectionNode);
  });

  // Sort sections by name
  rootNode.children.sort((a, b) => a.key.localeCompare(b.key));

  return rootNode;
}

/**
 * Formats value for display in the tree
 */
function formatValue(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }

  if (typeof value === 'string') {
    return `"${value}"`;
  }

  if (typeof value === 'boolean' || typeof value === 'number') {
    return String(value);
  }

  if (Array.isArray(value)) {
    return `Array(${value.length})`;
  }

  if (typeof value === 'object') {
    return 'Object';
  }

  return String(value);
}

/**
 * Creates child nodes for nested value structures (objects and arrays)
 */
function createValueChildren(value: unknown, parentKey: string): RegistryTreeNode[] {
  if (value === null || value === undefined) {
    return [];
  }

  if (Array.isArray(value)) {
    // For arrays, create nodes with indices
    return value.map((item, index) => {
      const itemChildren = createValueChildren(item, `${parentKey}[${index}]`);

      return {
        id: generateId(`${parentKey}[${index}]`),
        key: `${parentKey}[${index}]`,
        label: itemChildren.length > 0 ? `${index}` : `${index}: ${formatValue(item)}`,
        value: item,
        children: itemChildren,
        isLeaf: itemChildren.length === 0,
      };
    });
  }

  if (typeof value === 'object') {
    // For objects, create nodes with property names
    const children: RegistryTreeNode[] = [];

    Object.entries(value as Record<string, unknown>).forEach(([propKey, propValue]) => {
      const propChildren = createValueChildren(propValue, `${parentKey}.${propKey}`);

      children.push({
        id: generateId(`${parentKey}.${propKey}`),
        key: `${parentKey}.${propKey}`,
        label: propChildren.length > 0 ? propKey : `${propKey}: ${formatValue(propValue)}`,
        value: propValue,
        children: propChildren,
        isLeaf: propChildren.length === 0,
      });
    });

    return children;
  }

  return [];
}

/**
 * Finds a node in the tree by key
 */
export function findRegistryNodeByKey(tree: RegistryTreeNode, key: string): RegistryTreeNode | null {
  if (tree.key === key) {
    return tree;
  }

  if (tree.children && Array.isArray(tree.children)) {
    for (const child of tree.children) {
      const found = findRegistryNodeByKey(child, key);
      if (found) {
        return found;
      }
    }
  }

  return null;
}
