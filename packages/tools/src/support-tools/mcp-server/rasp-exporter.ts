/**
 * RASP exporter — converts a RaspInputCapture (produced by `hst rasp:capture`
 * or MCP capture tools) into a Roku Automation Scripting Platform (RASP) YAML script
 * suitable for Roku certification testing.
 *
 * RASP reference: https://developer.roku.com/dev/docs/roku-remote-tool
 *
 * Pure and synchronous — no I/O. CLI / MCP wrappers handle disk reads and writes.
 *
 * Behavior summary:
 *  - Maps Hosanna debugger key names to RASP key names (Select → ok, Rev → reverse, …).
 *  - Auto-detects pauses from inter-step timestamp gaps (configurable threshold).
 *  - Emits a launch step + initial pause when `channelName` is provided.
 *  - Optional text-field collapse: when a Select is pressed while focus is on a known
 *    text field, emits `press: ok` + `text: <placeholder>` and drops the subsequent
 *    on-screen-keyboard navigation steps until focus leaves the keyboard.
 *  - Honors captured `wait` actions if present (the capture utility does not emit them today,
 *    but the schema supports them for future explicit-wait hotkeys).
 */

import type { RaspInputCapture, RaspFocusSnapshot } from './rasp-input-capture.js';

export interface ExportRaspOptions {
  /** Channel name for the launch step (RASP `params.channels` + `launch.channel_name`). If omitted, no launch step is emitted. */
  channelName?: string;
  /** Channel mode — `dev` for sideloaded apps, otherwise the published channel id. Default `dev`. */
  channelMode?: string;
  /** Optional `content_id` passed to the launch step (deep-link target). */
  contentId?: string;
  /** RASP `default_keypress_wait` parameter, in seconds. Default 2. */
  defaultKeypressWait?: number;
  /** Pause to emit immediately after the launch step. Default 3 seconds. Set to 0 to skip. */
  initialPause?: number;
  /** Auto-detect pauses from inter-step timestamp gaps. Default true. */
  autoPauses?: boolean;
  /** Minimum gap (ms) between consecutive captured steps before an auto-pause is emitted. Default 1500ms. */
  pauseThresholdMs?: number;
  /**
   * Map of focused-view id (or name) → RASP placeholder. When a Select press is emitted
   * while focus is on one of these fields (i.e. user is opening the on-screen keyboard
   * for that field), the exporter inserts a `text: <placeholder>` step right after the
   * Select and collapses the subsequent letter-by-letter keyboard navigation until focus
   * exits the keyboard. The trailing keyboard-submit press is preserved.
   *
   * Typical: `{ emailField: 'script-login', passwordField: 'script-password' }`.
   */
  textFields?: Record<string, string>;
  /**
   * Regex matching focused-view ids/names that belong to the on-screen keyboard. Used
   * together with `textFields` to drop letter-navigation after a `text:` injection.
   * Default: /keyboard|virtualKeyboard|kbd/i
   */
  keyboardViewPattern?: RegExp;
  /** Emit a leading `# ...` comment block describing the source capture. Default true. */
  includeHeader?: boolean;
  /**
   * After each press, automatically emit a `verify_focused_element_label` (or
   * `verify_element_focused_by_tag` when a stable id is available) derived from the
   * step's afterState focus snapshot. Produces verbose but cert-style RASP. Default false.
   */
  autoVerifyFocus?: boolean;
  /** Optional `media_type` for the launch step (e.g. "movie", "episode"). */
  launchMediaType?: string;
  /**
   * Auto-detect login credential fields by focused-view id/name pattern. When a Select
   * lands on a view whose id (or name, fallback) matches the credential heuristics, the
   * exporter emits the corresponding Roku cert placeholder (`script-login` /
   * `script-password`) — exactly what the cert harness substitutes at runtime from the
   * Roku developer dashboard.
   *
   * Patterns are checked AFTER explicit `textFields` entries (which always win), so you
   * can override the heuristic for a specific field if its id is unusual.
   *
   * Default: true. Set false for apps with non-credential fields named "email"/"login"/etc.
   */
  autoDetectCredentials?: boolean;
  /** Custom regex for matching login/email/username field ids. Defaults to `/email|username|login|user/i`. */
  loginFieldPattern?: RegExp;
  /** Custom regex for matching password field ids. Defaults to `/password|pwd|pass|secret/i`. */
  passwordFieldPattern?: RegExp;
  /**
   * Master gate for credential auto-injection. When `true` (the default), the exporter
   * watches for OK presses landing on a TextInputView classified as email or password
   * (via `inputType` / `secureMode` in the focus snapshot) and injects the matching
   * half of the credential flow. Set `false` to disable injection entirely — the
   * capture flows through verbatim regardless of any other credential flag.
   *
   * Default: `true`.
   */
  useWithRfi?: boolean;
  /**
   * Text substituted for the reserved `LOGIN` token inside the credential flow.
   * Falls back to `'script-login'` (Roku cert runtime substitution variable) when omitted.
   */
  loginText?: string;
  /**
   * Text substituted for the reserved `PASSWORD` token inside the credential flow.
   * Falls back to `'script-password'` (Roku cert runtime substitution variable) when omitted.
   */
  passwordText?: string;
  /**
   * Optional override of the credential flow injected when an `OK` press lands on a
   * text-input view (`TextInputView` / `NativeVoiceTextEditBoxView` / `TextEditBoxView`)
   * whose `inputType` / `secureMode` classifies it as an email or password field.
   *
   * Reserved text-op tokens `LOGIN` / `PASSWORD` are substituted with `loginText` /
   * `passwordText` at emit time. The flow is auto-split at the `text: PASSWORD` op:
   * everything before is the email-half (emitted on the email trigger), everything from
   * `text: PASSWORD` onward is the password-half (emitted on the password trigger).
   *
   * When omitted, `DEFAULT_EMAIL_FLOW` + `DEFAULT_PASSWORD_FLOW` are used.
   */
  credentialFlow?: RaspOp[];
}

export interface ExportRaspResult {
  /** The rendered RASP YAML. */
  yaml: string;
  /** Non-fatal warnings (skipped action types, unmappable keys, etc.). */
  warnings: string[];
  /** Counts for diagnostics / tests. */
  stats: {
    capturedSteps: number;
    raspOps: number;
    autoPausesInserted: number;
    textInjections: number;
    keyboardStepsDropped: number;
    verifyOpsEmitted: number;
  };
  /** RFI credential field detections (populated when rfiMode is enabled). */
  rfiDetections: RfiDetection[];
}

export interface RaspOp {
  kind:
    | 'launch'
    | 'press'
    | 'text'
    | 'pause'
    | 'verify_screen_loaded'
    | 'verify_focused_element_label'
    | 'verify_element_focused_by_tag'
    | 'verify_is_playing'
    | 'verify_is_not_playing'
    | 'verify_is_loading'
    | 'verify_channel_loaded';
  channelName?: string;
  contentId?: string;
  mediaType?: string;
  key?: string;
  text?: string;
  seconds?: number;
  // Verify-step args
  screenId?: string;
  screenRegex?: string;
  label?: string;
  tag?: string;
  /** For boolean-valued verify ops (verify_is_playing etc.). Defaults true. */
  truthy?: boolean;
}

const DEFAULT_KEYBOARD_PATTERN = /keyboard|virtualKeyboard|kbd|onScreenKeyboard/i;
const DEFAULT_LOGIN_FIELD_PATTERN = /email|username|login|user/i;
const DEFAULT_PASSWORD_FIELD_PATTERN = /password|pwd|pass|secret/i;

/** Roku cert placeholders (substituted at runtime from the Roku developer dashboard). */
export const RASP_LOGIN_PLACEHOLDER = 'script-login';
export const RASP_PASSWORD_PLACEHOLDER = 'script-password';

/**
 * Return the RASP text payload for a focused field. Explicit `textFields` entries always
 * win; otherwise — when `autoDetectCredentials` is enabled — credential fields fall back
 * to the cert placeholders. Returns null if no mapping applies (i.e. not a known text
 * field at all → no collapse, normal Select handling).
 */
function resolveTextPayload(
  focusedView: string | null,
  opts: ExportRaspOptions,
): string | null {
  if (!focusedView) return null;
  const explicit = opts.textFields?.[focusedView];
  if (explicit !== undefined) return explicit;
  if (opts.autoDetectCredentials === false) return null;
  const loginPat = opts.loginFieldPattern ?? DEFAULT_LOGIN_FIELD_PATTERN;
  const passwordPat = opts.passwordFieldPattern ?? DEFAULT_PASSWORD_FIELD_PATTERN;
  // Check password first — "password" matches /pass/ and would also match a generic /user/
  // if a login pattern were too greedy; ordering keeps it predictable.
  if (passwordPat.test(focusedView)) return RASP_PASSWORD_PLACEHOLDER;
  if (loginPat.test(focusedView)) return RASP_LOGIN_PLACEHOLDER;
  return null;
}

/**
 * Hosanna view class names that expose `inputType` / `secureMode` properties on the
 * view object. The recorder enriches focus snapshots for these classes so the exporter
 * can deterministically classify email vs password without ID/name regex heuristics.
 */
const TEXT_INPUT_VIEW_CLASSES = new Set([
  'TextInputView',
  'NativeVoiceTextEditBoxView',
  'TextEditBoxView',
]);

/**
 * Default email-field flow injected after the captured `OK` that lands focus on a
 * TextInputView/NativeVoiceTextEditBox classified as email.
 *
 * Pattern (matches the Client2 reference cert script): `down, ok, ok` chooses the
 * "use another email" option and confirms / opens the keyboard; `text: LOGIN` is typed;
 * `down × 4 + ok + ok` navigates from the text field to the continue button, submits,
 * and confirms the post-submit dialog.
 */
const DEFAULT_EMAIL_FLOW: RaspOp[] = [
  { kind: 'press', key: 'down' },
  { kind: 'press', key: 'ok' },
  { kind: 'press', key: 'ok' },
  { kind: 'text',  text:  'LOGIN' },
  { kind: 'press', key: 'down' },
  { kind: 'press', key: 'down' },
  { kind: 'press', key: 'down' },
  { kind: 'press', key: 'down' },
  { kind: 'press', key: 'ok' },
  { kind: 'press', key: 'ok' },
];

/**
 * Default password-field flow. The keyboard re-opens automatically when focus lands on
 * the password field after the email submit, so no entry sequence is needed; the
 * password text is typed directly, then `down × 4 + ok + ok` navigates to submit and
 * confirms the post-submit dialog.
 */
const DEFAULT_PASSWORD_FLOW: RaspOp[] = [
  { kind: 'text',  text:  'PASSWORD' },
  { kind: 'press', key: 'down' },
  { kind: 'press', key: 'down' },
  { kind: 'press', key: 'down' },
  { kind: 'press', key: 'down' },
  { kind: 'press', key: 'ok' },
  { kind: 'press', key: 'ok' },
];

/**
 * Classify a focused text-input view as an email or password credential field, using
 * the `inputType` / `secureMode` properties the recorder pulls from the view itself.
 * Returns null when the view isn't a recognized text-input class or when no signal is
 * available.
 */
function classifyCredentialField(
  snap: RaspFocusSnapshot | undefined | null,
  opts: ExportRaspOptions = {},
): 'email' | 'password' | null {
  if (!snap || !snap.name || !TEXT_INPUT_VIEW_CLASSES.has(snap.name)) return null;
  if (snap.inputType === 'Password') return 'password';
  if (snap.inputType === 'Email' || snap.inputType === 'Text' || snap.inputType === 'Number') return 'email';
  if (snap.secureMode === true) return 'password';
  if (snap.secureMode === false) return 'email';
  const inferred = resolveTextPayload(focusId(snap), opts);
  if (inferred === RASP_PASSWORD_PLACEHOLDER) return 'password';
  if (inferred === RASP_LOGIN_PLACEHOLDER) return 'email';
  return null;
}

function isOkTrigger(keys: string[]): boolean {
  return keys.length === 1 && mapKey(keys[0]) === 'ok';
}

function isRfiInternalSnapshot(snap: RaspFocusSnapshot | undefined | null): boolean {
  const id = snap?.id ?? '';
  const name = snap?.name ?? '';
  if (!id) return true;
  if (TEXT_INPUT_VIEW_CLASSES.has(name)) return true;
  return /^(continueButton|primaryButton)$/i.test(id);
}

/**
 * Split a combined credential flow at the `text: PASSWORD` op into email and password
 * halves. Everything before `text: PASSWORD` (exclusive) is the email half; from
 * `text: PASSWORD` onward is the password half. If the flow contains no
 * `text: PASSWORD`, the entire flow is treated as the email half.
 */
function splitCredentialFlow(flow: RaspOp[]): { email: RaspOp[]; password: RaspOp[] } {
  const i = flow.findIndex(op => op.kind === 'text' && op.text === 'PASSWORD');
  if (i < 0) return { email: flow, password: [] };
  return { email: flow.slice(0, i), password: flow.slice(i) };
}

/**
 * Substitute reserved text-op tokens `LOGIN` / `PASSWORD` with the configured
 * `loginText` / `passwordText`. Non-text ops and non-reserved text values pass through
 * unchanged.
 */
function substitutePlaceholders(op: RaspOp, opts: ExportRaspOptions): RaspOp {
  if (op.kind !== 'text' || op.text === undefined) return op;
  if (op.text === 'LOGIN') return { ...op, text: opts.loginText ?? RASP_LOGIN_PLACEHOLDER };
  if (op.text === 'PASSWORD') return { ...op, text: opts.passwordText ?? RASP_PASSWORD_PLACEHOLDER };
  return op;
}

/**
 * Hosanna / Roku ECP key → RASP key. RASP reference:
 * https://developer.roku.com/dev/docs/roku-remote-tool#supported-keypress-actions
 *
 * Includes both Roku ECP key names (used on device) and browser DOM KeyboardEvent.key
 * names (used when capture from a web app — FocusManager passes the raw DOM key string
 * to relayFocusKeyDown, so NotifyKeyEvent.key is e.g. "ArrowLeft" not "Left").
 */
const KEY_MAP: Record<string, string> = {
  // Roku ECP key names
  Up: 'up',
  Down: 'down',
  Left: 'left',
  Right: 'right',
  Select: 'ok',
  Back: 'back',
  Home: 'home',
  Play: 'play',
  Pause: 'pause',
  Stop: 'stop',
  Rev: 'reverse',
  Fwd: 'forward',
  InstantReplay: 'repeat',
  Info: 'info',
  Search: 'search',
  Options: 'options',
  // Browser DOM KeyboardEvent.key names (web app capture)
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'ok',
  Backspace: 'back',
  Escape: 'back',
  ' ': 'play',
};

const RASP_KEYS = new Set(Object.values(KEY_MAP));

export function mapKey(key: string | undefined | null): string | null {
  if (!key) return null;
  const direct = KEY_MAP[key];
  if (direct) return direct;
  const lc = key.toLowerCase();
  return RASP_KEYS.has(lc) ? lc : null;
}

function focusId(snap: RaspFocusSnapshot | undefined | null): string | null {
  if (!snap) return null;
  return snap.id ?? snap.name ?? null;
}

export function isKeyboardFocus(
  snap: RaspFocusSnapshot | undefined | null,
  pattern: RegExp,
): boolean {
  if (!snap) return false;
  if (snap.id && pattern.test(snap.id)) return true;
  if (snap.name && pattern.test(snap.name)) return true;
  return false;
}

export interface RfiDetection {
  type: 'login' | 'password';
  sourceViewId: string;
  textEmitted: string;
  afterKeys: string[];
}

interface BuildResult {
  ops: RaspOp[];
  warnings: string[];
  autoPauses: number;
  textInjections: number;
  keyboardStepsDropped: number;
  verifyOpsEmitted: number;
  rfiDetections: RfiDetection[];
}

/**
 * Convert an `assertion` action into one or more RASP verify ops.
 * Returns null if the tool is unrecognized — caller should warn.
 */
function assertionToOp(
  tool: string,
  args: Record<string, unknown>,
): RaspOp | null {
  switch (tool) {
    case 'verify_screen_loaded':
      return {
        kind: 'verify_screen_loaded',
        screenId: typeof args.id === 'string' ? args.id : undefined,
        screenRegex: typeof args.regex === 'string' ? args.regex : undefined,
      };
    case 'verify_focused_element_label':
      return {
        kind: 'verify_focused_element_label',
        label: typeof args.label === 'string' ? args.label : undefined,
      };
    case 'verify_element_focused_by_tag':
      return {
        kind: 'verify_element_focused_by_tag',
        tag: typeof args.tag === 'string' ? args.tag : undefined,
      };
    case 'verify_is_playing':
      return { kind: 'verify_is_playing', truthy: args.expected !== false };
    case 'verify_is_not_playing':
      return { kind: 'verify_is_not_playing', truthy: args.expected !== false };
    case 'verify_is_loading':
      return { kind: 'verify_is_loading', truthy: args.expected !== false };
    case 'verify_channel_loaded':
      return { kind: 'verify_channel_loaded', truthy: args.expected !== false };
    default:
      return null;
  }
}

/** Heuristic: prefer a stable id (verify_element_focused_by_tag), fall back to label. */
function focusToVerifyOp(snap: RaspFocusSnapshot | undefined | null): RaspOp | null {
  if (!snap) return null;
  if (snap.id && snap.id.length > 0) {
    return { kind: 'verify_element_focused_by_tag', tag: snap.id };
  }
  if (snap.name && snap.name.length > 0) {
    return { kind: 'verify_focused_element_label', label: snap.name };
  }
  return null;
}

/**
 * Compress the captured step stream into a stream of RASP ops.
 * Exposed for unit testing — the final YAML rendering is a thin wrapper.
 */
export function buildOps(capture: RaspInputCapture, opts: ExportRaspOptions = {}): BuildResult {
  const {
    channelName,
    contentId,
    initialPause = 3,
    autoPauses = true,
    pauseThresholdMs = 1500,
    keyboardViewPattern = DEFAULT_KEYBOARD_PATTERN,
  } = opts;

  const ops: RaspOp[] = [];
  const warnings: string[] = [];
  let autoPauseCount = 0;
  let textInjectionCount = 0;
  let keyboardStepsDropped = 0;
  let verifyOpsEmitted = 0;
  const rfiDetections: RfiDetection[] = [];
  const autoVerifyFocus = opts.autoVerifyFocus === true;
  const launchMediaType = opts.launchMediaType;

  if (channelName) {
    ops.push({ kind: 'launch', channelName, contentId, mediaType: launchMediaType });
    if (initialPause > 0) ops.push({ kind: 'pause', seconds: initialPause });
  }

  // Credential injection setup. Gated by `useWithRfi` (default true). When ON, the
  // exporter watches for OK presses landing on a TextInputView classified as email /
  // password (via inputType / secureMode in the focus snapshot) and injects the
  // corresponding flow half. Each half fires at most once.
  const useWithRfi = opts.useWithRfi !== false;
  const { email: emailFlow, password: passwordFlow } = useWithRfi
    ? splitCredentialFlow(opts.credentialFlow ?? [...DEFAULT_EMAIL_FLOW, ...DEFAULT_PASSWORD_FLOW])
    : { email: [] as RaspOp[], password: [] as RaspOp[] };
  let emailInjected = false;
  let passwordInjected = false;
  const suppressAutoPauseBeforeStepIndices = new Set<number>();

  const steps = capture.steps;
  let i = 0;
  while (i < steps.length) {
    const step = steps[i];
    const action = step.action;

    // Auto-pause from prior gap. Skip on first step — initialPause covers that.
    if (autoPauses && i > 0 && !suppressAutoPauseBeforeStepIndices.has(i)) {
      const prev = steps[i - 1];
      const gap = step.beforeState.timestamp - prev.afterState.timestamp;
      if (gap > pauseThresholdMs) {
        ops.push({ kind: 'pause', seconds: Math.max(1, Math.round(gap / 1000)) });
        autoPauseCount++;
      }
    }

    if (action.type === 'wait') {
      const ms = action.wait_ms ?? 0;
      if (ms > 0) {
        ops.push({ kind: 'pause', seconds: Math.max(1, Math.round(ms / 1000)) });
      }
      i++;
      continue;
    }

    if (action.type === 'assertion') {
      const a = action.assertion;
      if (a) {
        const op = assertionToOp(a.tool, a.args ?? {});
        if (op) {
          ops.push(op);
          verifyOpsEmitted++;
        } else {
          warnings.push(
            `Step ${step.index}: assertion tool "${a.tool}" has no RASP mapping — skipped.`
          );
        }
      }
      i++;
      continue;
    }

    if (action.type === 'text') {
      const rawText = action.text ?? '';
      if (rawText) {
        ops.push({ kind: 'text', text: rawText });
      } else {
        warnings.push(`Step ${step.index}: text action has no value — skipped.`);
      }
      i++;
      continue;
    }

    if (action.type === 'navigate') {
      warnings.push(
        `Step ${step.index}: action type "navigate" is not representable in RASP — skipped.`
      );
      i++;
      continue;
    }

    const keys: string[] =
      action.type === 'keys' ? (action.keys ?? [])
        : action.key ? [action.key]
          : [];

    if (keys.length === 0) {
      i++;
      continue;
    }

    // Credential injection. When credentials are armed and an OK press lands focus on a
    // text-input view classified as email or password (via inputType / secureMode pulled
    // by the recorder from the view itself), emit the captured trigger press, then the
    // matching half of the credential flow with LOGIN / PASSWORD substituted. Phantom
    // in-dialog steps that follow (Roku reports empty ids inside the credential dialog
    // and only TextInputView/ButtonView class names) are skipped until focus exits the
    // dialog — at which point normal step processing resumes.
    if (useWithRfi && isOkTrigger(keys)) {
      const kind = classifyCredentialField(step.afterState.focusSnapshot, opts);
      const fireEmail = kind === 'email' && !emailInjected;
      const firePassword = kind === 'password' && !passwordInjected;
      if (fireEmail || firePassword) {
        ops.push({ kind: 'press', key: KEY_MAP.Select });
        const flow = fireEmail ? emailFlow : passwordFlow;
        const afterKeys: string[] = [];
        let textEmitted = '';
        let sawText = false;
        for (const op of flow) {
          const resolved = substitutePlaceholders(op, opts);
          ops.push(resolved);
          if (resolved.kind === 'text') {
            textInjectionCount++;
            textEmitted = resolved.text ?? '';
            sawText = true;
          } else if (resolved.kind === 'press' && resolved.key && sawText) {
            afterKeys.push(resolved.key);
          }
        }
        rfiDetections.push({
          type: fireEmail ? 'login' : 'password',
          sourceViewId: focusId(step.afterState.focusSnapshot) ?? '',
          textEmitted,
          afterKeys,
        });
        if (fireEmail) emailInjected = true;
        else passwordInjected = true;

        // Skip follow-up native/RFI dialog steps that the injected flow already covers.
        // Stop before a later step that lands on the other credential field so that both
        // halves can still inject from captures that include email and password focus.
        let j = i + 1;
        while (j < steps.length) {
          const nextKind = classifyCredentialField(steps[j].afterState.focusSnapshot, opts);
          if (nextKind && nextKind !== kind && (nextKind === 'email' ? !emailInjected : !passwordInjected)) break;
          const beforeInternal = isRfiInternalSnapshot(steps[j].beforeState.focusSnapshot);
          const afterInternal = isRfiInternalSnapshot(steps[j].afterState.focusSnapshot);
          if (beforeInternal || afterInternal) { j++; } else { break; }
        }
        if (j > i + 1 && j < steps.length) suppressAutoPauseBeforeStepIndices.add(j);
        i = j;
        continue;
      }
    }

    // Text-field collapse. When focus is on a known text field (explicit textFields
    // mapping OR auto-detected credential field) and the user presses Select to open the
    // keyboard, emit press: ok + text: <placeholder>, then drop letter-navigation steps
    // until focus exits the keyboard. Preserve the submit press.
    const focusedView = focusId(step.beforeState.focusSnapshot);
    const placeholder = resolveTextPayload(focusedView, opts);
    if (placeholder !== null && isOkTrigger(keys)) {
      ops.push({ kind: 'press', key: KEY_MAP.Select });
      ops.push({ kind: 'text', text: placeholder });
      textInjectionCount++;

      let j = i + 1;
      let lastSubmitAfter: RaspFocusSnapshot | undefined | null;
      while (j < steps.length) {
        const beforeInside = isKeyboardFocus(steps[j].beforeState.focusSnapshot, keyboardViewPattern);
        const afterInside = isKeyboardFocus(steps[j].afterState.focusSnapshot, keyboardViewPattern);

        if (!beforeInside) break; // already left the keyboard before this step

        if (!afterInside) {
          // Submit press — focus leaves the keyboard at this step. Keep it.
          const submitKey = steps[j].action.key;
          if (submitKey) {
            const m = mapKey(submitKey);
            if (m) ops.push({ kind: 'press', key: m });
          }
          lastSubmitAfter = steps[j].afterState.focusSnapshot;
          j++;
          break;
        }
        keyboardStepsDropped++;
        j++;
      }
      if (autoVerifyFocus && lastSubmitAfter) {
        const v = focusToVerifyOp(lastSubmitAfter);
        if (v) {
          ops.push(v);
          verifyOpsEmitted++;
        }
      }
      i = j;
      continue;
    }

    for (const k of keys) {
      const mapped = mapKey(k);
      if (mapped) {
        ops.push({ kind: 'press', key: mapped });
      } else {
        warnings.push(`Step ${step.index}: key "${k}" has no RASP mapping — skipped.`);
      }
    }
    if (autoVerifyFocus) {
      const v = focusToVerifyOp(step.afterState.focusSnapshot);
      if (v) {
        ops.push(v);
        verifyOpsEmitted++;
      }
    }
    i++;
  }

  return {
    ops,
    warnings,
    autoPauses: autoPauseCount,
    textInjections: textInjectionCount,
    keyboardStepsDropped,
    verifyOpsEmitted,
    rfiDetections,
  };
}

function indentBlock(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map(line => (line.length > 0 ? pad + line : line))
    .join('\n');
}

function quoteYamlScalar(value: string): string {
  return JSON.stringify(value);
}

function unquoteYamlScalar(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed) as string;
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function parseMappingEntry(line: string): { key: string; value: string } | null {
  const trimmed = line.trim();
  if (trimmed.startsWith('"')) {
    let escaped = false;
    for (let i = 1; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        const rest = trimmed.slice(i + 1).trimStart();
        if (!rest.startsWith(':')) return null;
        return {
          key: unquoteYamlScalar(trimmed.slice(0, i + 1)),
          value: unquoteYamlScalar(rest.slice(1)),
        };
      }
    }
    return null;
  }

  const colonIdx = trimmed.indexOf(':');
  if (colonIdx === -1) return null;
  return {
    key: trimmed.slice(0, colonIdx).trim(),
    value: unquoteYamlScalar(trimmed.slice(colonIdx + 1)),
  };
}

function renderOp(op: RaspOp): string {
  switch (op.kind) {
    case 'launch': {
      const lines: string[] = ['- launch:'];
      lines.push(`      channel_name: ${quoteYamlScalar(op.channelName)}`);
      if (op.contentId) lines.push(`      content_id: ${quoteYamlScalar(op.contentId)}`);
      if (op.mediaType) lines.push(`      media_type: ${quoteYamlScalar(op.mediaType)}`);
      return lines.join('\n');
    }
    case 'press':
      return `- press: ${op.key}`;
    case 'text':
      return `- text: ${quoteYamlScalar(op.text)}`;
    case 'pause':
      return `- pause: ${op.seconds}`;
    case 'verify_screen_loaded': {
      const lines = ['- verify_screen_loaded:'];
      if (op.screenId) lines.push(`      id: ${quoteYamlScalar(op.screenId)}`);
      if (op.screenRegex) lines.push(`      regex: ${quoteYamlScalar(op.screenRegex)}`);
      return lines.join('\n');
    }
    case 'verify_focused_element_label':
      return `- verify_focused_element_label:\n      label: ${quoteYamlScalar(op.label ?? '')}`;
    case 'verify_element_focused_by_tag':
      return `- verify_element_focused_by_tag:\n      tag: ${quoteYamlScalar(op.tag ?? '')}`;
    case 'verify_is_playing':
      return `- verify_is_playing: ${op.truthy === false ? 'false' : 'true'}`;
    case 'verify_is_not_playing':
      return `- verify_is_not_playing: ${op.truthy === false ? 'false' : 'true'}`;
    case 'verify_is_loading':
      return `- verify_is_loading: ${op.truthy === false ? 'false' : 'true'}`;
    case 'verify_channel_loaded':
      return `- verify_channel_loaded: ${op.truthy === false ? 'false' : 'true'}`;
  }
}

/**
 * Resolve channel launch metadata in priority order:
 *   1. explicit options (CLI/MCP flags)
 *   2. capture.initialState.debugContext.channel (captured by the recorder via Roku ECP)
 *   3. nothing → no launch step (with a warning emitted by the caller if needed)
 */
function resolveChannel(
  capture: RaspInputCapture,
  opts: ExportRaspOptions,
): { channelName?: string; channelMode?: string; contentId?: string; source: 'options' | 'capture' | 'none' } {
  if (opts.channelName) {
    return {
      channelName: opts.channelName,
      channelMode: opts.channelMode,
      contentId: opts.contentId,
      source: 'options',
    };
  }
  const ctx = capture.initialState?.debugContext as
    | { channel?: { name?: string; id?: string; mode?: string }; contentId?: string }
    | undefined;
  const ch = ctx?.channel;
  if (ch && (ch.name || ch.id)) {
    return {
      channelName: ch.name ?? ch.id,
      channelMode: ch.mode ?? (ch.id && ch.id !== 'dev' ? ch.id : 'dev'),
      contentId: opts.contentId ?? ctx?.contentId,
      source: 'capture',
    };
  }
  return { source: 'none' };
}

export function exportRaspFromCapture(
  capture: RaspInputCapture,
  opts: ExportRaspOptions = {},
): ExportRaspResult {
  const resolved = resolveChannel(capture, opts);

  // Merge resolved channel back into opts so buildOps emits the launch step.
  const effectiveOpts: ExportRaspOptions = {
    ...opts,
    channelName: resolved.channelName ?? opts.channelName,
    channelMode: resolved.channelMode ?? opts.channelMode,
    contentId: resolved.contentId ?? opts.contentId,
  };

  const {
    channelName,
    channelMode = 'dev',
    defaultKeypressWait = 2,
    includeHeader = true,
  } = effectiveOpts;

  const built = buildOps(capture, effectiveOpts);

  if (resolved.source === 'none') {
    built.warnings.unshift(
      'No channel info available (neither --channel-name option nor capture.initialState.debugContext.channel). ' +
      'Launch step omitted — the cert team will need to launch the channel before running this script.'
    );
  }
  const lines: string[] = [];

  if (includeHeader) {
    lines.push(`# Generated from capture ${capture.id} (${capture.name})`);
    if (capture.description) lines.push(`# ${capture.description}`);
    lines.push(`# Captured steps: ${capture.steps.length} → RASP ops: ${built.ops.length}`);
    lines.push('');
  }

  lines.push('params:');
  lines.push(`    rasp_version: 1`);
  lines.push(`    default_keypress_wait: ${defaultKeypressWait}`);
  if (channelName) {
    lines.push(`    channels:`);
    lines.push(`        ${quoteYamlScalar(channelName)}: ${quoteYamlScalar(channelMode)}`);
  }
  lines.push('steps:');
  for (const op of built.ops) {
    lines.push(indentBlock(renderOp(op), 4));
  }
  // Trailing newline so the file ends cleanly.
  lines.push('');

  return {
    yaml: lines.join('\n'),
    warnings: built.warnings,
    stats: {
      capturedSteps: capture.steps.length,
      raspOps: built.ops.length,
      autoPausesInserted: built.autoPauses,
      textInjections: built.textInjections,
      keyboardStepsDropped: built.keyboardStepsDropped,
      verifyOpsEmitted: built.verifyOpsEmitted,
    },
    rfiDetections: built.rfiDetections,
  };
}

// ---------------------------------------------------------------------------
// RASP YAML validator
// ---------------------------------------------------------------------------

export interface RaspValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const VALID_RASP_KEYS_FOR_VALIDATION = new Set([
  'up', 'down', 'left', 'right', 'ok', 'back', 'home',
  'play', 'pause', 'stop', 'reverse', 'forward', 'repeat', 'info', 'search', 'options',
]);

const VERIFY_BOOL_OP_TYPES = new Set([
  'verify_is_playing', 'verify_is_not_playing', 'verify_is_loading', 'verify_channel_loaded',
]);

const ALL_VALID_OP_TYPES = new Set([
  'press', 'text', 'pause', 'launch',
  'loop', 'wait_for_player_state', 'validate_streaming', 'channel_tile_order',
  'verify_screen_loaded', 'verify_focused_element_label', 'verify_element_focused_by_tag',
  ...VERIFY_BOOL_OP_TYPES,
]);

interface RawStep { lineNum: number; opType: string; inlineValue: string; fields: Record<string, string> }

// ---------------------------------------------------------------------------
// RASP script parser (shared between validator and runner)
// ---------------------------------------------------------------------------

/** A single parsed step from a RASP YAML script. */
export interface ParsedRaspStep {
  /** Line number in the source file (1-based, for error messages). */
  lineNum: number;
  /** Op type: press, pause, text, launch, verify_*, etc. */
  opType: string;
  /** Inline scalar value after the colon (e.g. "down" for `- press: down`). */
  inlineValue: string;
  /** Sub-field map for block ops (e.g. `{ channel_name: 'MyApp' }` for launch). */
  fields: Record<string, string>;
}

/** Parsed RASP script — params section + step list. */
export interface ParsedRaspScript {
  /** From `params.default_keypress_wait` in seconds. Defaults to 2 if absent. */
  defaultKeypressWait: number;
  /** From `params.channels` (first entry key). */
  channelName?: string;
  /** From `params.channels` (first entry value). */
  channelMode?: string;
  steps: ParsedRaspStep[];
}

/**
 * Parse a RASP YAML string into params + steps. No validation — use `validateRaspYaml`
 * for that. Returns a best-effort result even for malformed input.
 */
export function parseRaspScript(yaml: string): ParsedRaspScript {
  const lines = yaml.split('\n');
  let inParams = false;
  let inSteps = false;
  let defaultKeypressWait = 2;
  let channelName: string | undefined;
  let channelMode: string | undefined;
  let inChannels = false;
  const steps: ParsedRaspStep[] = [];
  let current: ParsedRaspStep | null = null;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trimEnd();
    const leftStripped = trimmed.trimStart();
    if (leftStripped === '' || leftStripped.startsWith('#')) continue;
    const indent = raw.length - leftStripped.length;

    if (indent === 0) {
      current = null;
      inChannels = false;
      if (trimmed === 'params:') { inParams = true; inSteps = false; continue; }
      if (trimmed === 'steps:') { inSteps = true; inParams = false; continue; }
      continue;
    }

    if (inParams) {
      const kv = parseMappingEntry(leftStripped);
      if (!kv) continue;
      const { key, value } = kv;
      if (key === 'default_keypress_wait') {
        const v = Number(value);
        if (!isNaN(v) && v > 0) defaultKeypressWait = v;
      } else if (key === 'channels') {
        inChannels = true;
      } else if (inChannels && !channelName) {
        // First channel entry: "    channelName: mode"
        channelName = key;
        channelMode = value || 'dev';
      }
      continue;
    }

    if (inSteps) {
      if (leftStripped.startsWith('- ')) {
        if (current) steps.push(current);
        const rest = leftStripped.slice(2).trim();
        const colonIdx = rest.indexOf(':');
        if (colonIdx === -1) { current = null; continue; }
        const opType = rest.slice(0, colonIdx).trim();
        const inlineValue = unquoteYamlScalar(rest.slice(colonIdx + 1));
        current = { lineNum: i + 1, opType, inlineValue, fields: {} };
        continue;
      }
      if (current) {
        const kv = parseMappingEntry(leftStripped);
        if (kv) current.fields[kv.key] = kv.value;
      }
    }
  }
  if (current) steps.push(current);

  return { defaultKeypressWait, channelName, channelMode, steps };
}

/**
 * Validate a RASP YAML string against the Roku Automation Scripting Platform grammar.
 * No external deps — uses a line-based parser tuned to the RASP format.
 * Returns errors (blocking) and warnings (non-blocking).
 */
export function validateRaspYaml(yaml: string): RaspValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const lines = yaml.split('\n');
  let inParams = false;
  let inSteps = false;
  let hasRaspVersion = false;
  let hasDefaultKeypressWait = false;
  const steps: RawStep[] = [];
  let currentStep: RawStep | null = null;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const lineNum = i + 1;
    const trimmed = raw.trimEnd();
    const leftStripped = trimmed.trimStart();

    // Skip blank lines and full-line comments.
    if (leftStripped === '' || leftStripped.startsWith('#')) continue;

    const indent = raw.length - leftStripped.length;

    // Top-level key (no indent).
    if (indent === 0) {
      currentStep = null;
      if (trimmed === 'params:') { inParams = true; inSteps = false; continue; }
      if (trimmed === 'steps:') { inSteps = true; inParams = false; continue; }
      if (!trimmed.startsWith('#')) {
        errors.push(`Line ${lineNum}: unexpected top-level key "${trimmed}"`);
      }
      continue;
    }

    if (inParams) {
      const kv = parseMappingEntry(leftStripped);
      if (!kv) continue;
      const { key, value } = kv;
      if (key === 'rasp_version') {
        hasRaspVersion = true;
        const v = Number(value);
        if (isNaN(v)) errors.push(`Line ${lineNum}: rasp_version must be a number, got "${value}"`);
        else if (v !== 1) warnings.push(`Line ${lineNum}: rasp_version "${v}" — only version 1 is currently documented`);
      } else if (key === 'default_keypress_wait') {
        hasDefaultKeypressWait = true;
        const v = Number(value);
        if (isNaN(v) || v <= 0) errors.push(`Line ${lineNum}: default_keypress_wait must be a positive number`);
      }
      // channels: and its sub-keys are informational — no strict validation needed.
      continue;
    }

    if (inSteps) {
      // Step entry: "    - opType: inlineValue"  or  "    - opType:"
      if (leftStripped.startsWith('- ')) {
        if (currentStep) steps.push(currentStep);
        const rest = leftStripped.slice(2).trim(); // strip "- "
        const colonIdx = rest.indexOf(':');
        if (colonIdx === -1) {
          errors.push(`Line ${lineNum}: step entry missing colon — "${leftStripped}"`);
          currentStep = null;
          continue;
        }
        const opType = rest.slice(0, colonIdx).trim();
        const inlineValue = unquoteYamlScalar(rest.slice(colonIdx + 1));
        currentStep = { lineNum, opType, inlineValue, fields: {} };
        continue;
      }
      // Sub-field of current step.
      if (currentStep) {
        const kv = parseMappingEntry(leftStripped);
        if (kv) currentStep.fields[kv.key] = kv.value;
      }
    }
  }
  if (currentStep) steps.push(currentStep);

  if (!hasRaspVersion) errors.push('params: missing required field rasp_version');
  if (!hasDefaultKeypressWait) warnings.push('params: default_keypress_wait not specified (Roku defaults will apply)');
  if (steps.length === 0) warnings.push('steps: no steps found');

  for (const step of steps) {
    const at = `Line ${step.lineNum} (${step.opType})`;
    if (!ALL_VALID_OP_TYPES.has(step.opType)) {
      errors.push(`${at}: unknown op type "${step.opType}". Valid: ${[...ALL_VALID_OP_TYPES].join(', ')}`);
      continue;
    }
    switch (step.opType) {
      case 'press': {
        if (!step.inlineValue) {
          errors.push(`${at}: press is missing a key`);
        } else if (!VALID_RASP_KEYS_FOR_VALIDATION.has(step.inlineValue.toLowerCase())) {
          errors.push(
            `${at}: "${step.inlineValue}" is not a valid RASP key. ` +
            `Valid: ${[...VALID_RASP_KEYS_FOR_VALIDATION].join(', ')}`
          );
        }
        break;
      }
      case 'text': {
        if (!step.inlineValue) errors.push(`${at}: text op is missing a value`);
        break;
      }
      case 'pause': {
        const v = Number(step.inlineValue);
        if (!step.inlineValue || isNaN(v) || v <= 0) {
          errors.push(`${at}: pause value must be a positive number, got "${step.inlineValue}"`);
        }
        break;
      }
      case 'launch': {
        const name = step.fields['channel_name'] ?? step.inlineValue;
        if (!name) errors.push(`${at}: launch is missing required channel_name`);
        if (!step.fields['content_id']) warnings.push(`${at}: launch has no content_id — cert scripts usually require a deep-link target`);
        if (!step.fields['media_type']) warnings.push(`${at}: launch has no media_type — required for VOD cert tests (e.g. "movie", "episode")`);
        break;
      }
      case 'loop': {
        const countStr = step.fields['count'];
        if (!countStr) {
          warnings.push(`${at}: loop has no count field — Roku defaults may apply`);
        } else {
          const v = Number(countStr);
          if (isNaN(v) || v <= 0 || !Number.isInteger(v)) {
            errors.push(`${at}: loop count must be a positive integer, got "${countStr}"`);
          }
        }
        break;
      }
      case 'wait_for_player_state': {
        if (!step.fields['state'] && !step.inlineValue) {
          warnings.push(`${at}: wait_for_player_state has no state field — Roku will wait for any state change`);
        }
        break;
      }
      case 'validate_streaming':
      case 'channel_tile_order':
        // No required fields to validate at this level.
        break;
      case 'verify_focused_element_label': {
        if (!step.fields['label'] && !step.inlineValue) {
          warnings.push(`${at}: verify_focused_element_label has no label — Roku will match any focused element`);
        }
        break;
      }
      case 'verify_element_focused_by_tag': {
        if (!step.fields['tag'] && !step.inlineValue) {
          warnings.push(`${at}: verify_element_focused_by_tag has no tag — Roku will match any focused element`);
        }
        break;
      }
      default: {
        if (VERIFY_BOOL_OP_TYPES.has(step.opType)) {
          const v = (step.inlineValue ?? '').toLowerCase();
          if (v !== 'true' && v !== 'false') {
            errors.push(`${at}: value must be "true" or "false", got "${step.inlineValue}"`);
          }
        }
      }
    }
  }

  const pauseCount = steps.filter(s => s.opType === 'pause').length;
  if (pauseCount > 10) {
    warnings.push(`Script has ${pauseCount} pause steps — excessive pauses slow cert execution; consider reducing`);
  }

  return { valid: errors.length === 0, errors, warnings };
}
