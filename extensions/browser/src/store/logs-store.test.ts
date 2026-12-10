import { describe, it, expect, beforeEach } from 'vitest';
import { MAX_SEARCH_FILTER_HISTORY, useLogsStore } from './logs-store';

const resetStore = () => {
  useLogsStore.setState({
    logs: [],
    maxLogs: 1000,
    persistToStorage: true,
    autoClearEnabled: true,
    autoClearOlderThanMs: 24 * 60 * 60 * 1000,
    searchFilterHistory: [],
  });
};

describe('logs-store', () => {
  beforeEach(() => {
    resetStore();
  });

  describe('clearLogs', () => {
    it('removes every entry regardless of level (debug, info, warn, error)', () => {
      const ts = new Date();
      useLogsStore.setState({
        logs: [
          { id: 'a', timestamp: ts, message: 'd', level: 'debug' },
          { id: 'b', timestamp: ts, message: 'i', level: 'info' },
          { id: 'c', timestamp: ts, message: 'w', level: 'warn' },
          { id: 'e', timestamp: ts, message: 'e', level: 'error' },
        ],
      });

      useLogsStore.getState().clearLogs();

      expect(useLogsStore.getState().logs).toEqual([]);
    });

    it('leaves config (e.g. maxLogs) unchanged', () => {
      useLogsStore.setState({ maxLogs: 100, logs: [{ id: 'x', timestamp: new Date(), message: 'm', level: 'info' }] });

      useLogsStore.getState().clearLogs();

      expect(useLogsStore.getState().maxLogs).toBe(100);
      expect(useLogsStore.getState().logs).toEqual([]);
    });
  });

  describe('per-level retention', () => {
    it('keeps up to maxLogs per level independently', () => {
      useLogsStore.setState({ maxLogs: 2, persistToStorage: true, autoClearEnabled: false });

      const s = useLogsStore.getState();
      s.addLog('i1', 'info');
      s.addLog('i2', 'info');
      s.addLog('i3', 'info');
      s.addLog('d1', 'debug');
      s.addLog('d2', 'debug');
      s.addLog('d3', 'debug');

      const logs = useLogsStore.getState().logs;
      const info = logs.filter((l) => (l.level ?? 'info') === 'info');
      const debug = logs.filter((l) => (l.level ?? 'info') === 'debug');

      expect(info.map((l) => l.message)).toEqual(['i2', 'i3']);
      expect(debug.map((l) => l.message)).toEqual(['d2', 'd3']);
      expect(logs.length).toBe(4);
    });
  });

  describe('recordSearchFilter', () => {
    it('ignores empty and whitespace-only terms', () => {
      useLogsStore.getState().recordSearchFilter('');
      useLogsStore.getState().recordSearchFilter('   ');
      expect(useLogsStore.getState().searchFilterHistory).toEqual([]);
    });

    it('trims and dedupes, keeps most recent first, caps length', () => {
      const s = useLogsStore.getState();
      s.recordSearchFilter('alpha');
      s.recordSearchFilter('beta');
      s.recordSearchFilter('  alpha  ');
      expect(useLogsStore.getState().searchFilterHistory).toEqual(['alpha', 'beta']);

      for (let i = 0; i < MAX_SEARCH_FILTER_HISTORY + 5; i++) {
        s.recordSearchFilter(`t${i}`);
      }
      expect(useLogsStore.getState().searchFilterHistory.length).toBe(MAX_SEARCH_FILTER_HISTORY);
      expect(useLogsStore.getState().searchFilterHistory[0]).toBe(`t${MAX_SEARCH_FILTER_HISTORY + 4}`);
    });
  });
});
