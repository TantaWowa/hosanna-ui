import * as vscode from 'vscode';
import { Node } from 'jsonc-parser';

export type AppConfigContext =
  | { type: 'rows'; index?: number }
  | { type: 'cells'; cellKey?: string }
  | { type: 'views.base'; index?: number }
  | { type: 'stateOverride'; state: 'normal' | 'focused' | 'disabled' | 'selected'; viewId?: string }
  | { type: 'row.focusSettings' }
  | { type: 'row.headerSettings' }
  | { type: 'cell.views.base'; index?: number }
  | { type: 'cell.stateOverride'; state: 'normal' | 'focused' | 'disabled' | 'selected'; viewId?: string }
  | null;

/**
 * Builds the JSON path from root to the given node as an array of keys/indices
 */
export function getJsonPathToNode(node: Node | null | undefined, root: Node): string[] {
  if (!node || node === root) {
    return [];
  }

  const path: string[] = [];
  let current: Node | undefined = node;

  // Traverse up to root, building path backwards
  while (current && current !== root) {
    const parent: Node | undefined = current.parent;
    if (!parent) {
      break;
    }

    if (parent.type === 'property' && parent.children) {
      // We're a value in a property, the key is in children[0]
      const keyNode = parent.children[0];
      if (keyNode && keyNode.type === 'string' && keyNode.value) {
        path.unshift(keyNode.value as string);
      }
      current = parent;
    } else if (parent.type === 'array' && parent.children) {
      // We're an item in an array, find our index
      const index = parent.children.indexOf(current);
      if (index >= 0) {
        path.unshift(index.toString());
      }
      current = parent;
    } else {
      current = parent;
    }
  }

  return path;
}

/**
 * Checks if the node is inside a row object (path starts with ["rows", index] or ["rows", key])
 * Rows can be an array (numeric indices) or an object (string keys)
 */
export function isInRowsContext(node: Node | null | undefined, root: Node): boolean {
  if (!node) {
    return false;
  }

  const path = getJsonPathToNode(node, root);
  // Should start with ["rows", index] or ["rows", key] for nodes inside row objects
  return path.length >= 2 && path[0] === 'rows';
}

/**
 * Checks if the node is an immediate child of the root "cells" object
 */
export function isInCellsContext(node: Node | null | undefined, root: Node): boolean {
  if (!node) {
    return false;
  }

  const path = getJsonPathToNode(node, root);
  // Should be ["cells", cellKey] for immediate children
  return path.length === 2 && path[0] === 'cells';
}

/**
 * Checks if the node is in the views.base array
 * Can be in rows context: ["rows", index, "views", "base", index]
 * Or in cells context: ["cells", cellKey, "views", "base", index]
 */
export function isInViewsBaseContext(node: Node | null | undefined, root: Node): boolean {
  if (!node) {
    return false;
  }

  const path = getJsonPathToNode(node, root);
  // Check for views.base pattern
  const baseIndex = path.indexOf('base');
  return baseIndex >= 0 && path[baseIndex - 1] === 'views';
}

/**
 * Detects if we're in a state override context (normal, focused, disabled, selected)
 * Returns the state name and optionally the viewId if we're inside a specific view override
 */
export function isInStateOverrideContext(
  node: Node | null | undefined,
  root: Node
): { state: 'normal' | 'focused' | 'disabled' | 'selected'; viewId?: string } | null {
  if (!node) {
    return null;
  }

  const path = getJsonPathToNode(node, root);
  const stateNames: Array<'normal' | 'focused' | 'disabled' | 'selected'> = ['normal', 'focused', 'disabled', 'selected'];

  for (const state of stateNames) {
    const stateIndex = path.indexOf(state);
    if (stateIndex >= 0) {
      // Check if we're inside a viewId override: ["views", state, viewId, ...]
      if (stateIndex > 0 && path[stateIndex - 1] === 'views') {
        // Next element after state should be viewId if we're deeper
        const viewId = path.length > stateIndex + 1 ? path[stateIndex + 1] : undefined;
        return { state, viewId };
      }
    }
  }

  return null;
}

/**
 * Gets the full context for a node in app.config.json
 */
export function getAppConfigContext(node: Node | null | undefined, root: Node): AppConfigContext {
  if (!node) {
    return null;
  }

  const path = getJsonPathToNode(node, root);

  // Check for row.focusSettings - we're inside focusSettings if it appears in the path
  const focusSettingsIndex = path.indexOf('focusSettings');
  if (focusSettingsIndex >= 0 && path[0] === 'rows') {
    // If focusSettings is the last element in path, check if we're inside the object
    if (focusSettingsIndex === path.length - 1) {
      // Check if node is the object itself or inside it
      // Traverse up to find the focusSettings object
      let current: Node | undefined = node;
      while (current && current !== root) {
        if (current.type === 'object') {
          const parent = current.parent;
          if (parent && parent.type === 'property' && parent.children) {
            const keyNode = parent.children[0];
            if (keyNode && keyNode.type === 'string' && keyNode.value === 'focusSettings') {
              // Found it - we're inside the focusSettings object
              return { type: 'row.focusSettings' };
            }
          }
        }
        current = current.parent;
      }
      // Also check if node's parent is the focusSettings object
      if (node.parent && node.parent.type === 'object') {
        const parentProperty = node.parent.parent;
        if (parentProperty && parentProperty.type === 'property' && parentProperty.children) {
          const keyNode = parentProperty.children[0];
          if (keyNode && keyNode.type === 'string' && keyNode.value === 'focusSettings') {
            return { type: 'row.focusSettings' };
          }
        }
      }
    } else {
      // There's something after focusSettings in the path, so we're inside it
      return { type: 'row.focusSettings' };
    }
  }

  // Check for row.headerSettings - we're inside headerSettings if it appears in the path
  const headerSettingsIndex = path.indexOf('headerSettings');
  if (headerSettingsIndex >= 0 && path[0] === 'rows') {
    // If headerSettings is the last element in path, check if we're inside the object
    if (headerSettingsIndex === path.length - 1) {
      // Check if node is the object itself or inside it
      // Traverse up to find the headerSettings object
      let current: Node | undefined = node;
      while (current && current !== root) {
        if (current.type === 'object') {
          const parent = current.parent;
          if (parent && parent.type === 'property' && parent.children) {
            const keyNode = parent.children[0];
            if (keyNode && keyNode.type === 'string' && keyNode.value === 'headerSettings') {
              // Found it - we're inside the headerSettings object
              return { type: 'row.headerSettings' };
            }
          }
        }
        current = current.parent;
      }
      // Also check if node's parent is the headerSettings object
      if (node.parent && node.parent.type === 'object') {
        const parentProperty = node.parent.parent;
        if (parentProperty && parentProperty.type === 'property' && parentProperty.children) {
          const keyNode = parentProperty.children[0];
          if (keyNode && keyNode.type === 'string' && keyNode.value === 'headerSettings') {
            return { type: 'row.headerSettings' };
          }
        }
      }
    } else {
      // There's something after headerSettings in the path, so we're inside it
      return { type: 'row.headerSettings' };
    }
  }

  // Check for views.base in rows context
  const baseIndexInRows = path.findIndex((p, i) => i > 0 && path[i - 1] === 'views' && p === 'base');
  if (baseIndexInRows >= 0 && path[0] === 'rows') {
    const arrayIndex = baseIndexInRows + 1 < path.length ? parseInt(path[baseIndexInRows + 1]) : undefined;
    return { type: 'views.base', index: isNaN(arrayIndex!) ? undefined : arrayIndex };
  }

  // Check for views.base in cells context
  const baseIndexInCells = path.findIndex((p, i) => i > 0 && path[i - 1] === 'views' && p === 'base');
  if (baseIndexInCells >= 0 && path[0] === 'cells') {
    const arrayIndex = baseIndexInCells + 1 < path.length ? parseInt(path[baseIndexInCells + 1]) : undefined;
    return { type: 'cell.views.base', index: isNaN(arrayIndex!) ? undefined : arrayIndex };
  }

  // Check for state override in rows context
  const stateOverride = isInStateOverrideContext(node, root);
  if (stateOverride && path[0] === 'rows') {
    return { type: 'stateOverride', ...stateOverride };
  }

  // Check for state override in cells context
  if (stateOverride && path[0] === 'cells') {
    return { type: 'cell.stateOverride', ...stateOverride };
  }

  // Check for rows context - rows can be an object (with string keys) or an array (with numeric indices)
  // Path format: ["rows", keyOrIndex, ...] where keyOrIndex can be a string key or numeric index
  if (path.length >= 2 && path[0] === 'rows') {
    // Check if second element is a numeric index (array) or string key (object)
    if (/^\d+$/.test(path[1])) {
      const index = parseInt(path[1]);
      return { type: 'rows', index: isNaN(index) ? undefined : index };
    } else {
      // Rows is an object with string keys
      return { type: 'rows' };
    }
  }

  // Check for cells context
  if (isInCellsContext(node, root)) {
    const cellKey = path.length > 1 ? path[1] : undefined;
    return { type: 'cells', cellKey };
  }

  return null;
}

/**
 * Gets the subType value from a views.base item if it exists
 *
 * Two strategies:
 * 1. Look in the current JSON blob (base array item object) for subType
 * 2. If not found and we're a direct property of a views state override (normal/focused/etc),
 *    find the viewId (property key), go up to views.base, find the item with that id, and get its subType
 */
export function getSubTypeFromBaseView(node: Node | null | undefined, root: Node, baseIndex: number): string | null {
  if (!node) {
    return null;
  }

  // Strategy 1: Look in the current JSON blob for subType
  // Traverse up from the current node to find the base array item object
  let current: Node | undefined = node;

  while (current) {
    // Check if current is an object that's a base array item
    // The base array item object is an object whose parent is an array,
    // and that array's parent is a property called "base"
    if (current.type === 'object') {
      const parent = current.parent;
      if (parent && parent.type === 'array') {
        // Check if this array is the "base" array by looking at its parent
        const arrayParent = parent.parent;
        if (arrayParent && arrayParent.type === 'property' && arrayParent.children) {
          const keyNode = arrayParent.children[0];
          if (keyNode && keyNode.type === 'string' && keyNode.value === 'base') {
            // Found the base array item object - look for subType property
            if (current.children) {
              const subTypeProp = current.children.find(
                (child) =>
                  child.type === 'property' &&
                  child.children?.[0]?.type === 'string' &&
                  child.children[0].value === 'subType' &&
                  child.children?.[1]?.type === 'string'
              );
              if (subTypeProp) {
                return subTypeProp.children![1].value as string;
              }
            }
            // Found the base item object but no subType - break to try strategy 2
            break;
          }
        }
      }
    }

    // Move up to parent
    current = current.parent;

    // Stop if we've gone too far up (reached root or beyond)
    if (!current || current === root) {
      break;
    }
  }

  // Strategy 2: Check if we're a direct property of a views state override
  // Structure: views -> state (normal/focused/etc) -> viewId (property key) -> property
  // We need to traverse up to find if we're inside a views state override
  current = node;

  // If current is a property value, get the property node
  if (current.type !== 'property' && current.parent && current.parent.type === 'property') {
    current = current.parent;
  }

  // Traverse up to find the viewId property and check if we're under views
  if (current && current.type === 'property') {
    let viewIdObject = current.parent; // The object containing the current property
    if (viewIdObject && viewIdObject.type === 'object') {
      const viewIdProperty = viewIdObject.parent; // The property that contains viewIdObject (this is the viewId!)
      if (viewIdProperty && viewIdProperty.type === 'property' && viewIdProperty.children) {
        const stateObject = viewIdProperty.parent; // The state object (normal/focused/etc)
        if (stateObject && stateObject.type === 'object') {
          const stateProperty = stateObject.parent; // The state property (normal/focused/etc)
          if (stateProperty && stateProperty.type === 'property' && stateProperty.children) {
            const viewsObject = stateProperty.parent; // The views object
            if (viewsObject && viewsObject.type === 'object') {
              const viewsProperty = viewsObject.parent; // The views property
              if (viewsProperty && viewsProperty.type === 'property' && viewsProperty.children) {
                const viewsKeyNode = viewsProperty.children[0];
                if (viewsKeyNode && viewsKeyNode.type === 'string' && viewsKeyNode.value === 'views') {
                  // Found views! Get the viewId from viewIdProperty
                  const viewIdKeyNode = viewIdProperty.children[0];
                  if (viewIdKeyNode && viewIdKeyNode.type === 'string') {
                    const viewId = viewIdKeyNode.value as string;

                    // Now find this viewId in views.base
                    // viewsObject is the views object, so find base property in it
                    if (viewsObject.children) {
                      const baseProp = viewsObject.children.find(
                        (p) => p.type === 'property' && p.children?.[0]?.type === 'string' && p.children[0].value === 'base'
                      );
                      if (baseProp && baseProp.children?.[1]?.type === 'array' && baseProp.children[1].children) {
                        // Search base array for item with matching id
                        for (const baseItem of baseProp.children[1].children) {
                          if (baseItem.type === 'object' && baseItem.children) {
                            // Find id property
                            const idProp = baseItem.children.find(
                              (p) =>
                                p.type === 'property' &&
                                p.children?.[0]?.type === 'string' &&
                                p.children[0].value === 'id' &&
                                p.children?.[1]?.type === 'string' &&
                                p.children[1].value === viewId
                            );
                            if (idProp) {
                              // Found matching id, now get subType
                              const subTypeProp = baseItem.children.find(
                                (p) =>
                                  p.type === 'property' &&
                                  p.children?.[0]?.type === 'string' &&
                                  p.children[0].value === 'subType' &&
                                  p.children?.[1]?.type === 'string'
                              );
                              if (subTypeProp) {
                                return subTypeProp.children![1].value as string;
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  return null;
}

/**
 * Gets the subType from a cell's views.base item
 */
export function getSubTypeFromCellBaseView(
  node: Node | null | undefined,
  root: Node,
  cellKey: string,
  baseIndex: number
): string | null {
  if (!node) {
    return null;
  }

  // Navigate: root -> cells -> cellKey -> views -> base -> [baseIndex] -> subType
  let current: Node | undefined = root;

  // Navigate to cells
  if (current.type === 'object' && current.children) {
    const cellsProp = current.children.find(
      (child) => child.type === 'property' && child.children?.[0]?.type === 'string' && child.children[0].value === 'cells'
    );
    if (cellsProp && cellsProp.children?.[1]?.type === 'object' && cellsProp.children[1].children) {
      // Navigate to cellKey
      const cellProp = cellsProp.children[1].children.find(
        (child) => child.type === 'property' && child.children?.[0]?.type === 'string' && child.children[0].value === cellKey
      );
      if (cellProp && cellProp.children?.[1]?.type === 'object' && cellProp.children[1].children) {
        // Navigate to views
        const viewsProp = cellProp.children[1].children.find(
          (child) => child.type === 'property' && child.children?.[0]?.type === 'string' && child.children[0].value === 'views'
        );
        if (viewsProp && viewsProp.children?.[1]?.type === 'object' && viewsProp.children[1].children) {
          // Navigate to base
          const baseProp = viewsProp.children[1].children.find(
            (child) => child.type === 'property' && child.children?.[0]?.type === 'string' && child.children[0].value === 'base'
          );
          if (baseProp && baseProp.children?.[1]?.type === 'array' && baseProp.children[1].children) {
            const baseItem = baseProp.children[1].children[baseIndex];
            if (baseItem && baseItem.type === 'object' && baseItem.children) {
              // Find subType property
              const subTypeProp = baseItem.children.find(
                (child) =>
                  child.type === 'property' &&
                  child.children?.[0]?.type === 'string' &&
                  child.children[0].value === 'subType'
              );
              if (subTypeProp && subTypeProp.children?.[1]?.type === 'string') {
                return subTypeProp.children[1].value as string;
              }
            }
          }
        }
      }
    }
  }

  return null;
}
