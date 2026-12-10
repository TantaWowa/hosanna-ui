import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ShortTreeNodeType } from '../../types';
import {
  collectShortTreePathKeys,
  defaultExpandedPathKeys,
  filterHosannaShortTreeForQuery,
  hosannaTreeBreadcrumbPath,
  hosannaTreeNodeSegment,
} from './flattenHosannaTreeForWatch';

type TreeNodeRowProps = {
  node: ShortTreeNodeType;
  pathKey: string;
  depth: number;
  ancestorSegments: readonly string[];
  expanded: Set<string>;
  toggle: (k: string) => void;
  onPickHid: (hid: string) => void;
};

function TreeNodeRow({ node, pathKey, depth, ancestorSegments, expanded, toggle, onPickHid }: TreeNodeRowProps) {
  const hid = String(node._hid ?? '').trim();
  const children = node.children ?? [];
  const hasKids = children.length > 0;
  const open = expanded.has(pathKey);
  const label = String(node.label ?? '').trim() || node.id || '—';
  const breadcrumb = hosannaTreeBreadcrumbPath(ancestorSegments, node);
  const childAncestorSegments = [...ancestorSegments, hosannaTreeNodeSegment(node)];

  return (
    <div className="select-none">
      <div style={{ paddingLeft: depth * 14 }}>
        <div
          className="pl-7 pr-2 py-1 text-[11px] leading-snug text-[var(--vscode-descriptionForeground)] truncate"
          title={breadcrumb}
        >
          {breadcrumb}
        </div>
      </div>
      <div className="flex items-start gap-1 min-h-[30px]" style={{ paddingLeft: depth * 14 }}>
        {hasKids ? (
          <button
            type="button"
            className="shrink-0 w-7 h-7 flex items-center justify-center text-xs text-[var(--vscode-descriptionForeground)] hover:text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] rounded"
            onClick={() => toggle(pathKey)}
            aria-expanded={open}
          >
            {open ? '▼' : '▶'}
          </button>
        ) : (
          <span className="shrink-0 w-7 inline-block" />
        )}
        <button
          type="button"
          disabled={!hid}
          onClick={() => {
            if (hid) onPickHid(hid);
          }}
          className={`flex-1 text-left text-xs font-mono rounded px-2 py-1.5 -ml-0.5 ${
            hid
              ? 'hover:bg-[var(--vscode-list-activeSelectionBackground)] text-[var(--vscode-foreground)]'
              : 'text-[var(--vscode-descriptionForeground)] opacity-70 cursor-default'
          }`}
          title={
            hid
              ? `${breadcrumb}\n\nAppend _hid ${hid} to watch list`
              : `${breadcrumb}\n\nNo _hid on this node (group / layout only)`
          }
        >
          <span className="text-[var(--vscode-descriptionForeground)]">{label}</span>
          <span className="text-[var(--vscode-descriptionForeground)]"> · </span>
          <span>{node.id}</span>
          {hid ? (
            <>
              <span className="text-[var(--vscode-descriptionForeground)]"> · </span>
              <span className="text-cyan-600/90 dark:text-cyan-400/90">{hid}</span>
            </>
          ) : null}
        </button>
      </div>
      {hasKids && open
        ? children.map((c, i) => (
            <TreeNodeRow
              key={`${pathKey}.${i}`}
              node={c}
              pathKey={`${pathKey}.c${i}`}
              depth={depth + 1}
              ancestorSegments={childAncestorSegments}
              expanded={expanded}
              toggle={toggle}
              onPickHid={onPickHid}
            />
          ))
        : null}
    </div>
  );
}

export type HosannaWatchTreePickerProps = {
  tree: ShortTreeNodeType | null;
  filterQuery: string;
  onPickHid: (hid: string) => void;
};

const HosannaWatchTreePicker = ({ tree, filterQuery, onPickHid }: HosannaWatchTreePickerProps) => {
  const filtered = useMemo(() => filterHosannaShortTreeForQuery(tree, filterQuery), [tree, filterQuery]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['r']));

  useEffect(() => {
    if (!tree) return;
    const q = filterQuery.trim();
    if (q) {
      if (filtered) setExpanded(new Set(collectShortTreePathKeys(filtered)));
      else setExpanded(new Set());
    } else {
      setExpanded(defaultExpandedPathKeys(tree));
    }
  }, [tree, filterQuery, filtered]);

  const toggle = useCallback((k: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  }, []);

  const expandAll = useCallback(() => {
    if (filtered) setExpanded(new Set(collectShortTreePathKeys(filtered)));
  }, [filtered]);

  const collapseToRoot = useCallback(() => {
    setExpanded(new Set(['r']));
  }, []);

  if (!tree) {
    return null;
  }

  if (filterQuery.trim() && !filtered) {
    return (
      <div className="px-4 py-3 text-sm text-[var(--vscode-descriptionForeground)] rounded-md border border-[var(--vscode-input-border)] bg-[var(--vscode-input-background)]">
        No branches match this filter.
      </div>
    );
  }

  if (!filtered) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={expandAll}
          className="px-3 py-1.5 text-xs rounded-md border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors"
        >
          Expand all
        </button>
        <button
          type="button"
          onClick={collapseToRoot}
          className="px-3 py-1.5 text-xs rounded-md border border-[var(--vscode-input-border)] text-[var(--vscode-foreground)] hover:bg-[var(--vscode-list-hoverBackground)] transition-colors"
        >
          Collapse to root
        </button>
      </div>
      <div className="max-h-72 overflow-y-auto rounded-md border border-[var(--vscode-panel-border)] py-2 bg-[var(--vscode-sideBar-background)]/50">
        <TreeNodeRow
          node={filtered}
          pathKey="r"
          depth={0}
          ancestorSegments={[]}
          expanded={expanded}
          toggle={toggle}
          onPickHid={onPickHid}
        />
      </div>
    </div>
  );
};

export default HosannaWatchTreePicker;
