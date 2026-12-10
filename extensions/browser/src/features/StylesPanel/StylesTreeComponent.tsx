import { useState, useMemo, useEffect, type FC } from 'react';
import TreeExpandCollapseButtons from '../../components/shared/TreeExpandCollapseButtons';
import { useStylesStore, fetchStylesIfNeeded, type StyleKey } from '../../store/styles-store';

const TYPE_COLORS: Record<string, string> = {
  string: 'text-green-400',
  number: 'text-yellow-400',
  boolean: 'text-orange-400',
  object: 'text-blue-400',
  array: 'text-purple-400',
};

function formatPrimitive(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'bigint') return `${String(value)}n`;
  return String(value);
}

function primitiveCssClass(value: unknown): string {
  if (value === null) return 'text-gray-400';
  const t = typeof value;
  return TYPE_COLORS[t] ?? 'text-gray-300';
}

/**
 * When `visiblePaths` is set: show a path if it is a prefix of a matched key, or an ancestor of a longer
 * matched path. Descendants use `matchedPaths` (filtered keys) only — not every prefix in `visiblePaths` —
 * so `cells` does not reveal sibling branches like `cells.regularly` when filtering `cells.regular`.
 */
function shouldShowPath(path: string, visiblePaths: Set<string> | null, matchedPaths: string[]): boolean {
  if (!visiblePaths) return true;
  if (visiblePaths.has(path)) return true;
  const prefix = `${path}.`;
  for (const p of visiblePaths) {
    if (p.startsWith(prefix)) return true;
  }
  for (const mp of matchedPaths) {
    if (mp.startsWith(`${path}.`)) return true;
  }
  return false;
}

function buildVisiblePathSet(filtered: StyleKey[]): Set<string> {
  const s = new Set<string>();
  for (const k of filtered) {
    const parts = k.path.split('.');
    for (let i = 1; i <= parts.length; i++) {
      s.add(parts.slice(0, i).join('.'));
    }
  }
  return s;
}

/**
 * Match style key path against search.
 * - Single token: substring (e.g. `regular` matches `cells.regular.views`).
 * - Multi-segment: strict path prefix first (`cells.regular` matches `cells.regular` / `cells.regular.foo`, not `cells.regularly`).
 * - Then segment-prefix on the last segment so partial typing works (`cells.re` → `cells.regular`), without treating a
 *   completed last segment as a prefix of a sibling word (`regular` vs `regularly`) when the query segment is long enough.
 */
function pathMatchesSearch(path: string, searchRaw: string): boolean {
  const pl = path.toLowerCase();
  const ql = searchRaw.toLowerCase().trim();
  if (!ql) return true;
  if (!ql.includes('.')) {
    return pl.includes(ql);
  }
  if (pl === ql || pl.startsWith(`${ql}.`)) {
    return true;
  }
  const qSegs = ql.split('.');
  const pSegs = pl.split('.');
  if (qSegs.length > pSegs.length) return false;
  for (let i = 0; i < qSegs.length - 1; i++) {
    if (pSegs[i] !== qSegs[i]) return false;
  }
  const lastQ = qSegs[qSegs.length - 1];
  const lastP = pSegs[qSegs.length - 1];
  if (!lastP.startsWith(lastQ)) return false;
  if (qSegs.length === pSegs.length && lastP !== lastQ && lastP.length > lastQ.length) {
    if (lastQ.length >= 5) {
      return false;
    }
  }
  return true;
}

interface JsonTreeNodeProps {
  label: string;
  value: unknown;
  path: string;
  depth: number;
  defaultExpandedDepth: number;
  visiblePaths: Set<string> | null;
  matchedPaths: string[];
  copiedKey: string | null;
  onCopy: (path: string) => void;
  /** Increment to apply expand/collapse-all to all branch nodes (0 = never bulk-applied). */
  bulkExpandVersion: number;
  bulkExpandOpen: boolean;
}

const JsonTreeNode: FC<JsonTreeNodeProps> = ({
  label,
  value,
  path,
  depth,
  defaultExpandedDepth,
  visiblePaths,
  matchedPaths,
  copiedKey,
  onCopy,
  bulkExpandVersion,
  bulkExpandOpen,
}) => {
  const isBranch = value !== null && typeof value === 'object';
  const isArray = Array.isArray(value);

  const [open, setOpen] = useState(
    () => depth < defaultExpandedDepth || (isBranch && Array.isArray(value)),
  );

  useEffect(() => {
    if (bulkExpandVersion === 0 || !isBranch) return;
    setOpen(bulkExpandOpen);
  }, [bulkExpandVersion, bulkExpandOpen, isBranch]);

  if (!shouldShowPath(path, visiblePaths, matchedPaths)) {
    return null;
  }

  if (!isBranch) {
    return (
      <div
        className="flex items-center gap-2 px-2 py-0.5 text-sm hover:bg-gray-700/50 rounded cursor-pointer group font-mono text-xs"
        onClick={() => onCopy(path)}
        title="Click to copy path"
      >
        <span className="text-cyan-500/90 shrink-0">{label}</span>
        <span className={`break-all ${primitiveCssClass(value)}`}>{formatPrimitive(value)}</span>
        {copiedKey === path && <span className="text-xs text-green-400 shrink-0">copied</span>}
        <span className="text-gray-600 opacity-0 group-hover:opacity-100 text-xs shrink-0">⧉</span>
      </div>
    );
  }

  const entries: [string, unknown][] = isArray
    ? (value as unknown[]).map((v, i) => [String(i), v])
    : Object.entries(value as Record<string, unknown>);

  const childCount = entries.length;
  const summary = isArray ? `[${childCount}]` : childCount === 0 ? '{}' : '{…}';

  return (
    <div>
      <button
        type="button"
        className="flex items-center gap-2 w-full text-left px-2 py-0.5 text-sm hover:bg-gray-700/50 rounded cursor-pointer"
        onClick={() => setOpen(!open)}
      >
        <span className="text-xs text-gray-500 w-3 shrink-0">{open ? '▼' : '▶'}</span>
        <span className="text-cyan-500/90 font-mono text-xs shrink-0">{label}</span>
        <span className={`text-xs ${TYPE_COLORS[isArray ? 'array' : 'object']}`}>{summary}</span>
      </button>
      {open && (
        <div className="ml-3 border-l border-gray-700">
          {childCount === 0 ? (
            <div className="pl-4 font-mono text-xs text-gray-500 py-0.5">{isArray ? '[]' : '{}'}</div>
          ) : (
            entries.map(([k, v]) => (
              <JsonTreeNode
                key={`${path}.${k}`}
                label={isArray ? `[${k}]` : k}
                value={v}
                path={path ? `${path}.${k}` : k}
                depth={depth + 1}
                defaultExpandedDepth={defaultExpandedDepth}
                visiblePaths={visiblePaths}
                matchedPaths={matchedPaths}
                copiedKey={copiedKey}
                onCopy={onCopy}
                bulkExpandVersion={bulkExpandVersion}
                bulkExpandOpen={bulkExpandOpen}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
};

const StylesTreeComponent: FC = () => {
  const styleKeys = useStylesStore((s) => s.styleKeys);
  const stylesTree = useStylesStore((s) => s.stylesTree);
  const isLoading = useStylesStore((s) => s.isLoading);
  const clearCache = useStylesStore((s) => s.clearCache);
  const [search, setSearch] = useState('');
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [bulkExpandVersion, setBulkExpandVersion] = useState(0);
  const [bulkExpandOpen, setBulkExpandOpen] = useState(true);

  useEffect(() => {
    fetchStylesIfNeeded();
  }, []);

  const handleRefresh = () => {
    clearCache();
    setTimeout(() => fetchStylesIfNeeded(), 50);
  };

  const filtered = useMemo(() => {
    if (!styleKeys) return [];
    if (!search.trim()) return styleKeys;
    return styleKeys.filter((k) => pathMatchesSearch(k.path, search));
  }, [styleKeys, search]);

  const visiblePaths = useMemo(() => {
    if (!search.trim()) return null;
    return buildVisiblePathSet(filtered);
  }, [filtered, search]);

  const matchedPaths = useMemo(() => filtered.map((k) => k.path), [filtered]);

  const sections = useMemo(() => {
    const map = new Map<string, StyleKey[]>();
    for (const key of filtered) {
      const dotIdx = key.path.indexOf('.');
      const section = dotIdx > 0 ? key.path.substring(0, dotIdx) : key.path;
      let arr = map.get(section);
      if (!arr) {
        arr = [];
        map.set(section, arr);
      }
      arr.push(key);
    }
    const result: { name: string; keys: StyleKey[]; collapsed: boolean }[] = [];
    for (const [name, keys] of map) {
      result.push({ name, keys, collapsed: collapsedSections.has(name) });
    }
    return result;
  }, [filtered, collapsedSections]);

  const toggleSection = (name: string) => {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleCopy = (path: string) => {
    navigator.clipboard.writeText(path).then(() => {
      setCopiedKey(path);
      setTimeout(() => setCopiedKey(null), 1500);
    });
  };

  const handleExpandAllTree = () => {
    setBulkExpandOpen(true);
    setBulkExpandVersion((v) => v + 1);
  };

  const handleCollapseAllTree = () => {
    setBulkExpandOpen(false);
    setBulkExpandVersion((v) => v + 1);
  };

  const handleExpandAllFlatSections = () => {
    setCollapsedSections(new Set());
  };

  const handleCollapseAllFlatSections = () => {
    const names = sections.map((s) => s.name);
    setCollapsedSections(new Set(names));
  };

  const totalCount = styleKeys?.length ?? 0;
  const filteredCount = filtered.length;
  const treeHasData = stylesTree != null && Object.keys(stylesTree).length > 0;

  return (
    <div className="p-4 h-full flex flex-col">
      <div className="flex items-center justify-between mb-3 pb-3 border-b border-gray-700">
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-400">
            {totalCount > 0
              ? search
                ? `${filteredCount} / ${totalCount} keys`
                : `${totalCount} keys`
              : 'No styles loaded'}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <button
            type="button"
            onClick={handleRefresh}
            className="px-3 py-1.5 bg-gray-700 text-gray-200 rounded-md hover:bg-gray-600 transition-colors text-sm font-medium"
            title="Refresh styles"
          >
            ↻ Refresh
          </button>
        </div>
      </div>

      <div className="mb-3">
        <input
          type="text"
          placeholder="Filter style keys..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full p-2 text-sm text-gray-100 bg-gray-800 border border-gray-600 rounded outline-none focus:ring-1 focus:ring-cyan-500"
        />
        <TreeExpandCollapseButtons
          visible={totalCount > 0 && treeHasData}
          onExpandAll={handleExpandAllTree}
          onCollapseAll={handleCollapseAllTree}
          expandTitle="Expand all style nodes"
          collapseTitle="Collapse all style nodes"
          className="mt-2"
        />
        <TreeExpandCollapseButtons
          visible={totalCount > 0 && !treeHasData}
          onExpandAll={handleExpandAllFlatSections}
          onCollapseAll={handleCollapseAllFlatSections}
          expandTitle="Expand all sections"
          collapseTitle="Collapse all sections"
          className="mt-2"
        />
      </div>

      <div className="flex-1 overflow-y-auto">
        {isLoading && (
          <div className="text-gray-500 text-center py-8 italic">Loading styles...</div>
        )}
        {!isLoading && totalCount === 0 && (
          <div className="text-gray-500 text-center py-8">
            No style data available. Connect to an app and click Refresh.
          </div>
        )}
        {!isLoading && totalCount > 0 && (
          <>
            {search.trim() && filteredCount === 0 ? (
              <div className="text-gray-500 text-center py-8">No keys match the filter.</div>
            ) : treeHasData ? (
              <div className="border border-gray-700 rounded-md p-2 bg-gray-900/40">
                {Object.entries(stylesTree!).map(([key, value]) => (
                  <JsonTreeNode
                    key={key}
                    label={key}
                    value={value}
                    path={key}
                    depth={0}
                    defaultExpandedDepth={2}
                    visiblePaths={visiblePaths}
                    matchedPaths={matchedPaths}
                    copiedKey={copiedKey}
                    onCopy={handleCopy}
                    bulkExpandVersion={bulkExpandVersion}
                    bulkExpandOpen={bulkExpandOpen}
                  />
                ))}
              </div>
            ) : (
              <>
                <div className="text-gray-500 text-xs mb-2 px-1">
                  Tree view unavailable (connect with an updated Hosanna UI). Showing flat keys.
                </div>
                {sections.map((section) => (
                <div key={section.name} className="mb-1">
                  <button
                    className="flex items-center gap-2 w-full text-left px-2 py-1.5 text-sm font-semibold text-gray-300 hover:bg-gray-700 rounded transition-colors"
                    onClick={() => toggleSection(section.name)}
                  >
                    <span className="text-xs text-gray-500">{section.collapsed ? '▶' : '▼'}</span>
                    <span>{section.name}</span>
                    <span className="text-xs text-gray-500 ml-auto">{section.keys.length}</span>
                  </button>
                  {!section.collapsed && (
                    <div className="ml-2 border-l border-gray-700">
                      {section.keys.map((item) => (
                        <div
                          key={item.path}
                          className="flex items-center gap-2 px-3 py-0.5 text-sm hover:bg-gray-700 rounded cursor-pointer group"
                          onClick={() => handleCopy(item.path)}
                          title="Click to copy"
                        >
                          <span className="text-gray-200 truncate flex-1 font-mono text-xs">
                            {item.path}
                          </span>
                          <span className={`text-xs opacity-70 ${TYPE_COLORS[item.type] ?? 'text-gray-400'}`}>
                            {item.type}
                          </span>
                          {copiedKey === item.path && (
                            <span className="text-xs text-green-400">copied</span>
                          )}
                          <span className="text-gray-500 opacity-0 group-hover:opacity-100 text-xs transition-opacity">
                            ⧉
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                ))}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default StylesTreeComponent;
