import { describe, expect, it } from 'vitest';
import { RemoteDebugCommand } from './remote-debug-types';
import type {
  RemoteDebugRequestPayloadMap,
  RemoteDebugResponsePayloadMap,
} from './remote-debug-payloads';

describe('perf tracing command aliases', () => {
  it('exposes hosanna-tools perf command names in framework protocol types', () => {
    expect(RemoteDebugCommand.SetPerfTracing).toBe('SetPerfTracing');
    expect(RemoteDebugCommand.GetPerfReport).toBe('GetPerfReport');
    expect(RemoteDebugCommand.ResetPerfData).toBe('ResetPerfData');
  });

  it('types perf alias request and response payloads', () => {
    const setPayload: RemoteDebugRequestPayloadMap[RemoteDebugCommand.SetPerfTracing] = {
      enabled: true,
      watch_hids: ['view-1'],
    };
    const reportPayload: RemoteDebugResponsePayloadMap[RemoteDebugCommand.GetPerfReport] = {
      enabled: true,
      durationMs: 0,
      startTime: 0,
      hotspotThreshold: 10,
      rendererStats: [],
      rendererHotspots: [],
      rendererEventCount: 0,
      viewStats: [],
      viewHotspots: [],
      viewEventCount: 0,
      stateCycles: [],
    };

    expect(setPayload.enabled).toBe(true);
    expect(reportPayload.rendererStats).toEqual([]);
  });
});
