/**
 * Interactive input capture for Roku RASP certification scripts.
 *
 * Connects to the debug proxy, listens for NotifyKeyEvent from the app,
 * and captures each key press with focus snapshots into a RASP-owned artifact.
 *
 * Usage:  hst rasp:capture login
 * Flow:   The user navigates the app normally (web or Roku remote).
 *         Each key press fires NotifyKeyEvent → this utility captures focus before/after.
 *         When the user presses Ctrl+C (or 'q' in the terminal) the capture is saved.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as readline from 'node:readline';
import { HosannaDebuggerClient, type KeyEventNotification } from './client.js';
import { RokuDeviceClient } from './roku-device-client.js';
import { RemoteDebugCommand } from './types.js';
import {
  type RaspInputCapture,
  type RaspCapturedStep,
  type RaspFocusSnapshot,
  captureRaspScreenshot,
  getRaspCapturesDir,
} from './rasp-input-capture.js';

/** Prefer NotifyKeyEvent payload — it is the true focused view at key press (before focus moves). */
function focusSnapshotFromKeyEvent(event: KeyEventNotification, fallback: RaspFocusSnapshot): RaspFocusSnapshot {
  const id = event.id && event.id !== '' ? event.id : (fallback.id ?? null);
  const _hid = event._hid && event._hid !== '' ? event._hid : (fallback._hid ?? null);
  const name = event.name && event.name !== '' ? event.name : (fallback.name ?? null);
  return { _hid, id, name };
}

/**
 * Pattern matching view class names / ids that indicate a native keyboard / text-input
 * dialog is active. Used to detect Roku native keyboard sessions where key events are
 * not forwarded through the Hosanna FocusManager (so no NotifyKeyEvent fires during typing).
 */
const TEXT_INPUT_NAME_PATTERN = /TextInput|TextEditBox|NativeVoice/i;

function isTextInputSnapshot(snap: RaspFocusSnapshot | null | undefined): boolean {
  if (!snap) return false;
  return (!!snap.id && TEXT_INPUT_NAME_PATTERN.test(snap.id)) ||
    (!!snap.name && TEXT_INPUT_NAME_PATTERN.test(snap.name));
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RaspCaptureOptions {
  name: string;
  description?: string;
  appId?: string;
  managementPort?: number;
  managementHost?: string;
  extensionPort?: number;
  rokuIp?: string;
  rokuPassword?: string;
  screenshotOnSelect?: boolean;
  verbose?: boolean;
  /** Called after the capture is saved, before process.exit. Awaited so callers can export, etc. */
  onSaved?: (captureId: string, capture: RaspInputCapture) => Promise<void>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseResponseMessage<T>(response: unknown): T | null {
  if (response == null) return null;
  const msg = (response as { message?: string })?.message;
  if (msg && typeof msg === 'string') {
    try {
      return JSON.parse(msg) as T;
    } catch {
      return null;
    }
  }
  if (response && typeof response === 'object') {
    return response as T;
  }
  return null;
}

/**
 * Hosanna view class names that expose `inputType` and/or `secureMode` on the view
 * object — read by `getFocusSnapshot` to classify credential fields without heuristics.
 */
const TEXT_INPUT_VIEW_CLASSES = new Set([
  'TextInputView',
  'NativeVoiceTextEditBoxView',
  'TextEditBoxView',
]);

async function getFocusSnapshot(
  client: HosannaDebuggerClient,
  appId: string,
): Promise<RaspFocusSnapshot> {
  try {
    const raw = await client.executeCommand(appId, RemoteDebugCommand.GetFocusedView, undefined, 5000);
    const parsed = parseResponseMessage<{ _hid?: string; id?: string; name?: string }>(raw);
    const snap: RaspFocusSnapshot = {
      _hid: parsed?._hid ?? null,
      id: parsed?.id ?? null,
      name: parsed?.name ?? null,
    };
    // Best-effort enrichment for text-input classes: pull `inputType` / `secureMode`
    // off the view so the exporter can deterministically classify email vs password
    // fields. Failure here is non-fatal — the basic snapshot still flows through.
    if (snap._hid && snap.name && TEXT_INPUT_VIEW_CLASSES.has(snap.name)) {
      try {
        const viewRaw = await client.executeCommand(
          appId,
          RemoteDebugCommand.GetHsViewByHid,
          { _hid: snap._hid, path: '' },
          2000,
        );
        const viewData = parseResponseMessage<{ data?: Record<string, unknown> } & Record<string, unknown>>(viewRaw);
        const obj = (viewData?.data as Record<string, unknown> | undefined) ?? (viewData ?? {});
        const inputType = obj?.inputType;
        if (typeof inputType === 'string' && (inputType === 'Text' || inputType === 'Password' || inputType === 'Number' || inputType === 'Email')) {
          snap.inputType = inputType;
        }
        if (typeof obj?.secureMode === 'boolean') {
          snap.secureMode = obj.secureMode;
        }
      } catch {
        /* best-effort: ignore enrichment failures */
      }
    }
    return snap;
  } catch {
    return { _hid: null, id: null, name: null };
  }
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export interface RaspCaptureCleanupResult {
  jsonDeleted: boolean;
  artifactDirDeleted: boolean;
}

export function cleanupRaspCaptureArtifacts(capturesDir: string, captureId: string): RaspCaptureCleanupResult {
  if (!/^[a-zA-Z0-9_-]+$/.test(captureId)) {
    throw new Error(`Unsafe capture id: ${captureId}`);
  }

  const jsonPath = path.join(capturesDir, `${captureId}.json`);
  const artifactDir = path.join(capturesDir, captureId);
  const result: RaspCaptureCleanupResult = {
    jsonDeleted: false,
    artifactDirDeleted: false,
  };

  if (fs.existsSync(jsonPath)) {
    fs.unlinkSync(jsonPath);
    result.jsonDeleted = true;
  }

  if (fs.existsSync(artifactDir)) {
    fs.rmSync(artifactDir, { recursive: true, force: true });
    result.artifactDirDeleted = true;
  }

  return result;
}

export type RemoteDebugScreenRecordingFlagCheck =
  | { status: 'enabled'; source: string }
  | { status: 'disabled'; source: string; reason: string }
  | { status: 'unknown'; reason: string };

const REMOTE_DEBUG_SCREEN_RECORDING_FLAG = 'REMOTE_DEBUG_SCREEN_RECORDING';

function readBuildFlagFromJson(filePath: string): boolean | undefined {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as {
      buildFlags?: Record<string, unknown>;
    };
    const value = parsed.buildFlags?.[REMOTE_DEBUG_SCREEN_RECORDING_FLAG];
    return typeof value === 'boolean' ? value : undefined;
  } catch {
    return undefined;
  }
}

function getRokuHsconfigCandidates(cwd: string): string[] {
  const platformsDir = path.join(cwd, 'platforms');
  const candidates = [
    path.join(platformsDir, 'hsconfig-roku.dev.json'),
    path.join(platformsDir, 'hsconfig-roku.json'),
    path.join(cwd, 'hsconfig-roku.dev.json'),
    path.join(cwd, 'hsconfig-roku.json'),
  ];

  try {
    if (fs.existsSync(platformsDir)) {
      for (const file of fs.readdirSync(platformsDir)) {
        if (/^hsconfig-roku.*\.json$/.test(file)) {
          candidates.push(path.join(platformsDir, file));
        }
      }
    }
  } catch {
    /* best-effort */
  }

  return [...new Set(candidates)].filter(filePath => fs.existsSync(filePath));
}

export function checkRemoteDebugScreenRecordingBuildFlag(
  cwd = process.cwd(),
): RemoteDebugScreenRecordingFlagCheck {
  const candidates = getRokuHsconfigCandidates(cwd);
  if (candidates.length === 0) {
    return {
      status: 'unknown',
      reason: 'No Roku hsconfig file found under platforms/.',
    };
  }

  for (const filePath of candidates) {
    if (readBuildFlagFromJson(filePath) === true) {
      return { status: 'enabled', source: filePath };
    }
  }

  for (const filePath of candidates) {
    const value = readBuildFlagFromJson(filePath);
    if (value === false) {
      return {
        status: 'disabled',
        source: filePath,
        reason: `${REMOTE_DEBUG_SCREEN_RECORDING_FLAG} is false.`,
      };
    }
  }

  return {
    status: 'disabled',
    source: candidates[0],
    reason: `${REMOTE_DEBUG_SCREEN_RECORDING_FLAG} is missing from buildFlags.`,
  };
}

function warnAboutScreenRecordingBuildFlag(check: RemoteDebugScreenRecordingFlagCheck): void {
  if (check.status === 'enabled') return;

  const source = check.status === 'disabled'
    ? ` in ${path.relative(process.cwd(), check.source)}`
    : '';
  console.warn(
    `⚠  ${REMOTE_DEBUG_SCREEN_RECORDING_FLAG} is not enabled${source}. ` +
    'Interactive RASP capture can connect to the debugger, but key presses will not be captured.'
  );
  console.warn(
    `   Set buildFlags.${REMOTE_DEBUG_SCREEN_RECORDING_FLAG}=true, rebuild/redeploy the app, then rerun the recorder.`
  );
  console.warn(`   ${check.reason}`);
}

/**
 * Serialize async work: EventEmitter does not await async listeners, so overlapping key events
 * would corrupt shared recorder state across await points without a queue.
 */
class AsyncQueue {
  private chain: Promise<void> = Promise.resolve();

  enqueue(fn: () => Promise<void>): void {
    this.chain = this.chain
      .then(() => fn())
      .catch((err: unknown) => {
        console.error('[rasp-capture] key event handler error:', err);
      });
  }
}

// ---------------------------------------------------------------------------
// Main recorder
// ---------------------------------------------------------------------------

export async function runRaspCapture(options: RaspCaptureOptions): Promise<void> {
  const {
    name,
    description,
    managementPort = 59150,
    managementHost = 'localhost',
    extensionPort = 59153,
    screenshotOnSelect = true,
    verbose = false,
  } = options;

  const client = new HosannaDebuggerClient(managementPort, managementHost, extensionPort);
  const deviceClient = new RokuDeviceClient();
  if (options.rokuIp) {
    deviceClient.configure(options.rokuIp, options.rokuPassword ?? 'rokudev');
  }

  // Resolve appId
  let appId = options.appId;
  if (!appId) {
    const app = await client.getFirstConnectedApp();
    if (!app) {
      console.error('No connected apps found. Make sure the app and debug proxy are running.');
      process.exit(1);
    }
    appId = app.appId;
    console.log(`Using app: ${appId} (${app.appType})`);
  }

  const captureId = `${slugify(name)}_${Date.now()}`;
  const CAPTURES_DIR = getRaspCapturesDir();
  if (!fs.existsSync(CAPTURES_DIR)) {
    fs.mkdirSync(CAPTURES_DIR, { recursive: true });
  }

  // Capture initial state
  const initialSnapshot = await getFocusSnapshot(client, appId);
  console.log(`Initial focus: ${initialSnapshot.id || initialSnapshot.name || '(none)'}`);

  const screenRecordingFlagCheck = checkRemoteDebugScreenRecordingBuildFlag(process.cwd());
  warnAboutScreenRecordingBuildFlag(screenRecordingFlagCheck);

  const capture: RaspInputCapture = {
    id: captureId,
    name,
    description,
    capturedAt: Date.now(),
    appId,
    initialState: {
      focusedView: initialSnapshot.id ?? initialSnapshot.name ?? null,
      focusSnapshot: initialSnapshot,
    },
    steps: [],
  };

  let stepIndex = 0;
  let lastFocusSnapshot: RaspFocusSnapshot = { ...initialSnapshot };
  let saving = false;
  let observedKeyEvents = 0;
  let noKeyEventWarningTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * _hid of the active native text-input view (NativeVoiceTextEditBoxView, etc.).
   * Set when `afterSnapshot` lands on a text-input view; read & cleared on the next
   * key event whose `beforeSnapshot` is no longer a text-input (i.e. keyboard closed).
   */
  let pendingTextInputHid: string | null = null;

  const keyEventQueue = new AsyncQueue();

  // Subscribe to key events from the app (async body runs serialized — see AsyncQueue)
  const onKeyEvent = (event: KeyEventNotification): void => {
    if (saving) return;
    observedKeyEvents++;
    if (noKeyEventWarningTimer) {
      clearTimeout(noKeyEventWarningTimer);
      noKeyEventWarningTimer = null;
    }
    const beforeLabel = event.id || event.name || lastFocusSnapshot.id || lastFocusSnapshot.name || '?';
    process.stdout.write(`  ⌨  ${event.key.padEnd(10)} (focus: ${beforeLabel}) ...`);
    keyEventQueue.enqueue(async () => {
      // Compute before-focus from the NotifyKeyEvent payload — authoritative at key-press time.
      const beforeSnapshot: RaspFocusSnapshot = focusSnapshotFromKeyEvent(event, lastFocusSnapshot);
      const beforeTimestamp = Date.now();

      // Native keyboard session end detection (Roku only): while the native keyboard dialog is
      // open, no NotifyKeyEvent fires. When it closes, the next real key event arrives and
      // `beforeSnapshot` is back on a non-text-input view. At that moment we can read the
      // final text from the view and insert a synthetic `text:` step.
      if (pendingTextInputHid && !isTextInputSnapshot(beforeSnapshot)) {
        const hid = pendingTextInputHid;
        pendingTextInputHid = null;
        try {
          const viewRaw = await client.executeCommand(appId, RemoteDebugCommand.GetHsViewByHid, { _hid: hid, path: '' }, 5000);
          const viewData = parseResponseMessage<Record<string, unknown>>(viewRaw);
          const obj: Record<string, unknown> =
            ((viewData as Record<string, unknown>)?.data as Record<string, unknown>) ?? (viewData as Record<string, unknown> | null) ?? {};
          const textValue = typeof obj.text === 'string' ? obj.text : '';
          if (textValue) {
            const ts = Date.now();
            const textStep: RaspCapturedStep = {
              index: stepIndex++,
              timestamp: ts,
              action: { type: 'text', text: textValue },
              beforeState: {
                focusedView: lastFocusSnapshot.id ?? lastFocusSnapshot.name ?? null,
                focusSnapshot: { ...lastFocusSnapshot },
                timestamp: ts,
              },
              afterState: {
                focusedView: lastFocusSnapshot.id ?? lastFocusSnapshot.name ?? null,
                focusSnapshot: { ...lastFocusSnapshot },
                timestamp: ts,
              },
              durationMs: 0,
            };
            capture.steps.push(textStep);
            // Clear the current line (overwriting the immediate key-press indicator) and
            // print the text step so it doesn't visually collide with the next step's line.
            process.stdout.write(`\r\x1b[2K  [${textStep.index}] text       → "${textValue}"\n`);
          }
        } catch {
          if (verbose) console.warn('[rasp-capture] Failed to read text from text input view');
        }
      }

      // Chain truth: after step N must equal focus at start of step N+1 (NotifyKeyEvent). Delayed
      // GetFocusedView can capture a transient; the next key's beforeSnapshot is authoritative.
      // (Applies to the text step if one was just inserted, or to the previous key step.)
      if (capture.steps.length > 0) {
        const prev = capture.steps[capture.steps.length - 1];
        prev.afterState = {
          focusedView: beforeSnapshot.id ?? beforeSnapshot.name ?? null,
          focusSnapshot: { ...beforeSnapshot },
          timestamp: prev.afterState.timestamp,
        };
      }

      // Small delay so after-state reflects post-navigation focus
      await new Promise(resolve => setTimeout(resolve, 150));

      const afterSnapshot = await getFocusSnapshot(client, appId);
      const afterTimestamp = Date.now();

      const step: RaspCapturedStep = {
        index: stepIndex++,
        timestamp: beforeTimestamp,
        action: {
          type: 'key',
          key: event.key,
        },
        beforeState: {
          focusedView: beforeSnapshot.id ?? beforeSnapshot.name ?? null,
          focusSnapshot: beforeSnapshot,
          timestamp: beforeTimestamp,
        },
        afterState: {
          focusedView: afterSnapshot.id ?? afterSnapshot.name ?? null,
          focusSnapshot: afterSnapshot,
          timestamp: afterTimestamp,
        },
        durationMs: afterTimestamp - beforeTimestamp,
      };

      // Auto-screenshot on Select press
      if (screenshotOnSelect && event.key === 'Select') {
        await new Promise(resolve => setTimeout(resolve, 300));
        const screenshotDir = path.join(CAPTURES_DIR, captureId);
        const screenshotPath = path.join(screenshotDir, `step_${step.index}_after.png`);
        const saved = await captureRaspScreenshot(client, deviceClient, appId, screenshotPath);
        if (saved) {
          step.screenshotPath = `${captureId}/step_${step.index}_after.png`;
          if (verbose) console.log(`  📸 Screenshot saved`);
        }
      }

      capture.steps.push(step);
      lastFocusSnapshot = afterSnapshot;

      const focusLabel = afterSnapshot.id || afterSnapshot.name || '(unknown)';
      // \r\x1b[2K: go to start of line and erase it — this overwrites the "⌨ key (focus) ..."
      // immediate indicator that was printed at key-event arrival time, replacing it with the
      // completed step summary. Without the erase, shorter final strings leave trailing chars.
      process.stdout.write(`\r\x1b[2K  [${step.index}] ${event.key.padEnd(10)} → ${focusLabel}${step.screenshotPath ? '  📸' : ''}\n`);

      // Native keyboard session tracking — END path.
      // Two sub-cases after focus resolves:
      //   A) afterSnapshot IS still a text-input view → session ongoing, update tracking.
      //   B) afterSnapshot is NOT a text-input AND pendingTextInputHid is set → focus just
      //      LEFT the text input (common: keyboard dismissed, focus returned to the
      //      NativeVoiceTextEditBoxView, then the user pressed Down/Back to leave it).
      //      Read the entered text and append a text step AFTER the current key step.
      if (isTextInputSnapshot(afterSnapshot) && afterSnapshot._hid) {
        pendingTextInputHid = afterSnapshot._hid;
      } else if (pendingTextInputHid) {
        // Focus exited text input via this key — read the committed text now.
        const hid = pendingTextInputHid;
        pendingTextInputHid = null;
        try {
          const viewRaw = await client.executeCommand(appId, RemoteDebugCommand.GetHsViewByHid, { _hid: hid, path: '' }, 5000);
          const viewData = parseResponseMessage<Record<string, unknown>>(viewRaw);
          const obj: Record<string, unknown> =
            ((viewData as Record<string, unknown>)?.data as Record<string, unknown>) ?? (viewData as Record<string, unknown> | null) ?? {};
          const textValue = typeof obj.text === 'string' ? obj.text : '';
          if (textValue) {
            const ts = Date.now();
            const textStep: RaspCapturedStep = {
              index: stepIndex++,
              timestamp: ts,
              action: { type: 'text', text: textValue },
              beforeState: {
                focusedView: beforeSnapshot.id ?? beforeSnapshot.name ?? null,
                focusSnapshot: { ...beforeSnapshot },
                timestamp: ts,
              },
              afterState: {
                focusedView: afterSnapshot.id ?? afterSnapshot.name ?? null,
                focusSnapshot: { ...afterSnapshot },
                timestamp: ts,
              },
              durationMs: 0,
            };
            capture.steps.push(textStep);
            process.stdout.write(`  [${textStep.index}] text       → "${textValue}"\n`);
          } else {
            if (verbose) console.warn('[rasp-capture] Text input read returned empty — keyboard may have been cancelled');
          }
        } catch {
          if (verbose) console.warn('[rasp-capture] Failed to read text from text input view (exit path)');
        }
      }
      // else: focus is on a non-text-input view and pendingTextInputHid is already null — no-op.
    });
  };

  client.on('keyEvent', onKeyEvent);

  // Ensure the extension WebSocket is connected so we receive events.
  // Without this, focus snapshots are empty and key events may not arrive.
  try {
    await client.executeCommand(appId, RemoteDebugCommand.GetFocusedView, undefined, 5000);
  } catch {
    console.error('');
    console.error('❌ Cannot reach the Hosanna debugger extension for this app.');
    console.error('   The app is registered with the proxy but the WebSocket command channel timed out.');
    console.error('');
    console.error('   Make sure:');
    console.error('     1. The Hosanna browser extension (or VS Code extension) is open and connected');
    console.error('     2. remoteDebug.isEnabled is true in your app debug flags');
    console.error('     3. The app is actively running in the browser/device (not paused or crashed)');
    console.error('     4. hst debugger:start is running on the same ports (default: management 59150, extension 59153)');
    console.error('');
    process.exit(1);
  }

  // Enable key event push notifications. The app gates NotifyKeyEvent behind this flag
  // (defaults to disabled to avoid overhead in non-capture sessions).
  try {
    const response = await client.executeCommand(appId, RemoteDebugCommand.SetKeyEventNotifications, { enabled: true }, 5000);
    const ack = parseResponseMessage<{ success?: boolean; enabled?: boolean; error?: string }>(response);
    if (ack?.success === false || ack?.enabled === false || ack?.error) {
      console.warn('');
      console.warn('⚠  The app did not confirm key-event capture was enabled.');
      console.warn(`   ${ack.error ?? 'SetKeyEventNotifications returned an unexpected response.'}`);
      console.warn(
        `   Rebuild/redeploy with buildFlags.${REMOTE_DEBUG_SCREEN_RECORDING_FLAG}=true if steps do not print.`
      );
    }
  } catch (err) {
    // Non-fatal — older framework versions may not support this command. Key events might
    // still arrive if the app unconditionally forwards them (e.g. hosanna-ui <1.16).
    console.warn('');
    console.warn('⚠  Could not enable key-event capture in the app.');
    console.warn(`   ${err instanceof Error ? err.message : String(err)}`);
    console.warn(
      `   If no [0], [1], ... steps print below, rebuild/redeploy with buildFlags.${REMOTE_DEBUG_SCREEN_RECORDING_FLAG}=true.`
    );
  }

  console.log('');
  console.log('🎙  Capture started. Navigate the app using the remote or browser.');
  console.log('    Each key press will be captured automatically.');
  console.log('    Waiting for key events; captured keys will print as [0], [1], ...');
  console.log('    Press "s" to take a screenshot of the current screen.');
  console.log('    Press "q" or Ctrl+C to stop capture and save.');
  console.log('');

  noKeyEventWarningTimer = setTimeout(() => {
    if (saving || observedKeyEvents > 0) return;
    console.warn('⚠  No key events received yet.');
    console.warn(
      '   If you already pressed Roku/browser remote keys, the app is not sending NotifyKeyEvent to the recorder.'
    );
    console.warn(
      `   Check that the running app package was rebuilt with buildFlags.${REMOTE_DEBUG_SCREEN_RECORDING_FLAG}=true.`
    );
  }, 8000);

  // Terminal key listener for "q" (stop) and "s" (screenshot)
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
  }
  readline.emitKeypressEvents(process.stdin, rl);

  const handleKeypress = async (_str: string, key: readline.Key): Promise<void> => {
    if (key.name === 'q' || (key.ctrl && key.name === 'c')) {
      await saveAndExit();
    } else if (key.name === 's') {
      const screenshotDir = path.join(CAPTURES_DIR, captureId);
      const manualIdx = stepIndex;
      const screenshotPath = path.join(screenshotDir, `manual_screenshot_${manualIdx}.png`);
      const saved = await captureRaspScreenshot(client, deviceClient, appId, screenshotPath);
      if (saved) {
        // Attach to the last step if any, or create a standalone step
        if (capture.steps.length > 0) {
          const lastStep = capture.steps[capture.steps.length - 1];
          lastStep.screenshotPath = `${captureId}/manual_screenshot_${manualIdx}.png`;
          console.log(`  📸 Screenshot attached to step ${lastStep.index}`);
        } else {
          console.log(`  📸 Screenshot saved: ${path.relative(CAPTURES_DIR, saved)}`);
        }
      } else {
        console.log('  ⚠  Screenshot capture failed');
      }
    }
  };

  process.stdin.on('keypress', handleKeypress);

  async function saveAndExit(): Promise<void> {
    if (saving) return;
    saving = true;

    console.log('');
    console.log('Stopping capture...');

    if (noKeyEventWarningTimer) {
      clearTimeout(noKeyEventWarningTimer);
      noKeyEventWarningTimer = null;
    }
    client.off('keyEvent', onKeyEvent);
    process.stdin.removeListener('keypress', handleKeypress);

    // Disable key event notifications now that capture is done.
    try {
      await client.executeCommand(appId, RemoteDebugCommand.SetKeyEventNotifications, { enabled: false }, 2000);
    } catch { /* best-effort */ }

    capture.endedAt = Date.now();

    const filePath = path.join(CAPTURES_DIR, `${captureId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(capture, null, 2), 'utf-8');

    console.log(`✅ Capture saved: ${filePath}`);
    console.log(`   ID: ${captureId}`);
    console.log(`   Steps: ${capture.steps.length}`);
    console.log(`   Duration: ${((capture.endedAt - capture.capturedAt) / 1000).toFixed(1)}s`);
    if (capture.steps.length === 0) {
      console.warn('');
      console.warn('⚠  No key steps were captured.');
      console.warn(
        '   The debugger connection is up, but the app did not emit NotifyKeyEvent messages during capture.'
      );
      console.warn(
        `   Most common cause: the app was built without buildFlags.${REMOTE_DEBUG_SCREEN_RECORDING_FLAG}=true.`
      );
      if (screenRecordingFlagCheck.status !== 'enabled') {
        console.warn(`   ${screenRecordingFlagCheck.reason}`);
      }
    }

    if (options.onSaved) {
      await options.onSaved(captureId, capture);
    }

    if (process.stdin.isTTY) {
      process.stdin.setRawMode(false);
    }
    rl.close();
    client.close();
    process.exit(typeof process.exitCode === 'number' ? process.exitCode : 0);
  }

  // Handle SIGINT gracefully
  process.on('SIGINT', () => {
    saveAndExit();
  });
}
