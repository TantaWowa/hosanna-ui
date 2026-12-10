import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocketMessageEnum } from '../types';
import {
  recordPlatformWarning,
  requestDiagnosticCommand,
  resetDiagnosticsStoreForTests,
  useDiagnosticsStore,
} from './diagnostics-store';
import { sendMessageToServer } from '../utils/socketUtils';

vi.mock('../utils/socketUtils', () => ({
  sendMessageToServer: vi.fn(),
}));

describe('diagnostics-store', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDiagnosticsStoreForTests();
  });

  it('sends diagnostic commands and marks them loading', () => {
    requestDiagnosticCommand(WebSocketMessageEnum.GetAppStructure);

    expect(sendMessageToServer).toHaveBeenCalledWith(WebSocketMessageEnum.GetAppStructure, undefined);
    expect(useDiagnosticsStore.getState().loadingByCommand[WebSocketMessageEnum.GetAppStructure]).toBe(true);
  });

  it('stores command responses and clears loading state', () => {
    const payload = { appType: 'springboard', currentFocus: { viewId: 'home' } };

    useDiagnosticsStore.getState().setDiagnosticResponse(WebSocketMessageEnum.GetAppStructure, payload);

    const entry = useDiagnosticsStore.getState().responses[WebSocketMessageEnum.GetAppStructure];
    expect(entry?.data).toEqual(payload);
    expect(entry?.receivedAt).toEqual(expect.any(Number));
    expect(useDiagnosticsStore.getState().loadingByCommand[WebSocketMessageEnum.GetAppStructure]).toBe(false);
  });

  it('groups repeated platform-only API warnings by message and app id', () => {
    recordPlatformWarning(
      "[hsPlatforms] Player.nativeThing is declared for platforms [web] but was used on 'roku'.",
      'app-1'
    );
    recordPlatformWarning(
      "[hsPlatforms] Player.nativeThing is declared for platforms [web] but was used on 'roku'.",
      'app-1'
    );

    expect(useDiagnosticsStore.getState().platformWarnings).toEqual([
      expect.objectContaining({
        message: "[hsPlatforms] Player.nativeThing is declared for platforms [web] but was used on 'roku'.",
        appId: 'app-1',
        count: 2,
      }),
    ]);
  });
});
