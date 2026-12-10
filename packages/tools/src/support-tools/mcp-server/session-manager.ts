/**
 * Debug Session Manager
 *
 * Records debugging sessions so AI agents can learn from experience.
 * Sessions capture tool calls, results, observations, and outcomes.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

export interface SessionEntry {
  timestamp: number;
  type: 'tool_call' | 'tool_result' | 'observation' | 'error' | 'resolution';
  tool?: string;
  input?: unknown;
  output?: unknown;
  note?: string;
  durationMs?: number;
}

export interface DebugSession {
  id: string;
  name: string;
  description?: string;
  startedAt: number;
  endedAt?: number;
  appId?: string;
  deviceIp?: string;
  outcome?: 'resolved' | 'unresolved' | 'partial' | 'abandoned';
  tags?: string[];
  entries: SessionEntry[];
  summary?: string;
  learnings?: string[];
}

export interface SessionSummary {
  id: string;
  name: string;
  startedAt: number;
  endedAt?: number;
  outcome?: string;
  tags?: string[];
  entryCount: number;
  toolsUsed: string[];
}

export class SessionManager {
  private sessionsDir: string;
  private currentSession: DebugSession | null = null;
  private toolCallStart: number = 0;

  constructor(sessionsDir?: string) {
    this.sessionsDir = sessionsDir ?? join(homedir(), '.hosanna', 'debug-sessions');
    this.ensureDir();
  }

  private ensureDir(): void {
    if (!existsSync(this.sessionsDir)) {
      mkdirSync(this.sessionsDir, { recursive: true });
    }
  }

  /**
   * Start a new debug session.
   */
  startSession(name: string, description?: string, tags?: string[]): DebugSession {
    const id = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    this.currentSession = {
      id,
      name,
      description,
      startedAt: Date.now(),
      tags: tags ?? [],
      entries: [],
    };

    return this.currentSession;
  }

  /**
   * End the current session.
   */
  endSession(outcome: DebugSession['outcome'], summary?: string, learnings?: string[]): DebugSession | null {
    if (!this.currentSession) {
      return null;
    }

    this.currentSession.endedAt = Date.now();
    this.currentSession.outcome = outcome;
    this.currentSession.summary = summary;
    this.currentSession.learnings = learnings;

    // Save to file
    this.saveSession(this.currentSession);

    const session = this.currentSession;
    this.currentSession = null;

    return session;
  }

  /**
   * Get current session.
   */
  getCurrentSession(): DebugSession | null {
    return this.currentSession;
  }

  /**
   * Check if a session is active.
   */
  isSessionActive(): boolean {
    return this.currentSession !== null;
  }

  /**
   * Record a tool call starting.
   */
  recordToolCallStart(tool: string, input: unknown): void {
    this.toolCallStart = Date.now();

    if (this.currentSession) {
      this.currentSession.entries.push({
        timestamp: this.toolCallStart,
        type: 'tool_call',
        tool,
        input,
      });
    }
  }

  /**
   * Record a tool call result.
   */
  recordToolCallResult(tool: string, output: unknown, isError = false): void {
    if (this.currentSession) {
      this.currentSession.entries.push({
        timestamp: Date.now(),
        type: isError ? 'error' : 'tool_result',
        tool,
        output,
        durationMs: Date.now() - this.toolCallStart,
      });
    }
  }

  /**
   * Add an observation or note.
   */
  addObservation(note: string, tags?: string[]): void {
    if (this.currentSession) {
      this.currentSession.entries.push({
        timestamp: Date.now(),
        type: 'observation',
        note,
      });

      if (tags) {
        this.currentSession.tags = [...new Set([...(this.currentSession.tags || []), ...tags])];
      }
    }
  }

  /**
   * Record a resolution (fix found).
   */
  recordResolution(description: string): void {
    if (this.currentSession) {
      this.currentSession.entries.push({
        timestamp: Date.now(),
        type: 'resolution',
        note: description,
      });
    }
  }

  /**
   * Set app context.
   */
  setAppContext(appId: string, deviceIp?: string): void {
    if (this.currentSession) {
      this.currentSession.appId = appId;
      this.currentSession.deviceIp = deviceIp;
    }
  }

  /**
   * Save session to file.
   */
  private saveSession(session: DebugSession): void {
    const filename = `${session.id}.json`;
    const filepath = join(this.sessionsDir, filename);
    writeFileSync(filepath, JSON.stringify(session, null, 2));
  }

  /**
   * Load a session by ID.
   */
  loadSession(sessionId: string): DebugSession | null {
    const filepath = join(this.sessionsDir, `${sessionId}.json`);
    if (!existsSync(filepath)) {
      return null;
    }

    try {
      const content = readFileSync(filepath, 'utf-8');
      return JSON.parse(content) as DebugSession;
    } catch {
      return null;
    }
  }

  /**
   * List all saved sessions.
   */
  listSessions(limit = 50): SessionSummary[] {
    const files = readdirSync(this.sessionsDir)
      .filter(f => f.endsWith('.json'))
      .sort()
      .reverse()
      .slice(0, limit);

    const summaries: SessionSummary[] = [];

    for (const file of files) {
      try {
        const filepath = join(this.sessionsDir, file);
        const content = readFileSync(filepath, 'utf-8');
        const session = JSON.parse(content) as DebugSession;

        const toolsUsed = [...new Set(
          session.entries
            .filter(e => e.type === 'tool_call' && e.tool)
            .map(e => e.tool!)
        )];

        summaries.push({
          id: session.id,
          name: session.name,
          startedAt: session.startedAt,
          endedAt: session.endedAt,
          outcome: session.outcome,
          tags: session.tags,
          entryCount: session.entries.length,
          toolsUsed,
        });
      } catch {
        // Skip invalid files
      }
    }

    return summaries;
  }

  /**
   * Search sessions by tags or text.
   */
  searchSessions(query: string, tags?: string[]): SessionSummary[] {
    const allSessions = this.listSessions(1000);

    return allSessions.filter(session => {
      // Tag filter
      if (tags && tags.length > 0) {
        if (!session.tags || !tags.some(t => session.tags!.includes(t))) {
          return false;
        }
      }

      // Text search in name
      if (query) {
        const q = query.toLowerCase();
        if (!session.name.toLowerCase().includes(q)) {
          return false;
        }
      }

      return true;
    });
  }

  /**
   * Get sessions with similar issues (by tags).
   */
  findSimilarSessions(tags: string[], limit = 10): SessionSummary[] {
    const allSessions = this.listSessions(1000);

    // Score sessions by tag overlap
    const scored = allSessions
      .map(session => {
        const sessionTags = session.tags || [];
        const overlap = tags.filter(t => sessionTags.includes(t)).length;
        return { session, score: overlap };
      })
      .filter(s => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return scored.map(s => s.session);
  }

  /**
   * Get learnings from resolved sessions.
   */
  getLearnings(tags?: string[]): Array<{ session: string; learnings: string[] }> {
    const sessions = this.listSessions(1000);
    const learnings: Array<{ session: string; learnings: string[] }> = [];

    for (const summary of sessions) {
      if (summary.outcome === 'resolved') {
        const full = this.loadSession(summary.id);
        if (full?.learnings && full.learnings.length > 0) {
          // Filter by tags if provided
          if (tags && tags.length > 0) {
            if (!full.tags || !tags.some(t => full.tags!.includes(t))) {
              continue;
            }
          }
          learnings.push({
            session: full.name,
            learnings: full.learnings,
          });
        }
      }
    }

    return learnings;
  }

  /**
   * Delete a session.
   */
  deleteSession(sessionId: string): boolean {
    const filepath = join(this.sessionsDir, `${sessionId}.json`);
    if (existsSync(filepath)) {
      unlinkSync(filepath);
      return true;
    }
    return false;
  }

  /**
   * Export session as markdown for documentation.
   */
  exportAsMarkdown(sessionId: string): string | null {
    const session = this.loadSession(sessionId);
    if (!session) {
      return null;
    }

    let md = `# Debug Session: ${session.name}\n\n`;
    md += `**Date:** ${new Date(session.startedAt).toISOString()}\n`;
    md += `**Outcome:** ${session.outcome || 'In Progress'}\n`;
    if (session.tags?.length) {
      md += `**Tags:** ${session.tags.join(', ')}\n`;
    }
    if (session.description) {
      md += `\n## Description\n\n${session.description}\n`;
    }

    md += `\n## Timeline\n\n`;

    for (const entry of session.entries) {
      const time = new Date(entry.timestamp).toISOString().substr(11, 12);

      switch (entry.type) {
        case 'tool_call':
          md += `### ${time} - ${entry.tool}\n`;
          md += `\`\`\`json\n${JSON.stringify(entry.input, null, 2)}\n\`\`\`\n\n`;
          break;

        case 'tool_result': {
          md += `**Result** (${entry.durationMs}ms):\n`;
          const output = typeof entry.output === 'string'
            ? entry.output
            : JSON.stringify(entry.output, null, 2);
          if (output.length > 500) {
            md += `\`\`\`\n${output.substring(0, 500)}...\n\`\`\`\n\n`;
          } else {
            md += `\`\`\`\n${output}\n\`\`\`\n\n`;
          }
          break;
        }

        case 'error':
          md += `**❌ Error:**\n\`\`\`\n${JSON.stringify(entry.output, null, 2)}\n\`\`\`\n\n`;
          break;

        case 'observation':
          md += `> 💡 **Observation:** ${entry.note}\n\n`;
          break;

        case 'resolution':
          md += `> ✅ **Resolution:** ${entry.note}\n\n`;
          break;
      }
    }

    if (session.summary) {
      md += `## Summary\n\n${session.summary}\n`;
    }

    if (session.learnings?.length) {
      md += `\n## Learnings\n\n`;
      for (const learning of session.learnings) {
        md += `- ${learning}\n`;
      }
    }

    return md;
  }
}
