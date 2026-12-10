import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { NavigationContext } from './navigation-context';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

describe('NavigationContext', () => {
  let testDir: string;
  let ctx: NavigationContext;

  beforeEach(() => {
    // Create a temporary directory for tests
    testDir = path.join(os.tmpdir(), `nav-ctx-test-${Date.now()}`);
    fs.mkdirSync(testDir, { recursive: true });
    ctx = new NavigationContext(testDir);
  });

  afterEach(() => {
    // Cleanup
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  describe('startSession', () => {
    it('should create a new session', () => {
      const sessionId = ctx.startSession('test-app', 'TargetScreen');
      expect(sessionId).toMatch(/^nav-\d+-\w+$/);
    });

    it('should return session with correct properties', () => {
      const sessionId = ctx.startSession('test-app', 'TargetScreen', 'Test description');
      const session = ctx.getSession(sessionId);

      expect(session).toBeDefined();
      expect(session?.appId).toBe('test-app');
      expect(session?.targetScreen).toBe('TargetScreen');
      expect(session?.description).toBe('Test description');
      expect(session?.steps).toEqual([]);
      expect(session?.reachedTarget).toBe(false);
    });

    it('should set active session for app', () => {
      ctx.startSession('test-app', 'TargetScreen');
      expect(ctx.hasActiveSession('test-app')).toBe(true);
      expect(ctx.hasActiveSession('other-app')).toBe(false);
    });
  });

  describe('recordStep', () => {
    it('should add step to active session', () => {
      ctx.startSession('test-app', 'TargetScreen');

      ctx.recordStep('test-app', {
        action: 'drive',
        keys: ['Down', 'Select'],
        beforeScreen: 'HomeScreen',
        afterScreen: 'DetailsScreen',
        success: true,
      });

      const session = ctx.getActiveSession('test-app');
      expect(session?.steps).toHaveLength(1);
      expect(session?.steps[0].keys).toEqual(['Down', 'Select']);
      expect(session?.steps[0].action).toBe('drive');
    });

    it('should set reachedTarget when afterScreen matches target', () => {
      ctx.startSession('test-app', 'TargetScreen');

      ctx.recordStep('test-app', {
        action: 'drive',
        keys: ['Select'],
        afterScreen: 'TargetScreen',
        success: true,
      });

      const session = ctx.getActiveSession('test-app');
      expect(session?.reachedTarget).toBe(true);
    });

    it('should set reachedTarget with flexible matching (contains)', () => {
      ctx.startSession('test-app', 'Target');

      ctx.recordStep('test-app', {
        action: 'drive',
        keys: ['Select'],
        afterScreen: 'TargetScreen',
        success: true,
      });

      expect(ctx.getActiveSession('test-app')?.reachedTarget).toBe(true);
    });

    it('should not record step for unknown app', () => {
      ctx.startSession('test-app', 'TargetScreen');

      ctx.recordStep('other-app', {
        action: 'drive',
        keys: ['Down'],
        success: true,
      });

      const session = ctx.getActiveSession('test-app');
      expect(session?.steps).toHaveLength(0);
    });
  });

  describe('endSession', () => {
    it('should end the session and set endTime', () => {
      ctx.startSession('test-app', 'TargetScreen');
      const session = ctx.endSession('test-app');

      expect(session).toBeDefined();
      expect(session?.endTime).toBeDefined();
    });

    it('should remove app from activeSessionByApp', () => {
      ctx.startSession('test-app', 'TargetScreen');
      ctx.endSession('test-app');

      expect(ctx.hasActiveSession('test-app')).toBe(false);
    });

    it('should return undefined for non-existent session', () => {
      const session = ctx.endSession('non-existent');
      expect(session).toBeUndefined();
    });
  });

  describe('getReplayKeys', () => {
    it('should extract keys from successful steps', () => {
      const sessionId = ctx.startSession('test-app', 'TargetScreen');

      ctx.recordStep('test-app', {
        action: 'drive',
        keys: ['Down', 'Down'],
        success: true,
      });

      ctx.recordStep('test-app', {
        action: 'navigate_to_target',
        keys: ['Right', 'Select'],
        success: true,
      });

      const keys = ctx.getReplayKeys(sessionId);
      expect(keys).toEqual(['Down', 'Down', 'Right', 'Select']);
    });

    it('should skip failed steps', () => {
      const sessionId = ctx.startSession('test-app', 'TargetScreen');

      ctx.recordStep('test-app', {
        action: 'drive',
        keys: ['Down'],
        success: true,
      });

      ctx.recordStep('test-app', {
        action: 'drive',
        keys: ['Select'],
        success: false, // This should be skipped
      });

      ctx.recordStep('test-app', {
        action: 'drive',
        keys: ['Up'],
        success: true,
      });

      const keys = ctx.getReplayKeys(sessionId);
      expect(keys).toEqual(['Down', 'Up']);
    });

    it('should return empty array for unknown session', () => {
      const keys = ctx.getReplayKeys('non-existent');
      expect(keys).toEqual([]);
    });
  });

  describe('getLastSuccessfulPath', () => {
    it('should find the most recent successful path', async () => {
      // Create first session (older)
      const id1 = ctx.startSession('test-app', 'TargetScreen');
      ctx.recordStep('test-app', { action: 'drive', keys: ['Down'], success: true });
      ctx.recordStep('test-app', { action: 'drive', keys: ['Select'], afterScreen: 'TargetScreen', success: true });
      ctx.endSession('test-app');

      // Small delay to ensure different timestamps
      await new Promise((r) => setTimeout(r, 10));

      // Create second session (newer)
      const id2 = ctx.startSession('test-app', 'TargetScreen');
      ctx.recordStep('test-app', { action: 'drive', keys: ['Right', 'Select'], afterScreen: 'TargetScreen', success: true });
      ctx.endSession('test-app');

      // Should return the newer path
      const keys = ctx.getLastSuccessfulPath('test-app', 'TargetScreen');
      expect(keys).toEqual(['Right', 'Select']);
    });

    it('should return undefined when no successful path exists', () => {
      ctx.startSession('test-app', 'TargetScreen');
      ctx.recordStep('test-app', { action: 'drive', keys: ['Down'], success: true });
      ctx.endSession('test-app'); // Did not reach target

      const keys = ctx.getLastSuccessfulPath('test-app', 'TargetScreen');
      expect(keys).toBeUndefined();
    });
  });

  describe('listSessions', () => {
    it('should list sessions sorted by most recent', async () => {
      ctx.startSession('test-app', 'Screen1');
      ctx.endSession('test-app');

      await new Promise((r) => setTimeout(r, 10));

      ctx.startSession('test-app', 'Screen2');
      ctx.endSession('test-app');

      const sessions = ctx.listSessions('test-app');
      expect(sessions).toHaveLength(2);
      expect(sessions[0].targetScreen).toBe('Screen2'); // Most recent first
    });

    it('should filter by appId', () => {
      ctx.startSession('app1', 'Screen1');
      ctx.endSession('app1');

      ctx.startSession('app2', 'Screen2');
      ctx.endSession('app2');

      const app1Sessions = ctx.listSessions('app1');
      expect(app1Sessions).toHaveLength(1);
      expect(app1Sessions[0].appId).toBe('app1');
    });
  });

  describe('persistence', () => {
    it('should persist sessions to disk', () => {
      const sessionId = ctx.startSession('test-app', 'TargetScreen');
      ctx.recordStep('test-app', { action: 'drive', keys: ['Down'], success: true });
      ctx.endSession('test-app');

      // Check file exists
      const filePath = path.join(testDir, `${sessionId}.json`);
      expect(fs.existsSync(filePath)).toBe(true);

      // Load new instance and verify session is loaded
      const ctx2 = new NavigationContext(testDir);
      const session = ctx2.getSession(sessionId);
      expect(session).toBeDefined();
      expect(session?.appId).toBe('test-app');
      expect(session?.steps).toHaveLength(1);
    });
  });

  describe('deleteSession', () => {
    it('should delete session from memory and disk', () => {
      const sessionId = ctx.startSession('test-app', 'TargetScreen');
      ctx.endSession('test-app');

      const filePath = path.join(testDir, `${sessionId}.json`);
      expect(fs.existsSync(filePath)).toBe(true);

      const deleted = ctx.deleteSession(sessionId);
      expect(deleted).toBe(true);
      expect(ctx.getSession(sessionId)).toBeUndefined();
      expect(fs.existsSync(filePath)).toBe(false);
    });

    it('should return false for non-existent session', () => {
      const deleted = ctx.deleteSession('non-existent');
      expect(deleted).toBe(false);
    });
  });

  describe('findSessionsForTarget', () => {
    it('should find successful sessions for target', () => {
      ctx.startSession('test-app', 'TargetScreen');
      ctx.recordStep('test-app', { action: 'drive', keys: ['Select'], afterScreen: 'TargetScreen', success: true });
      ctx.endSession('test-app');

      ctx.startSession('test-app', 'OtherScreen');
      ctx.recordStep('test-app', { action: 'drive', keys: ['Select'], afterScreen: 'OtherScreen', success: true });
      ctx.endSession('test-app');

      const sessions = ctx.findSessionsForTarget('TargetScreen');
      expect(sessions).toHaveLength(1);
      expect(sessions[0].targetScreen).toBe('TargetScreen');
    });

    it('should use flexible matching', () => {
      ctx.startSession('test-app', 'AgenticDebuggingCVScreen');
      ctx.recordStep('test-app', { action: 'drive', keys: ['Select'], afterScreen: 'AgenticDebuggingCVScreen', success: true });
      ctx.endSession('test-app');

      // Partial match should work
      const sessions = ctx.findSessionsForTarget('AgenticDebugging');
      expect(sessions).toHaveLength(1);
    });
  });
});
