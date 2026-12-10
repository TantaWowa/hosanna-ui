import { useEffect, useMemo, useRef, type FC, type MouseEvent } from 'react';
import { useFragmentStore } from '../../store/fragment-store';
import { useNavStore } from '../../store/nav-store';
import { NavTab } from '../../types/store';
import { WebSocketMessageEnum } from '../../types';
import { sendMessageToServer, isWebSocketConnected } from '../../utils/socketUtils';
import { highlightElementById, stopHighlighting } from '../../utils/highlighter';
import { navigateFragmentToCvTree } from '../../utils/fragmentPanelNav';
import { cn } from '../../utils';
import type { FragmentType } from '../../types/store';

const AUTO_UPDATE_INTERVAL_MS = 1000;

const expandedRowsScrollClass =
  'border-t border-gray-700 bg-gray-900/50 max-h-[min(50vh,360px)] min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain';

const openInPanelLinkClass =
  'shrink-0 self-center inline-flex items-center justify-center min-w-[1.125rem] h-5 px-0.5 text-sky-400 hover:text-sky-300 text-xs font-semibold leading-none bg-transparent border-0 cursor-pointer rounded-sm focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400';

/** Sort style keys by total created (largest first), then alphabetically. */
function sortStyleKeysByCreatedDesc(
  created: Record<string, unknown>,
  available: Record<string, unknown>
): string[] {
  const keys = new Set([...Object.keys(created), ...Object.keys(available)]);
  return Array.from(keys).sort((a, b) => {
    const ca = Number(created[a] ?? 0);
    const cb = Number(created[b] ?? 0);
    if (cb !== ca) return cb - ca;
    return a.localeCompare(b);
  });
}

const FragmentPanelContent: FC = () => {
  const {
    fragments,
    fragmentCounts,
    expandedStyleKeys,
    autoUpdate,
    toggleExpandedStyleKey,
    setAutoUpdate,
  } = useFragmentStore();
  const activeTab = useNavStore((s) => s.activeTab);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchFragmentData = () => {
    if (isWebSocketConnected()) {
      sendMessageToServer(WebSocketMessageEnum.GetFragment);
    }
  };

  useEffect(() => {
    fetchFragmentData();
  }, []);

  useEffect(() => {
    if (activeTab === NavTab.Fragment && isWebSocketConnected()) {
      sendMessageToServer(WebSocketMessageEnum.GetFragment);
    }
  }, [activeTab]);

  useEffect(() => {
    if (autoUpdate) {
      intervalRef.current = setInterval(() => {
        fetchFragmentData();
      }, AUTO_UPDATE_INTERVAL_MS);
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [autoUpdate]);

  const available = useMemo(
    () => fragmentCounts?.availableFragmentsById ?? {},
    [fragmentCounts],
  );
  const created = useMemo(
    () => fragmentCounts?.createdFragmentsById ?? {},
    [fragmentCounts],
  );

  const styleKeys = useMemo(
    () => sortStyleKeysByCreatedDesc(created as Record<string, unknown>, available as Record<string, unknown>),
    [created, available],
  );

  const fragmentsByStyleKey = useMemo(() => {
    const m: Record<string, FragmentType[]> = {};
    for (const f of fragments ?? []) {
      const sk = f.styleKey ?? 'unknown';
      if (!m[sk]) m[sk] = [];
      m[sk].push(f);
    }
    return m;
  }, [fragments]);

  const totalInSnapshot = fragments?.length ?? 0;
  const poolTotal = fragmentCounts?.total ?? 0;

  return (
    <div className="p-4 h-full min-h-0 flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-gray-700 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={fetchFragmentData}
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

      {fragmentCounts != null && (
        <div className="text-sm text-gray-400 mb-2 shrink-0">
          Style keys: {styleKeys.length} · Pool total: {poolTotal} · Fragments in snapshot: {totalInSnapshot}
        </div>
      )}

      <div className="flex flex-col content-start gap-2 flex-1 min-h-0 w-full min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain">
        {fragmentCounts == null && fragments == null && (
          <div className="text-gray-500 text-center py-8">Loading...</div>
        )}

        {fragmentCounts != null && styleKeys.length === 0 && (
          <div className="text-gray-500 text-sm py-4">No fragment pool data.</div>
        )}

        {styleKeys.map((styleKey) => {
          const total = Number(created[styleKey] ?? 0);
          const avail = Number(available[styleKey] ?? 0);
          const inUse = Math.max(0, total - avail);
          const rows = fragmentsByStyleKey[styleKey] ?? [];
          const ek = `f:${styleKey}`;
          const isOpen = expandedStyleKeys[ek];

          return (
            <div key={styleKey} className="shrink-0 border border-gray-700 rounded-md overflow-hidden w-full min-w-0">
              <button
                type="button"
                onClick={() => toggleExpandedStyleKey(ek)}
                className="w-full min-h-12 min-w-0 flex items-center gap-2 px-3 py-2.5 bg-gray-800/80 hover:bg-gray-750 text-left leading-normal"
              >
                <span className="font-semibold text-sm text-gray-200 truncate min-w-0 flex-1 leading-snug">
                  {styleKey}
                </span>
                <span
                  className="text-xs leading-normal text-gray-400 shrink-0 tabular-nums"
                  title="free in pool / total created"
                >
                  {avail}/{total}
                  <span className="ml-1.5 text-gray-500">· in use {inUse}</span>
                </span>
                <span className="text-gray-500 shrink-0 w-4 text-center">{isOpen ? '▼' : '▶'}</span>
              </button>
              {isOpen && (
                <div className={expandedRowsScrollClass}>
                  {rows.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-gray-500">
                      No rows in current snapshot (fragments listed here come from the focused CollectionView row).
                    </div>
                  ) : (
                    rows.map((row, idx) => <FragmentRow key={`${styleKey}-${row.id ?? idx}`} row={row} />)
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default FragmentPanelContent;

const FragmentRow: FC<{ row: FragmentType }> = ({ row }) => {
  const setPropertySheet = useFragmentStore((s) => s.setPropertySheet);
  const sheetHid = useFragmentStore((s) => s.propertySheetSelectedHid);
  const detailHid = row.view?._hid ?? row.id;
  const isSheetRow = sheetHid != null && detailHid != null && detailHid === sheetHid;

  const openPropertySheet = (): void => {
    setPropertySheet(row);
  };

  const onOpenInCvTab = (e: MouseEvent<HTMLButtonElement>): void => {
    e.stopPropagation();
    navigateFragmentToCvTree(row);
  };

  const canOpenInCv = Boolean(row.owner?._hid);
  const highlightId = row.view?._hid ?? row.id;

  return (
    <div
      data-testid="fragment-panel-row"
      className={cn(
        'shrink-0 min-h-11 px-3 py-2.5 border-b border-gray-800/80 text-sm flex items-center gap-2 min-w-0 w-full leading-snug cursor-pointer hover:bg-gray-800/30',
        isSheetRow && 'bg-blue-900/25 border-l-2 border-l-blue-500 pl-[10px]'
      )}
      onClick={openPropertySheet}
      onMouseEnter={() => highlightId && highlightElementById(highlightId, 'HS')}
      onMouseLeave={() => stopHighlighting()}
    >
      <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="font-mono text-[13px] text-gray-300 break-all min-w-0 max-w-full leading-snug">
          {row.view?._hid ?? row.id ?? '—'}
        </span>
        {row.rowIndex != null && row.rowIndex >= 0 && (
          <span className="text-gray-500 shrink-0 text-xs">
            row {row.rowIndex}
            {row.cellIndex != null && row.cellIndex >= 0 ? ` · cell ${row.cellIndex}` : ''}
          </span>
        )}
      </div>
      <div className="inline-flex flex-nowrap items-center justify-end gap-1 shrink-0">
        {canOpenInCv ? (
          <button
            type="button"
            className={openInPanelLinkClass}
            onClick={onOpenInCvTab}
            title="Open this fragment in Collection View tab"
          >
            &gt;
          </button>
        ) : (
          <span className="text-gray-600 text-xs px-0.5" title="No cell owner — open in CV unavailable">
            —
          </span>
        )}
      </div>
    </div>
  );
};
