import type { ShortTreeNodeType } from '../types';
import type { CollectionViewItem, RegistryTreeNode } from '../types/store';

export interface SearchResult {
  id: string;
  _hid?: string;
  key?: string;
}

export interface SearchOptions {
  matchWholeWord?: boolean;
}

function textMatchesQuery(
  text: string,
  query: string,
  matchWholeWord: boolean
): boolean {
  const lowerText = text.toLowerCase();
  const trimmedQuery = query.trim().toLowerCase();
  if (!trimmedQuery) return false;
  if (!matchWholeWord) return lowerText.includes(trimmedQuery);
  const escaped = trimmedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`\\b${escaped}\\b`, 'i');
  return regex.test(text);
}

function getNodeFields(node: ShortTreeNodeType | Record<string, unknown>): {
  id: string;
  hid: string;
  label: string;
} {
  const n = node as Record<string, unknown>;
  return {
    id: String(n.id ?? ''),
    hid: String(n._hid ?? n.hid ?? ''),
    label: String((node as ShortTreeNodeType).label ?? n.label ?? ''),
  };
}

export function findTreeMatches(
  tree: ShortTreeNodeType | ShortTreeNodeType[] | null,
  query: string,
  options?: SearchOptions
): SearchResult[] {
  if (!tree) return [];
  const matches: SearchResult[] = [];
  const matchWholeWord = options?.matchWholeWord ?? false;

  const traverse = (node: ShortTreeNodeType | Record<string, unknown>) => {
    const { id, hid, label } = getNodeFields(node);
    const searchableText = `${label} ${id} ${hid}`.toLowerCase();
    const trimmedQuery = query.trim().toLowerCase();
    const matchesQuery =
      trimmedQuery &&
      (matchWholeWord
        ? textMatchesQuery(label, query, true) ||
          textMatchesQuery(id, query, true) ||
          textMatchesQuery(hid, query, true)
        : searchableText.includes(trimmedQuery) ||
          id.toLowerCase() === trimmedQuery ||
          hid.toLowerCase() === trimmedQuery);
    if (matchesQuery) {
      matches.push({ id: id || hid, _hid: hid || id });
    }
    const children = (node as ShortTreeNodeType).children ?? (node as Record<string, unknown>).children;
    if (Array.isArray(children)) {
      children.forEach((child) => traverse(child as ShortTreeNodeType));
    }
  };

  const roots = Array.isArray(tree) ? tree : [tree];
  roots.forEach((root) => traverse(root));
  return matches;
}

export function findCVMatches(
  collectionViews: CollectionViewItem[] | null,
  query: string,
  options?: SearchOptions
): SearchResult[] {
  if (!collectionViews) return [];
  const matches: SearchResult[] = [];
  const matchWholeWord = options?.matchWholeWord ?? false;

  const findMatches = (items: unknown[]) => {
    items.forEach((item) => {
      const itemObj = item as Record<string, unknown>;
      const label = String(itemObj.label || '');
      const id = String(itemObj.id || '');
      const trimmedQuery = query.trim();
      const matchesQuery =
        trimmedQuery &&
        (matchWholeWord
          ? textMatchesQuery(label, query, true) || textMatchesQuery(id, query, true)
          : `${label} ${id}`.toLowerCase().includes(query.trim().toLowerCase()));
      if (matchesQuery) {
        matches.push({ id, _hid: itemObj._hid ? String(itemObj._hid) : undefined });
      }
      if (Array.isArray(itemObj.rows)) findMatches(itemObj.rows);
      if (Array.isArray(itemObj.cells)) findMatches(itemObj.cells);
      if (Array.isArray(itemObj.children)) findMatches(itemObj.children);
    });
  };

  findMatches(collectionViews);
  return matches;
}

export function findRegistryMatches(
  tree: RegistryTreeNode | null,
  query: string,
  options?: SearchOptions
): SearchResult[] {
  if (!tree) return [];
  const matches: SearchResult[] = [];
  const matchWholeWord = options?.matchWholeWord ?? false;

  const traverse = (node: RegistryTreeNode) => {
    const key = String(node.key || '');
    const id = String(node.id || '');
    const trimmedQuery = query.trim();
    const matchesQuery =
      trimmedQuery &&
      (matchWholeWord
        ? textMatchesQuery(key, query, true) || textMatchesQuery(id, query, true)
        : `${key} ${id}`.toLowerCase().includes(trimmedQuery.toLowerCase()));
    if (matchesQuery) {
      matches.push({ id: node.id, key: node.key });
    }
    node.children?.forEach(traverse);
  };

  traverse(tree);
  return matches;
}
