import type { ShortTreeNodeType } from '../../types';

export type HosannaWatchPickRow = { _hid: string; id: string; label: string };

/** Single segment for breadcrumbs (label, else id, else em dash). */
export function hosannaTreeNodeSegment(n: ShortTreeNodeType): string {
  const t = String(n.label ?? '').trim();
  if (t) return t;
  const id = String(n.id ?? '').trim();
  if (id) return id;
  return '—';
}

/** Full path from root to this node using the same segments as the tree picker. */
export function hosannaTreeBreadcrumbPath(ancestorSegments: readonly string[], n: ShortTreeNodeType): string {
  return [...ancestorSegments, hosannaTreeNodeSegment(n)].join(' › ');
}

/** Flatten Hosanna debugger tree into unique rows (one per _hid) for watch-list picking. */
export function flattenHosannaTreeForWatch(root: ShortTreeNodeType | null): HosannaWatchPickRow[] {
  if (!root) return [];
  const seen = new Set<string>();
  const out: HosannaWatchPickRow[] = [];

  const walk = (n: ShortTreeNodeType): void => {
    const hid = String(n._hid ?? '').trim();
    if (hid && !seen.has(hid)) {
      seen.add(hid);
      const id = String(n.id ?? '').trim();
      const label = String(n.label ?? '').trim();
      out.push({
        _hid: hid,
        id,
        label: label || id || hid,
      });
    }
    const children = n.children;
    if (Array.isArray(children)) {
      for (const c of children) walk(c);
    }
  };

  walk(root);
  return out;
}

export function filterWatchPickRows(rows: HosannaWatchPickRow[], query: string): HosannaWatchPickRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter(
    (r) =>
      r._hid.toLowerCase().includes(q) ||
      r.id.toLowerCase().includes(q) ||
      r.label.toLowerCase().includes(q),
  );
}

function shortTreeNodeMatchesQuery(n: ShortTreeNodeType, q: string): boolean {
  const qq = q.toLowerCase();
  return (
    String(n._hid).toLowerCase().includes(qq) ||
    String(n.id).toLowerCase().includes(qq) ||
    String(n.label ?? '').toLowerCase().includes(qq)
  );
}

/**
 * Keep branches that match the query or contain a matching descendant (ancestor chain preserved).
 * Empty query returns the original root reference.
 */
export function filterHosannaShortTreeForQuery(root: ShortTreeNodeType | null, query: string): ShortTreeNodeType | null {
  if (!root) return null;
  const q = query.trim();
  if (!q) return root;

  const walk = (n: ShortTreeNodeType): ShortTreeNodeType | null => {
    const children = Array.isArray(n.children) ? n.children : [];
    const filteredKids = children.map(walk).filter((c): c is ShortTreeNodeType => c != null);
    const self = shortTreeNodeMatchesQuery(n, q);
    if (self || filteredKids.length > 0) {
      return { ...n, children: filteredKids };
    }
    return null;
  };

  return walk(root);
}

/** Total nodes in tree (for UI counts). */
export function countShortTreeNodes(root: ShortTreeNodeType | null): number {
  if (!root) return 0;
  return 1 + (root.children ?? []).reduce((sum, c) => sum + countShortTreeNodes(c), 0);
}

/** Nodes that have a non-empty _hid (pickable for watch list). */
export function countShortTreeNodesWithHid(root: ShortTreeNodeType | null): number {
  if (!root) return 0;
  const self = String(root._hid ?? '').trim() ? 1 : 0;
  return self + (root.children ?? []).reduce((sum, c) => sum + countShortTreeNodesWithHid(c), 0);
}

/** Paths like r, r.c0, r.c0.c1 for expand/collapse state. */
export function collectShortTreePathKeys(root: ShortTreeNodeType | null, pathKey = 'r'): string[] {
  if (!root) return [];
  const out = [pathKey];
  const ch = root.children ?? [];
  for (let i = 0; i < ch.length; i++) {
    out.push(...collectShortTreePathKeys(ch[i], `${pathKey}.c${i}`));
  }
  return out;
}

/** Default: root + immediate children expanded so screens under app root are one click away. */
export function defaultExpandedPathKeys(root: ShortTreeNodeType | null): Set<string> {
  const s = new Set<string>(['r']);
  if (!root?.children?.length) return s;
  for (let i = 0; i < root.children.length; i++) {
    s.add(`r.c${i}`);
  }
  return s;
}
