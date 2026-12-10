import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface LogEntry {
    /** Stable key for list rendering (persisted). */
    id: string;
    timestamp: Date;
    /** Source app identifier (from the relay). */
    appId?: string;
    message: string;
    level?: 'debug' | 'info' | 'warn' | 'error';
    data?: unknown;
}

function newLogId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function logTimestampMs(log: LogEntry): number {
    const t = log.timestamp;
    return t instanceof Date ? t.getTime() : new Date(t as unknown as string).getTime();
}

function normalizeLevel(log: LogEntry): NonNullable<LogEntry['level']> {
    return log.level ?? 'info';
}

/**
 * Keep at most `maxPerLevel` newest entries **per level** (debug / info / warn / error).
 * Prevents one noisy level from evicting another when max is enforced.
 */
function trimLogsToMaxPerLevel(logs: LogEntry[], maxPerLevel: number): LogEntry[] {
    if (maxPerLevel <= 0) {
        return [];
    }
    const buckets = new Map<string, LogEntry[]>();
    for (const log of logs) {
        const level = normalizeLevel(log);
        if (!buckets.has(level)) {
            buckets.set(level, []);
        }
        buckets.get(level)!.push(log);
    }
    const out: LogEntry[] = [];
    for (const entries of buckets.values()) {
        entries.sort((a, b) => logTimestampMs(a) - logTimestampMs(b));
        out.push(...entries.slice(-maxPerLevel));
    }
    out.sort((a, b) => logTimestampMs(a) - logTimestampMs(b));
    return out;
}

interface LogsConfig {
    /** Max entries retained per log level (debug / info / warn / error). */
    maxLogs: number;
    autoClearEnabled: boolean;
    /** Age threshold for auto-clear when `autoClearEnabled` is true (milliseconds). */
    autoClearOlderThanMs: number;
    persistToStorage: boolean;
}

/** Max distinct text filters remembered for the logs search field (most recent first). */
export const MAX_SEARCH_FILTER_HISTORY = 20;

interface LogsState extends LogsConfig {
    logs: LogEntry[];
    /** Recent non-empty search strings for the log text filter (newest first). */
    searchFilterHistory: string[];
    addLog: (message: string, level?: LogEntry['level'], data?: unknown, appId?: string) => void;
    clearLogs: (appId?: string) => void;
    updateConfig: (config: Partial<LogsConfig>) => void;
    /** Adds a trimmed term to the front of history; ignores empty; caps at MAX_SEARCH_FILTER_HISTORY. */
    recordSearchFilter: (term: string) => void;
}

const DEFAULT_CONFIG: LogsConfig = {
    maxLogs: 1000,
    autoClearEnabled: true,
    autoClearOlderThanMs: 24 * 60 * 60 * 1000, // 24 hours
    persistToStorage: true,
};

export const useLogsStore = create<LogsState>()(
    persist(
        (set) => ({
            ...DEFAULT_CONFIG,
            logs: [],
            searchFilterHistory: [],

            recordSearchFilter: (term: string) => set((state) => {
                const trimmed = typeof term === 'string' ? term.trim() : '';
                if (trimmed === '') {
                    return state;
                }
                const prev = state.searchFilterHistory;
                const without: string[] = [];
                for (let i = 0; i < prev.length; i++) {
                    if (prev[i] !== trimmed) {
                        without.push(prev[i]);
                    }
                }
                const next: string[] = [trimmed];
                for (let i = 0; i < without.length && next.length < MAX_SEARCH_FILTER_HISTORY; i++) {
                    next.push(without[i]);
                }
                return { searchFilterHistory: next };
            }),

            addLog: (message: string, level?: LogEntry['level'], data?: unknown, appId?: string) => set((state) => {
                if (!state.persistToStorage) return state; // Skip if persistence disabled

                const newLog: LogEntry = {
                    id: newLogId(),
                    timestamp: new Date(),
                    appId,
                    message,
                    level: level || 'info',
                    data
                };

                const updatedLogs = [...state.logs, newLog];

                // Apply auto-clearing and size limits
                let processedLogs = updatedLogs;
                if (state.autoClearEnabled) {
                    const now = new Date();
                    const cutoffTime = new Date(now.getTime() - state.autoClearOlderThanMs);
                    processedLogs = processedLogs.filter(log => log.timestamp >= cutoffTime);
                }
                processedLogs = trimLogsToMaxPerLevel(processedLogs, state.maxLogs);

                return { logs: processedLogs };
            }),

            clearLogs: (appId?: string) => set((state) => {
                if (appId) {
                    return { logs: state.logs.filter(l => l.appId !== appId) };
                }
                return { logs: [] };
            }),

            updateConfig: (config: Partial<LogsConfig>) => set((state) => ({ ...state, ...config })),
        }),
        {
            name: 'hosanna-devtools-logs',
            merge: (persistedState, currentState) => {
                if (!persistedState || typeof persistedState !== 'object') {
                    return currentState;
                }
                const p = persistedState as Record<string, unknown> & { autoClearOlderThanHours?: number };
                const merged = { ...currentState, ...persistedState } as LogsState;
                if (typeof p.autoClearOlderThanHours === 'number') {
                    merged.autoClearOlderThanMs = p.autoClearOlderThanHours * 60 * 60 * 1000;
                }
                if (typeof merged.autoClearOlderThanMs !== 'number' || Number.isNaN(merged.autoClearOlderThanMs)) {
                    merged.autoClearOlderThanMs = DEFAULT_CONFIG.autoClearOlderThanMs;
                }
                if (!Array.isArray(merged.searchFilterHistory)) {
                    merged.searchFilterHistory = [];
                } else {
                    const h = merged.searchFilterHistory.filter((x) => typeof x === 'string' && x.trim() !== '');
                    const deduped: string[] = [];
                    for (let i = 0; i < h.length; i++) {
                        const t = h[i].trim();
                        let dup = false;
                        for (let j = 0; j < deduped.length; j++) {
                            if (deduped[j] === t) {
                                dup = true;
                                break;
                            }
                        }
                        if (!dup) {
                            deduped.push(t);
                        }
                    }
                    merged.searchFilterHistory = deduped.slice(0, MAX_SEARCH_FILTER_HISTORY);
                }
                if (Array.isArray(merged.logs)) {
                    merged.logs = merged.logs.map((log, i) => {
                        const entry = log as LogEntry;
                        if (entry.id && typeof entry.id === 'string') {
                            return entry;
                        }
                        const ts =
                            entry.timestamp instanceof Date
                                ? entry.timestamp.getTime()
                                : new Date(entry.timestamp as unknown as string).getTime();
                        return { ...entry, id: `legacy-${ts}-${i}` };
                    });
                    const cap =
                        typeof merged.maxLogs === 'number' && merged.maxLogs > 0
                            ? merged.maxLogs
                            : DEFAULT_CONFIG.maxLogs;
                    merged.logs = trimLogsToMaxPerLevel(merged.logs, cap);
                }
                return merged;
            },
        }
    )
);


