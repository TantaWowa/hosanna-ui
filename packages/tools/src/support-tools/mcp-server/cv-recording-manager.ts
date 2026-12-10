/**
 * CV Recording Manager - Manages CV recording sessions for passive observation debugging.
 *
 * Responsibilities:
 * - Store batches received from the extension
 * - Manage recording sessions (one per streaming session)
 * - Provide access to session data for analysis tools
 * - Handle NotifyBatchReady events and GetCVBatch requests
 */

import { EventEmitter } from 'node:events';
import type {
  CVRecordingBatch,
  CVBatchNotification,
  CVRecordingSnapshot,
  CVRecordingDiff,
  CVRecordingBatchSummary,
} from './types.js';

/**
 * A CV recording session that accumulates batches.
 */
export class CVRecordingSession {
  readonly sessionId: string;
  readonly appId: string;
  readonly startTime: number;
  private batches: CVRecordingBatch[] = [];
  private pendingBatchIds: string[] = [];
  private endTime: number | null = null;

  constructor(sessionId: string, appId: string) {
    this.sessionId = sessionId;
    this.appId = appId;
    this.startTime = Date.now();
  }

  /**
   * Add a batch to this session.
   */
  addBatch(batch: CVRecordingBatch): void {
    this.batches.push(batch);
    // Remove from pending if it was there
    const idx = this.pendingBatchIds.indexOf(batch.batchId);
    if (idx >= 0) {
      this.pendingBatchIds.splice(idx, 1);
    }
  }

  /**
   * Mark a batch as pending (notified but not yet pulled).
   */
  markBatchPending(batchId: string): void {
    if (!this.pendingBatchIds.includes(batchId)) {
      this.pendingBatchIds.push(batchId);
    }
  }

  /**
   * Get all batches in this session.
   */
  getBatches(): CVRecordingBatch[] {
    return [...this.batches];
  }

  /**
   * Get all snapshots across all batches.
   */
  getAllSnapshots(): CVRecordingSnapshot[] {
    return this.batches.flatMap((b) => b.snapshots);
  }

  /**
   * Get all diffs across all batches.
   */
  getAllDiffs(): CVRecordingDiff[] {
    return this.batches.flatMap((b) => b.diffs);
  }

  /**
   * Get pending batch IDs (notified but not yet retrieved).
   */
  getPendingBatchIds(): string[] {
    return [...this.pendingBatchIds];
  }

  /**
   * Get aggregate summary across all batches.
   */
  getSummary(): CVRecordingBatchSummary & { totalBatches: number; totalSnapshots: number } {
    let totalKeys = 0;
    let errorLogs = 0;
    let rowsEntered = 0;
    let rowsExited = 0;

    for (const batch of this.batches) {
      totalKeys += batch.summary.totalKeys;
      errorLogs += batch.summary.errorLogs;
      rowsEntered += batch.summary.rowsEntered;
      rowsExited += batch.summary.rowsExited;
    }

    return {
      totalBatches: this.batches.length,
      totalSnapshots: this.getAllSnapshots().length,
      totalKeys,
      errorLogs,
      rowsEntered,
      rowsExited,
    };
  }

  /**
   * End the session.
   */
  end(): void {
    this.endTime = Date.now();
  }

  /**
   * Check if session is ended.
   */
  isEnded(): boolean {
    return this.endTime !== null;
  }

  /**
   * Get session duration in ms.
   */
  getDurationMs(): number {
    const end = this.endTime ?? Date.now();
    return end - this.startTime;
  }
}

/**
 * Manager for CV recording sessions.
 * Handles multiple sessions (one per app/streaming session).
 */
export class CVRecordingManager {
  private sessions = new Map<string, CVRecordingSession>();
  private sessionsByAppId = new Map<string, string[]>();
  private eventEmitter = new EventEmitter();

  /**
   * Create a new recording session.
   */
  createSession(appId: string, sessionId?: string): CVRecordingSession {
    const id = sessionId ?? `cv-session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const session = new CVRecordingSession(id, appId);
    this.sessions.set(id, session);

    // Track by appId for lookup
    const appSessions = this.sessionsByAppId.get(appId) ?? [];
    appSessions.push(id);
    this.sessionsByAppId.set(appId, appSessions);

    return session;
  }

  /**
   * Get a session by ID.
   */
  getSession(sessionId: string): CVRecordingSession | null {
    return this.sessions.get(sessionId) ?? null;
  }

  /**
   * Get the most recent active session for an app.
   */
  getActiveSessionForApp(appId: string): CVRecordingSession | null {
    const sessionIds = this.sessionsByAppId.get(appId);
    if (!sessionIds || sessionIds.length === 0) return null;

    // Find most recent non-ended session
    for (let i = sessionIds.length - 1; i >= 0; i--) {
      const session = this.sessions.get(sessionIds[i]);
      if (session && !session.isEnded()) {
        return session;
      }
    }

    // If all ended, return most recent
    const lastId = sessionIds[sessionIds.length - 1];
    return this.sessions.get(lastId) ?? null;
  }

  /**
   * Get all sessions (optionally filtered by app).
   */
  getAllSessions(appId?: string): CVRecordingSession[] {
    if (appId) {
      const sessionIds = this.sessionsByAppId.get(appId) ?? [];
      return sessionIds.map((id) => this.sessions.get(id)).filter((s): s is CVRecordingSession => !!s);
    }
    return Array.from(this.sessions.values());
  }

  /**
   * Handle a batch notification from the extension.
   * Records that a batch is pending and emits an event.
   */
  onBatchNotification(notification: CVBatchNotification): void {
    // Find or create session
    let session = this.getSession(notification.sessionId);
    if (!session) {
      // Auto-create session if it doesn't exist (extension started streaming)
      session = this.createSession(notification.appId, notification.sessionId);
    }

    // Mark batch as pending
    session.markBatchPending(notification.batchId);

    // Emit event for listeners (MCP tools can subscribe)
    this.eventEmitter.emit('batchReady', notification);
  }

  /**
   * Store a pulled batch in the session.
   */
  storeBatch(batch: CVRecordingBatch): void {
    let session = this.getSession(batch.sessionId);
    if (!session) {
      // Auto-create session if it doesn't exist
      session = this.createSession(batch.appId, batch.sessionId);
    }
    session.addBatch(batch);

    // Emit event for listeners
    this.eventEmitter.emit('batchStored', batch);
  }

  /**
   * End a session.
   */
  endSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.end();
    }
  }

  /**
   * Subscribe to batch events.
   */
  on(event: 'batchReady', listener: (notification: CVBatchNotification) => void): this;
  on(event: 'batchStored', listener: (batch: CVRecordingBatch) => void): this;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: string, listener: (...args: any[]) => void): this {
    this.eventEmitter.on(event, listener);
    return this;
  }

  /**
   * Unsubscribe from batch events.
   */
  off(event: 'batchReady', listener: (notification: CVBatchNotification) => void): this;
  off(event: 'batchStored', listener: (batch: CVRecordingBatch) => void): this;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  off(event: string, listener: (...args: any[]) => void): this {
    this.eventEmitter.off(event, listener);
    return this;
  }

  /**
   * Clear all sessions (for testing or reset).
   */
  clear(): void {
    this.sessions.clear();
    this.sessionsByAppId.clear();
    this.eventEmitter.removeAllListeners();
  }

  /**
   * Get session statistics.
   */
  getStats(): {
    totalSessions: number;
    activeSessions: number;
    totalBatches: number;
    totalSnapshots: number;
  } {
    const sessions = Array.from(this.sessions.values());
    return {
      totalSessions: sessions.length,
      activeSessions: sessions.filter((s) => !s.isEnded()).length,
      totalBatches: sessions.reduce((sum, s) => sum + s.getBatches().length, 0),
      totalSnapshots: sessions.reduce((sum, s) => sum + s.getAllSnapshots().length, 0),
    };
  }
}

// Singleton instance
export const cvRecordingManager = new CVRecordingManager();
