/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

/**
 * Tests for the RASP-owned input capture logic.
 *
 * The interactive capture command talks to stdin/WebSockets, so these tests
 * cover the RASP capture structures and artifact cleanup building blocks.
 */

vi.mock('./client.js', () => {
  const listeners = new Map<string, ((...args: any[]) => void)[]>();
  return {
    HosannaDebuggerClient: vi.fn().mockImplementation(() => ({
      getFirstConnectedApp: vi.fn().mockResolvedValue({ appId: 'test-app', appType: 'web', connected: true }),
      getAppStatus: vi.fn().mockResolvedValue({ appId: 'test-app', appType: 'web', connected: true }),
      executeCommand: vi.fn().mockResolvedValue({
        message: JSON.stringify({ id: 'testView', _hid: 'hid_1', name: 'TestView' }),
      }),
      sendKeypress: vi.fn().mockResolvedValue(undefined),
      on: vi.fn().mockImplementation(function (this: any, event: string, listener: (...args: any[]) => void) {
        if (!listeners.has(event)) listeners.set(event, []);
        listeners.get(event)!.push(listener);
        return this;
      }),
      off: vi.fn().mockImplementation(function (this: any, event: string, listener: (...args: any[]) => void) {
        const arr = listeners.get(event);
        if (arr) {
          const idx = arr.indexOf(listener);
          if (idx >= 0) arr.splice(idx, 1);
        }
        return this;
      }),
      close: vi.fn(),
      __listeners: listeners,
    })),
  };
});

vi.mock('./roku-device-client.js', () => ({
  RokuDeviceClient: vi.fn().mockImplementation(() => ({
    configure: vi.fn(),
    isConfigured: vi.fn().mockReturnValue(false),
    takeScreenshot: vi.fn().mockResolvedValue(null),
  })),
}));

// Import the types we need for the capture structure
import type { RaspInputCapture, RaspCapturedStep, RaspFocusSnapshot } from './rasp-input-capture.js';
import { checkRemoteDebugScreenRecordingBuildFlag, cleanupRaspCaptureArtifacts } from './rasp-capture.js';

describe('RASP input capture structure', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = path.join(os.tmpdir(), `recorder-test-${Date.now()}`);
    fs.mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('should create a valid RaspInputCapture structure', () => {
    const capture: RaspInputCapture = {
      id: 'test-capture-123',
      name: 'Test Capture',
      description: 'A test description',
      capturedAt: Date.now(),
      appId: 'test-app',
      initialState: {
        focusedView: 'homeButton',
        focusSnapshot: { _hid: 'hid_1', id: 'homeButton', name: 'Button' },
      },
      steps: [],
      endedAt: undefined,
    };

    expect(capture.id).toBe('test-capture-123');
    expect(capture.name).toBe('Test Capture');
    expect(capture.appId).toBe('test-app');
    expect(capture.steps).toHaveLength(0);
  });

  it('should create a valid RaspCapturedStep from key event data', () => {
    const beforeSnapshot: RaspFocusSnapshot = { _hid: 'hid_1', id: 'homeBtn', name: 'Button' };
    const afterSnapshot: RaspFocusSnapshot = { _hid: 'hid_2', id: 'moviesBtn', name: 'Button' };
    const now = Date.now();

    const step: RaspCapturedStep = {
      index: 0,
      timestamp: now,
      action: { type: 'key', key: 'Right' },
      beforeState: {
        focusedView: 'homeBtn',
        focusSnapshot: beforeSnapshot,
        timestamp: now,
      },
      afterState: {
        focusedView: 'moviesBtn',
        focusSnapshot: afterSnapshot,
        timestamp: now + 150,
      },
      durationMs: 150,
    };

    expect(step.action.type).toBe('key');
    expect(step.action.key).toBe('Right');
    expect(step.beforeState.focusSnapshot?.id).toBe('homeBtn');
    expect(step.afterState.focusSnapshot?.id).toBe('moviesBtn');
  });

  it('should serialize and deserialize capture to JSON', () => {
    const capture: RaspInputCapture = {
      id: 'test-rec-456',
      name: 'Serialization Test',
      capturedAt: Date.now(),
      appId: 'test-app',
      initialState: {
        focusedView: 'startView',
        focusSnapshot: { _hid: 'h1', id: 'startView', name: 'StartView' },
      },
      steps: [
        {
          index: 0,
          timestamp: Date.now(),
          action: { type: 'key', key: 'Down' },
          beforeState: {
            focusedView: 'startView',
            focusSnapshot: { _hid: 'h1', id: 'startView', name: 'StartView' },
            timestamp: Date.now(),
          },
          afterState: {
            focusedView: 'nextView',
            focusSnapshot: { _hid: 'h2', id: 'nextView', name: 'NextView' },
            timestamp: Date.now() + 100,
          },
          durationMs: 100,
        },
      ],
      endedAt: Date.now() + 5000,
    };

    const filePath = path.join(testDir, `${capture.id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(capture, null, 2), 'utf-8');

    const loaded = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as RaspInputCapture;
    expect(loaded.id).toBe(capture.id);
    expect(loaded.name).toBe(capture.name);
    expect(loaded.steps).toHaveLength(1);
    expect(loaded.steps[0].action.key).toBe('Down');
    expect(loaded.steps[0].afterState.focusSnapshot?.id).toBe('nextView');
  });

  it('should attach screenshot path to step', () => {
    const step: RaspCapturedStep = {
      index: 0,
      timestamp: Date.now(),
      action: { type: 'key', key: 'Select' },
      beforeState: {
        focusedView: 'btn',
        focusSnapshot: { _hid: 'h1', id: 'btn', name: 'Btn' },
        timestamp: Date.now(),
      },
      afterState: {
        focusedView: 'detailsView',
        focusSnapshot: { _hid: 'h2', id: 'detailsView', name: 'DetailsView' },
        timestamp: Date.now() + 200,
      },
      durationMs: 200,
      screenshotPath: 'test-rec/step_0_after.png',
    };

    expect(step.screenshotPath).toBe('test-rec/step_0_after.png');
  });

  it('should handle steps with empty focus snapshots (Roku edge case)', () => {
    const step: RaspCapturedStep = {
      index: 0,
      timestamp: Date.now(),
      action: { type: 'key', key: 'Left' },
      beforeState: {
        focusedView: null,
        focusSnapshot: { _hid: null, id: null, name: null },
        timestamp: Date.now(),
      },
      afterState: {
        focusedView: null,
        focusSnapshot: { _hid: null, id: null, name: null },
        timestamp: Date.now() + 100,
      },
      durationMs: 100,
    };

    expect(step.beforeState.focusSnapshot?.id).toBeNull();
    expect(step.afterState.focusSnapshot?.id).toBeNull();
    expect(step.beforeState.focusedView).toBeNull();
  });
});

describe('RASP input capture slugify', () => {
  it('should convert name to URL-safe slug', () => {
    // Inline the slugify logic to test it
    function slugify(text: string): string {
      return text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
    }

    expect(slugify('Home screen navigation')).toBe('home-screen-navigation');
    expect(slugify('Test 123!')).toBe('test-123');
    expect(slugify('  Spaces  Around  ')).toBe('spaces-around');
    expect(slugify('UPPERCASE')).toBe('uppercase');
    expect(slugify('special@#$chars')).toBe('special-chars');
  });
});

describe('RASP input capture cleanup', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = path.join(os.tmpdir(), `recorder-cleanup-${Date.now()}`);
    fs.mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('deletes the saved capture JSON and screenshot artifact directory', () => {
    const captureId = 'login_123';
    const jsonPath = path.join(testDir, `${captureId}.json`);
    const artifactDir = path.join(testDir, captureId);
    fs.writeFileSync(jsonPath, '{}', 'utf-8');
    fs.mkdirSync(artifactDir, { recursive: true });
    fs.writeFileSync(path.join(artifactDir, 'step_0_after.png'), 'png', 'utf-8');

    const result = cleanupRaspCaptureArtifacts(testDir, captureId);

    expect(result).toEqual({ jsonDeleted: true, artifactDirDeleted: true });
    expect(fs.existsSync(jsonPath)).toBe(false);
    expect(fs.existsSync(artifactDir)).toBe(false);
  });

  it('treats missing capture artifacts as already clean', () => {
    const result = cleanupRaspCaptureArtifacts(testDir, 'missing_123');

    expect(result).toEqual({ jsonDeleted: false, artifactDirDeleted: false });
  });

  it('rejects unsafe capture ids', () => {
    expect(() => cleanupRaspCaptureArtifacts(testDir, '../outside')).toThrow('Unsafe capture id');
  });
});

describe('RASP input capture screen-recording flag detection', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = path.join(os.tmpdir(), `recorder-flag-test-${Date.now()}`);
    fs.mkdirSync(path.join(testDir, 'platforms'), { recursive: true });
  });

  afterEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('detects enabled Roku screen capture build flag', () => {
    const configPath = path.join(testDir, 'platforms', 'hsconfig-roku.dev.json');
    fs.writeFileSync(
      configPath,
      JSON.stringify({ buildFlags: { REMOTE_DEBUG_SCREEN_RECORDING: true } }),
      'utf-8',
    );

    const result = checkRemoteDebugScreenRecordingBuildFlag(testDir);

    expect(result.status).toBe('enabled');
    expect(result).toMatchObject({ source: configPath });
  });

  it('warns when Roku screen capture build flag is false', () => {
    const configPath = path.join(testDir, 'platforms', 'hsconfig-roku.dev.json');
    fs.writeFileSync(
      configPath,
      JSON.stringify({ buildFlags: { REMOTE_DEBUG_SCREEN_RECORDING: false } }),
      'utf-8',
    );

    const result = checkRemoteDebugScreenRecordingBuildFlag(testDir);

    expect(result.status).toBe('disabled');
    expect(result).toMatchObject({
      source: configPath,
      reason: 'REMOTE_DEBUG_SCREEN_RECORDING is false.',
    });
  });

  it('warns when Roku screen capture build flag is missing', () => {
    const configPath = path.join(testDir, 'platforms', 'hsconfig-roku.dev.json');
    fs.writeFileSync(configPath, JSON.stringify({ buildFlags: { ROKU: true } }), 'utf-8');

    const result = checkRemoteDebugScreenRecordingBuildFlag(testDir);

    expect(result.status).toBe('disabled');
    expect(result).toMatchObject({
      source: configPath,
      reason: 'REMOTE_DEBUG_SCREEN_RECORDING is missing from buildFlags.',
    });
  });
});

describe('RASP input capture with multiple steps', () => {
  it('should build a multi-step capture incrementally', () => {
    const capture: RaspInputCapture = {
      id: 'multi-step-test',
      name: 'Multi Step',
      capturedAt: Date.now(),
      appId: 'test-app',
      initialState: {
        focusedView: 'home',
        focusSnapshot: { _hid: 'h0', id: 'home', name: 'HomeScreen' },
      },
      steps: [],
    };

    const keys = ['Right', 'Right', 'Select', 'Down', 'Back'];
    const views = ['movies', 'comedy', 'detailScreen', 'playBtn', 'comedy'];
    let lastSnapshot: RaspFocusSnapshot = capture.initialState.focusSnapshot!;

    for (let i = 0; i < keys.length; i++) {
      const before = { ...lastSnapshot };
      const after: RaspFocusSnapshot = { _hid: `h${i + 1}`, id: views[i], name: `View_${i}` };

      capture.steps.push({
        index: i,
        timestamp: Date.now() + i * 500,
        action: { type: 'key', key: keys[i] },
        beforeState: {
          focusedView: before.id,
          focusSnapshot: before,
          timestamp: Date.now() + i * 500,
        },
        afterState: {
          focusedView: after.id,
          focusSnapshot: after,
          timestamp: Date.now() + i * 500 + 150,
        },
        durationMs: 150,
      });

      lastSnapshot = after;
    }

    expect(capture.steps).toHaveLength(5);
    expect(capture.steps[0].action.key).toBe('Right');
    expect(capture.steps[2].action.key).toBe('Select');
    expect(capture.steps[4].action.key).toBe('Back');
    expect(capture.steps[4].afterState.focusSnapshot?.id).toBe('comedy');
  });
});
