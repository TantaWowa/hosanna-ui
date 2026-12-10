/**
 * Optional dev-time hooks from {@link FocusManager} — no debugger types here.
 * {@link BaseApp} wires this to RemoteDebugClient when remote debug is enabled.
 */

export interface FocusSnapshotRelayPayload {
  id: string;
  _hid: string;
  /** `constructor.name` of the view */
  name: string;
}

/**
 * Structural contract for focus relay clients. Prefer extending {@link FocusDevRelayClientBase} so
 * plain object literals cannot be passed to {@link setFocusDevRelay}.
 *
 * Methods use an explicit `this` parameter to discourage APIs that are not real instance methods
 * (Roku transpilation relies on prototype-style dispatch from `FocusManager`).
 */
export interface IFocusDevRelayClient {
  relayOnKeyDown(this: IFocusDevRelayClient, keyName: string, focus: FocusSnapshotRelayPayload): void;
  relayOnFocusedViewChanged(this: IFocusDevRelayClient, focus: FocusSnapshotRelayPayload): void;
}

/**
 * Base class for relay clients. The private field provides nominal typing: only subclasses are
 * accepted by {@link setFocusDevRelay} (not arbitrary `{ relayOnKeyDown() {} }` objects).
 *
 * Implement abstract methods as **class methods**, not arrow fields, so BrightScript emits stable
 * `instance.method(...)` calls.
 */
export abstract class FocusDevRelayClientBase implements IFocusDevRelayClient {
  /** Nominal tag — not used at runtime beyond instance shape; blocks structural object literals. */
  private readonly __focusDevRelayClientTag = true;

  abstract relayOnKeyDown(keyName: string, focus: FocusSnapshotRelayPayload): void;
  abstract relayOnFocusedViewChanged(focus: FocusSnapshotRelayPayload): void;
}

let relayClient: FocusDevRelayClientBase | undefined;

export function isRemoteDebugCvRecordingEnabled(): boolean {
  if (__REMOTE_DEBUG_CV_RECORDING__) return true;
  return false;
}

export function isRemoteDebugScreenRecordingEnabled(): boolean {
  if (__REMOTE_DEBUG_SCREEN_RECORDING__) return true;
  return false;
}

export function isRemoteDebugRecordingRelayEnabled(): boolean {
  if (__REMOTE_DEBUG_CV_RECORDING__) return true;
  if (__REMOTE_DEBUG_SCREEN_RECORDING__) return true;
  return false;
}

export function setFocusDevRelay(client: FocusDevRelayClientBase | undefined): void {
  // Do not use `flag ? a : b` here: the transpiler lowers that ternary to `hs_truthy(__FLAG__)`
  // without defining `__FLAG__` in BrightScript. A flag-only `if` (no else) is folded at compile time.
  relayClient = undefined;
  if (__REMOTE_DEBUG_CV_RECORDING__) {
    relayClient = client;
  }
  if (__REMOTE_DEBUG_SCREEN_RECORDING__) {
    relayClient = client;
  }
}

/** Key down (pressed === true path) — when a remote-debug recording build flag is on. */
export function relayFocusKeyDown(keyName: string, focus: FocusSnapshotRelayPayload): void {
  if (!isRemoteDebugRecordingRelayEnabled()) return;
  // Call method on client directly — avoids closure issues on Roku.
  const c = relayClient;
  if (c == null) return;
  c.relayOnKeyDown(keyName, focus);
}

/** Focus moved to another view — when a remote-debug recording build flag is on. */
export function relayFocusedViewSnapshot(focus: FocusSnapshotRelayPayload): void {
  if (!isRemoteDebugRecordingRelayEnabled()) return;
  const c = relayClient;
  if (c == null) return;
  c.relayOnFocusedViewChanged(focus);
}
