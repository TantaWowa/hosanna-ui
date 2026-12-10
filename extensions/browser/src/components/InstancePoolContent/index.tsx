import { useEffect, useRef, useMemo, useState, type FC, type MouseEvent } from 'react';
import { useInstancePoolStore } from '../../store/instance-pool-store';
import { WebSocketMessageEnum } from '../../types';
import { sendMessageToServer, isWebSocketConnected } from '../../utils/socketUtils';
import { highlightElementById, stopHighlighting } from '../../utils/highlighter';
import { useNavStore } from '../../store/nav-store';
import { useHosannaStore } from '../../store/hosanna-store';
import { useSGNodeStore } from '../../store/sgnode-store';
import { NavTab } from '../../types/store';
import { cn } from '../../utils';
import { navigateToTab } from '../../utils/navHistory';
import type {
  IPoolInstanceDebugInfo,
  INodePoolDebugInfo,
  IFragmentDanglingRow,
} from '../../types/websocketResponses';

const AUTO_UPDATE_INTERVAL_MS = 1000;

/** Sort key for the instance pool class list (name or in-use count × asc/desc). */
export type InstancePoolListSort = 'name-asc' | 'name-desc' | 'used-asc' | 'used-desc';

/** In-use count from pool bookkeeping (matches class row header). */
function instancePoolClassUsed(
  counts: Record<string, { free: number; total: number }>,
  className: string
): number {
  const c = counts[className];
  return Math.max(0, (c?.total ?? 0) - (c?.free ?? 0));
}

/**
 * Case-insensitive filter: `*` is a wildcard (any substring between segments).
 * e.g. `B*struct` matches `ButtonViewStruct`; plain text without `*` is a simple substring match.
 */
export function matchesInstancePoolClassFilter(className: string, filterText: string): boolean {
  const raw = filterText.trim();
  if (!raw) return true;
  const hay = className.toLowerCase();
  if (!raw.includes('*')) {
    return hay.includes(raw.toLowerCase());
  }
  const parts = raw
    .split('*')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return true;
  let from = 0;
  for (const part of parts) {
    const idx = hay.indexOf(part.toLowerCase(), from);
    if (idx < 0) return false;
    from = idx + part.length;
  }
  return true;
}

function sortInstancePoolClassKeys(
  counts: Record<string, { free: number; total: number }>,
  sort: InstancePoolListSort
): string[] {
  const keys = Object.keys(counts);
  return keys.sort((a, b) => {
    const ua = instancePoolClassUsed(counts, a);
    const ub = instancePoolClassUsed(counts, b);
    switch (sort) {
      case 'name-asc':
        return a.localeCompare(b);
      case 'name-desc':
        return b.localeCompare(a);
      case 'used-asc':
        if (ua !== ub) return ua - ub;
        return a.localeCompare(b);
      case 'used-desc':
        if (ub !== ua) return ub - ua;
        return a.localeCompare(b);
      default:
        return 0;
    }
  });
}

/** Sorted class names, optionally narrowed by fuzzy filter on class name. */
export function getSortedFilteredInstancePoolClassNames(
  counts: Record<string, { free: number; total: number }>,
  sort: InstancePoolListSort,
  filterText: string
): string[] {
  const sorted = sortInstancePoolClassKeys(counts, sort);
  if (!filterText.trim()) return sorted;
  return sorted.filter((c) => matchesInstancePoolClassFilter(c, filterText));
}

const POOL_KEY_SEQ = /^__p_(\d+)$/;

/** Order in-use rows by pool creation sequence when key is `__p_<n>`, else stable string order. */
function comparePoolInstanceRowKeys(a: string, b: string): number {
  const ma = POOL_KEY_SEQ.exec(a);
  const mb = POOL_KEY_SEQ.exec(b);
  if (ma && mb) return Number(ma[1]) - Number(mb[1]);
  if (ma && !mb) return -1;
  if (!ma && mb) return 1;
  return a.localeCompare(b);
}

/** Inner scroll for long expanded class/type lists; keeps outer page scroll usable */
const expandedRowsScrollClass =
  'border-t border-gray-700 bg-gray-900/50 max-h-[min(50vh,360px)] min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain';

/** Open-in-panel chevron on instance / node pool rows — compact, link-like (no gray chip). */
const openInPanelLinkClass =
  'shrink-0 self-center inline-flex items-center justify-center min-w-[1.125rem] h-5 px-0.5 text-sky-400 hover:text-sky-300 text-xs font-semibold leading-none bg-transparent border-0 cursor-pointer rounded-sm focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400';

function navigateToHs(hid: string): void {
  useHosannaStore.getState().setSelectedId(hid);
  useHosannaStore.getState().setSelectedHid(hid);
  navigateToTab(NavTab.Hosanna);
  useNavStore.getState().setRequestScrollToSelection('hs');
}

function navigateToSg(id: string): void {
  useSGNodeStore.getState().setSelectedId(id);
  useSGNodeStore.getState().setSelectedHid(id);
  navigateToTab(NavTab.SGNode);
  useNavStore.getState().setRequestScrollToSelection('sg');
}

/**
 * Reusable Instance Pool content component.
 * Can be used standalone (in InstancePoolPage) or embedded (in IoC panel when instancePool is selected).
 */
const InstancePoolContent: FC = () => {
  const {
    properties,
    instancePool,
    nodePool,
    fragmentDangling,
    poolPanelMode,
    showDanglingOnly,
    expandedGroupKeys,
    fragmentSectionOpen,
    autoUpdate,
    setPoolPanelMode,
    setShowDanglingOnly,
    toggleExpandedGroup,
    setFragmentSectionOpen,
    setAutoUpdate,
  } = useInstancePoolStore();
  const [instanceListSort, setInstanceListSort] = useState<InstancePoolListSort>('used-desc');
  const [instanceListFilter, setInstanceListFilter] = useState('');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchInstancePoolData = () => {
    if (isWebSocketConnected()) {
      sendMessageToServer(WebSocketMessageEnum.GetInstancePool);
    }
  };

  useEffect(() => {
    fetchInstancePoolData();
  }, []);

  useEffect(() => {
    if (autoUpdate) {
      intervalRef.current = setInterval(() => {
        fetchInstancePoolData();
      }, AUTO_UPDATE_INTERVAL_MS);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [autoUpdate]);

  const instanceDanglingCount = instancePool?.danglingInstances?.length ?? 0;
  const nodeDanglingCount = useMemo(() => {
    const dn = nodePool?.danglingNodes;
    return Array.isArray(dn) ? dn.length : 0;
  }, [nodePool]);

  const fragmentDanglingCount = useMemo(
    () => fragmentDangling.filter((f) => f.isDangling).length,
    [fragmentDangling]
  );

  const hasRichData = instancePool != null || (nodePool != null && Object.keys(nodePool).length > 0);

  const instanceClassSummary = useMemo(() => {
    if (!instancePool?.counts) return { total: 0, matching: 0 };
    const total = Object.keys(instancePool.counts).length;
    const matching = getSortedFilteredInstancePoolClassNames(
      instancePool.counts,
      instanceListSort,
      instanceListFilter
    ).length;
    return { total, matching };
  }, [instancePool, instanceListSort, instanceListFilter]);

  return (
    <div className="p-4 h-full min-h-0 flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-gray-700 shrink-0">
        <div className="flex rounded-md overflow-hidden border border-gray-600">
          <button
            type="button"
            onClick={() => setPoolPanelMode('instance')}
            className={cn(
              'px-3 py-1.5 text-sm font-medium',
              poolPanelMode === 'instance' ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
            )}
          >
            Instance pool
          </button>
          <button
            type="button"
            onClick={() => setPoolPanelMode('node')}
            className={cn(
              'px-3 py-1.5 text-sm font-medium border-l border-gray-600',
              poolPanelMode === 'node' ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
            )}
          >
            Node pool
          </button>
        </div>
        <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-300">
          <input
            type="checkbox"
            checked={showDanglingOnly}
            onChange={(e) => setShowDanglingOnly(e.target.checked)}
            className="w-4 h-4 accent-red-500"
          />
          <span>Dangling only</span>
          {poolPanelMode === 'instance' && instanceDanglingCount > 0 && (
            <span className="text-red-400 font-semibold">({instanceDanglingCount})</span>
          )}
          {poolPanelMode === 'node' && nodeDanglingCount > 0 && (
            <span className="text-red-400 font-semibold">({nodeDanglingCount})</span>
          )}
          {fragmentDanglingCount > 0 && (
            <span className="text-red-400 font-semibold ml-1" title="Dangling fragments">
              frag {fragmentDanglingCount}
            </span>
          )}
        </label>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchInstancePoolData}
            className="px-3 py-1.5 bg-gray-700 text-gray-200 rounded-md hover:bg-gray-600 transition-colors text-sm font-medium"
            title="Refresh"
            type="button"
          >
            ↻ Refresh
          </button>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoUpdate}
              onChange={() => setAutoUpdate(!autoUpdate)}
              className="w-4 h-4 accent-blue-500"
            />
            <span className="text-sm text-gray-300">
              Auto-update {autoUpdate && <span className="text-green-400">(1s)</span>}
            </span>
          </label>
        </div>
      </div>

      {/* Summary */}
      {hasRichData && poolPanelMode === 'instance' && instancePool && (
        <div className="text-sm text-gray-400 mb-2 shrink-0">
          Classes:{' '}
          {instanceClassSummary.matching !== instanceClassSummary.total
            ? `${instanceClassSummary.matching} of ${instanceClassSummary.total}`
            : instanceClassSummary.total}{' '}
          · In-use rows:{' '}
          {Object.values(instancePool.inUseSnapshot ?? {}).reduce((s, arr) => s + arr.length, 0)} · Dangling:{' '}
          {instanceDanglingCount}
        </div>
      )}
      {hasRichData && poolPanelMode === 'instance' && instancePool && (
        <div className="flex flex-wrap items-center gap-2 mb-2 shrink-0 text-sm">
          <label className="flex items-center gap-2 text-gray-400">
            <span className="shrink-0">Sort</span>
            <select
              value={instanceListSort}
              onChange={(e) => setInstanceListSort(e.target.value as InstancePoolListSort)}
              className="bg-gray-800 border border-gray-600 rounded px-2 py-1 text-gray-200 text-sm max-w-[min(100%,14rem)]"
              data-testid="instance-pool-sort"
              aria-label="Sort instance pool classes"
            >
              <option value="name-asc">Name · asc</option>
              <option value="name-desc">Name · desc</option>
              <option value="used-asc">Used · asc</option>
              <option value="used-desc">Used · desc</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-gray-400 flex-1 min-w-[10rem]">
            <span className="shrink-0">Filter</span>
            <input
              type="search"
              value={instanceListFilter}
              onChange={(e) => setInstanceListFilter(e.target.value)}
              placeholder="Class name (* = wildcard)…"
              className="flex-1 min-w-0 bg-gray-800 border border-gray-600 rounded px-2 py-1 text-gray-200 text-sm placeholder:text-gray-500"
              data-testid="instance-pool-filter"
              aria-label="Filter class names; use * as wildcard between parts"
            />
          </label>
        </div>
      )}
      {hasRichData && poolPanelMode === 'node' && nodePool?.counts && (
        <div className="text-sm text-gray-400 mb-2 shrink-0">
          Total nodes created: {nodePool.counts.total} · In-use:{' '}
          {Object.values(nodePool.inUseSnapshot ?? {}).reduce((s, arr) => s + arr.length, 0)} · Dangling:{' '}
          {nodeDanglingCount}
        </div>
      )}
      {hasRichData && fragmentDangling.length > 0 && (
        <div className="text-sm text-gray-400 mb-2 shrink-0">
          Fragments checked out: {fragmentDangling.length} · Dangling: {fragmentDanglingCount}
        </div>
      )}

      <div className="flex flex-col content-start gap-2 flex-1 min-h-0 w-full min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain">
        {!hasRichData && properties && properties.length > 0 ? (
          properties.map((property) => (
            <div
              key={property.key}
              className="grid grid-cols-2 items-center border-b border-dashed border-gray-600 py-2"
            >
              <span className="font-semibold text-gray-300">{property.key}</span>
              <span className="text-gray-200">{property.value}</span>
            </div>
          ))
        ) : !hasRichData && properties && properties.length === 0 ? (
          <div className="text-gray-500 text-center py-8">No instance pool data available</div>
        ) : null}

        {hasRichData && poolPanelMode === 'instance' && instancePool && (
          <InstancePoolClassList
            counts={instancePool.counts}
            inUseSnapshot={instancePool.inUseSnapshot ?? {}}
            danglingInstances={instancePool.danglingInstances ?? []}
            showDanglingOnly={showDanglingOnly}
            expanded={expandedGroupKeys}
            onToggle={toggleExpandedGroup}
            expandPrefix="i:"
            listSort={instanceListSort}
            listFilter={instanceListFilter}
          />
        )}

        {hasRichData && poolPanelMode === 'node' && nodePool && (
          <NodePoolTypeList
            counts={nodePool.counts}
            inUseSnapshot={nodePool.inUseSnapshot ?? {}}
            danglingNodes={nodePool.danglingNodes ?? []}
            showDanglingOnly={showDanglingOnly}
            expanded={expandedGroupKeys}
            onToggle={toggleExpandedGroup}
            expandPrefix="n:"
          />
        )}

        {!hasRichData && properties === null && <div className="text-gray-500 text-center py-8">Loading...</div>}

        {hasRichData && fragmentDangling.length > 0 && (
          <div className="mt-4 border-t border-gray-700 pt-3 shrink-0">
            <button
              type="button"
              onClick={() => setFragmentSectionOpen(!fragmentSectionOpen)}
              className="flex w-full min-w-0 items-center gap-2 text-sm font-semibold text-gray-200 mb-2 text-left"
            >
              <span className="text-gray-500 shrink-0">{fragmentSectionOpen ? '▼' : '▶'}</span>
              <span className="truncate min-w-0">
                Fragments (checked out)
                {fragmentDanglingCount > 0 && (
                  <span className="text-red-400 font-semibold ml-1">({fragmentDanglingCount} dangling)</span>
                )}
              </span>
              <span className="text-xs font-normal text-gray-500 shrink-0 ml-auto tabular-nums">
                {fragmentDangling.length} total
              </span>
            </button>
            {fragmentSectionOpen && (
              <FragmentDanglingList
                rows={fragmentDangling}
                showDanglingOnly={showDanglingOnly}
                expanded={expandedGroupKeys}
                onToggle={toggleExpandedGroup}
                expandPrefix="f:"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default InstancePoolContent;

type InstancePoolClassListProps = {
  counts: Record<string, { free: number; total: number }>;
  inUseSnapshot: Record<string, IPoolInstanceDebugInfo[]>;
  danglingInstances: IPoolInstanceDebugInfo[];
  showDanglingOnly: boolean;
  expanded: Record<string, boolean>;
  onToggle: (key: string) => void;
  expandPrefix: string;
  listSort: InstancePoolListSort;
  listFilter: string;
};

const InstancePoolClassList: FC<InstancePoolClassListProps> = ({
  counts,
  inUseSnapshot,
  danglingInstances,
  showDanglingOnly,
  expanded,
  onToggle,
  expandPrefix,
  listSort,
  listFilter,
}) => {
  const classNames = useMemo(
    () => getSortedFilteredInstancePoolClassNames(counts, listSort, listFilter),
    [counts, listSort, listFilter]
  );
  const danglingByClass = useMemo(() => {
    const m: Record<string, IPoolInstanceDebugInfo[]> = {};
    for (const row of danglingInstances) {
      const cn = row.className;
      if (!m[cn]) m[cn] = [];
      m[cn].push(row);
    }
    return m;
  }, [danglingInstances]);

  const visibleClasses = showDanglingOnly
    ? classNames.filter((c) => (danglingByClass[c]?.length ?? 0) > 0)
    : classNames;

  if (classNames.length === 0 && Object.keys(counts).length > 0) {
    return <div className="text-gray-500 text-sm py-4">No classes match filter.</div>;
  }

  if (visibleClasses.length === 0) {
    return <div className="text-gray-500 text-sm py-4">No classes to show.</div>;
  }

  return (
    <>
      {visibleClasses.map((className) => {
        const c = counts[className];
        const rows = inUseSnapshot[className] ?? [];
        /** Matches list length; pool math is total − free (same when bookkeeping is consistent). */
        const inUseCount = Math.max(0, c.total - c.free);
        const filteredRows = (showDanglingOnly ? rows.filter((r) => r.isDangling) : [...rows]).sort((r1, r2) =>
          comparePoolInstanceRowKeys(r1.key, r2.key)
        );
        const dCount = danglingByClass[className]?.length ?? 0;
        const ek = expandPrefix + className;
        const isOpen = expanded[ek];
        const countTitle =
          rows.length !== inUseCount
            ? `In use / total capacity · snapshot rows: ${rows.length}, pool in-use: ${inUseCount} · free in pool: ${c.free} · total: ${c.total}`
            : `In use / total capacity · free in pool: ${c.free} · total: ${c.total}`;

        return (
          <div
            key={className}
            className="shrink-0 border border-gray-700 rounded-md overflow-hidden w-full min-w-0"
          >
            <button
              type="button"
              onClick={() => onToggle(ek)}
              className="w-full min-h-12 min-w-0 flex items-center gap-2 px-3 py-2.5 bg-gray-800/80 hover:bg-gray-750 text-left leading-normal"
            >
              <span className="font-semibold text-sm text-gray-200 truncate min-w-0 flex-1 leading-snug">
                {className}
              </span>
              <span
                className="text-xs leading-normal text-gray-400 shrink-0 tabular-nums"
                title={countTitle}
              >
                {inUseCount}/{c.total}
                {dCount > 0 && <span className="ml-1.5 text-red-400">⚠{dCount}</span>}
              </span>
              <span className="text-gray-500 shrink-0 w-4 text-center">{isOpen ? '▼' : '▶'}</span>
            </button>
            {isOpen && (
              <div className={expandedRowsScrollClass}>
                {filteredRows.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-gray-500">No in-use instances.</div>
                ) : (
                  filteredRows.map((row) => (
                    <InstanceRow key={row.key} row={row} />
                  ))
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
};

/** Label for HS parent link — class name · view id (matches node-pool `subtype · id` pattern). */
function parentHsLinkLabel(row: IPoolInstanceDebugInfo): string {
  if (!row.parentHid) return '';
  const idPart = row.parentViewId ?? row.parentHid;
  if (row.parentClassName) return `${row.parentClassName} · ${idPart}`;
  return idPart;
}

const InstanceRow: FC<{ row: IPoolInstanceDebugInfo }> = ({ row }) => {
  const setPropertySheet = useInstancePoolStore((s) => s.setPropertySheet);
  const sheetHsId = useInstancePoolStore(
    (s) => (s.propertySheetKind === 'hs' ? s.propertySheetSelectedId : null)
  );
  const hsId = row._hid ?? row.id;
  const isSheetRow = sheetHsId != null && hsId === sheetHsId;

  const openPropertySheet = (): void => {
    if (hsId) setPropertySheet('hs', hsId, row);
  };

  const onOpenInHosannaTab = (e: MouseEvent<HTMLButtonElement>): void => {
    e.stopPropagation();
    if (hsId) navigateToHs(hsId);
  };

  const parentHsText = parentHsLinkLabel(row);
  const parentHsTitle =
    row.parentHid != null
      ? row.parentClassName != null
        ? `Open parent in Hosanna: ${row.parentClassName} (${row.parentViewId ?? row.parentHid})`
        : `Open parent HS view (${row.parentHid})`
      : '';

  return (
    <div
      data-testid="instance-pool-row"
      className={cn(
        'shrink-0 min-h-11 px-3 py-2.5 border-b border-gray-800/80 text-sm flex items-center gap-2 min-w-0 w-full leading-snug cursor-pointer hover:bg-gray-800/30',
        isSheetRow && 'bg-blue-900/25 border-l-2 border-l-blue-500 pl-[10px]'
      )}
      onClick={openPropertySheet}
      onMouseEnter={() => hsId && highlightElementById(hsId, 'HS', 100, { force: true })}
      onMouseLeave={() => stopHighlighting({ force: true })}
    >
      <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="font-mono text-[13px] text-gray-300 break-all min-w-0 max-w-full leading-snug">
          {row._hid ?? row.id ?? row.key}
        </span>
        {row.viewPhase != null && <span className="text-gray-500 shrink-0">phase={row.viewPhase}</span>}
        {row.isDangling && (
          <span className="text-red-400 shrink-0" title={row.danglingReason}>
            DANGLING
          </span>
        )}
      </div>
      <div className="inline-flex flex-nowrap items-center justify-end gap-1 shrink-0">
        {row.parentHid && (
          <button
            type="button"
            className="shrink-0 self-center min-w-0 max-w-[min(220px,50vw)] px-1.5 py-0.5 text-sky-400 underline underline-offset-2 decoration-sky-500/80 hover:text-sky-300 hover:decoration-sky-300 text-xs leading-snug truncate bg-transparent border-0 cursor-pointer font-normal focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 rounded-sm"
            onClick={(e) => {
              e.stopPropagation();
              navigateToHs(row.parentHid!);
            }}
            title={parentHsTitle}
          >
            {parentHsText}
          </button>
        )}
        {hsId && (
          <button
            type="button"
            className={openInPanelLinkClass}
            onClick={onOpenInHosannaTab}
            title="Open in Hosanna tab"
          >
            &gt;
          </button>
        )}
      </div>
    </div>
  );
};

type NodePoolTypeListProps = {
  counts: {
    total: number;
    availableNodesById: Record<string, number>;
    createdNodesById: Record<string, number>;
  };
  inUseSnapshot: Record<string, INodePoolDebugInfo[]>;
  danglingNodes: INodePoolDebugInfo[];
  showDanglingOnly: boolean;
  expanded: Record<string, boolean>;
  onToggle: (key: string) => void;
  expandPrefix: string;
};

const NodePoolTypeList: FC<NodePoolTypeListProps> = ({
  counts,
  inUseSnapshot,
  danglingNodes,
  showDanglingOnly,
  expanded,
  onToggle,
  expandPrefix,
}) => {
  const types = useMemo(() => {
    const s = new Set<string>();
    for (const k in counts.createdNodesById) s.add(k);
    for (const k in inUseSnapshot) s.add(k);
    return Array.from(s).sort();
  }, [counts.createdNodesById, inUseSnapshot]);

  const danglingByType = useMemo(() => {
    const m: Record<string, INodePoolDebugInfo[]> = {};
    for (const row of danglingNodes) {
      const t = row.subtype;
      if (!m[t]) m[t] = [];
      m[t].push(row);
    }
    return m;
  }, [danglingNodes]);

  const visibleTypes = showDanglingOnly
    ? types.filter((t) => (danglingByType[t]?.length ?? 0) > 0)
    : types;

  if (visibleTypes.length === 0) {
    return <div className="text-gray-500 text-sm py-4">No node types to show.</div>;
  }

  return (
    <>
      {visibleTypes.map((subtype) => {
        const created = counts.createdNodesById[subtype] ?? 0;
        const avail = counts.availableNodesById?.[subtype] ?? 0;
        const rows = inUseSnapshot[subtype] ?? [];
        const filteredRows = showDanglingOnly ? rows.filter((r) => r.isDangling) : rows;
        const dCount = danglingByType[subtype]?.length ?? 0;
        const ek = expandPrefix + subtype;
        const isOpen = expanded[ek];

        return (
          <div
            key={subtype}
            className="shrink-0 border border-gray-700 rounded-md overflow-hidden w-full min-w-0 self-start"
          >
            <button
              type="button"
              onClick={() => onToggle(ek)}
              className="w-full min-h-12 min-w-0 flex items-center gap-2 px-3 py-2.5 bg-gray-800/80 hover:bg-gray-750 text-left leading-normal"
            >
              <span className="font-semibold text-sm text-gray-200 truncate min-w-0 flex-1 leading-snug">
                {subtype}
              </span>
              <span
                className="text-xs leading-normal text-gray-400 shrink-0 tabular-nums"
                title="free in pool / total created"
              >
                {avail}/{created}
                {dCount > 0 && <span className="ml-1.5 text-red-400">⚠{dCount}</span>}
              </span>
              <span className="text-gray-500 shrink-0 w-4 text-center">{isOpen ? '▼' : '▶'}</span>
            </button>
            {isOpen && (
              <div className={expandedRowsScrollClass}>
                {filteredRows.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-gray-500">No tracked in-use nodes.</div>
                ) : (
                  filteredRows.map((row) => <NodeRow key={row.key} row={row} />)
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
};

function parentSgLinkLabel(row: INodePoolDebugInfo): string {
  if (row.parentId == null) return '';
  if (row.parentSubtype) return `${row.parentSubtype} · ${row.parentId}`;
  return row.parentId;
}

const NodeRow: FC<{ row: INodePoolDebugInfo }> = ({ row }) => {
  const setPropertySheet = useInstancePoolStore((s) => s.setPropertySheet);
  const sheetSgId = useInstancePoolStore(
    (s) => (s.propertySheetKind === 'sg' ? s.propertySheetSelectedId : null)
  );
  /** SG tree keys nodes by `_hid` first (see NodeTree); scene `id` alone often does not match. */
  const sgTreeKey = row._hid ?? row.id;
  const isSheetRow = sheetSgId != null && sgTreeKey === sheetSgId;

  const openPropertySheet = (): void => {
    if (sgTreeKey) setPropertySheet('sg', sgTreeKey);
  };

  const goToSgTab = (e: MouseEvent<HTMLButtonElement>): void => {
    e.stopPropagation();
    e.preventDefault();
    if (sgTreeKey) navigateToSg(sgTreeKey);
  };

  const goToParentSg = (e: MouseEvent<HTMLButtonElement>): void => {
    e.stopPropagation();
    e.preventDefault();
    if (row.parentId) navigateToSg(row.parentId);
  };

  const parentLinkText = parentSgLinkLabel(row);
  const parentTitle =
    row.parentSubtype != null && row.parentId != null
      ? `Open parent in SG tree: ${row.parentSubtype} (${row.parentId})`
      : row.parentId != null
        ? `Open parent node in SG tree (${row.parentId})`
        : '';

  return (
    <div
      data-testid="node-pool-row"
      className={cn(
        'shrink-0 flex min-h-11 items-stretch gap-1 border-b border-gray-800/80 text-sm min-w-0 w-full max-w-full leading-snug',
        isSheetRow && 'bg-blue-900/25 border-l-2 border-l-blue-500'
      )}
      onMouseEnter={() =>
        sgTreeKey && highlightElementById(sgTreeKey, 'SG', 100, { force: true })
      }
      onMouseLeave={() => stopHighlighting({ force: true })}
    >
      <button
        type="button"
        className="min-w-0 flex-1 text-left px-3 py-2.5 cursor-pointer hover:bg-gray-800/40 rounded-sm text-gray-200 leading-snug"
        onClick={openPropertySheet}
      >
        <span className="font-mono text-[13px] text-gray-300 break-all leading-snug">
          {row.id}
          {row._hid != null && row._hid !== row.id && (
            <span className="text-gray-500 ml-1">· {row._hid}</span>
          )}
        </span>
        {row.parentIsHolder && <span className="text-amber-400/90 ml-2">on holder</span>}
        {row.isDangling && (
          <span className="text-red-400 ml-2" title={row.danglingReason}>
            DANGLING
          </span>
        )}
      </button>
      {row.parentId != null && (
        <button
          type="button"
          className="shrink-0 self-center min-w-0 max-w-[min(220px,50vw)] px-2 py-1.5 text-sky-400 underline underline-offset-2 decoration-sky-500/80 hover:text-sky-300 hover:decoration-sky-300 text-xs leading-snug truncate"
          onClick={goToParentSg}
          title={parentTitle}
        >
          {parentLinkText}
        </button>
      )}
      {sgTreeKey && (
        <button
          type="button"
          className={openInPanelLinkClass}
          onClick={goToSgTab}
          title="Open in SG tab"
        >
          &gt;
        </button>
      )}
    </div>
  );
};

function fragmentRowDanglingReason(row: IFragmentDanglingRow): string | undefined {
  return row.danglingReason ?? row.reason;
}

function parentFragmentSgLinkLabel(row: IFragmentDanglingRow): string {
  if (row.parentId == null) return '';
  if (row.parentSubtype) return `${row.parentSubtype} · ${row.parentId}`;
  return row.parentId;
}

type FragmentDanglingListProps = {
  rows: IFragmentDanglingRow[];
  showDanglingOnly: boolean;
  expanded: Record<string, boolean>;
  onToggle: (key: string) => void;
  expandPrefix: string;
};

const FragmentDanglingList: FC<FragmentDanglingListProps> = ({
  rows,
  showDanglingOnly,
  expanded,
  onToggle,
  expandPrefix,
}) => {
  const byStyleKey = useMemo(() => {
    const m: Record<string, IFragmentDanglingRow[]> = {};
    for (const r of rows) {
      const k = r.styleKey;
      if (!m[k]) m[k] = [];
      m[k].push(r);
    }
    return m;
  }, [rows]);

  const danglingCountByStyleKey = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of rows) {
      if (r.isDangling) {
        m[r.styleKey] = (m[r.styleKey] ?? 0) + 1;
      }
    }
    return m;
  }, [rows]);

  const styleKeys = useMemo(() => {
    const keys = Object.keys(byStyleKey);
    return keys.sort((a, b) => {
      const ca = byStyleKey[a]?.length ?? 0;
      const cb = byStyleKey[b]?.length ?? 0;
      if (cb !== ca) return cb - ca;
      return a.localeCompare(b);
    });
  }, [byStyleKey]);

  const visibleStyleKeys = showDanglingOnly
    ? styleKeys.filter((sk) => (danglingCountByStyleKey[sk] ?? 0) > 0)
    : styleKeys;

  if (visibleStyleKeys.length === 0) {
    return (
      <div className="text-gray-500 text-sm py-4">
        {showDanglingOnly ? 'No dangling fragments in this snapshot.' : 'No fragments to show.'}
      </div>
    );
  }

  return (
    <>
      {visibleStyleKeys.map((styleKey) => {
        const all = byStyleKey[styleKey] ?? [];
        const filteredRows = (
          showDanglingOnly ? all.filter((r) => r.isDangling) : [...all]
        ).sort((a, b) => a.id.localeCompare(b.id));
        const dCount = danglingCountByStyleKey[styleKey] ?? 0;
        const ek = expandPrefix + styleKey;
        const isOpen = expanded[ek];

        return (
          <div
            key={styleKey}
            className="shrink-0 border border-gray-700 rounded-md overflow-hidden w-full min-w-0 self-start"
          >
            <button
              type="button"
              onClick={() => onToggle(ek)}
              className="w-full min-h-12 min-w-0 flex items-center gap-2 px-3 py-2.5 bg-gray-800/80 hover:bg-gray-750 text-left leading-normal"
            >
              <span className="font-semibold text-sm text-gray-200 truncate min-w-0 flex-1 leading-snug">
                {styleKey}
              </span>
              <span className="text-xs leading-normal text-gray-400 shrink-0 tabular-nums">
                {all.length} in use
                {dCount > 0 && <span className="ml-1.5 text-red-400">⚠{dCount}</span>}
              </span>
              <span className="text-gray-500 shrink-0 w-4 text-center">{isOpen ? '▼' : '▶'}</span>
            </button>
            {isOpen && (
              <div className={expandedRowsScrollClass}>
                {filteredRows.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-gray-500">No rows in this group.</div>
                ) : (
                  filteredRows.map((row) => <FragmentRow key={`${styleKey}-${row.id}`} row={row} />)
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
};

const FragmentRow: FC<{ row: IFragmentDanglingRow }> = ({ row }) => {
  const setPropertySheet = useInstancePoolStore((s) => s.setPropertySheet);
  const sheetSgId = useInstancePoolStore(
    (s) => (s.propertySheetKind === 'sg' ? s.propertySheetSelectedId : null)
  );
  const sgTreeKey = row._hid ?? row.id;
  const isSheetRow = sheetSgId != null && sgTreeKey === sheetSgId;
  const dr = fragmentRowDanglingReason(row);

  const openPropertySheet = (): void => {
    if (sgTreeKey) setPropertySheet('sg', sgTreeKey);
  };

  const goToSgTab = (e: MouseEvent<HTMLButtonElement>): void => {
    e.stopPropagation();
    e.preventDefault();
    if (sgTreeKey) navigateToSg(sgTreeKey);
  };

  const goToParentSg = (e: MouseEvent<HTMLButtonElement>): void => {
    e.stopPropagation();
    e.preventDefault();
    if (row.parentId) navigateToSg(row.parentId);
  };

  const parentLinkText = parentFragmentSgLinkLabel(row);
  const parentTitle =
    row.parentSubtype != null && row.parentId != null
      ? `Open parent in SG tree: ${row.parentSubtype} (${row.parentId})`
      : row.parentId != null
        ? `Open parent node in SG tree (${row.parentId})`
        : '';

  return (
    <div
      data-testid="fragment-pool-row"
      className={cn(
        'shrink-0 flex min-h-11 items-stretch gap-1 border-b border-gray-800/80 text-sm min-w-0 w-full max-w-full leading-snug',
        isSheetRow && 'bg-blue-900/25 border-l-2 border-l-blue-500'
      )}
      onMouseEnter={() =>
        sgTreeKey && highlightElementById(sgTreeKey, 'SG', 100, { force: true })
      }
      onMouseLeave={() => stopHighlighting({ force: true })}
    >
      <button
        type="button"
        className="min-w-0 flex-1 text-left px-3 py-2.5 cursor-pointer hover:bg-gray-800/40 rounded-sm text-gray-200 leading-snug"
        onClick={openPropertySheet}
      >
        <span className="font-mono text-[13px] text-gray-300 break-all leading-snug">
          {row.id}
          {row._hid != null && row._hid !== row.id && (
            <span className="text-gray-500 ml-1">· {row._hid}</span>
          )}
        </span>
        {row.parentIsHolder && <span className="text-amber-400/90 ml-2">on holder</span>}
        {row.isDangling && (
          <span className="text-red-400 ml-2" title={dr}>
            DANGLING
          </span>
        )}
      </button>
      {row.parentId != null && (
        <button
          type="button"
          className="shrink-0 self-center min-w-0 max-w-[min(220px,50vw)] px-2 py-1.5 text-sky-400 underline underline-offset-2 decoration-sky-500/80 hover:text-sky-300 hover:decoration-sky-300 text-xs leading-snug truncate"
          onClick={goToParentSg}
          title={parentTitle}
        >
          {parentLinkText}
        </button>
      )}
      {sgTreeKey && (
        <button
          type="button"
          className={openInPanelLinkClass}
          onClick={goToSgTab}
          title="Open in SG tab"
        >
          &gt;
        </button>
      )}
    </div>
  );
};
