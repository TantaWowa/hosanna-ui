import { beforeEach, describe, expect, it } from 'vitest';
import {
  FocusDevRelayClientBase,
  isRemoteDebugCvRecordingEnabled,
  isRemoteDebugRecordingRelayEnabled,
  isRemoteDebugScreenRecordingEnabled,
  relayFocusedViewSnapshot,
  relayFocusKeyDown,
  setFocusDevRelay,
  type FocusSnapshotRelayPayload,
} from './focus-dev-relay';

/**
 * Vitest + setupTests set recording flags true by default so `setFocusDevRelay` stores
 * clients and relay entrypoints run. Individual tests can override global flag values.
 */
const sampleFocus: FocusSnapshotRelayPayload = {
  id: 'v1',
  _hid: 'hid-1',
  name: 'ExampleView',
};

/** Test double: extends nominal base (same pattern as RemoteDebugClient). */
class RecordingRelayClient extends FocusDevRelayClientBase {
  keyEvents: Array<{ keyName: string; focus: FocusSnapshotRelayPayload }> = [];
  focusEvents: FocusSnapshotRelayPayload[] = [];

  relayOnKeyDown(keyName: string, focus: FocusSnapshotRelayPayload): void {
    this.keyEvents.push({ keyName, focus });
  }

  relayOnFocusedViewChanged(focus: FocusSnapshotRelayPayload): void {
    this.focusEvents.push(focus);
  }
}

function setRecordingFlags(cv: boolean, screen: boolean): void {
  (global as unknown as Record<string, unknown>).__REMOTE_DEBUG_CV_RECORDING__ = cv;
  (global as unknown as Record<string, unknown>).__REMOTE_DEBUG_SCREEN_RECORDING__ = screen;
  (globalThis as unknown as Record<string, unknown>).__REMOTE_DEBUG_CV_RECORDING__ = cv;
  (globalThis as unknown as Record<string, unknown>).__REMOTE_DEBUG_SCREEN_RECORDING__ = screen;
}

describe('focus-dev-relay', () => {
  beforeEach(() => {
    setRecordingFlags(true, true);
    setFocusDevRelay(undefined);
  });

  it('reports CV and screen recording relay capabilities independently', () => {
    setRecordingFlags(true, false);
    expect(isRemoteDebugCvRecordingEnabled()).toBe(true);
    expect(isRemoteDebugScreenRecordingEnabled()).toBe(false);
    expect(isRemoteDebugRecordingRelayEnabled()).toBe(true);

    setRecordingFlags(false, true);
    expect(isRemoteDebugCvRecordingEnabled()).toBe(false);
    expect(isRemoteDebugScreenRecordingEnabled()).toBe(true);
    expect(isRemoteDebugRecordingRelayEnabled()).toBe(true);

    setRecordingFlags(false, false);
    expect(isRemoteDebugRecordingRelayEnabled()).toBe(false);
  });

  it('stores client when setFocusDevRelay is called and dispatches key events to relayOnKeyDown', () => {
    const client = new RecordingRelayClient();
    setFocusDevRelay(client);
    relayFocusKeyDown('OK', sampleFocus);
    expect(client.keyEvents).toEqual([{ keyName: 'OK', focus: sampleFocus }]);
    expect(client.focusEvents).toEqual([]);
  });

  it('dispatches focus snapshots to relayOnFocusedViewChanged', () => {
    const client = new RecordingRelayClient();
    setFocusDevRelay(client);
    relayFocusedViewSnapshot(sampleFocus);
    expect(client.focusEvents).toEqual([sampleFocus]);
    expect(client.keyEvents).toEqual([]);
  });

  it('clears client when setFocusDevRelay(undefined) and relay calls become no-ops', () => {
    const client = new RecordingRelayClient();
    setFocusDevRelay(client);
    relayFocusKeyDown('Back', sampleFocus);
    expect(client.keyEvents.length).toBe(1);

    setFocusDevRelay(undefined);
    relayFocusKeyDown('OK', sampleFocus);
    relayFocusedViewSnapshot(sampleFocus);

    expect(client.keyEvents.length).toBe(1);
    expect(client.focusEvents.length).toBe(0);
  });

  it('replaces client when setFocusDevRelay is called again', () => {
    const first = new RecordingRelayClient();
    const second = new RecordingRelayClient();
    setFocusDevRelay(first);
    setFocusDevRelay(second);
    relayFocusKeyDown('Down', sampleFocus);
    expect(first.keyEvents).toEqual([]);
    expect(second.keyEvents).toEqual([{ keyName: 'Down', focus: sampleFocus }]);
  });
});
