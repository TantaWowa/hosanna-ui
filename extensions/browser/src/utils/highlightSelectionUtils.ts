import { findNodeByField } from './index';
import type { ShortTreeNodeType } from '../types';

export interface HighlightElementByHidPayload {
  _hid?: string;
  cvTreeHid?: string;
}

/**
 * Effective _hid to use for CV tab tree selection when HighlightElementByHid is received.
 * Prefers cvTreeHid (cell _hid from app) so the tree resolves the clicked cell; falls back to elementHid.
 */
export function getEffectiveCvPendingSelectHid(
  parsedMessage: HighlightElementByHidPayload
): string | null {
  return (parsedMessage.cvTreeHid ?? parsedMessage._hid) ?? null;
}

/**
 * Effective target _hid for HS tab tree selection when HighlightElementByHid is received.
 * Prefers a node found by cvTreeHid (cell in HS tree), then by elementHid, then CollectionView node fallback.
 */
export function getEffectiveHsTargetHidForHighlight(
  parsedMessage: HighlightElementByHidPayload,
  hsTree: ShortTreeNodeType | null
): string | undefined {
  const elementHid = parsedMessage._hid;
  const cvTreeHid = parsedMessage.cvTreeHid;

  const matchedByCvTreeHid =
    hsTree && cvTreeHid ? findNodeByField(hsTree, '_hid', cvTreeHid) : null;
  const matchedNode =
    hsTree && elementHid ? findNodeByField(hsTree, '_hid', elementHid) : null;

  if (matchedByCvTreeHid?._hid) return matchedByCvTreeHid._hid;
  if (matchedNode?._hid) return matchedNode._hid;

  if (hsTree) {
    const findCollectionViewInTree = (
      node: ShortTreeNodeType
    ): ShortTreeNodeType | null => {
      if (node.label === 'CollectionViewView') return node;
      if (node.children && Array.isArray(node.children)) {
        for (const child of node.children) {
          const found = findCollectionViewInTree(child);
          if (found) return found;
        }
      }
      return null;
    };
    const collectionViewNode = findCollectionViewInTree(hsTree);
    if (collectionViewNode?._hid) return collectionViewNode._hid;
  }

  return elementHid;
}
