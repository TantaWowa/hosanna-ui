import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CVSnapshot } from '../../types/store';

const { sendMessageToServerMock } = vi.hoisted(() => ({
  sendMessageToServerMock: vi.fn(),
}));

vi.mock('../../utils/socketUtils', () => ({
  sendMessageToServer: sendMessageToServerMock,
}));

vi.mock('./CVDiffEngine', () => ({
  computeDiffs: vi.fn(() => []),
}));

import { WebSocketMessageEnum } from '../../types';
import { useSettingsStore } from '../../store/settings-store';
import { cvBatchManager } from './CVBatchManager';

function snapshot(step: number): CVSnapshot {
  return {
    step,
    timestamp: Date.now() + step,
    trigger: step === 0 ? 'initial' : 'Down',
    focusedRowIndex: step,
    focusedItemIndex: 0,
    virtualY: step * 100,
    targetVirtualY: step * 100,
    firstVisibleRow: step,
    lastVisibleRow: step + 2,
    viewportHeight: 1080,
    cvIsAnimating: false,
    rows: [],
  };
}

describe('CVBatchManager', () => {
  beforeEach(() => {
    sendMessageToServerMock.mockClear();
    cvBatchManager.endSession();
    useSettingsStore.getState().setAvailableApps([
      { appId: 'client1', appType: 'web', connected: true, port: 59151 },
    ]);
    useSettingsStore.getState().setSelectedApp('client1');
  });

  it('uses the selected app id in batch notifications', () => {
    cvBatchManager.startSession();

    for (let i = 0; i < 5; i++) {
      cvBatchManager.addSnapshot(snapshot(i));
    }

    const notifyCall = sendMessageToServerMock.mock.calls.find(
      ([command]) => command === WebSocketMessageEnum.NotifyBatchReady
    );

    expect(notifyCall).toBeDefined();
    expect(notifyCall?.[1]).toEqual(
      expect.objectContaining({
        appId: 'client1',
        snapshotCount: 5,
      })
    );
  });
});
