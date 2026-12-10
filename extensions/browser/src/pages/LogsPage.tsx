import { type FC, useState, useEffect, useMemo, type CSSProperties } from 'react';
import { useLogsStore } from '../store/logs-store';
import { useSettingsStore } from '../store/settings-store';

/** Full tint → neutral journey (ms). */
const LOG_ROW_TOTAL_MS = 120 * 1000;
/** Phase 1: fast differentiation for incoming logs (0–3s). */
const PHASE_FAST_MS = 3 * 1000;
/** Phase 2: medium fade (3s–33s). */
const PHASE_MEDIUM_MS = 30 * 1000;
const PHASE_MEDIUM_END_MS = PHASE_FAST_MS + PHASE_MEDIUM_MS;

/**
 * How much of the fade completes after each phase (0=fresh green, 1=neutral).
 * Tuned so the first 3s does most of the visible separation between back-to-back lines.
 */
const P_AFTER_FAST = 0.42;
const P_AFTER_MEDIUM = 0.82;

/** Neutral list row background (Tailwind gray-800). */
const ROW_BG_STABLE = { r: 31, g: 41, b: 55 } as const;
/** When a log first appears — clearly green-tinted but still readable. */
const ROW_BG_FRESH = { r: 18, g: 52, b: 40 } as const;

function lerpByte(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/** Map log age to fade progress [0,1] over 120s with fast / medium / slow segments. */
function ageToFadeProgress(ageMs: number): number {
  const raw = Number.isFinite(ageMs) ? ageMs : 0;
  const age = Math.max(0, raw);
  if (age >= LOG_ROW_TOTAL_MS) {
    return 1;
  }

  if (age < PHASE_FAST_MS) {
    const u = age / PHASE_FAST_MS;
    const e = 1 - (1 - u) ** 3;
    return P_AFTER_FAST * e;
  }

  if (age < PHASE_MEDIUM_END_MS) {
    const u = (age - PHASE_FAST_MS) / PHASE_MEDIUM_MS;
    const e = u * u * (3 - 2 * u);
    return P_AFTER_FAST + (P_AFTER_MEDIUM - P_AFTER_FAST) * e;
  }

  const u = (age - PHASE_MEDIUM_END_MS) / (LOG_ROW_TOTAL_MS - PHASE_MEDIUM_END_MS);
  return P_AFTER_MEDIUM + (1 - P_AFTER_MEDIUM) * u;
}

function getLogRowAgeStyle(ageMs: number): CSSProperties {
  const p = ageToFadeProgress(ageMs);

  const r = lerpByte(ROW_BG_FRESH.r, ROW_BG_STABLE.r, p);
  const g = lerpByte(ROW_BG_FRESH.g, ROW_BG_STABLE.g, p);
  const b = lerpByte(ROW_BG_FRESH.b, ROW_BG_STABLE.b, p);
  const borderAlpha = 0.5 * (1 - p);

  return {
    backgroundColor: `rgb(${r}, ${g}, ${b})`,
    borderLeftColor: borderAlpha < 0.02 ? 'rgba(0,0,0,0)' : `rgba(52, 211, 153, ${borderAlpha})`,
  };
}

const TIME_FILTER_OPTIONS: { id: string; label: string; ms: number }[] = [
  { id: 'last1min', label: '1 min', ms: 1 * 60 * 1000 },
  { id: 'last3min', label: '3 min', ms: 3 * 60 * 1000 },
  { id: 'last5min', label: '5 min', ms: 5 * 60 * 1000 },
  { id: 'last10min', label: '10 min', ms: 10 * 60 * 1000 },
  { id: 'lasthour', label: 'Hour', ms: 60 * 60 * 1000 },
  { id: 'lastday', label: 'Day', ms: 24 * 60 * 60 * 1000 },
];

const MAX_LOG_OPTIONS = [50, 100, 1000, 3000, 10000] as const;

type LevelFilter = 'all' | 'debug' | 'info' | 'warn' | 'error';

function logTimestampMs(log: { timestamp: Date }): number {
  const t = log.timestamp;
  return t instanceof Date ? t.getTime() : new Date(t as unknown as string).getTime();
}

/** One log line — same shape as export body (chronological order in the array). */
function formatLogLine(log: {
  timestamp: Date;
  message: string;
  level?: string;
  data?: unknown;
}): string {
  const timestamp = logTimestampMs(log);
  const d = new Date(timestamp);
  const level = log.level ? `[${log.level.toUpperCase()}]` : '[INFO]';
  const msgPart =
    log.message != null && String(log.message).trim() !== ''
      ? typeof log.message === 'object'
        ? JSON.stringify(log.message)
        : String(log.message)
      : '';
  const dataPart =
    log.data != null
      ? typeof log.data === 'string'
        ? log.data
        : JSON.stringify(log.data, null, 2)
      : '';
  const line = dataPart
    ? msgPart
      ? `${msgPart}
  ${dataPart.split('\n').join('\n  ')}`
      : dataPart
    : msgPart;
  return `${d.toLocaleString()} ${level} ${line}`;
}

const LOG_SEARCH_DATALIST_ID = 'logs-page-search-history';

const LogsPage: FC = () => {
  const {
    logs: allLogs,
    clearLogs,
    maxLogs,
    autoClearEnabled,
    updateConfig,
    searchFilterHistory,
    recordSearchFilter,
  } = useLogsStore();
  const selectedAppId = useSettingsStore((s) => s.selectedAppId);
  const logs = useMemo(
    () => selectedAppId ? allLogs.filter((l) => l.appId === selectedAppId) : allLogs,
    [allLogs, selectedAppId],
  );

  useEffect(() => {
    if (!MAX_LOG_OPTIONS.includes(maxLogs as (typeof MAX_LOG_OPTIONS)[number])) {
      updateConfig({ maxLogs: 1000 });
    }
  }, [maxLogs, updateConfig]);

  /** Default wide enough for the 120s row tint to play out. */
  const [timeFilter, setTimeFilter] = useState('last10min');
  const [searchTerm, setSearchTerm] = useState('');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [copyFeedback, setCopyFeedback] = useState(false);

  const timeFilterMs = useMemo(() => {
    const found = TIME_FILTER_OPTIONS.find((o) => o.id === timeFilter);
    return found?.ms ?? 1 * 60 * 1000;
  }, [timeFilter]);

  const filteredLogs = useMemo(() => {
    const now = nowTick;
    return logs.filter((log) => {
      const diff = now - logTimestampMs(log);
      const timeMatch = diff <= timeFilterMs;

      const searchMatch =
        !searchTerm ||
        log.message.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (log.level && log.level.toLowerCase().includes(searchTerm.toLowerCase()));

      const level = log.level ?? 'info';
      const levelMatch = levelFilter === 'all' || level === levelFilter;

      return timeMatch && searchMatch && levelMatch;
    });
  }, [logs, nowTick, timeFilterMs, searchTerm, levelFilter]);

  useEffect(() => {
    if (filteredLogs.length === 0) {
      return;
    }
    const tick = () => setNowTick(Date.now());
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [filteredLogs.length]);

  const logsNewestFirst = useMemo(() => [...filteredLogs].reverse(), [filteredLogs]);

  const onMaxLogsChange = (value: number) => {
    updateConfig({ maxLogs: value });
  };

  const onToggleAutoClear = () => {
    updateConfig({ autoClearEnabled: !autoClearEnabled });
  };

  const onReload = () => {
    void useLogsStore.persist.rehydrate();
  };

  const copyFilteredLogs = async () => {
    if (filteredLogs.length === 0) {
      return;
    }
    const text = filteredLogs.map(formatLogLine).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(true);
      window.setTimeout(() => setCopyFeedback(false), 2000);
    } catch {
      alert('Could not copy to clipboard. Check extension permissions or try again.');
    }
  };

  const exportLogs = () => {
    if (logs.length === 0) {
      alert('No logs to export');
      return;
    }

    const formattedLogs = logs.map(formatLogLine).join('\n');

    const firstTs = logs.length ? logTimestampMs(logs[0]) : Date.now();
    const lastTs = logs.length ? logTimestampMs(logs[logs.length - 1]) : Date.now();

    const header = `Hosanna DevTools Logs Export
Generated: ${new Date().toLocaleString()}
Total Logs: ${logs.length}
Time Range: ${new Date(lastTs).toLocaleString()} - ${new Date(firstTs).toLocaleString()}

--------------------------------------------------------------------------------
`;

    const fullContent = header + formattedLogs;

    const blob = new Blob([fullContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = `hosanna-logs-${new Date().toISOString().split('T')[0]}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  };

  const getLogLevelColor = (level?: string) => {
    switch (level) {
      case 'error':
        return 'text-red-400';
      case 'warn':
        return 'text-yellow-400';
      case 'info':
        return 'text-blue-400';
      case 'debug':
        return 'text-gray-400';
      default:
        return 'text-white';
    }
  };

  return (
    <div className="p-4 h-full flex flex-col">
      <div className="flex flex-col gap-4 mb-4">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Log level filter"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as LevelFilter)}
              className="bg-gray-800 text-white p-2 rounded text-sm"
            >
              <option value="all">All Levels</option>
              <option value="debug">Debug</option>
              <option value="info">Info</option>
              <option value="warn">Warn</option>
              <option value="error">Error</option>
            </select>

            <select
              aria-label="Log time range"
              value={timeFilter}
              onChange={(e) => setTimeFilter(e.target.value)}
              className="bg-gray-800 text-white p-2 rounded text-sm"
            >
              {TIME_FILTER_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>

            <div className="flex flex-col gap-0.5 min-w-48">
              <div className="relative">
                <input
                  type="text"
                  list={LOG_SEARCH_DATALIST_ID}
                  aria-label="Search logs by text"
                  placeholder="Search logs..."
                  autoComplete="off"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onBlur={() => recordSearchFilter(searchTerm)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      recordSearchFilter(searchTerm);
                    }
                  }}
                  className="bg-gray-800 text-white p-2 pr-8 rounded text-sm w-full"
                />
                {searchTerm !== '' ? (
                  <button
                    type="button"
                    className="absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded text-gray-400 hover:text-white hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    aria-label="Clear search"
                    title="Clear search"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setSearchTerm('')}
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d="M18 6L6 18M6 6l12 12" />
                    </svg>
                  </button>
                ) : null}
              </div>
              <datalist id={LOG_SEARCH_DATALIST_ID}>
                {searchFilterHistory.map((entry) => (
                  <option key={entry} value={entry} />
                ))}
              </datalist>
            </div>

            <button
              type="button"
              onClick={onReload}
              className="bg-gray-700 text-white px-3 py-2 rounded hover:bg-gray-600 text-sm"
              title="Reload log storage from disk"
            >
              Reload
            </button>

            <label className="flex items-center gap-1 text-gray-400 text-sm">
              <span className="whitespace-nowrap">Max</span>
              <select
                aria-label="Max log count"
                title="Max entries kept per level (each of debug, info, warn, error); filters only hide rows"
                value={
                  MAX_LOG_OPTIONS.includes(maxLogs as (typeof MAX_LOG_OPTIONS)[number])
                    ? maxLogs
                    : 1000
                }
                onChange={(e) => onMaxLogsChange(Number(e.target.value))}
                className="bg-gray-800 text-white p-2 rounded text-sm"
              >
                {MAX_LOG_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={onToggleAutoClear}
              className={`px-3 py-2 rounded text-sm ${
                autoClearEnabled
                  ? 'bg-emerald-800 text-white hover:bg-emerald-700'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
              title="When on, logs older than the retention window are removed when new logs arrive"
            >
              Autoclear {autoClearEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span
              className="text-gray-400 text-sm"
              title="Matching rows vs total entries stored (max is per level: debug / info / warn / error each)"
            >
              {filteredLogs.length === logs.length
                ? `${logs.length} logs`
                : `${filteredLogs.length} matching · ${logs.length} stored`}
            </span>
            <button
              type="button"
              onClick={() => void copyFilteredLogs()}
              className="bg-gray-700 text-white p-2 rounded hover:bg-gray-600 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={filteredLogs.length === 0}
              title="Copy visible logs (current filters) to the clipboard"
            >
              {copyFeedback ? 'Copied!' : '📋 Copy'}
            </button>
            <button
              type="button"
              onClick={exportLogs}
              className="bg-blue-600 text-white p-2 rounded hover:bg-blue-700 text-sm"
              disabled={logs.length === 0}
            >
              📥 Export Logs
            </button>
            <button
              onClick={() => clearLogs(selectedAppId ?? undefined)}
              className="bg-red-600 text-white p-2 rounded hover:bg-red-700 text-sm"
            >
              Clear All
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        {filteredLogs.length === 0 ? (
          <div className="text-center text-gray-500 py-8">
            {logs.length === 0 ? (
              'No logs stored yet. Use remote.log() in your Hosanna UI app to start logging.'
            ) : searchTerm || levelFilter !== 'all' ? (
              `No logs match your filters. Try adjusting search term, time filter, or log level.`
            ) : (
              'No logs found for the selected time period.'
            )}
          </div>
        ) : (
          <ul className="space-y-1">
            {logsNewestFirst.map((log) => {
              const ageMs = nowTick - logTimestampMs(log);
              const rowStyle = getLogRowAgeStyle(ageMs);
              return (
                <li
                  key={log.id}
                  className="p-3 rounded text-sm border-l-4 border-solid"
                  style={rowStyle}
                >
                  {log.data != null ? (
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-start justify-between gap-3 [&::-webkit-details-marker]:hidden">
                        <div className="flex flex-1 min-w-0 flex-wrap items-start gap-x-2 gap-y-1">
                          <span className="text-gray-500 font-mono text-xs flex-shrink-0 whitespace-nowrap">
                            {new Date(logTimestampMs(log)).toLocaleString()}
                          </span>
                          {log.level && (
                            <span
                              className={`px-1 py-0.5 rounded text-xs font-medium uppercase ${getLogLevelColor(log.level)} bg-gray-700`}
                            >
                              {log.level}
                            </span>
                          )}
                          <span className="text-gray-200 min-w-0 flex-1 basis-full sm:basis-auto break-words">
                            {typeof log.message === 'string' || typeof log.message === 'number'
                              ? log.message
                              : JSON.stringify(log.message)}
                          </span>
                        </div>
                        <span className="text-blue-400 text-sm whitespace-nowrap flex-shrink-0">View Data</span>
                      </summary>
                      <pre className="bg-gray-900 p-2 rounded mt-2 text-xs text-gray-300 overflow-auto max-h-64">
                        {typeof log.data === 'string' ? log.data : JSON.stringify(log.data, null, 2)}
                      </pre>
                    </details>
                  ) : (
                    <div className="flex items-start gap-2">
                      <span className="text-gray-500 font-mono text-xs flex-shrink-0 whitespace-nowrap">
                        {new Date(logTimestampMs(log)).toLocaleString()}
                      </span>
                      {log.level && (
                        <span
                          className={`px-1 py-0.5 rounded text-xs font-medium uppercase ${getLogLevelColor(log.level)} bg-gray-700`}
                        >
                          {log.level}
                        </span>
                      )}
                      <span className="text-gray-200 flex-1 break-words min-w-0">
                        {typeof log.message === 'string' || typeof log.message === 'number'
                          ? log.message
                          : JSON.stringify(log.message)}
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export default LogsPage;
