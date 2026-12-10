import { describe, expect, it } from 'vitest';
import { WebSocketMessageEnum } from '../types';
import { validateOutboundMessage } from './websocketValidation';

describe('validateOutboundMessage protocol parity', () => {
  it('allows current no-payload debugger commands used by framework diagnostics and recorders', () => {
    const commands = [
      WebSocketMessageEnum.Connect,
      WebSocketMessageEnum.GetDebugContext,
      WebSocketMessageEnum.GetRenderTrace,
      WebSocketMessageEnum.GetAppStructure,
      WebSocketMessageEnum.GetTestStatus,
      WebSocketMessageEnum.GetFocusGraph,
      WebSocketMessageEnum.GetFocusResolutionTrace,
      WebSocketMessageEnum.GetGameDebugState,
      WebSocketMessageEnum.GetNativeViewHierarchy,
      WebSocketMessageEnum.CaptureScreenshot,
      WebSocketMessageEnum.ReloadPage,
      WebSocketMessageEnum.GetCVRowLifecycleTrace,
      WebSocketMessageEnum.GetRenderFrequencyTrace,
      WebSocketMessageEnum.GetPerfReport,
      WebSocketMessageEnum.ResetPerfData,
      WebSocketMessageEnum.GetGameControllerPairingState,
      WebSocketMessageEnum.OpenGameControllerPopup,
      WebSocketMessageEnum.CloseGameControllerPopup,
      WebSocketMessageEnum.ResetGameControllerPairings,
    ];

    for (const command of commands) {
      expect(validateOutboundMessage(command, undefined), command).toEqual({
        valid: true,
        violations: [],
      });
    }
  });

  it('allows GetHsViewByHid requests addressed by id instead of _hid', () => {
    expect(
      validateOutboundMessage(WebSocketMessageEnum.GetHsViewByHid, {
        id: 'view-id',
        path: '',
        isFullObject: true,
      })
    ).toEqual({ valid: true, violations: [] });
  });

  it('accepts current tracing and CollectionView lifecycle payloads', () => {
    expect(
      validateOutboundMessage(WebSocketMessageEnum.SendTouchSequence, {
        coordinateSpace: 'scene',
        pointerId: 1,
        pointerType: 'touch',
        events: [
          { phase: 'start', x: 10, y: 20, atMs: 0 },
          { phase: 'end', x: 10, y: 20, atMs: 50 },
        ],
      })
    ).toEqual({ valid: true, violations: [] });

    expect(
      validateOutboundMessage(WebSocketMessageEnum.SetHandlerTracing, {
        enabled: true,
        watch_hids: ['view-1'],
        handlers: ['onKeyEvent'],
        track_property_changes: true,
        track_getSubView: true,
      })
    ).toEqual({ valid: true, violations: [] });

    expect(
      validateOutboundMessage(WebSocketMessageEnum.SetCVRowLifecycleTracing, {
        enabled: true,
        cv_hid: 'cv-1',
        watch_row_indices: [0, 2],
      })
    ).toEqual({ valid: true, violations: [] });

    expect(
      validateOutboundMessage(WebSocketMessageEnum.SendGameControllerInput, {
        playerIndex: 0,
        control: 'leftStick',
        phase: 'axis',
        x: -1,
        y: 0,
      })
    ).toEqual({ valid: true, violations: [] });
  });
});
