/**
 * CVBatchManager - Manages batching of CV recording snapshots for MCP streaming.
 *
 * When "Stream to MCP" is enabled in the CV recorder config, this manager:
 * 1. Buffers snapshots as they're captured
 * 2. Sends NotifyBatchReady when batch is full (5 snapshots or 3 seconds)
 * 3. Responds to GetCVBatch requests from MCP with the full batch data
 */

import { WebSocketMessageEnum } from '../../types';
import { sendMessageToServer } from '../../utils/socketUtils';
import { useCVRecorderStore } from '../../store/cv-recorder-store';
import { getSelectedAppId } from '../../utils/appIdentity';
import { computeDiffs } from './CVDiffEngine';
import type { CVSnapshot, CVDiff } from '../../types/store';

/** Log entry captured during recording */
interface CVBatchLogEntry {
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  timestamp: number;
}

/** Snapshot with logs for MCP batch */
interface CVBatchSnapshot extends CVSnapshot {
  logs: CVBatchLogEntry[];
}

/** Summary stats for a batch */
interface CVBatchSummary {
  totalKeys: number;
  errorLogs: number;
  rowsEntered: number;
  rowsExited: number;
}

/** Full batch sent to MCP */
export interface CVRecordingBatch {
  batchId: string;
  appId: string;
  sessionId: string;
  startTime: number;
  endTime: number;
  snapshots: CVBatchSnapshot[];
  diffs: CVDiff[];
  summary: CVBatchSummary;
}

/** Notification payload sent when batch is ready */
export interface CVBatchNotification {
  batchId: string;
  appId: string;
  sessionId: string;
  snapshotCount: number;
  errorLogCount: number;
  timeRange: {
    start: number;
    end: number;
  };
}

// Configuration
const BATCH_SIZE = 5;
const BATCH_TIMEOUT_MS = 3000;
/** Maximum pending batches before evicting the oldest. Prevents unbounded memory growth
 * if MCP is not consuming batches (e.g., proxy down or batches arriving faster than pulled). */
const MAX_PENDING_BATCHES = 20;

class CVBatchManager {
  private snapshots: CVBatchSnapshot[] = [];
  private logs: CVBatchLogEntry[] = [];
  private pendingBatches: Map<string, CVRecordingBatch> = new Map();
  private batchStartTime: number = 0;
  private batchTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionId: string | null = null;
  private batchCounter = 0;

  /**
   * Start a new streaming session.
   * Called when recording starts with streamToMcp enabled.
   */
  startSession(): void {
    this.sessionId = `cv-session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.batchCounter = 0;
    this.totalSnapshotsSent = 0;
    // Discard any unpulled batches from a prior session — they belong to a different sessionId.
    this.pendingBatches.clear();
    this.reset();
  }

  /**
   * End the current streaming session.
   * Flushes any remaining snapshots and notifies MCP that recording stopped.
   */
  endSession(reason: 'user_stopped' | 'error' | 'timeout' = 'user_stopped'): void {
    const sessionId = this.sessionId;
    if (!sessionId) return;

    // Flush any remaining snapshots
    if (this.snapshots.length > 0) {
      this.flushBatch();
    }

    // Notify MCP that recording has stopped
    sendMessageToServer(WebSocketMessageEnum.NotifyRecordingStopped, {
      sessionId,
      appId: this.getAppId(),
      totalSnapshots: this.getTotalSnapshotsSent(),
      totalBatches: this.batchCounter,
      reason,
    });

    this.sessionId = null;
    this.clearTimer();
    // Intentionally do NOT clear pendingBatches here: the GetCVBatch handler is persistent
    // (see initCVBatchHandler), so MCP may still pull already-notified batches after stop.
    // Growth is bounded by MAX_PENDING_BATCHES eviction in flushBatch and the clear in startSession.
  }

  /** Track total snapshots sent (for the stopped notification) */
  private totalSnapshotsSent = 0;

  /** Get total snapshots sent in this session */
  private getTotalSnapshotsSent(): number {
    return this.totalSnapshotsSent;
  }

  /**
   * Check if streaming is currently active.
   */
  isActive(): boolean {
    return this.sessionId !== null;
  }

  /**
   * Get the current session ID.
   */
  getSessionId(): string | null {
    return this.sessionId;
  }

  /**
   * Add a snapshot to the current batch.
   * Automatically flushes when batch is full.
   */
  addSnapshot(snapshot: CVSnapshot): void {
    if (!this.sessionId) return;

    // Capture logs since last snapshot
    const snapshotLogs = this.consumeLogs();

    const batchSnapshot: CVBatchSnapshot = {
      ...snapshot,
      logs: snapshotLogs,
    };

    if (this.snapshots.length === 0) {
      this.batchStartTime = Date.now();
      this.startTimer();
    }

    this.snapshots.push(batchSnapshot);

    if (this.snapshots.length >= BATCH_SIZE) {
      this.flushBatch();
    }
  }

  /**
   * Add a log entry to be included with the next snapshot.
   */
  addLog(level: CVBatchLogEntry['level'], message: string): void {
    if (!this.sessionId) return;
    this.logs.push({ level, message, timestamp: Date.now() });
  }

  /**
   * Handle GetCVBatch request from MCP.
   * Returns the batch data and removes it from pending.
   */
  handleGetCVBatch(batchId: string): CVRecordingBatch | null {
    const batch = this.pendingBatches.get(batchId);
    if (batch) {
      this.pendingBatches.delete(batchId);
    }
    return batch ?? null;
  }

  /**
   * Get all pending batch IDs (for debugging).
   */
  getPendingBatchIds(): string[] {
    return Array.from(this.pendingBatches.keys());
  }

  // Private methods

  private consumeLogs(): CVBatchLogEntry[] {
    const logs = [...this.logs];
    this.logs = [];
    return logs;
  }

  private startTimer(): void {
    this.clearTimer();
    this.batchTimer = setTimeout(() => {
      if (this.snapshots.length > 0) {
        this.flushBatch();
      }
    }, BATCH_TIMEOUT_MS);
  }

  private clearTimer(): void {
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }
  }

  private flushBatch(): void {
    if (!this.sessionId || this.snapshots.length === 0) return;

    this.clearTimer();

    const batchId = `batch-${this.batchCounter++}-${Date.now()}`;
    const config = useCVRecorderStore.getState().config;
    const endTime = Date.now();

    // Compute diffs for this batch
    const rawSnapshots = this.snapshots.map((s) => {
      const { logs: _logs, ...rest } = s;
      return rest;
    });
    const diffs = computeDiffs(rawSnapshots, config);

    // Calculate summary
    const summary = this.computeSummary(diffs);

    const batch: CVRecordingBatch = {
      batchId,
      appId: this.getAppId(),
      sessionId: this.sessionId,
      startTime: this.batchStartTime,
      endTime,
      snapshots: [...this.snapshots],
      diffs,
      summary,
    };

    // Evict the oldest pending batch if we're at capacity. Map preserves insertion order,
    // so the first key is the oldest. This bounds memory if MCP isn't consuming batches.
    while (this.pendingBatches.size >= MAX_PENDING_BATCHES) {
      const oldestKey = this.pendingBatches.keys().next().value;
      if (oldestKey === undefined) break;
      this.pendingBatches.delete(oldestKey);
    }

    // Store batch for MCP to pull
    this.pendingBatches.set(batchId, batch);

    // Send notification to MCP
    const notification: CVBatchNotification = {
      batchId,
      appId: batch.appId,
      sessionId: this.sessionId,
      snapshotCount: batch.snapshots.length,
      errorLogCount: summary.errorLogs,
      timeRange: { start: this.batchStartTime, end: endTime },
    };

    sendMessageToServer(WebSocketMessageEnum.NotifyBatchReady, notification);

    // Track total snapshots sent
    this.totalSnapshotsSent += batch.snapshots.length;

    // Reset for next batch
    this.reset();
  }

  private computeSummary(diffs: CVDiff[]): CVBatchSummary {
    let errorLogs = 0;
    let rowsEntered = 0;
    let rowsExited = 0;

    for (const snapshot of this.snapshots) {
      errorLogs += snapshot.logs.filter((l) => l.level === 'error').length;
    }

    for (const diff of diffs) {
      for (const rc of diff.rowChanges) {
        if (rc.enteredScreen) rowsEntered++;
        if (rc.exitedScreen) rowsExited++;
      }
    }

    return {
      totalKeys: this.snapshots.length,
      errorLogs,
      rowsEntered,
      rowsExited,
    };
  }

  private getAppId(): string {
    return getSelectedAppId('web-app');
  }

  private reset(): void {
    this.snapshots = [];
    this.logs = [];
    this.batchStartTime = 0;
    this.clearTimer();
  }
}

// Singleton instance
export const cvBatchManager = new CVBatchManager();
