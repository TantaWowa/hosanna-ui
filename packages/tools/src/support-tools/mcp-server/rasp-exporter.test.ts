import { describe, it, expect } from 'vitest';
import {
  exportRaspFromCapture,
  buildOps,
  mapKey,
  isKeyboardFocus,
  validateRaspYaml,
  parseRaspScript,
} from './rasp-exporter';
import type { RaspInputCapture, RaspCapturedStep, RaspFocusSnapshot } from './rasp-input-capture';

// ---------------------------------------------------------------------------
// Test fixture helpers
// ---------------------------------------------------------------------------

function snap(
  id: string | null,
  name: string | null = null,
  extra: { inputType?: RaspFocusSnapshot['inputType']; secureMode?: boolean } = {},
): RaspFocusSnapshot {
  return { _hid: null, id, name, ...extra };
}

let stepIdx = 0;
let clock = 0;

function reset(initial = 0): void {
  stepIdx = 0;
  clock = initial;
}

/**
 * Build a recorded key step. `gapBeforeMs` is the wall-clock gap between the previous
 * step's afterState and this step's beforeState — the signal the exporter uses to insert
 * auto-pauses. `durationMs` is how long the step itself took.
 */
function keyStep(
  key: string,
  beforeFocus: RaspFocusSnapshot,
  afterFocus: RaspFocusSnapshot,
  opts: { gapBeforeMs?: number; durationMs?: number } = {},
): RaspCapturedStep {
  const { gapBeforeMs = 0, durationMs = 100 } = opts;
  clock += gapBeforeMs;
  const before = clock;
  clock += durationMs;
  const after = clock;
  return {
    index: stepIdx++,
    timestamp: before,
    action: { type: 'key', key },
    beforeState: { focusedView: beforeFocus.id ?? beforeFocus.name ?? null, focusSnapshot: beforeFocus, timestamp: before },
    afterState: { focusedView: afterFocus.id ?? afterFocus.name ?? null, focusSnapshot: afterFocus, timestamp: after },
    durationMs,
  };
}

function makeCapture(steps: RaspCapturedStep[], initialFocus: RaspFocusSnapshot = snap('home')): RaspInputCapture {
  return {
    id: 'rec_test',
    name: 'Test',
    capturedAt: 0,
    appId: 'example',
    initialState: { focusedView: initialFocus.id, focusSnapshot: initialFocus },
    steps,
    endedAt: clock,
  };
}

// ---------------------------------------------------------------------------
// Key mapping
// ---------------------------------------------------------------------------

describe('mapKey', () => {
  it('maps Hosanna keys to RASP keys', () => {
    expect(mapKey('Up')).toBe('up');
    expect(mapKey('Down')).toBe('down');
    expect(mapKey('Select')).toBe('ok');
    expect(mapKey('Back')).toBe('back');
    expect(mapKey('Rev')).toBe('reverse');
    expect(mapKey('Fwd')).toBe('forward');
    expect(mapKey('InstantReplay')).toBe('repeat');
    expect(mapKey('Info')).toBe('info');
    expect(mapKey('Home')).toBe('home');
    expect(mapKey('Pause')).toBe('pause');
    expect(mapKey('Stop')).toBe('stop');
  });

  it('accepts already-lowercased RASP keys (idempotent)', () => {
    expect(mapKey('ok')).toBe('ok');
    expect(mapKey('reverse')).toBe('reverse');
  });

  it('returns null for unknown keys', () => {
    expect(mapKey('Banana')).toBeNull();
    expect(mapKey('')).toBeNull();
    expect(mapKey(null)).toBeNull();
    expect(mapKey(undefined)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Keyboard focus detection
// ---------------------------------------------------------------------------

describe('isKeyboardFocus', () => {
  const pat = /keyboard|virtualKeyboard|kbd/i;

  it('matches by id', () => {
    expect(isKeyboardFocus(snap('virtualKeyboard'), pat)).toBe(true);
    expect(isKeyboardFocus(snap('keyboardLetterA'), pat)).toBe(true);
    expect(isKeyboardFocus(snap('emailField'), pat)).toBe(false);
  });

  it('matches by name when id absent', () => {
    expect(isKeyboardFocus(snap(null, 'KeyboardView'), pat)).toBe(true);
    expect(isKeyboardFocus(snap(null, 'EmailField'), pat)).toBe(false);
  });

  it('returns false for null/undefined snapshots', () => {
    expect(isKeyboardFocus(undefined, pat)).toBe(false);
    expect(isKeyboardFocus(null, pat)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Basic key sequence
// ---------------------------------------------------------------------------

describe('buildOps — basic key sequence', () => {
  it('emits one press per recorded key', () => {
    reset();
    const capture = makeCapture([
      keyStep('Right', snap('home'), snap('signInBtn')),
      keyStep('Select', snap('signInBtn'), snap('emailField')),
      keyStep('Down', snap('emailField'), snap('passwordField')),
    ]);

    const { ops } = buildOps(capture);
    expect(ops).toEqual([
      { kind: 'press', key: 'right' },
      { kind: 'press', key: 'ok' },
      { kind: 'press', key: 'down' },
    ]);
  });

  it('emits a launch step + initial pause when channelName is provided', () => {
    reset();
    const capture = makeCapture([keyStep('Down', snap('home'), snap('row1'))]);

    const { ops } = buildOps(capture, {
      channelName: 'My Channel',
      contentId: 'abc123',
      initialPause: 5,
    });

    expect(ops[0]).toEqual({ kind: 'launch', channelName: 'My Channel', contentId: 'abc123' });
    expect(ops[1]).toEqual({ kind: 'pause', seconds: 5 });
    expect(ops[2]).toEqual({ kind: 'press', key: 'down' });
  });

  it('omits the launch when channelName is not given', () => {
    reset();
    const capture = makeCapture([keyStep('Down', snap('home'), snap('row1'))]);
    const { ops } = buildOps(capture);
    expect(ops[0]).toEqual({ kind: 'press', key: 'down' });
  });
});

// ---------------------------------------------------------------------------
// Auto-pause insertion from inter-step gaps
// ---------------------------------------------------------------------------

describe('buildOps — auto-pauses', () => {
  it('inserts a pause when the gap exceeds the threshold', () => {
    reset();
    const capture = makeCapture([
      keyStep('Down', snap('home'), snap('row1')),
      keyStep('Select', snap('row1'), snap('detailScreen'), { gapBeforeMs: 4000 }),
    ]);

    const result = buildOps(capture, { pauseThresholdMs: 1500 });
    expect(result.autoPauses).toBe(1);
    expect(result.ops).toEqual([
      { kind: 'press', key: 'down' },
      { kind: 'pause', seconds: 4 },
      { kind: 'press', key: 'ok' },
    ]);
  });

  it('does not insert a pause when the gap is below threshold', () => {
    reset();
    const capture = makeCapture([
      keyStep('Down', snap('home'), snap('row1')),
      keyStep('Down', snap('row1'), snap('row2'), { gapBeforeMs: 200 }),
    ]);

    const result = buildOps(capture, { pauseThresholdMs: 1500 });
    expect(result.autoPauses).toBe(0);
    expect(result.ops.filter(o => o.kind === 'pause')).toHaveLength(0);
  });

  it('respects autoPauses=false', () => {
    reset();
    const capture = makeCapture([
      keyStep('Down', snap('home'), snap('row1')),
      keyStep('Select', snap('row1'), snap('next'), { gapBeforeMs: 10_000 }),
    ]);

    const result = buildOps(capture, { autoPauses: false });
    expect(result.ops.filter(o => o.kind === 'pause')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Text-field collapse with on-screen-keyboard
// ---------------------------------------------------------------------------

describe('buildOps — text-field collapse', () => {
  it('collapses keyboard navigation into a text injection between Select and submit', () => {
    reset();
    const capture = makeCapture([
      // Open keyboard from the email field
      keyStep('Select', snap('emailField'), snap('keyboardLetterA')),
      // User navigates the keyboard (3 letter presses)
      keyStep('Right', snap('keyboardLetterA'), snap('keyboardLetterB')),
      keyStep('Select', snap('keyboardLetterB'), snap('keyboardLetterB')),
      keyStep('Down', snap('keyboardLetterB'), snap('keyboardSubmit')),
      // Submit press: focus exits the keyboard back to emailField
      keyStep('Select', snap('keyboardSubmit'), snap('passwordField')),
      // Continue with another action
      keyStep('Down', snap('passwordField'), snap('signInBtn')),
    ]);

    const result = buildOps(capture, {
      textFields: { emailField: 'script-login' },
    });

    expect(result.textInjections).toBe(1);
    expect(result.keyboardStepsDropped).toBe(3);
    expect(result.ops).toEqual([
      { kind: 'press', key: 'ok' },        // open keyboard
      { kind: 'text', text: 'script-login' },
      { kind: 'press', key: 'ok' },        // submit press out of keyboard
      { kind: 'press', key: 'down' },      // continued action
    ]);
  });

  it('does not collapse when focus is on a non-text-field', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('signInBtn'), snap('keyboardLetterA')),
      keyStep('Right', snap('keyboardLetterA'), snap('keyboardLetterB')),
    ]);

    // signInBtn is NOT in textFields, so no collapse.
    const result = buildOps(capture, {
      textFields: { emailField: 'script-login' },
    });

    expect(result.textInjections).toBe(0);
    expect(result.ops.find(o => o.kind === 'text')).toBeUndefined();
  });

  it('handles multiple text fields independently', () => {
    reset();
    const capture = makeCapture([
      // Email
      keyStep('Select', snap('emailField'), snap('keyboardLetterA')),
      keyStep('Right', snap('keyboardLetterA'), snap('keyboardLetterB')),
      keyStep('Select', snap('keyboardSubmit'), snap('passwordField')),
      // Password
      keyStep('Select', snap('passwordField'), snap('keyboardLetterA')),
      keyStep('Down', snap('keyboardLetterA'), snap('keyboardLetterC')),
      keyStep('Select', snap('keyboardSubmit'), snap('signInBtn')),
    ]);

    const result = buildOps(capture, {
      textFields: { emailField: 'script-login', passwordField: 'script-password' },
    });

    expect(result.textInjections).toBe(2);
    const texts = result.ops.filter(o => o.kind === 'text').map(o => o.text);
    expect(texts).toEqual(['script-login', 'script-password']);
  });
});

// ---------------------------------------------------------------------------
// Credential auto-detection (script-login / script-password)
// ---------------------------------------------------------------------------

describe('buildOps — credential field auto-detection', () => {
  it('emits script-login for fields whose id matches the login pattern', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('emailField'), snap('keyboardLetterA')),
      keyStep('Select', snap('keyboardSubmit'), snap('passwordField')),
    ]);
    const result = buildOps(capture);
    expect(result.ops.find(o => o.kind === 'text')?.text).toBe('script-login');
    expect(result.textInjections).toBe(1);
  });

  it('emits script-password for fields whose id matches the password pattern', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('passwordField'), snap('keyboardLetterA')),
      keyStep('Select', snap('keyboardSubmit'), snap('submitBtn')),
    ]);
    const result = buildOps(capture);
    expect(result.ops.find(o => o.kind === 'text')?.text).toBe('script-password');
  });

  it('matches case-insensitively and on common variants (loginField, userInput, pwd)', () => {
    reset();
    const variants = [
      keyStep('Select', snap('loginField'), snap('keyboardLetterA')),
      keyStep('Select', snap('keyboardSubmit'), snap('userInput')),
      keyStep('Select', snap('userInput'), snap('keyboardLetterA')),
      keyStep('Select', snap('keyboardSubmit'), snap('pwd')),
      keyStep('Select', snap('pwd'), snap('keyboardLetterA')),
      keyStep('Select', snap('keyboardSubmit'), snap('done')),
    ];
    const capture = makeCapture(variants);
    const result = buildOps(capture);
    const texts = result.ops.filter(o => o.kind === 'text').map(o => o.text);
    expect(texts).toEqual(['script-login', 'script-login', 'script-password']);
  });

  it('explicit textFields entry overrides auto-detection', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('emailField'), snap('keyboardLetterA')),
      keyStep('Select', snap('keyboardSubmit'), snap('next')),
    ]);
    // Override: emailField actually wants a literal value, not the cert placeholder.
    const result = buildOps(capture, {
      textFields: { emailField: 'demo@example.com' },
    });
    expect(result.ops.find(o => o.kind === 'text')?.text).toBe('demo@example.com');
  });

  it('respects autoDetectCredentials=false', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('emailField'), snap('keyboardLetterA')),
      keyStep('Right', snap('keyboardLetterA'), snap('keyboardLetterB')),
    ]);
    const result = buildOps(capture, { autoDetectCredentials: false });
    // No collapse — emailField is no longer recognized as a text field.
    expect(result.ops.find(o => o.kind === 'text')).toBeUndefined();
    expect(result.textInjections).toBe(0);
  });

  it('emits empty literal text via explicit empty-string mapping', () => {
    // Edge case: explicit textFields[''] would let the user emit `text:` (no value).
    // Don't test '' specifically because TS forbids empty key — but verify a literal
    // value of '' renders via explicit override.
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('searchBox'), snap('keyboardLetterA')),
      keyStep('Select', snap('keyboardSubmit'), snap('results')),
    ]);
    const result = buildOps(capture, { textFields: { searchBox: '' } });
    expect(result.ops.some(o => o.kind === 'text' && o.text === '')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Wait actions and unsupported actions
// ---------------------------------------------------------------------------

describe('buildOps — wait and unsupported actions', () => {
  it('emits pause for wait actions', () => {
    reset();
    const capture = makeCapture([
      {
        index: 0,
        timestamp: 0,
        action: { type: 'wait', wait_ms: 5000 },
        beforeState: { focusedView: null, timestamp: 0 },
        afterState: { focusedView: null, timestamp: 0 },
        durationMs: 0,
      },
    ]);
    const result = buildOps(capture);
    expect(result.ops).toEqual([{ kind: 'pause', seconds: 5 }]);
  });

  it('emits text op for recorded text actions (native keyboard sessions)', () => {
    reset();
    // Use a neutral focus id so autoDetectCredentials does not interfere.
    const capture = makeCapture([
      keyStep('Select', snap('searchField'), snap('searchField')),
      {
        index: stepIdx++,
        timestamp: clock,
        action: { type: 'text', text: 'breaking bad' },
        beforeState: { focusedView: 'searchField', timestamp: clock },
        afterState: { focusedView: 'searchField', timestamp: clock },
        durationMs: 0,
      },
      keyStep('Down', snap('searchField'), snap('resultsRow')),
    ]);
    const { ops } = buildOps(capture, { autoDetectCredentials: false });
    expect(ops).toEqual([
      { kind: 'press', key: 'ok' },
      { kind: 'text', text: 'breaking bad' },
      { kind: 'press', key: 'down' },
    ]);
  });

  it('warns and skips text action with empty value', () => {
    reset();
    const capture = makeCapture([
      {
        index: 0,
        timestamp: 0,
        action: { type: 'text', text: '' },
        beforeState: { focusedView: null, timestamp: 0 },
        afterState: { focusedView: null, timestamp: 0 },
        durationMs: 0,
      },
    ]);
    const result = buildOps(capture);
    expect(result.ops).toEqual([]);
    expect(result.warnings[0]).toContain('text action has no value');
  });
});

// ---------------------------------------------------------------------------
// Credential injection — TextInputView triggers + flow injection
// ---------------------------------------------------------------------------

describe('buildOps — credential injection', () => {
  it('injects DEFAULT_EMAIL_FLOW when OK lands on a TextInputView with inputType=Text', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('signInBtn'), snap('emailInput', 'TextInputView', { inputType: 'Text' })),
    ]);
    const { ops, textInjections, rfiDetections } = buildOps(capture, {
      loginText: 'user@example.com',
      passwordText: 'MyPass1!',
      autoPauses: false,
    });
    expect(ops).toEqual([
      { kind: 'press', key: 'ok' },                    // captured trigger press
      { kind: 'press', key: 'down' },                  // DEFAULT_EMAIL_FLOW
      { kind: 'press', key: 'ok' },
      { kind: 'press', key: 'ok' },
      { kind: 'text',  text:  'user@example.com' },
      { kind: 'press', key: 'down' },
      { kind: 'press', key: 'down' },
      { kind: 'press', key: 'down' },
      { kind: 'press', key: 'down' },
      { kind: 'press', key: 'ok' },
      { kind: 'press', key: 'ok' },
    ]);
    expect(textInjections).toBe(1);
    expect(rfiDetections).toHaveLength(1);
    expect(rfiDetections[0]).toMatchObject({ type: 'login', textEmitted: 'user@example.com' });
  });

  it('injects DEFAULT_PASSWORD_FLOW when OK lands on a TextInputView with inputType=Password', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('continueBtn'), snap('secretInput', 'TextInputView', { inputType: 'Password' })),
    ]);
    const { ops, textInjections } = buildOps(capture, {
      loginText: 'user@example.com',
      passwordText: 'MyPass1!',
      autoPauses: false,
    });
    expect(ops).toEqual([
      { kind: 'press', key: 'ok' },
      { kind: 'text',  text:  'MyPass1!' },
      { kind: 'press', key: 'down' },
      { kind: 'press', key: 'down' },
      { kind: 'press', key: 'down' },
      { kind: 'press', key: 'down' },
      { kind: 'press', key: 'ok' },
      { kind: 'press', key: 'ok' },
    ]);
    expect(textInjections).toBe(1);
  });

  it('classifies via secureMode=true → password (NativeVoiceTextEditBoxView)', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('btn'), snap(null, 'NativeVoiceTextEditBoxView', { secureMode: true })),
    ]);
    const { ops } = buildOps(capture, { passwordText: 'p', autoPauses: false });
    const texts = ops.filter(o => o.kind === 'text').map(o => o.text);
    expect(texts).toEqual(['p']);
  });

  it('classifies via secureMode=false → email (NativeVoiceTextEditBoxView)', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('btn'), snap(null, 'NativeVoiceTextEditBoxView', { secureMode: false })),
    ]);
    const { ops } = buildOps(capture, { loginText: 'u', autoPauses: false });
    const texts = ops.filter(o => o.kind === 'text').map(o => o.text);
    expect(texts).toEqual(['u']);
  });

  it('emits both halves when email and password triggers both fire', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('signInBtn'), snap('emailInput', 'TextInputView', { inputType: 'Text' })),
      // Imaginary navigation between screens — focus exits the dialog (HomeView is non-credential)
      keyStep('Down', snap('continue'), snap('continue')),
      keyStep('Select', snap('continue'), snap('secretInput', 'TextInputView', { inputType: 'Password' })),
    ]);
    const { ops, textInjections, rfiDetections } = buildOps(capture, {
      loginText: 'U', passwordText: 'P', autoPauses: false,
    });
    const texts = ops.filter(o => o.kind === 'text').map(o => o.text);
    expect(texts).toEqual(['U', 'P']);
    expect(textInjections).toBe(2);
    expect(rfiDetections.map(d => d.type)).toEqual(['login', 'password']);
  });

  it('injects Client2 device flow for recorded OK keys and text-input ids without inputType', () => {
    reset();
    const capture = makeCapture([
      keyStep('OK', snap('authCard', 'OptionButtonView'), snap('emailInput', 'TextInputView')),
      keyStep('OK', snap('emailInput', 'TextInputView'), snap('continueButton', 'ButtonView')),
      keyStep('OK', snap('continueButton', 'ButtonView'), snap('secretInput', 'TextInputView')),
      keyStep('OK', snap('secretInput', 'TextInputView'), snap('continueButton', 'ButtonView')),
      keyStep('OK', snap('continueButton', 'ButtonView'), { _hid: '3589', id: '', name: 'ButtonView' }),
    ]);

    const { ops, textInjections, rfiDetections } = buildOps(capture, {
      loginText: 'user@example.com',
      passwordText: 'MyPass1!',
      autoPauses: false,
    });

    expect(ops.filter(o => o.kind === 'text').map(o => o.text)).toEqual(['user@example.com', 'MyPass1!']);
    expect(textInjections).toBe(2);
    expect(rfiDetections.map(d => d.type)).toEqual(['login', 'password']);
    expect(ops.filter(o => o.kind === 'press').map(o => o.key)).toEqual([
      'ok', 'down', 'ok', 'ok', 'down', 'down', 'down', 'down', 'ok', 'ok',
      'ok', 'down', 'down', 'down', 'down', 'ok', 'ok',
    ]);
  });

  it('does not preserve long auto-pauses from RFI dialog steps skipped after credential injection', () => {
    reset();
    const capture = makeCapture([
      keyStep('OK', snap('authCard', 'OptionButtonView'), snap('emailInput', 'TextInputView')),
      keyStep('OK', snap('emailInput', 'TextInputView'), snap('continueButton', 'ButtonView'), { gapBeforeMs: 9000 }),
      keyStep('OK', snap('continueButton', 'ButtonView'), snap('secretInput', 'TextInputView'), { gapBeforeMs: 9000 }),
    ]);

    const { ops } = buildOps(capture, {
      loginText: 'user@example.com',
      passwordText: 'MyPass1!',
      autoPauses: true,
    });

    expect(ops).not.toContainEqual({ kind: 'pause', seconds: 9 });
    expect(ops.filter(o => o.kind === 'text').map(o => o.text)).toEqual(['user@example.com', 'MyPass1!']);
  });

  it('substitutes LOGIN / PASSWORD tokens from --credential-flow override', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('btn'), snap('emailInput', 'TextInputView', { inputType: 'Email' })),
      keyStep('Select', snap('btn'), snap('secretInput', 'TextInputView', { inputType: 'Password' })),
    ]);
    const customFlow = [
      { kind: 'press', key: 'down' } as const,
      { kind: 'press', key: 'ok' } as const,
      { kind: 'press', key: 'ok' } as const,         // extra ok — Client2 variant
      { kind: 'text',  text:  'LOGIN' } as const,
      { kind: 'press', key: 'down' } as const,
      { kind: 'press', key: 'down' } as const,
      { kind: 'press', key: 'down' } as const,
      { kind: 'press', key: 'down' } as const,
      { kind: 'press', key: 'ok' } as const,
      { kind: 'text',  text:  'PASSWORD' } as const,
      { kind: 'press', key: 'down' } as const,
      { kind: 'press', key: 'down' } as const,
      { kind: 'press', key: 'down' } as const,
      { kind: 'press', key: 'down' } as const,
      { kind: 'press', key: 'ok' } as const,
      { kind: 'press', key: 'ok' } as const,         // extra ok — Client2 variant
    ];
    const { ops } = buildOps(capture, {
      credentialFlow: customFlow,
      loginText: 'user@example.com',
      passwordText: 'MyPass1!',
      autoPauses: false,
    });
    const pressKeys = ops.filter(o => o.kind === 'press').map(o => o.key);
    // Email half: trigger ok + down + ok + ok + (text) + down*4 + ok
    // Password half: trigger ok + (text) + down*4 + ok + ok
    expect(pressKeys).toEqual([
      'ok', 'down', 'ok', 'ok', 'down', 'down', 'down', 'down', 'ok',
      'ok', 'down', 'down', 'down', 'down', 'ok', 'ok',
    ]);
    expect(ops.filter(o => o.kind === 'text').map(o => o.text)).toEqual(['user@example.com', 'MyPass1!']);
  });

  it('skips phantom in-dialog steps after injection (TextInputView/ButtonView/empty id)', () => {
    reset();
    const capture = makeCapture([
      // Trigger
      keyStep('Select', snap('signInBtn'), snap('emailInput', 'TextInputView', { inputType: 'Text' })),
      // Phantom: empty id, ButtonView class
      keyStep('Select', { _hid: null, id: '', name: 'ButtonView' }, { _hid: null, id: '', name: 'TextInputView' }),
      // Phantom: empty id, TextInputView class
      keyStep('Select', { _hid: null, id: '', name: 'TextInputView' }, { _hid: null, id: '', name: 'ButtonView' }),
      // Real next step (focus exits dialog)
      keyStep('Down', snap('homeBtn'), snap('homeBtn')),
    ]);
    const { ops } = buildOps(capture, { loginText: 'u', autoPauses: false });
    const pressKeys = ops.filter(o => o.kind === 'press').map(o => o.key);
    // 1 trigger ok + 9 press ops from default email flow + 1 final 'down' from real next step
    expect(pressKeys).toEqual(['ok', 'down', 'ok', 'ok', 'down', 'down', 'down', 'down', 'ok', 'ok', 'down']);
  });

  it('does not inject when --useWithRfi is false (capture flows through verbatim)', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('btn'), snap('emailInput', 'TextInputView', { inputType: 'Text' })),
    ]);
    const { ops, textInjections } = buildOps(capture, { useWithRfi: false, autoPauses: false });
    expect(ops).toEqual([{ kind: 'press', key: 'ok' }]);
    expect(textInjections).toBe(0);
  });

  it('default useWithRfi=true: injection fires even without --login-text (uses script-login placeholder)', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('btn'), snap('emailInput', 'TextInputView', { inputType: 'Text' })),
    ]);
    const { ops, textInjections } = buildOps(capture, { autoPauses: false });
    const texts = ops.filter(o => o.kind === 'text').map(o => o.text);
    expect(texts).toEqual(['script-login']);
    expect(textInjections).toBe(1);
  });

  it('idempotent: a second qualifying email trigger after injection falls through', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('btn'), snap('emailInput', 'TextInputView', { inputType: 'Text' })),
      // Walk back into the email field — should NOT re-inject
      keyStep('Down', snap('continueBtn'), snap('continueBtn')),
      keyStep('Select', snap('btn'), snap('emailInput', 'TextInputView', { inputType: 'Text' })),
    ]);
    const { ops, textInjections } = buildOps(capture, { loginText: 'U', autoPauses: false });
    const texts = ops.filter(o => o.kind === 'text').map(o => o.text);
    expect(texts).toEqual(['U']);  // injected once
    expect(textInjections).toBe(1);
    // The trailing Select still emits a normal press: ok
    expect(ops[ops.length - 1]).toEqual({ kind: 'press', key: 'ok' });
  });

  it('does not classify a snapshot whose name is not a known text-input class', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('btn'), snap('searchInput', 'CustomSearchView', { inputType: 'Text' })),
    ]);
    const { ops, textInjections } = buildOps(capture, { loginText: 'U', autoPauses: false });
    expect(ops).toEqual([{ kind: 'press', key: 'ok' }]);
    expect(textInjections).toBe(0);
  });
});


// ---------------------------------------------------------------------------
// secretInput detection (password pattern includes 'secret')
// ---------------------------------------------------------------------------

describe('buildOps — secretInput password detection', () => {
  it('matches secretInput as a password field in text-field collapse', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('secretInput'), snap('keyboardLetterA')),
      keyStep('Select', snap('keyboardSubmit'), snap('submitBtn')),
    ]);
    const { ops } = buildOps(capture);
    expect(ops.find(o => o.kind === 'text')?.text).toBe('script-password');
  });
});

describe('buildOps — navigate and other unsupported actions', () => {
  it('skips navigate actions with a warning', () => {
    reset();
    const capture = makeCapture([
      {
        index: 0,
        timestamp: 0,
        action: { type: 'navigate', target_hid: '1234' },
        beforeState: { focusedView: null, timestamp: 0 },
        afterState: { focusedView: null, timestamp: 0 },
        durationMs: 0,
      },
      keyStep('Down', snap('home'), snap('row1')),
    ]);
    const result = buildOps(capture);
    expect(result.warnings.length).toBe(1);
    expect(result.warnings[0]).toContain('navigate');
    expect(result.ops).toEqual([{ kind: 'press', key: 'down' }]);
  });
});

// ---------------------------------------------------------------------------
// Verify ops from assertion actions
// ---------------------------------------------------------------------------

describe('buildOps — verify ops from assertion actions', () => {
  function assertionStep(tool: string, args: Record<string, unknown>): RaspCapturedStep {
    return {
      index: stepIdx++,
      timestamp: clock,
      action: { type: 'assertion', assertion: { tool, args } },
      beforeState: { focusedView: null, timestamp: clock },
      afterState: { focusedView: null, timestamp: clock },
      durationMs: 0,
    };
  }

  it('maps verify_screen_loaded with id and regex', () => {
    reset();
    const capture = makeCapture([assertionStep('verify_screen_loaded', { id: 'home', regex: 'Welcome' })]);
    const result = buildOps(capture);
    expect(result.ops).toEqual([
      { kind: 'verify_screen_loaded', screenId: 'home', screenRegex: 'Welcome' },
    ]);
    expect(result.verifyOpsEmitted).toBe(1);
  });

  it('maps verify_focused_element_label and verify_element_focused_by_tag', () => {
    reset();
    const capture = makeCapture([
      assertionStep('verify_focused_element_label', { label: 'Sign In' }),
      assertionStep('verify_element_focused_by_tag', { tag: 'signInBtn' }),
    ]);
    const result = buildOps(capture);
    expect(result.ops).toEqual([
      { kind: 'verify_focused_element_label', label: 'Sign In' },
      { kind: 'verify_element_focused_by_tag', tag: 'signInBtn' },
    ]);
  });

  it('maps boolean-valued verify ops with default true', () => {
    reset();
    const capture = makeCapture([
      assertionStep('verify_is_playing', {}),
      assertionStep('verify_channel_loaded', {}),
      assertionStep('verify_is_not_playing', { expected: false }),
    ]);
    const result = buildOps(capture);
    expect(result.ops[0]).toEqual({ kind: 'verify_is_playing', truthy: true });
    expect(result.ops[1]).toEqual({ kind: 'verify_channel_loaded', truthy: true });
    expect(result.ops[2]).toEqual({ kind: 'verify_is_not_playing', truthy: false });
  });

  it('warns on unrecognized assertion tool', () => {
    reset();
    const capture = makeCapture([assertionStep('verify_made_up_thing', {})]);
    const result = buildOps(capture);
    expect(result.ops).toHaveLength(0);
    expect(result.warnings[0]).toContain('verify_made_up_thing');
  });
});

// ---------------------------------------------------------------------------
// autoVerifyFocus
// ---------------------------------------------------------------------------

describe('buildOps — autoVerifyFocus', () => {
  it('emits verify_element_focused_by_tag after each press when enabled', () => {
    reset();
    const capture = makeCapture([
      keyStep('Right', snap('home'), snap('signInBtn')),
      keyStep('Down', snap('signInBtn'), snap('emailField')),
    ]);
    const result = buildOps(capture, { autoVerifyFocus: true });
    expect(result.ops).toEqual([
      { kind: 'press', key: 'right' },
      { kind: 'verify_element_focused_by_tag', tag: 'signInBtn' },
      { kind: 'press', key: 'down' },
      { kind: 'verify_element_focused_by_tag', tag: 'emailField' },
    ]);
    expect(result.verifyOpsEmitted).toBe(2);
  });

  it('falls back to verify_focused_element_label when only name is available', () => {
    reset();
    const capture = makeCapture([
      keyStep('Right', snap(null, 'Home'), snap(null, 'Sign In Button')),
    ]);
    const result = buildOps(capture, { autoVerifyFocus: true });
    expect(result.ops[1]).toEqual({ kind: 'verify_focused_element_label', label: 'Sign In Button' });
  });

  it('emits a verify after the keyboard-submit press in a text-field collapse', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('emailField'), snap('keyboardLetterA')),
      keyStep('Down', snap('keyboardLetterA'), snap('keyboardSubmit')),
      keyStep('Select', snap('keyboardSubmit'), snap('passwordField')),
    ]);
    const result = buildOps(capture, {
      textFields: { emailField: 'script-login' },
      autoVerifyFocus: true,
    });
    // Final op is the verify on the focus we landed on after keyboard exit
    const last = result.ops[result.ops.length - 1];
    expect(last).toEqual({ kind: 'verify_element_focused_by_tag', tag: 'passwordField' });
  });
});

// ---------------------------------------------------------------------------
// Channel resolution from debugContext
// ---------------------------------------------------------------------------

describe('exportRaspFromCapture — channel resolution', () => {
  it('uses options.channelName when supplied', () => {
    reset();
    const capture = makeCapture([keyStep('Down', snap('a'), snap('b'))]);
    const { yaml } = exportRaspFromCapture(capture, {
      channelName: 'OptChannel',
      includeHeader: false,
    });
    expect(yaml).toContain('"OptChannel": "dev"');
  });

  it('falls back to capture.initialState.debugContext.channel', () => {
    reset();
    const steps = [keyStep('Down', snap('a'), snap('b'))];
    const capture: RaspInputCapture = {
      ...makeCapture(steps),
      initialState: {
        focusedView: 'a',
        focusSnapshot: snap('a'),
        debugContext: { channel: { name: 'CtxChannel', mode: 'dev' } },
      },
    };
    const result = exportRaspFromCapture(capture, { includeHeader: false });
    expect(result.yaml).toContain('"CtxChannel": "dev"');
    // No "no channel info" warning
    expect(result.warnings.some(w => w.includes('No channel info'))).toBe(false);
  });

  it('warns and omits launch when no channel info is available', () => {
    reset();
    const capture = makeCapture([keyStep('Down', snap('a'), snap('b'))]);
    const result = exportRaspFromCapture(capture, { includeHeader: false });
    expect(result.warnings.some(w => w.includes('No channel info'))).toBe(true);
    expect(result.yaml).not.toContain('- launch:');
    expect(result.yaml).not.toContain('channels:');
  });
});

// ---------------------------------------------------------------------------
// Render — press and verify ops produce expected YAML
// ---------------------------------------------------------------------------

describe('exportRaspFromCapture — YAML rendering of press and verify ops', () => {
  it('renders repeated presses as separate instructions', () => {
    reset();
    const capture = makeCapture([
      keyStep('Down', snap('a'), snap('b')),
      keyStep('Down', snap('b'), snap('c')),
      keyStep('Down', snap('c'), snap('d')),
    ]);
    const { yaml } = exportRaspFromCapture(capture, { includeHeader: false });
    const presses = (yaml.match(/- press: down/g) ?? []).length;
    expect(presses).toBe(3);
    expect(yaml).not.toMatch(/count:/);
  });

  it('renders verify ops in YAML', () => {
    reset();
    const capture = makeCapture([
      keyStep('Right', snap('home'), snap('signInBtn')),
    ]);
    const { yaml } = exportRaspFromCapture(capture, {
      autoVerifyFocus: true,
      includeHeader: false,
    });
    expect(yaml).toMatch(/- verify_element_focused_by_tag:\s*\n\s+tag: "signInBtn"/);
  });

  it('renders launch with media_type when provided', () => {
    reset();
    const capture = makeCapture([keyStep('Down', snap('a'), snap('b'))]);
    const { yaml } = exportRaspFromCapture(capture, {
      channelName: 'C',
      contentId: 'cid',
      launchMediaType: 'movie',
      includeHeader: false,
    });
    expect(yaml).toMatch(/- launch:\s*\n\s+channel_name: "C"\s*\n\s+content_id: "cid"\s*\n\s+media_type: "movie"/);
  });
});

// ---------------------------------------------------------------------------
// Full YAML rendering
// ---------------------------------------------------------------------------

describe('exportRaspFromCapture — YAML output', () => {
  it('emits the expected RASP structure for a simple capture', () => {
    reset();
    const capture = makeCapture([
      keyStep('Right', snap('home'), snap('signInBtn')),
      keyStep('Select', snap('signInBtn'), snap('signInScreen'), { gapBeforeMs: 3500 }),
    ]);

    const { yaml } = exportRaspFromCapture(capture, {
      channelName: 'My Channel',
      contentId: 'abc123',
      includeHeader: false,
    });

    // Tolerant whitespace match: assert the meaningful lines are present in order.
    expect(yaml).toContain('params:');
    expect(yaml).toContain('rasp_version: 1');
    expect(yaml).toContain('default_keypress_wait: 2');
    expect(yaml).toContain('"My Channel": "dev"');
    expect(yaml).toContain('steps:');

    // The launch + content_id block.
    expect(yaml).toMatch(/- launch:\s*\n\s+channel_name: "My Channel"\s*\n\s+content_id: "abc123"/);
    expect(yaml).toContain('- pause: 3'); // initial pause
    expect(yaml).toContain('- press: right');
    expect(yaml).toContain('- press: ok');
    expect(yaml).toContain('- pause: 4'); // auto-pause from 3500ms gap, rounded
  });

  it('includes a header comment by default and lists ops count', () => {
    reset();
    const capture = makeCapture([keyStep('Down', snap('home'), snap('row1'))]);
    const { yaml } = exportRaspFromCapture(capture);
    expect(yaml.startsWith('# Generated from capture rec_test')).toBe(true);
    expect(yaml).toContain('Captured steps: 1 → RASP ops: 1');
  });

  it('returns warnings and stats alongside the YAML', () => {
    reset();
    const capture = makeCapture([
      keyStep('Down', snap('home'), snap('row1')),
      keyStep('Banana' as 'Select', snap('row1'), snap('row1')),
    ]);
    const result = exportRaspFromCapture(capture);
    expect(result.warnings.some(w => w.includes('Banana'))).toBe(true);
    expect(result.stats.capturedSteps).toBe(2);
    expect(result.stats.raspOps).toBe(1); // Banana skipped
  });

  it('quotes YAML scalars that contain special characters', () => {
    reset();
    const capture = makeCapture([
      keyStep('Select', snap('searchInput'), snap('Keyboard')),
    ]);

    const { yaml } = exportRaspFromCapture(capture, {
      channelName: 'My: Channel #1',
      contentId: 'abc:123 # comment',
      textFields: { searchInput: '  hello: #world  ' },
      includeHeader: false,
    });

    expect(yaml).toContain('"My: Channel #1": "dev"');
    expect(yaml).toContain('channel_name: "My: Channel #1"');
    expect(yaml).toContain('content_id: "abc:123 # comment"');
    expect(yaml).toContain('text: "  hello: #world  "');
    expect(validateRaspYaml(yaml).valid).toBe(true);
  });
});

describe('parseRaspScript', () => {
  it('parses exported channel names that contain spaces', () => {
    const yaml = `params:
    rasp_version: 1
    default_keypress_wait: 2
    channels:
        My Channel: dev
steps:
    - press: ok
`;
    const parsed = parseRaspScript(yaml);
    expect(parsed.channelName).toBe('My Channel');
    expect(parsed.channelMode).toBe('dev');
  });

  it('parses quoted exported channel names and scalar values', () => {
    const yaml = `params:
    rasp_version: 1
    default_keypress_wait: 2
    channels:
        "My: Channel #1": "dev"
steps:
    - launch:
          channel_name: "My: Channel #1"
    - text: "  hello: #world  "
`;
    const parsed = parseRaspScript(yaml);
    expect(parsed.channelName).toBe('My: Channel #1');
    expect(parsed.channelMode).toBe('dev');
    expect(parsed.steps[0].fields.channel_name).toBe('My: Channel #1');
    expect(parsed.steps[1].inlineValue).toBe('  hello: #world  ');
  });
});

// ---------------------------------------------------------------------------
// Sign-in flow integration test (mirrors the real fixture in spirit)
// ---------------------------------------------------------------------------

describe('exportRaspFromCapture — sign-in flow integration', () => {
  it('produces a RASP that resembles a hand-written sign-in script', () => {
    reset();
    const capture = makeCapture([
      // Navigate to sign-in
      keyStep('Right', snap('home'), snap('signInBtn')),
      keyStep('Select', snap('signInBtn'), snap('signInScreen'), { gapBeforeMs: 3000 }),
      keyStep('Down', snap('signInScreen'), snap('emailField')),
      // Enter email
      keyStep('Select', snap('emailField'), snap('keyboardLetterA')),
      keyStep('Right', snap('keyboardLetterA'), snap('keyboardLetterB')),
      keyStep('Down', snap('keyboardLetterB'), snap('keyboardSubmit')),
      keyStep('Select', snap('keyboardSubmit'), snap('passwordField')),
      // Enter password
      keyStep('Select', snap('passwordField'), snap('keyboardLetterA')),
      keyStep('Right', snap('keyboardLetterA'), snap('keyboardLetterB')),
      keyStep('Down', snap('keyboardLetterB'), snap('keyboardSubmit')),
      keyStep('Select', snap('keyboardSubmit'), snap('submitBtn')),
      // Submit
      keyStep('Select', snap('submitBtn'), snap('homeScreen'), { gapBeforeMs: 5000 }),
    ]);

    const result = exportRaspFromCapture(capture, {
      channelName: 'Test Channel',
      contentId: 'xyz',
      textFields: {
        emailField: 'script-login',
        passwordField: 'script-password',
      },
      includeHeader: false,
    });

    // Both placeholders appear, in order.
    const yamlLines = result.yaml.split('\n').map(l => l.trim());
    const loginIdx = yamlLines.findIndex(l => l === '- text: "script-login"');
    const passwordIdx = yamlLines.findIndex(l => l === '- text: "script-password"');
    expect(loginIdx).toBeGreaterThan(0);
    expect(passwordIdx).toBeGreaterThan(loginIdx);

    // Final auto-pause (5000ms gap) should appear before the submit Select.
    expect(result.stats.autoPausesInserted).toBeGreaterThanOrEqual(2); // signInScreen load + submit wait
    expect(result.stats.textInjections).toBe(2);
    // Each keyboard run had one letter step that should be dropped.
    expect(result.stats.keyboardStepsDropped).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// validateRaspYaml
// ---------------------------------------------------------------------------

const MINIMAL_VALID = `
params:
    rasp_version: 1
    default_keypress_wait: 2
steps:
    - press: ok
`;

describe('validateRaspYaml — valid scripts', () => {
  it('accepts a minimal valid script', () => {
    const r = validateRaspYaml(MINIMAL_VALID);
    expect(r.valid).toBe(true);
    expect(r.errors).toHaveLength(0);
  });

  it('accepts all valid key names', () => {
    const keys = ['up', 'down', 'left', 'right', 'ok', 'back', 'home', 'play', 'pause', 'stop', 'reverse', 'forward', 'repeat', 'info', 'search', 'options'];
    for (const key of keys) {
      const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - press: ${key}\n`;
      const r = validateRaspYaml(yaml);
      expect(r.valid, `key "${key}" should be valid`).toBe(true);
    }
  });

  it('accepts loop with count', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - loop:\n          count: 3\n`;
    expect(validateRaspYaml(yaml).valid).toBe(true);
  });

  it('accepts wait_for_player_state', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - wait_for_player_state:\n          state: playing\n`;
    expect(validateRaspYaml(yaml).valid).toBe(true);
  });

  it('accepts validate_streaming', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - validate_streaming:\n          duration: 30\n`;
    expect(validateRaspYaml(yaml).valid).toBe(true);
  });

  it('accepts channel_tile_order', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - channel_tile_order:\n`;
    expect(validateRaspYaml(yaml).valid).toBe(true);
  });

  it('accepts launch with channel_name', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - launch:\n          channel_name: MyApp\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(true);
  });

  it('accepts verify_is_playing: true', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - verify_is_playing: true\n`;
    expect(validateRaspYaml(yaml).valid).toBe(true);
  });

  it('accepts comments and blank lines', () => {
    const yaml = `# A comment\nparams:\n    rasp_version: 1\n    default_keypress_wait: 2\n\nsteps:\n    # another comment\n    - press: ok\n`;
    expect(validateRaspYaml(yaml).valid).toBe(true);
  });
});

describe('validateRaspYaml — errors', () => {
  it('errors on missing rasp_version', () => {
    const yaml = `params:\n    default_keypress_wait: 2\nsteps:\n    - press: ok\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('rasp_version'))).toBe(true);
  });

  it('errors on invalid press key', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - press: Select\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('"Select"'))).toBe(true);
  });

  it('errors on empty text op', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - text:\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('text'))).toBe(true);
  });

  it('errors on non-numeric pause', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - pause: abc\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('pause'))).toBe(true);
  });

  it('errors on launch without channel_name', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - launch:\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('channel_name'))).toBe(true);
  });

  it('errors on unknown op type', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - jump: somewhere\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('"jump"'))).toBe(true);
  });

  it('errors on verify_is_playing with non-boolean value', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - verify_is_playing: yes\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(false);
  });

  it('errors on loop with non-integer count', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - loop:\n          count: 1.5\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('count'))).toBe(true);
  });
});

describe('validateRaspYaml — warnings', () => {
  it('warns when default_keypress_wait is absent', () => {
    const yaml = `params:\n    rasp_version: 1\nsteps:\n    - press: ok\n`;
    const r = validateRaspYaml(yaml);
    expect(r.warnings.some(w => w.includes('default_keypress_wait'))).toBe(true);
  });

  it('warns on rasp_version other than 1', () => {
    const yaml = `params:\n    rasp_version: 2\n    default_keypress_wait: 2\nsteps:\n    - press: ok\n`;
    const r = validateRaspYaml(yaml);
    expect(r.warnings.some(w => w.includes('rasp_version'))).toBe(true);
  });

  it('roundtrip: exported RASP is valid', () => {
    const capture: import('./rasp-input-capture').RaspInputCapture = {
      id: 'test-1', name: 'roundtrip', steps: [], appId: 'test', capturedAt: 0, initialState: { focusedView: null },
    };
    const { yaml } = exportRaspFromCapture(capture, { channelName: 'MyApp', includeHeader: false });
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(true);
  });

  it('warns when loop has no count', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - loop:\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(true);
    expect(r.warnings.some(w => w.includes('count'))).toBe(true);
  });

  it('warns when wait_for_player_state has no state', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - wait_for_player_state:\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(true);
    expect(r.warnings.some(w => w.includes('wait_for_player_state'))).toBe(true);
  });

  it('warns when launch has no content_id', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - launch:\n          channel_name: MyApp\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(true);
    expect(r.warnings.some(w => w.includes('content_id'))).toBe(true);
  });

  it('warns when launch has no media_type', () => {
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n    - launch:\n          channel_name: MyApp\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(true);
    expect(r.warnings.some(w => w.includes('media_type'))).toBe(true);
  });

  it('warns when there are more than 10 pause steps', () => {
    const pauses = Array.from({ length: 11 }, () => '    - pause: 1').join('\n');
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n${pauses}\n`;
    const r = validateRaspYaml(yaml);
    expect(r.valid).toBe(true);
    expect(r.warnings.some(w => w.includes('11 pause'))).toBe(true);
  });

  it('does not warn about excessive pauses for 10 or fewer', () => {
    const pauses = Array.from({ length: 10 }, () => '    - pause: 1').join('\n');
    const yaml = `params:\n    rasp_version: 1\n    default_keypress_wait: 2\nsteps:\n${pauses}\n`;
    const r = validateRaspYaml(yaml);
    expect(r.warnings.some(w => w.includes('pause steps'))).toBe(false);
  });
});
