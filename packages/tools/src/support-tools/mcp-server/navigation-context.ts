/**
 * Navigation Context Manager
 *
 * Tracks navigation sessions for AI agents to:
 * 1. Record navigation paths as they explore
 * 2. Replay successful paths after app restarts
 * 3. Verify they're on the correct screen before work
 *
 * This prevents agents from wasting tokens on wrong screens.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { homedir } from 'node:os';

/**
 * A single navigation step in a session.
 */
export interface NavigationStep {
  timestamp: number;
  action: 'key' | 'keys' | 'navigate_to_target' | 'drive';
  keys?: string[];
  target?: string;
  beforeScreen?: string;
  afterScreen?: string;
  beforeFocus?: { id?: string; _hid?: string };
  afterFocus?: { id?: string; _hid?: string };
  success: boolean;
}

/**
 * A navigation session that tracks steps to reach a target screen.
 */
export interface NavigationSession {
  id: string;
  appId: string;
  startTime: number;
  endTime?: number;
  targetScreen: string;
  steps: NavigationStep[];
  reachedTarget: boolean;
  /** Optional description/notes */
  description?: string;
}

/**
 * Summary of a session for listing.
 */
export interface NavigationSessionSummary {
  id: string;
  appId: string;
  targetScreen: string;
  startTime: number;
  endTime?: number;
  reachedTarget: boolean;
  stepCount: number;
  totalKeys: number;
}

/**
 * Manages navigation sessions - tracking, persisting, and replaying navigation paths.
 */
export class NavigationContext {
  private sessions: Map<string, NavigationSession> = new Map();
  private activeSessionByApp: Map<string, string> = new Map();
  private persistDir: string;

  constructor(persistDir?: string) {
    this.persistDir = persistDir ?? path.join(homedir(), '.hosanna', 'navigation-sessions');
    this.ensureDir();
    this.loadSessions();
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.persistDir)) {
      fs.mkdirSync(this.persistDir, { recursive: true });
    }
  }

  /**
   * Start a new navigation session.
   *
   * @param appId - The app ID to track navigation for
   * @param targetScreen - The target screen ID we want to reach
   * @param description - Optional description of what we're trying to do
   * @returns The session ID
   */
  startSession(appId: string, targetScreen: string, description?: string): string {
    const sessionId = `nav-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const session: NavigationSession = {
      id: sessionId,
      appId,
      startTime: Date.now(),
      targetScreen,
      steps: [],
      reachedTarget: false,
      description,
    };

    this.sessions.set(sessionId, session);
    this.activeSessionByApp.set(appId, sessionId);
    this.persistSession(session);

    return sessionId;
  }

  /**
   * Record a navigation step in the active session.
   *
   * @param appId - The app ID
   * @param step - The step to record (without timestamp)
   */
  recordStep(appId: string, step: Omit<NavigationStep, 'timestamp'>): void {
    const sessionId = this.activeSessionByApp.get(appId);
    if (!sessionId) return;

    const session = this.sessions.get(sessionId);
    if (!session) return;

    const fullStep: NavigationStep = {
      ...step,
      timestamp: Date.now(),
    };

    session.steps.push(fullStep);

    // Check if we reached the target
    if (step.afterScreen) {
      // Flexible matching: exact match, contains, or is contained by
      const targetLower = session.targetScreen.toLowerCase();
      const afterLower = step.afterScreen.toLowerCase();

      if (
        afterLower === targetLower ||
        afterLower.includes(targetLower) ||
        targetLower.includes(afterLower)
      ) {
        session.reachedTarget = true;
      }
    }

    this.persistSession(session);
  }

  /**
   * End the active navigation session for an app.
   *
   * @param appId - The app ID
   * @returns The ended session, or undefined if no session was active
   */
  endSession(appId: string): NavigationSession | undefined {
    const sessionId = this.activeSessionByApp.get(appId);
    if (!sessionId) return undefined;

    const session = this.sessions.get(sessionId);
    if (session) {
      session.endTime = Date.now();
      this.persistSession(session);
    }

    this.activeSessionByApp.delete(appId);
    return session;
  }

  /**
   * Get the currently active session for an app.
   */
  getActiveSession(appId: string): NavigationSession | undefined {
    const sessionId = this.activeSessionByApp.get(appId);
    return sessionId ? this.sessions.get(sessionId) : undefined;
  }

  /**
   * Get whether a session is active for an app.
   */
  hasActiveSession(appId: string): boolean {
    return this.activeSessionByApp.has(appId);
  }

  /**
   * Extract the key sequence from a session that can be replayed.
   *
   * @param sessionId - The session ID
   * @returns Array of keys, or empty array if session not found
   */
  getReplayKeys(sessionId: string): string[] {
    const session = this.sessions.get(sessionId);
    if (!session) return [];

    const keys: string[] = [];
    for (const step of session.steps) {
      if (step.success && step.keys) {
        keys.push(...step.keys);
      }
    }
    return keys;
  }

  /**
   * Find the most recent successful navigation path to a target screen.
   *
   * @param appId - The app ID
   * @param targetScreen - The target screen ID
   * @returns The key sequence, or undefined if no path found
   */
  getLastSuccessfulPath(appId: string, targetScreen: string): string[] | undefined {
    // Find most recent successful session to this target
    const targetLower = targetScreen.toLowerCase();

    const matchingSessions = Array.from(this.sessions.values())
      .filter((s) => {
        if (s.appId !== appId || !s.reachedTarget) return false;

        const sessionTargetLower = s.targetScreen.toLowerCase();
        return (
          sessionTargetLower === targetLower ||
          sessionTargetLower.includes(targetLower) ||
          targetLower.includes(sessionTargetLower)
        );
      })
      .sort((a, b) => (b.endTime || b.startTime) - (a.endTime || a.startTime));

    if (matchingSessions.length === 0) return undefined;

    return this.getReplayKeys(matchingSessions[0].id);
  }

  /**
   * Get a session by ID.
   */
  getSession(sessionId: string): NavigationSession | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * List all sessions with optional filtering.
   *
   * @param appId - Optional app ID filter
   * @param limit - Maximum number of sessions to return (default 50)
   * @returns Array of session summaries
   */
  listSessions(appId?: string, limit = 50): NavigationSessionSummary[] {
    let sessions = Array.from(this.sessions.values());

    if (appId) {
      sessions = sessions.filter((s) => s.appId === appId);
    }

    // Sort by most recent first
    sessions.sort((a, b) => (b.endTime || b.startTime) - (a.endTime || a.startTime));

    return sessions.slice(0, limit).map((s) => ({
      id: s.id,
      appId: s.appId,
      targetScreen: s.targetScreen,
      startTime: s.startTime,
      endTime: s.endTime,
      reachedTarget: s.reachedTarget,
      stepCount: s.steps.length,
      totalKeys: s.steps.reduce((sum, step) => sum + (step.keys?.length || 0), 0),
    }));
  }

  /**
   * Find sessions that navigated to a similar target.
   *
   * @param targetScreen - The target screen to match
   * @param limit - Maximum number of sessions
   * @returns Array of matching session summaries
   */
  findSessionsForTarget(targetScreen: string, limit = 10): NavigationSessionSummary[] {
    const targetLower = targetScreen.toLowerCase();

    const matching = Array.from(this.sessions.values())
      .filter((s) => {
        const sessionTargetLower = s.targetScreen.toLowerCase();
        return (
          sessionTargetLower === targetLower ||
          sessionTargetLower.includes(targetLower) ||
          targetLower.includes(sessionTargetLower)
        );
      })
      .filter((s) => s.reachedTarget) // Only successful sessions
      .sort((a, b) => (b.endTime || b.startTime) - (a.endTime || a.startTime))
      .slice(0, limit);

    return matching.map((s) => ({
      id: s.id,
      appId: s.appId,
      targetScreen: s.targetScreen,
      startTime: s.startTime,
      endTime: s.endTime,
      reachedTarget: s.reachedTarget,
      stepCount: s.steps.length,
      totalKeys: s.steps.reduce((sum, step) => sum + (step.keys?.length || 0), 0),
    }));
  }

  /**
   * Delete a session.
   */
  deleteSession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;

    // Remove from active if it's the active session
    for (const [appId, activeId] of this.activeSessionByApp.entries()) {
      if (activeId === sessionId) {
        this.activeSessionByApp.delete(appId);
        break;
      }
    }

    this.sessions.delete(sessionId);

    // Delete file
    const filePath = path.join(this.persistDir, `${sessionId}.json`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    return true;
  }

  /**
   * Clear all sessions (for testing or cleanup).
   */
  clearAllSessions(): void {
    this.sessions.clear();
    this.activeSessionByApp.clear();

    // Delete all files
    if (fs.existsSync(this.persistDir)) {
      const files = fs.readdirSync(this.persistDir).filter((f) => f.endsWith('.json'));
      for (const file of files) {
        fs.unlinkSync(path.join(this.persistDir, file));
      }
    }
  }

  /**
   * Persist a session to disk.
   */
  private persistSession(session: NavigationSession): void {
    const filePath = path.join(this.persistDir, `${session.id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(session, null, 2));
  }

  /**
   * Load all sessions from disk.
   */
  private loadSessions(): void {
    if (!fs.existsSync(this.persistDir)) return;

    const files = fs.readdirSync(this.persistDir).filter((f) => f.endsWith('.json'));

    for (const file of files) {
      try {
        const content = fs.readFileSync(path.join(this.persistDir, file), 'utf-8');
        const session = JSON.parse(content) as NavigationSession;
        this.sessions.set(session.id, session);
      } catch {
        // Skip corrupt files
      }
    }
  }
}
